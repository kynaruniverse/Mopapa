'use strict';

var assert = require('node:assert/strict');

module.exports = async function registerIndexedDBAssetTests(check) {
  await check(
    '[UNWIRED APPLICATION PATH — NO CONFIRMED LIVE CALLER] IndexedDB stores asset Blobs and their collection atomically',
    async function (page) {
      var result = await page.evaluate(async function () {
        var databaseName =
          'gregoir-assets-test-' +
          Date.now() + '-' +
          Math.floor(Math.random() * 1000000);

        var repository = null;
        var service = null;

        function deleteDatabase() {
          return new Promise(function (resolve, reject) {
            var request = window.indexedDB.deleteDatabase(databaseName);

            request.onsuccess = resolve;

            request.onerror = function () {
              reject(request.error);
            };

            request.onblocked = function () {
              reject(new Error('Asset test database deletion was blocked'));
            };
          });
        }

        function makeAsset(id, collectionId, name, content) {
          var blob = new Blob(
            [content],
            { type: 'application/json' }
          );

          return {
            id: id,
            kind: 'asset',
            collectionId: collectionId,
            name: name,
            mediaType: 'application/json',
            size: blob.size,
            lastModified: 1,
            hashAlgorithm: 'SHA-512',
            hash: new Array(129).join('0'),
            blob: blob
          };
        }

        function makeCollection(id, assets, name) {
          return {
            id: id,
            kind: 'asset-collection',
            createdAt: new Date().toISOString(),
            name: name,
            assetIds: assets.map(function (asset) {
              return asset.id;
            }),
            totalSize: assets.reduce(function (total, asset) {
              return total + asset.size;
            }, 0),
            fileCount: assets.length
          };
        }

        function readRawAssets(ids) {
          return new Promise(function (resolve, reject) {
            var request = window.indexedDB.open(databaseName);

            request.onerror = function () {
              reject(request.error);
            };

            request.onsuccess = function () {
              var db = request.result;
              var tx = db.transaction(['assets'], 'readonly');
              var store = tx.objectStore('assets');
              var output = {};

              ids.forEach(function (id) {
                var getRequest = store.get(id);

                getRequest.onsuccess = function () {
                  output[id] = getRequest.result || null;
                };

                getRequest.onerror = function () {
                  tx.abort();
                };
              });

              tx.oncomplete = function () {
                db.close();
                resolve(output);
              };

              tx.onerror = function () {
                db.close();
                reject(tx.error);
              };

              tx.onabort = function () {
                db.close();
                reject(tx.error || new Error('Asset inspection aborted'));
              };
            };
          });
        }

        try {
          var provider =
            window.Gregoir.indexedDBDomainRepository.create(
              window,
              {
                databaseName: databaseName,
                indexFields: function () {
                  return [];
                },
                validateRecord: function () { return { ok: true }; }
              }
            );

          repository =
            window.Gregoir.vaultDomainRepository.create(provider);

          service =
            window.Gregoir.vaultDomainService.create(
              repository,
              window.Gregoir.vaultRecordModel
            );

          await service.open();

          var initialRevision = await service.getVaultRevision();

          if (
            initialRevision.sequence !== 0 ||
            initialRevision.revision !== 'idb-commit-0'
          ) {
            throw new Error(
              'A new vault did not begin at revision zero'
            );
          }

          var originalAsset = makeAsset(
            'asset-existing',
            'collection-existing',
            'original.json',
            '{"original":true}'
          );

          var originalCollection = makeCollection(
            'collection-existing',
            [originalAsset],
            'Original source files'
          );

          var saved = await service.saveAssetCollection(
            originalCollection,
            [originalAsset]
          );

          if (
            !saved ||
            saved.ok !== true ||
            saved.assetCount !== 1
          ) {
            throw new Error('Initial asset collection was not saved');
          }

          var successfulRevision = await service.getVaultRevision();

          if (
            successfulRevision.sequence !== 1 ||
            successfulRevision.revision !== 'idb-commit-1'
          ) {
            throw new Error(
              'Successful asset save did not advance the vault revision exactly once'
            );
          }

          var loaded = await service.getAssetCollection(
            'collection-existing'
          );

          if (
            !loaded.collection ||
            loaded.assets.length !== 1 ||
            loaded.assets[0].id !== 'asset-existing' ||
            await loaded.assets[0].blob.text() !== '{"original":true}'
          ) {
            throw new Error('Stored original Blob could not be recovered');
          }

          var freshAsset = makeAsset(
            'asset-new',
            'collection-failed',
            'new.json',
            '{"new":true}'
          );

          var duplicateAsset = makeAsset(
            'asset-existing',
            'collection-failed',
            'duplicate.json',
            '{"must-not-overwrite":true}'
          );

          var failedCollection = makeCollection(
            'collection-failed',
            [freshAsset, duplicateAsset],
            'This collection must roll back'
          );

          var collisionRejected = false;

          try {
            await service.saveAssetCollection(
              failedCollection,
              [freshAsset, duplicateAsset]
            );
          } catch (error) {
            collisionRejected = true;
          }

          if (!collisionRejected) {
            throw new Error('Duplicate asset ID was not rejected');
          }

          var afterFailure = await service.getAssetCollection(
            'collection-failed'
          );

          var failedRevision = await service.getVaultRevision();

          var raw = await readRawAssets([
            'asset-new',
            'asset-existing',
            'collection-failed'
          ]);

          if (
            afterFailure.collection !== null ||
            raw['asset-new'] !== null ||
            raw['collection-failed'] !== null ||
            !raw['asset-existing'] ||
            raw['asset-existing'].collectionId !== 'collection-existing' ||
            failedRevision.sequence !== successfulRevision.sequence ||
            failedRevision.revision !== successfulRevision.revision
          ) {
            throw new Error(
              'Failed asset transaction left partial writes or changed an existing asset'
            );
          }

          var secondAsset = makeAsset(
            'asset-second',
            'collection-second',
            'second.json',
            '{"second":true}'
          );

          var secondCollection = makeCollection(
            'collection-second',
            [secondAsset],
            'Second source files'
          );

          var secondCollectionSave =
            await service.saveAssetCollection(
              secondCollection,
              [secondAsset]
            );

          if (
            !secondCollectionSave ||
            secondCollectionSave.ok !== true ||
            secondCollectionSave.assetCount !== 1
          ) {
            throw new Error(
              'Second asset collection was not saved'
            );
          }

          var sourceRecord = {
            id: 'source-revision-test',
            kind: 'source-record',
            schemaVersion: 2,
            createdAt: '2026-12-28T10:00:00.000Z',
            updatedAt: '2026-12-28T10:00:00.000Z',
            provenance: {
              origin: 'user',
              capturedAt: '2026-12-28T10:00:00.000Z'
            },
            sourceType: 'note',
            title: 'Revision test source',
            content: 'Disposable browser test record'
          };

          var secondSourceRecord = {
            id: 'source-revision-test-2',
            kind: 'source-record',
            schemaVersion: 2,
            createdAt: '2026-12-28T10:01:00.000Z',
            updatedAt: '2026-12-28T10:01:00.000Z',
            provenance: {
              origin: 'user',
              capturedAt: '2026-12-28T10:01:00.000Z'
            },
            sourceType: 'note',
            title: 'Second pagination test source',
            content: 'Second disposable browser test record'
          };

          var recordSave = await service.commitBatch({
            operations: [
              {
                type: 'create',
                collection: 'sources',
                id: sourceRecord.id,
                expectedRevision: null,
                record: sourceRecord
              },
              {
                type: 'create',
                collection: 'sources',
                id: secondSourceRecord.id,
                expectedRevision: null,
                record: secondSourceRecord
              }
            ]
          });

          var recordRevision = await service.getVaultRevision();

          if (
            !recordSave ||
            recordSave.ok !== true ||
            recordRevision.sequence !== 5 ||
            recordRevision.revision !== 'idb-commit-5'
          ) {
            throw new Error(
              'Successful record batch did not advance the vault revision correctly'
            );
          }

          var pageRecords = await service.listRecords('sources', {
            limit: 1
          });

          if (
            !Array.isArray(pageRecords.records) ||
            pageRecords.records.length !== 1 ||
            pageRecords.records[0].record.id !== sourceRecord.id ||
            typeof pageRecords.nextCursor !== 'string' ||
            !pageRecords.nextCursor.length
          ) {
            throw new Error(
              'First record page did not return one record and a continuation cursor'
            );
          }

          var secondRecordPage = await service.listRecords('sources', {
            limit: 1,
            cursor: pageRecords.nextCursor
          });

          if (
            !Array.isArray(secondRecordPage.records) ||
            secondRecordPage.records.length !== 1 ||
            secondRecordPage.records[0].record.id !==
              secondSourceRecord.id ||
            secondRecordPage.nextCursor !== null ||
            secondRecordPage.records[0].record.id ===
              pageRecords.records[0].record.id
          ) {
            throw new Error(
              'Second record page skipped, duplicated or failed to terminate correctly'
            );
          }

          var assetCollections = await service.listAssetCollections({
            limit: 1
          });

          if (
            !Array.isArray(assetCollections.collections) ||
            assetCollections.collections.length !== 1 ||
            assetCollections.collections[0].id !==
              'collection-existing' ||
            typeof assetCollections.nextCursor !== 'string' ||
            !assetCollections.nextCursor.length
          ) {
            throw new Error(
              'First asset collection page did not return one collection and a continuation cursor'
            );
          }

          var secondAssetCollectionPage =
            await service.listAssetCollections({
              limit: 1,
              cursor: assetCollections.nextCursor
            });

          if (
            !Array.isArray(secondAssetCollectionPage.collections) ||
            secondAssetCollectionPage.collections.length !== 1 ||
            secondAssetCollectionPage.collections[0].id !==
              'collection-second' ||
            secondAssetCollectionPage.nextCursor !== null ||
            secondAssetCollectionPage.collections[0].id ===
              assetCollections.collections[0].id
          ) {
            throw new Error(
              'Second asset collection page skipped, duplicated or failed to terminate correctly'
            );
          }

          var individualAsset = await service.getAsset('asset-existing');

          if (
            !individualAsset.asset ||
            individualAsset.asset.id !== 'asset-existing' ||
            individualAsset.asset.collectionId !== 'collection-existing' ||
            await individualAsset.asset.blob.text() !== '{"original":true}'
          ) {
            throw new Error(
              'Individual asset retrieval did not preserve the original Blob'
            );
          }

          var missingAsset = await service.getAsset('asset-does-not-exist');

          if (missingAsset.asset !== null) {
            throw new Error(
              'Missing individual asset did not return null'
            );
          }

          var invalidCursorRejected = false;

          try {
            await service.listRecords('sources', {
              limit: 1,
              cursor: 'not-a-valid-cursor'
            });
          } catch (error) {
            invalidCursorRejected = true;
          }

          if (!invalidCursorRejected) {
            throw new Error(
              'Invalid record pagination cursor was accepted'
            );
          }

          var wrongScopeCursorRejected = false;

          try {
            await service.listAssetCollections({
              limit: 1,
              cursor: pageRecords.nextCursor
            });
          } catch (error) {
            wrongScopeCursorRejected = true;
          }

          if (!wrongScopeCursorRejected) {
            throw new Error(
              'Record pagination cursor was accepted for asset collections'
            );
          }

          var wrongCollectionCursorRejected = false;

          try {
            await service.listRecords('knowledge', {
              limit: 1,
              cursor: pageRecords.nextCursor
            });
          } catch (error) {
            wrongCollectionCursorRejected = true;
          }

          if (!wrongCollectionCursorRejected) {
            throw new Error(
              'Sources pagination cursor was accepted for another record collection'
            );
          }

          var duplicateRecordSave = await service.commitBatch({
            operations: [{
              type: 'create',
              collection: 'sources',
              id: sourceRecord.id,
              expectedRevision: null,
              record: sourceRecord
            }]
          });

          var rejectedRecordRevision =
            await service.getVaultRevision();

          if (
            !duplicateRecordSave ||
            duplicateRecordSave.ok !== false ||
            duplicateRecordSave.reason !== 'record-exists' ||
            rejectedRecordRevision.sequence !== recordRevision.sequence ||
            rejectedRecordRevision.revision !== recordRevision.revision
          ) {
            throw new Error(
              'Rejected record batch changed the vault revision'
            );
          }

          return {
            initialRevisionWasZero: true,
            successfulAssetSaveAdvancedRevisionOnce: true,
            failedAssetSaveDidNotAdvanceRevision: true,
            successfulRecordBatchAdvancedRevision: true,
            rejectedRecordBatchDidNotAdvanceRevision: true,
            blobPersisted: true,
            blobRecoveredByteForByte: true,
            collectionMembershipPreserved: true,
            duplicateRejected: true,
            failedTransactionLeftNoPartialWrites: true,
            existingAssetUnchanged: true
          };
        } finally {
          if (service) {
            await service.close();
          } else if (repository) {
            await repository.close();
          }

          await deleteDatabase();
        }
      });

      assert.strictEqual(result.initialRevisionWasZero, true);
      assert.strictEqual(
        result.successfulAssetSaveAdvancedRevisionOnce,
        true
      );
      assert.strictEqual(
        result.failedAssetSaveDidNotAdvanceRevision,
        true
      );
      assert.strictEqual(
        result.successfulRecordBatchAdvancedRevision,
        true
      );
      assert.strictEqual(
        result.rejectedRecordBatchDidNotAdvanceRevision,
        true
      );
      assert.strictEqual(result.blobPersisted, true);
      assert.strictEqual(result.blobRecoveredByteForByte, true);
      assert.strictEqual(result.collectionMembershipPreserved, true);
      assert.strictEqual(result.duplicateRejected, true);
      assert.strictEqual(
        result.failedTransactionLeftNoPartialWrites,
        true
      );
      assert.strictEqual(result.existingAssetUnchanged, true);
    }
  );
};
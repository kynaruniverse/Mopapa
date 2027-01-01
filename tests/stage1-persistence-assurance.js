'use strict';

var assert = require('node:assert/strict');

module.exports = async function registerStage1PersistenceAssuranceTests(check) {
  await check(
    'Stage 1 IndexedDB domain repository preserves CRUD, index and metadata integrity',
    async function (page) {
      var result = await page.evaluate(async function () {
        var databaseName = 'gregoir-stage1-integrity-' + Date.now() + '-' +
          Math.floor(Math.random() * 1000000);
        var provider = null;

        async function deleteDatabase() {
          await new Promise(function (resolve, reject) {
            var request = window.indexedDB.deleteDatabase(databaseName);
            request.onsuccess = resolve;
            request.onerror = function () { reject(request.error); };
            request.onblocked = function () {
              reject(new Error('Stage 1 test database deletion was blocked'));
            };
          });
        }

        function operation(type, id, expectedRevision, record) {
          var item = {
            type: type,
            collection: 'stage1-records',
            id: id,
            expectedRevision: expectedRevision
          };
          if (record !== undefined) item.record = record;
          return item;
        }

        function createProvider() {
          return window.Gregoir.indexedDBDomainRepository.create(
            window,
            {
              databaseName: databaseName,
              indexFields: function (collection) {
                return collection === 'stage1-records' ? ['category'] : [];
              },
              validateRecord: function () { return { ok: true }; }
            }
          );
        }

        try {
          provider = createProvider();
          await provider.open();

          var initialRevision = await provider.getVaultRevision();
          var created = await provider.commitBatch({
            operations: [
              operation('create', 'record-1', null, {
                id: 'record-1', category: 'alpha', value: 'initial'
              })
            ]
          });
          var first = await provider.getRecord('stage1-records', 'record-1');
          var alphaBefore = await provider.queryRecords('stage1-records', {
            index: 'category', equals: 'alpha', direction: 'next',
            limit: 10, cursor: null
          });

          var updated = await provider.commitBatch({
            operations: [
              operation('update', 'record-1', first.revision, {
                id: 'record-1', category: 'beta', value: 'updated'
              })
            ]
          });
          var alphaAfter = await provider.queryRecords('stage1-records', {
            index: 'category', equals: 'alpha', direction: 'next',
            limit: 10, cursor: null
          });
          var betaAfter = await provider.queryRecords('stage1-records', {
            index: 'category', equals: 'beta', direction: 'next',
            limit: 10, cursor: null
          });
          var second = await provider.getRecord('stage1-records', 'record-1');

          var deleted = await provider.commitBatch({
            operations: [
              operation('delete', 'record-1', second.revision)
            ]
          });
          var betaAfterDelete = await provider.queryRecords('stage1-records', {
            index: 'category', equals: 'beta', direction: 'next',
            limit: 10, cursor: null
          });
          var missingAfterDelete = await provider.getRecord(
            'stage1-records', 'record-1'
          );

          var beforeInvalid = await provider.getVaultRevision();
          var validationRejected = false;
          try {
            await provider.commitBatch({
              operations: [
                operation('create', 'invalid-record', null, {
                  id: 'invalid-record', category: '', value: 'invalid index value'
                })
              ]
            });
          } catch (error) {
            validationRejected = /approved index fields must contain scalar values/i.test(error.message);
          }
          var invalidRecord = await provider.getRecord(
            'stage1-records', 'invalid-record'
          );
          var afterInvalid = await provider.getVaultRevision();

          var anchorCreate = await provider.commitBatch({
            operations: [
              operation('create', 'anchor', null, {
                id: 'anchor', category: 'stable', value: 'preserve'
              })
            ]
          });
          var anchor = await provider.getRecord('stage1-records', 'anchor');
          var beforeConflict = await provider.getVaultRevision();
          var atomicFailure = await provider.commitBatch({
            operations: [
              operation('create', 'must-not-partially-commit', null, {
                id: 'must-not-partially-commit',
                category: 'partial',
                value: 'must roll back'
              }),
              operation('update', 'anchor', 'stale-revision', {
                id: 'anchor', category: 'changed', value: 'must not change'
              })
            ]
          });
          var partial = await provider.getRecord(
            'stage1-records', 'must-not-partially-commit'
          );
          var anchorAfterConflict = await provider.getRecord(
            'stage1-records', 'anchor'
          );
          var afterConflict = await provider.getVaultRevision();

          var metadataValue = await new Promise(function (resolve, reject) {
            var request = window.indexedDB.open(databaseName);
            request.onerror = function () { reject(request.error); };
            request.onsuccess = function () {
              var db = request.result;
              var tx = db.transaction(['metadata'], 'readonly');
              var get = tx.objectStore('metadata').get('revision-sequence');
              get.onsuccess = function () { resolve(get.result || null); };
              get.onerror = function () { reject(get.error); };
              tx.oncomplete = function () { db.close(); };
              tx.onabort = function () {
                db.close();
                reject(tx.error || new Error('Metadata read aborted'));
              };
            };
          });

          await provider.close();
          provider = null;
          provider = createProvider();
          await provider.open();
          var reopenedRevision = await provider.getVaultRevision();

          return {
            initialRevision: initialRevision,
            created: created,
            first: first,
            alphaBefore: alphaBefore.records.map(function (item) { return item.record.id; }),
            updated: updated,
            alphaAfter: alphaAfter.records.map(function (item) { return item.record.id; }),
            betaAfter: betaAfter.records.map(function (item) { return item.record.id; }),
            deleted: deleted,
            betaAfterDelete: betaAfterDelete.records.map(function (item) { return item.record.id; }),
            missingAfterDelete: missingAfterDelete.record,
            validationRejected: validationRejected,
            invalidRecord: invalidRecord.record,
            beforeInvalid: beforeInvalid,
            afterInvalid: afterInvalid,
            anchorCreate: anchorCreate,
            atomicFailure: atomicFailure,
            partialRecord: partial.record,
            anchorBefore: anchor.record,
            anchorAfter: anchorAfterConflict.record,
            beforeConflict: beforeConflict,
            afterConflict: afterConflict,
            metadataValue: metadataValue,
            reopenedRevision: reopenedRevision
          };
        } finally {
          if (provider) await provider.close();
          await deleteDatabase();
        }
      });

      assert.equal(result.initialRevision.sequence, 0);
      assert.equal(result.created.ok, true);
      assert.equal(result.first.record.value, 'initial');
      assert.deepEqual(result.alphaBefore, ['record-1']);
      assert.equal(result.updated.ok, true);
      assert.deepEqual(result.alphaAfter, []);
      assert.deepEqual(result.betaAfter, ['record-1']);
      assert.equal(result.deleted.ok, true);
      assert.deepEqual(result.betaAfterDelete, []);
      assert.equal(result.missingAfterDelete, null);

      assert.equal(result.validationRejected, true);
      assert.equal(result.invalidRecord, null);
      assert.equal(result.afterInvalid.sequence, result.beforeInvalid.sequence);

      assert.equal(result.anchorCreate.ok, true);
      assert.equal(result.atomicFailure.ok, false);
      assert.equal(result.atomicFailure.reason, 'revision-conflict');
      assert.equal(result.partialRecord, null);
      assert.deepEqual(result.anchorAfter, result.anchorBefore);
      assert.equal(result.afterConflict.sequence, result.beforeConflict.sequence);

      assert.deepEqual(result.metadataValue, {
        key: 'revision-sequence',
        value: result.afterConflict.sequence
      });
      assert.equal(result.reopenedRevision.sequence, result.afterConflict.sequence);
      assert.equal(
        result.reopenedRevision.revision,
        'idb-commit-' + result.afterConflict.sequence
      );
    }
  );

  await check(
    'Stage 1 IndexedDB provider does not advertise physical durability',
    async function (page) {
      var result = await page.evaluate(function () {
        var model = window.Gregoir.vaultRecordModel;
        var provider = window.Gregoir.indexedDBDomainRepository.create(
          window,
          {
            databaseName: 'gregoir-stage1-capability-' + Date.now(),
            indexFields: model.indexFields,
            validateRecord: model.validateRecord
          }
        );
        return {
          providerCapabilityPresent: Object.prototype.hasOwnProperty.call(
            provider.capabilities,
            'durableCommits'
          )
        };
      });

      assert.equal(result.providerCapabilityPresent, false);
    }
  );

  await check(
    'Stage 1 IndexedDB provider validates domain records at the write boundary',
    async function (page) {
      var result = await page.evaluate(async function () {
        var model = window.Gregoir.vaultRecordModel;
        var databaseName = 'gregoir-stage1-schema-' + Date.now();
        var provider = window.Gregoir.indexedDBDomainRepository.create(
          window,
          {
            databaseName: databaseName,
            indexFields: model.indexFields,
            validateRecord: model.validateRecord
          }
        );
        var timestamp = '2026-12-18T10:00:00.000Z';
        var invalid = {
          id: 'invalid-source',
          kind: 'source-record',
          sourceType: 'note',
          title: 'Invalid source',
          content: 'Missing schemaVersion'
        };
        var invalidRejected = false;
        var invalidError = null;

        try {
          await provider.open();
          var before = await provider.getVaultRevision();

          try {
            await provider.commitBatch({
              operations: [{
                type: 'create',
                collection: 'sources',
                id: invalid.id,
                expectedRevision: null,
                record: invalid
              }]
            });
          } catch (error) {
            invalidRejected = true;
            invalidError = error.message;
          }

          var after = await provider.getVaultRevision();
          var invalidStored = await provider.getRecord('sources', invalid.id);
          var acceptedPayload = {
            id: 'conversation-with-extension-fields',
            status: 'active',
            receivedAt: timestamp,
            title: 'Imported conversation',
            participants: [],
            origin: { type: 'user_supplied' },
            governance: {}
          };
          var validConversation = {
            id: acceptedPayload.id,
            kind: 'conversation-record',
            schemaVersion: 2,
            createdAt: timestamp,
            updatedAt: timestamp,
            provenance: {
              origin: 'user',
              capturedAt: timestamp
            },
            status: acceptedPayload.status,
            receivedAt: acceptedPayload.receivedAt,
            payload: acceptedPayload
          };
          var accepted = await provider.commitBatch({
            operations: [{
              type: 'create',
              collection: 'conversations',
              id: validConversation.id,
              expectedRevision: null,
              record: validConversation
            }]
          });
          var roundTrip = await provider.getRecord(
            'conversations',
            validConversation.id
          );

          return {
            invalidRejected: invalidRejected,
            invalidError: invalidError,
            invalidStored: invalidStored.record,
            beforeSequence: before.sequence,
            afterSequence: after.sequence,
            accepted: accepted.ok,
            extensionFieldsPreserved:
              roundTrip.record.payload.title === 'Imported conversation' &&
              Array.isArray(roundTrip.record.payload.participants) &&
              roundTrip.record.payload.origin.type === 'user_supplied' &&
              typeof roundTrip.record.payload.governance === 'object'
          };
        } finally {
          await provider.close();
          await new Promise(function (resolve, reject) {
            var request = window.indexedDB.deleteDatabase(databaseName);
            request.onsuccess = resolve;
            request.onerror = function () { reject(request.error); };
            request.onblocked = function () {
              reject(new Error('Stage 1 schema test database deletion was blocked'));
            };
          });
        }
      });

      assert.equal(result.invalidRejected, true);
      assert.match(result.invalidError || '', /domain model|invalid/i);
      assert.equal(result.invalidStored, null);
      assert.equal(result.afterSequence, result.beforeSequence);
      assert.equal(result.accepted, true);
      assert.equal(result.extensionFieldsPreserved, true);
    }
  );

  await check(
    'Stage 1 localStorage-to-vault mirror lag and failure leave the primary store correct and observable',
    async function (page) {
      var result = await page.evaluate(async function () {
        var store = window.Gregoir.store;
        var entry = {
          id: 'stage1-mirror-failure-probe',
          text: 'Primary store must remain authoritative',
          room: 'notes',
          when: null,
          hasTime: false,
          amount: null,
          fact: null,
          amounts: null,
          created: new Date().toISOString(),
          done: false
        };
        store.data().entries = store.data().entries.filter(function (item) {
          return item.id !== entry.id;
        });
        store.data().entries.push(entry);
        var primarySaveResult = store.save();
        var primaryRawBefore = window.localStorage.getItem('gregoir.v1');
        var primaryBefore = JSON.parse(primaryRawBefore);

        var startedResolve;
        var rejectCommit;
        var started = new Promise(function (resolve) { startedResolve = resolve; });
        var pendingCommit = new Promise(function (resolve, reject) {
          rejectCommit = reject;
        });
        var reports = [];
        var fakeService = {
          query: async function () {
            return { records: [], nextCursor: null };
          },
          get: async function () {
            return { record: null, revision: null };
          },
          commitBatch: function () {
            startedResolve();
            return pendingCommit;
          }
        };

        var mirror = window.Gregoir.vaultEntries.create(fakeService).mirror(
          function () { return [entry]; },
          function (message) { reports.push(message); },
          function () { return {}; }
        );

        var syncing = mirror();
        await started;
        var pendingWasObservable = mirror.unconfirmed();
        var primaryDuringLag = JSON.parse(
          window.localStorage.getItem('gregoir.v1')
        );
        rejectCommit(new Error('simulated IndexedDB mirror write failure'));
        await syncing;
        var failedWasObservable = mirror.unconfirmed();
        var primaryAfterFailureRaw = window.localStorage.getItem('gregoir.v1');
        var primaryAfterFailure = JSON.parse(primaryAfterFailureRaw);

        return {
          primarySaveResult: primarySaveResult,
          primaryEntryBefore: primaryBefore.entries.some(function (item) {
            return item.id === entry.id;
          }),
          pendingWasObservable: pendingWasObservable,
          primaryEntryDuringLag: primaryDuringLag.entries.some(function (item) {
            return item.id === entry.id;
          }),
          failedWasObservable: failedWasObservable,
          primaryEntryAfterFailure: primaryAfterFailure.entries.some(function (item) {
            return item.id === entry.id;
          }),
          primaryBytesUnchangedByMirrorFailure:
            primaryRawBefore === primaryAfterFailureRaw,
          reports: reports
        };
      });

      assert.equal(result.primarySaveResult, true);
      assert.equal(result.primaryEntryBefore, true);
      assert.equal(result.pendingWasObservable, true);
      assert.equal(result.primaryEntryDuringLag, true);
      assert.equal(result.failedWasObservable, true);
      assert.equal(result.primaryEntryAfterFailure, true);
      assert.equal(result.primaryBytesUnchangedByMirrorFailure, true);
      assert.ok(
        result.reports.some(function (message) {
          return message.indexOf('Saving to the vault') !== -1;
        })
      );
      assert.ok(
        result.reports.some(function (message) {
          return message.indexOf('Vault copy failed: simulated IndexedDB mirror write failure') !== -1;
        })
      );
    }
  );

  await check(
    'Stage 1 index allowlists enforce every collection field scalar policy',
    async function (page) {
      var result = await page.evaluate(async function () {
        var model = window.Gregoir.vaultRecordModel;
        var databaseName = 'gregoir-stage1-p3-index-' +
          Date.now() + '-' + Math.floor(Math.random() * 1000000);
        var provider = null;

        function testCollection(name) {
          return 'p3-' + name;
        }

        function operation(type, collection, id, record) {
          return {
            type: type,
            collection: collection,
            id: id,
            expectedRevision: null,
            record: record
          };
        }

        function readIndexes() {
          return new Promise(function (resolve, reject) {
            var request = window.indexedDB.open(databaseName);
            request.onerror = function () { reject(request.error); };
            request.onsuccess = function () {
              var db = request.result;
              var tx = db.transaction(['indexEntries'], 'readonly');
              var read = tx.objectStore('indexEntries').getAll();
              read.onsuccess = function () { resolve(read.result); };
              read.onerror = function () { reject(read.error); };
              tx.oncomplete = function () { db.close(); };
              tx.onabort = function () {
                db.close();
                reject(tx.error || new Error('Index inspection aborted'));
              };
            };
          });
        }

        try {
          provider = window.Gregoir.indexedDBDomainRepository.create(
            window,
            {
              databaseName: databaseName,
              indexFields: function (collection) {
                return model.indexFields(collection.slice(3));
              },
              validateRecord: function () { return { ok: true }; }
            }
          );
          await provider.open();

          var successfulCases = [];
          var invalidCases = [];
          var fieldsByCollection = {};

          model.collectionNames().forEach(function (modelCollection) {
            var collection = testCollection(modelCollection);
            var fields = model.indexFields(modelCollection);
            fieldsByCollection[collection] = fields.slice();

            fields.forEach(function (field, fieldIndex) {
              [
                { label: 'null', value: null, indexed: false },
                { label: 'undefined', value: undefined, indexed: false },
                { label: 'valid-scalar', value: 'p3-valid-scalar', indexed: true },
                { label: 'NaN', value: NaN, indexed: false },
                { label: 'Infinity', value: Infinity, indexed: false }
              ].forEach(function (item) {
                var id = 'p3-' + modelCollection + '-' + fieldIndex +
                  '-' + field + '-' + item.label;
                var record = { id: id };
                record[field] = item.value;
                successfulCases.push({
                  collection: collection,
                  field: field,
                  id: id,
                  label: item.label,
                  indexed: item.indexed,
                  operation: operation('create', collection, id, record)
                });
              });

              [
                { label: 'empty-string', value: '' },
                { label: 'object', value: { nested: true } },
                { label: 'array', value: ['nested'] }
              ].forEach(function (item) {
                var id = 'p3-invalid-' + modelCollection + '-' +
                  fieldIndex + '-' + field + '-' + item.label;
                var record = { id: id };
                record[field] = item.value;
                invalidCases.push({
                  collection: collection,
                  field: field,
                  id: id,
                  label: item.label,
                  record: record
                });
              });
            });
          });

          var batch = await provider.commitBatch({
            operations: successfulCases.map(function (item) {
              return item.operation;
            })
          });
          if (!batch || batch.ok !== true) {
            throw new Error('Scalar-policy success batch was rejected');
          }

          var indexes = await readIndexes();
          var successfulIndexAssertions = 0;
          var omittedIndexAssertions = 0;
          var queryAssertions = 0;

          successfulCases.forEach(function (item) {
            var matching = indexes.filter(function (entry) {
              return entry.collection === item.collection &&
                entry.index === item.field &&
                entry.id === item.id;
            });
            if (item.indexed) {
              if (
                matching.length !== 1 ||
                matching[0].valueKey !== JSON.stringify('p3-valid-scalar')
              ) {
                throw new Error(
                  'Valid scalar was not indexed for ' +
                  item.collection + '.' + item.field
                );
              }
              successfulIndexAssertions++;
            } else {
              if (matching.length !== 0) {
                throw new Error(
                  item.label + ' unexpectedly produced an index entry for ' +
                  item.collection + '.' + item.field
                );
              }
              omittedIndexAssertions++;
            }
          });

          for (var queryIndex = 0;
            queryIndex < model.collectionNames().length;
            queryIndex++) {
            var modelCollection = model.collectionNames()[queryIndex];
            var collection = testCollection(modelCollection);
            var fields = fieldsByCollection[collection];
            for (var fieldIndex = 0; fieldIndex < fields.length; fieldIndex++) {
              var field = fields[fieldIndex];
              var matchingCase = successfulCases.find(function (item) {
                return item.collection === collection &&
                  item.field === field &&
                  item.label === 'valid-scalar';
              });
              var queried = await provider.queryRecords(collection, {
                index: field,
                equals: 'p3-valid-scalar',
                direction: 'next',
                limit: 100,
                cursor: null
              });
              if (!queried.records.some(function (item) {
                return item.record.id === matchingCase.id;
              })) {
                throw new Error(
                  'Approved scalar index query missed ' +
                  collection + '.' + field
                );
              }
              queryAssertions++;
            }
          }

          var invalidRejectionAssertions = 0;
          for (var invalidIndex = 0;
            invalidIndex < invalidCases.length;
            invalidIndex++) {
            var invalid = invalidCases[invalidIndex];
            var before = await provider.getVaultRevision();
            var rejected = false;
            try {
              await provider.commitBatch({
                operations: [
                  operation('create', invalid.collection, invalid.id, invalid.record)
                ]
              });
            } catch (error) {
              rejected = /approved index fields must contain scalar values/i
                .test(error.message);
            }
            var after = await provider.getVaultRevision();
            var stored = await provider.getRecord(invalid.collection, invalid.id);
            if (
              !rejected ||
              stored.record !== null ||
              after.sequence !== before.sequence
            ) {
              throw new Error(
                'Invalid index value policy failed for ' +
                invalid.collection + '.' + invalid.field + ' (' +
                invalid.label + ')'
              );
            }
            invalidRejectionAssertions++;
          }

          var unapprovedAssertions = 0;
          for (var collectionIndex = 0;
            collectionIndex < model.collectionNames().length;
            collectionIndex++) {
            var modelName = model.collectionNames()[collectionIndex];
            var testName = testCollection(modelName);
            var unapprovedField = '__p3_unapproved_index_probe';
            var unapprovedId = 'p3-unapproved-' + modelName;
            var unapprovedRecord = { id: unapprovedId };
            unapprovedRecord[unapprovedField] = 'must-not-be-indexed';
            await provider.commitBatch({
              operations: [
                operation('create', testName, unapprovedId, unapprovedRecord)
              ]
            });
            var currentIndexes = await readIndexes();
            if (currentIndexes.some(function (entry) {
              return entry.collection === testName &&
                entry.index === unapprovedField &&
                entry.id === unapprovedId;
            })) {
              throw new Error(
                'Unapproved field was indexed for collection ' + modelName
              );
            }
            var queryRejected = false;
            try {
              await provider.queryRecords(testName, {
                index: unapprovedField,
                equals: 'must-not-be-indexed',
                direction: 'next',
                limit: 10,
                cursor: null
              });
            } catch (error) {
              queryRejected = /not permitted by the collection index policy/i
                .test(error.message);
            }
            if (!queryRejected) {
              throw new Error(
                'Querying an unapproved field was not rejected for ' + modelName
              );
            }
            unapprovedAssertions += 2;
          }

          return {
            collectionCount: model.collectionNames().length,
            approvedFieldCount: successfulCases.length / 5,
            successfulIndexAssertions: successfulIndexAssertions,
            omittedIndexAssertions: omittedIndexAssertions,
            invalidRejectionAssertions: invalidRejectionAssertions,
            queryAssertions: queryAssertions,
            unapprovedAssertions: unapprovedAssertions
          };
        } finally {
          if (provider) await provider.close();
          await new Promise(function (resolve, reject) {
            var request = window.indexedDB.deleteDatabase(databaseName);
            request.onsuccess = resolve;
            request.onerror = function () { reject(request.error); };
            request.onblocked = function () {
              reject(new Error('P3 test database deletion was blocked'));
            };
          });
        }
      });

      assert.equal(result.collectionCount, 7);
      assert.equal(result.successfulIndexAssertions, result.approvedFieldCount);
      assert.equal(result.omittedIndexAssertions, result.approvedFieldCount * 4);
      assert.equal(result.invalidRejectionAssertions, result.approvedFieldCount * 3);
      assert.equal(result.queryAssertions, result.approvedFieldCount);
      assert.equal(result.unapprovedAssertions, 14);
    }
  );


  await check(
    'Stage 1 IndexedDB write interruption and reopen preserve transaction boundaries',
    async function (page) {
      var result = await page.evaluate(async function () {
        var databaseName = 'gregoir-stage1-p4-abort-' +
          Date.now() + '-' + Math.floor(Math.random() * 1000000);
        var provider = null;
        var rejectId = null;

        function createProvider() {
          return window.Gregoir.indexedDBDomainRepository.create(
            window,
            {
              databaseName: databaseName,
              indexFields: function (collection) {
                return collection === 'p4-records' ? ['category'] : [];
              },
              validateRecord: function (collection, record) {
                return record && record.id === rejectId
                  ? { ok: false, reason: 'p4-injected-validation-rejection' }
                  : { ok: true };
              }
            }
          );
        }

        function recordOperation(type, id, revision, record) {
          return {
            type: type,
            collection: 'p4-records',
            id: id,
            expectedRevision: revision,
            record: record
          };
        }

        function makeRecord(id, category, value) {
          return { id: id, category: category, value: value };
        }

        function readRawAssets(ids) {
          return new Promise(function (resolve, reject) {
            var request = window.indexedDB.open(databaseName);
            request.onerror = function () { reject(request.error); };
            request.onsuccess = function () {
              var db = request.result;
              var tx = db.transaction(['assets'], 'readonly');
              var store = tx.objectStore('assets');
              var output = {};
              ids.forEach(function (id) {
                var read = store.get(id);
                read.onsuccess = function () {
                  output[id] = read.result || null;
                };
                read.onerror = function () { reject(read.error); };
              });
              tx.oncomplete = function () {
                db.close();
                resolve(output);
              };
              tx.onabort = function () {
                db.close();
                reject(tx.error || new Error('Raw asset read aborted'));
              };
            };
          });
        }

        async function reopen() {
          await provider.close();
          provider = createProvider();
          await provider.open();
        }

        function installAbort(storeName, method) {
          var prototype = method === 'cursor-delete'
            ? window.IDBCursor.prototype
            : window.IDBObjectStore.prototype;
          var property = method === 'cursor-delete' ? 'delete' : method;
          var original = prototype[property];
          var fired = false;

          prototype[property] = function () {
            var result = original.apply(this, arguments);
            var actualStore = method === 'cursor-delete'
              ? (
                  this.source && this.source.objectStore
                    ? this.source.objectStore.name
                    : null
                )
              : this.name;

            if (!fired && actualStore === storeName) {
              fired = true;
              this.transaction.abort();
            }
            return result;
          };

          return function () {
            prototype[property] = original;
            return fired;
          };
        }

        async function expectAbort(storeName, method, action) {
          var restore = installAbort(storeName, method);
          var rejected = false;
          try {
            await action();
          } catch (error) {
            rejected = true;
          } finally {
            var fired = restore();
          }
          if (!rejected || !fired) {
            throw new Error(
              'Deterministic abort was not observed at ' +
              storeName + '.' + method
            );
          }
          return true;
        }

        function makeAsset() {
          var blob = new Blob(['{"p4":true}'], {
            type: 'application/json'
          });
          return {
            id: 'p4-asset',
            kind: 'asset',
            collectionId: 'p4-asset-collection',
            name: 'p4.json',
            mediaType: 'application/json',
            size: blob.size,
            lastModified: 1,
            hashAlgorithm: 'SHA-512',
            hash: new Array(129).join('0'),
            blob: blob
          };
        }

        try {
          provider = createProvider();
          await provider.open();

          var baseline = await provider.commitBatch({
            operations: [
              recordOperation(
                'create',
                'p4-baseline',
                null,
                makeRecord('p4-baseline', 'baseline', 'before')
              )
            ]
          });
          if (!baseline || baseline.ok !== true) {
            throw new Error('P4 baseline record was not committed');
          }

          var before = await provider.getVaultRevision();
          var validationRejected = false;
          rejectId = 'p4-validation-candidate';
          try {
            await provider.commitBatch({
              operations: [
                recordOperation(
                  'create',
                  rejectId,
                  null,
                  makeRecord(rejectId, 'validation', 'must-not-write')
                )
              ]
            });
          } catch (error) {
            validationRejected = /violates the GREGOIR domain model/i
              .test(error.message);
          }
          rejectId = null;
          if (!validationRejected) {
            throw new Error('Pre-transaction validation rejection was not observed');
          }
          await reopen();

          var indexAbort = await expectAbort(
            'indexEntries',
            'put',
            function () {
              return provider.commitBatch({
                operations: [
                  recordOperation(
                    'create',
                    'p4-index-abort',
                    null,
                    makeRecord('p4-index-abort', 'index-candidate', 'abort-index')
                  )
                ]
              });
            }
          );
          await reopen();

          var recordAbort = await expectAbort(
            'records',
            'put',
            function () {
              return provider.commitBatch({
                operations: [
                  recordOperation(
                    'create',
                    'p4-record-abort',
                    null,
                    makeRecord('p4-record-abort', 'record-candidate', 'abort-record')
                  )
                ]
              });
            }
          );
          await reopen();

          var metadataAbort = await expectAbort(
            'metadata',
            'put',
            function () {
              return provider.commitBatch({
                operations: [
                  recordOperation(
                    'create',
                    'p4-metadata-abort',
                    null,
                    makeRecord('p4-metadata-abort', 'metadata-candidate', 'abort-metadata')
                  )
                ]
              });
            }
          );
          await reopen();

          var baselineBeforeUpdate = await provider.getRecord(
            'p4-records',
            'p4-baseline'
          );
          var indexDeleteAbort = await expectAbort(
            'indexEntries',
            'cursor-delete',
            function () {
              return provider.commitBatch({
                operations: [
                  recordOperation(
                    'update',
                    'p4-baseline',
                    baselineBeforeUpdate.revision,
                    makeRecord('p4-baseline', 'changed', 'must-roll-back')
                  )
                ]
              });
            }
          );
          await reopen();

          var asset = makeAsset();
          var assetCollection = {
            id: 'p4-asset-collection',
            kind: 'asset-collection',
            createdAt: new Date().toISOString(),
            name: 'P4 abort probe',
            assetIds: [asset.id],
            totalSize: asset.size,
            fileCount: 1
          };
          var assetAbort = await expectAbort(
            'assets',
            'add',
            function () {
              return provider.saveAssetCollection(assetCollection, [asset]);
            }
          );
          await reopen();

          var baselineAfterAborts = await provider.getRecord(
            'p4-records',
            'p4-baseline'
          );
          var candidateIds = [
            'p4-validation-candidate',
            'p4-index-abort',
            'p4-record-abort',
            'p4-metadata-abort'
          ];
          var candidateAbsence = [];
          for (var i = 0; i < candidateIds.length; i++) {
            var missing = await provider.getRecord('p4-records', candidateIds[i]);
            candidateAbsence.push(missing.record === null);
          }
          var baselineIndex = await provider.queryRecords('p4-records', {
            index: 'category',
            equals: 'baseline',
            direction: 'next',
            limit: 10,
            cursor: null
          });
          var changedIndex = await provider.queryRecords('p4-records', {
            index: 'category',
            equals: 'changed',
            direction: 'next',
            limit: 10,
            cursor: null
          });
          var afterAborts = await provider.getVaultRevision();
          var rawAssets = await readRawAssets([
            'p4-asset',
            'p4-asset-collection'
          ]);

          if (
            baselineAfterAborts.record.value !== 'before' ||
            baselineIndex.records.length !== 1 ||
            baselineIndex.records[0].record.id !== 'p4-baseline' ||
            changedIndex.records.length !== 0 ||
            candidateAbsence.some(function (missing) { return !missing; }) ||
            rawAssets['p4-asset'] !== null ||
            rawAssets['p4-asset-collection'] !== null ||
            afterAborts.sequence !== before.sequence
          ) {
            throw new Error(
              'An interrupted record/index/metadata/asset write left mixed state'
            );
          }

          var committedRecord = makeRecord(
            'p4-committed',
            'committed',
            'fully-committed'
          );
          var committed = await provider.commitBatch({
            operations: [
              recordOperation(
                'create',
                committedRecord.id,
                null,
                committedRecord
              )
            ]
          });
          if (!committed || committed.ok !== true) {
            throw new Error('Successful control record did not commit');
          }
          var committedAsset = makeAsset();
          committedAsset.id = 'p4-committed-asset';
          committedAsset.collectionId = 'p4-committed-asset-collection';
          var committedCollection = {
            id: 'p4-committed-asset-collection',
            kind: 'asset-collection',
            createdAt: new Date().toISOString(),
            name: 'P4 successful control',
            assetIds: [committedAsset.id],
            totalSize: committedAsset.size,
            fileCount: 1
          };
          var committedAssetResult = await provider.saveAssetCollection(
            committedCollection,
            [committedAsset]
          );
          if (!committedAssetResult || committedAssetResult.ok !== true) {
            throw new Error('Successful control asset collection did not commit');
          }
          await reopen();

          var finalRecord = await provider.getRecord(
            'p4-records',
            'p4-committed'
          );
          var finalIndex = await provider.queryRecords('p4-records', {
            index: 'category',
            equals: 'committed',
            direction: 'next',
            limit: 10,
            cursor: null
          });
          var finalAssets = await provider.getAssetCollection(
            'p4-committed-asset-collection'
          );
          var finalRevision = await provider.getVaultRevision();

          return {
            validationRejected: validationRejected,
            indexAbort: indexAbort,
            recordAbort: recordAbort,
            metadataAbort: metadataAbort,
            indexDeleteAbort: indexDeleteAbort,
            assetAbort: assetAbort,
            candidateAbsence: candidateAbsence,
            baselinePreserved: baselineAfterAborts.record.value === 'before',
            baselineIndexPreserved: baselineIndex.records.length === 1,
            changedIndexAbsent: changedIndex.records.length === 0,
            assetRowsAbsent: rawAssets['p4-asset'] === null &&
              rawAssets['p4-asset-collection'] === null,
            sequenceUnchanged: afterAborts.sequence === before.sequence,
            fullyCommittedRecord: finalRecord.record &&
              finalRecord.record.value === 'fully-committed',
            fullyCommittedIndex: finalIndex.records.some(function (item) {
              return item.record.id === 'p4-committed';
            }),
            fullyCommittedAssets: finalAssets.collection &&
              finalAssets.assets.length === 1 &&
              finalAssets.assets[0].id === 'p4-committed-asset',
            finalSequenceAdvanced: finalRevision.sequence > afterAborts.sequence
          };
        } finally {
          if (provider) await provider.close();
          await new Promise(function (resolve, reject) {
            var request = window.indexedDB.deleteDatabase(databaseName);
            request.onsuccess = resolve;
            request.onerror = function () { reject(request.error); };
            request.onblocked = function () {
              reject(new Error('P4 test database deletion was blocked'));
            };
          });
        }
      });

      assert.equal(result.validationRejected, true);
      assert.equal(result.indexAbort, true);
      assert.equal(result.recordAbort, true);
      assert.equal(result.metadataAbort, true);
      assert.equal(result.indexDeleteAbort, true);
      assert.equal(result.assetAbort, true);
      assert.ok(result.candidateAbsence.every(Boolean));
      assert.equal(result.baselinePreserved, true);
      assert.equal(result.baselineIndexPreserved, true);
      assert.equal(result.changedIndexAbsent, true);
      assert.equal(result.assetRowsAbsent, true);
      assert.equal(result.sequenceUnchanged, true);
      assert.equal(result.fullyCommittedRecord, true);
      assert.equal(result.fullyCommittedIndex, true);
      assert.equal(result.fullyCommittedAssets, true);
      assert.equal(result.finalSequenceAdvanced, true);
    }
  );

};

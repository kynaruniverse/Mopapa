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
};

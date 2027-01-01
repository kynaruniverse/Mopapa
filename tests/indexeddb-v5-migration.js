'use strict';
var assert = require('node:assert/strict');
module.exports = async function registerIndexedDBV5MigrationTests(check) {
  await check(
    'IndexedDB v4 to v5 upgrade preserves all existing vault stores and data',
    async function (page) {
      var result = await page.evaluate(async function () {
        var databaseName =
          'gregoir-v5-preservation-test-' +
          Date.now() + '-' +
          Math.floor(Math.random() * 1000000);

        var database = null;
        var provider = null;

        function deleteDatabase() {
          return new Promise(function (resolve, reject) {
            var request = window.indexedDB.deleteDatabase(
              databaseName
            );

            request.onsuccess = resolve;

            request.onerror = function () {
              reject(
                request.error ||
                new Error('Test database deletion failed')
              );
            };

            request.onblocked = function () {
              reject(
                new Error('Test database deletion was blocked')
              );
            };
          });
        }

        try {
          await new Promise(function (resolve, reject) {
            var request = window.indexedDB.open(
              databaseName,
              4
            );

            request.onupgradeneeded = function () {
              var db = request.result;

              db.createObjectStore('records', {
                keyPath: ['collection', 'id']
              });

              var indexes = db.createObjectStore('indexEntries', {
                keyPath: [
                  'collection',
                  'index',
                  'valueKey',
                  'id'
                ]
              });

              indexes.createIndex(
                'byRecord',
                ['collection', 'id'],
                { unique: false }
              );

              db.createObjectStore('metadata', {
                keyPath: 'key'
              });
            };

            request.onerror = function () {
              reject(request.error);
            };

            request.onsuccess = function () {
              database = request.result;

              var tx = database.transaction(
                ['records', 'indexEntries', 'metadata'],
                'readwrite'
              );

              tx.objectStore('records').put({
                collection: 'sources',
                id: 'preserved-source',
                record: {
                  id: 'preserved-source',
                  title: 'Existing v4 source',
                  content: 'This record must survive the upgrade.'
                },
                revision: 'preserved-revision'
              });

              tx.objectStore('indexEntries').put({
                collection: 'sources',
                index: 'title',
                valueKey: '"Existing v4 source"',
                id: 'preserved-source',
                revision: 'preserved-revision'
              });

              tx.objectStore('metadata').put({
                key: 'preserved-metadata',
                value: {
                  marker: 'v4-metadata-must-survive'
                }
              });

              tx.oncomplete = resolve;

              tx.onerror = function () {
                reject(tx.error);
              };

              tx.onabort = function () {
                reject(
                  tx.error ||
                  new Error('Could not prepare v4 test data')
                );
              };
            };
          });

          database.close();
          database = null;

          var versionFourRejected = false;

          try {
            window.Gregoir.indexedDBDomainRepository.create(
              window,
              {
                databaseName: databaseName,
                version: 4,
                indexFields: function () {
                  return [];
                },
                validateRecord: function () { return { ok: true }; }
              }
            );
          } catch (error) {
            versionFourRejected =
              error instanceof TypeError &&
              /at least 5/.test(error.message);
          }

          if (!versionFourRejected) {
            throw new Error(
              'Production provider accepted database version 4'
            );
          }

          provider =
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

          await provider.open();

          var upgraded = await new Promise(function (resolve, reject) {
            var request = window.indexedDB.open(databaseName);

            request.onerror = function () {
              reject(request.error);
            };

            request.onsuccess = function () {
              var db = request.result;

              try {
                if (db.version !== 5) {
                  throw new Error(
                    'Expected database version 5'
                  );
                }

                if (!db.objectStoreNames.contains('assets')) {
                  throw new Error(
                    'Assets object store was not created'
                  );
                }

                var tx = db.transaction(
                  ['records', 'indexEntries', 'metadata'],
                  'readonly'
                );

                var output = {
                  version: db.version,
                  assetsStoreCreated:
                    db.objectStoreNames.contains('assets'),
                  record: null,
                  indexEntry: null,
                  metadata: null
                };

                tx.objectStore('records')
                  .get(['sources', 'preserved-source'])
                  .onsuccess = function (event) {
                    output.record = event.target.result || null;
                  };

                tx.objectStore('indexEntries')
                  .get([
                    'sources',
                    'title',
                    '"Existing v4 source"',
                    'preserved-source'
                  ])
                  .onsuccess = function (event) {
                    output.indexEntry =
                      event.target.result || null;
                  };

                tx.objectStore('metadata')
                  .get('preserved-metadata')
                  .onsuccess = function (event) {
                    output.metadata =
                      event.target.result || null;
                  };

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
                  reject(
                    tx.error ||
                    new Error('Preservation verification aborted')
                  );
                };
              } catch (error) {
                db.close();
                reject(error);
              }
            };
          });

          if (
            !upgraded.record ||
            upgraded.record.revision !== 'preserved-revision' ||
            upgraded.record.record.content !==
              'This record must survive the upgrade.'
          ) {
            throw new Error(
              'Existing v4 record was not preserved'
            );
          }

          if (
            !upgraded.indexEntry ||
            upgraded.indexEntry.revision !== 'preserved-revision'
          ) {
            throw new Error(
              'Existing v4 index entry was not preserved'
            );
          }

          if (
            !upgraded.metadata ||
            upgraded.metadata.value.marker !==
              'v4-metadata-must-survive'
          ) {
            throw new Error(
              'Existing v4 metadata was not preserved'
            );
          }

          return {
            version: upgraded.version,
            assetsStoreCreated: upgraded.assetsStoreCreated,
            recordPreserved: true,
            indexEntryPreserved: true,
            metadataPreserved: true,
            versionFourRejected: versionFourRejected
          };
        } finally {
          if (provider) {
            await provider.close();
          }

          if (database) {
            database.close();
          }

          await deleteDatabase();
        }
      });

      assert.strictEqual(result.version, 5);
      assert.strictEqual(result.assetsStoreCreated, true);
      assert.strictEqual(result.recordPreserved, true);
      assert.strictEqual(result.indexEntryPreserved, true);
      assert.strictEqual(result.metadataPreserved, true);
      assert.strictEqual(result.versionFourRejected, true);
    }
  );

  await check(
    'IndexedDB blocked v5 upgrade remains pending and succeeds when old connection closes',
    async function (page) {
      var result = await page.evaluate(async function () {
        var databaseName =
          'gregoir-v5-blocked-test-' +
          Date.now() + '-' +
          Math.floor(Math.random() * 1000000);

        var oldDatabase = null;
        var provider = null;

        function deleteDatabase() {
          return new Promise(function (resolve, reject) {
            var request = window.indexedDB.deleteDatabase(
              databaseName
            );

            request.onsuccess = resolve;

            request.onerror = function () {
              reject(request.error);
            };

            request.onblocked = function () {
              reject(
                new Error('Test database deletion was blocked')
              );
            };
          });
        }

        try {
          await new Promise(function (resolve, reject) {
            var request = window.indexedDB.open(
              databaseName,
              4
            );

            request.onupgradeneeded = function () {
              var db = request.result;

              db.createObjectStore('records', {
                keyPath: ['collection', 'id']
              });

              var indexes = db.createObjectStore('indexEntries', {
                keyPath: [
                  'collection',
                  'index',
                  'valueKey',
                  'id'
                ]
              });

              indexes.createIndex(
                'byRecord',
                ['collection', 'id'],
                { unique: false }
              );

              db.createObjectStore('metadata', {
                keyPath: 'key'
              });
            };

            request.onerror = function () {
              reject(request.error);
            };

            request.onsuccess = function () {
              oldDatabase = request.result;
              resolve();
            };
          });

          var blockedEventPromise = new Promise(function (resolve) {
            document.addEventListener(
              'gregoir:database-upgrade-blocked',
              function (event) {
                resolve(event.detail || {});
              },
              { once: true }
            );
          });

          provider =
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

          var openPromise = provider.open();

          var blockedDetail = await blockedEventPromise;

          if (
            blockedDetail.databaseName !== databaseName ||
            blockedDetail.version !== 5
          ) {
            throw new Error(
              'Blocked event contained incorrect database details'
            );
          }

          oldDatabase.close();
          oldDatabase = null;

          await openPromise;

          return {
            blockedEventReceived: true,
            correctDatabase: true,
            requestedVersion: blockedDetail.version,
            upgradeCompleted: true
          };
        } finally {
          if (oldDatabase) {
            oldDatabase.close();
          }

          if (provider) {
            await provider.close();
          }

          await deleteDatabase();
        }
      });

      assert.strictEqual(result.blockedEventReceived, true);
      assert.strictEqual(result.correctDatabase, true);
      assert.strictEqual(result.requestedVersion, 5);
      assert.strictEqual(result.upgradeCompleted, true);
    }
  );

  await check(
    'IndexedDB old connection closes on versionchange and reports reload requirement',
    async function (page) {
      var result = await page.evaluate(async function () {
        var databaseName =
          'gregoir-v5-versionchange-test-' +
          Date.now() + '-' +
          Math.floor(Math.random() * 1000000);

        var provider = null;
        var upgradedDatabase = null;

        function deleteDatabase() {
          return new Promise(function (resolve, reject) {
            var request = window.indexedDB.deleteDatabase(
              databaseName
            );

            request.onsuccess = resolve;

            request.onerror = function () {
              reject(request.error);
            };

            request.onblocked = function () {
              reject(
                new Error('Test database deletion was blocked')
              );
            };
          });
        }

        try {
          provider =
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

          await provider.open();

          var versionChangePromise = new Promise(function (resolve) {
            document.addEventListener(
              'gregoir:database-versionchange',
              function (event) {
                resolve(event.detail || {});
              },
              { once: true }
            );
          });

          var upgradePromise = new Promise(function (resolve, reject) {
            var request = window.indexedDB.open(
              databaseName,
              6
            );

            request.onerror = function () {
              reject(request.error);
            };

            request.onsuccess = function () {
              upgradedDatabase = request.result;
              resolve();
            };
          });

          var detail = await versionChangePromise;

          await upgradePromise;

          if (
            detail.databaseName !== databaseName ||
            detail.oldVersion !== 5 ||
            detail.newVersion !== 6 ||
            typeof detail.message !== 'string' ||
            detail.message.indexOf('Reload this tab') === -1
          ) {
            throw new Error(
              'Version-change event did not contain the expected reload information'
            );
          }

          return {
            eventReceived: true,
            oldVersion: detail.oldVersion,
            newVersion: detail.newVersion,
            reloadMessage: true
          };
        } finally {
          if (upgradedDatabase) {
            upgradedDatabase.close();
          }

          if (provider) {
            await provider.close();
          }

          await deleteDatabase();
        }
      });

      assert.strictEqual(result.eventReceived, true);
      assert.strictEqual(result.oldVersion, 5);
      assert.strictEqual(result.newVersion, 6);
      assert.strictEqual(result.reloadMessage, true);
    }
  );
  await check(
    'GREGOIR locks the old tab and displays the database reload message',
    async function (page) {
      var result = await page.evaluate(async function () {
        await new Promise(function (resolve, reject) {
          var attempts = 0;

          function wait() {
            var app = document.getElementById('app');
            var status = document.getElementById('startup-status');

            if (
              app &&
              status &&
              !status.hidden &&
              app.hasAttribute('inert')
            ) {
              // The initial startup state is also inert.
              // Wait until normal startup has completed.
              if (status.hidden === false) {
                attempts++;
              }
            }

            if (
              app &&
              !app.hasAttribute('inert') &&
              status &&
              status.hidden
            ) {
              resolve();
              return;
            }

            attempts++;

            if (attempts > 200) {
              reject(new Error('GREGOIR did not finish startup'));
              return;
            }

            setTimeout(wait, 25);
          }

          wait();
        });

        var message =
          'GREGOIR has upgraded its local vault in another tab. ' +
          'Reload this tab before continuing.';

        document.dispatchEvent(
          new CustomEvent('gregoir:database-versionchange', {
            detail: {
              message: message
            }
          })
        );

        var app = document.getElementById('app');
        var status = document.getElementById('startup-status');
        var statusMessage = document.getElementById(
          'startup-status-message'
        );
        var retry = document.getElementById('startup-retry');

        return {
          appLocked: app.hasAttribute('inert'),
          appBusy: app.getAttribute('aria-busy') === 'true',
          statusVisible: !status.hidden,
          message: statusMessage.textContent,
          retryVisible: !retry.hidden,
          retryLabel: retry.textContent
        };
      });

      assert.strictEqual(result.appLocked, true);
      assert.strictEqual(result.appBusy, true);
      assert.strictEqual(result.statusVisible, true);
      assert.ok(result.message.includes('Reload this tab'));
      assert.strictEqual(result.retryVisible, true);
      assert.strictEqual(result.retryLabel, 'Reload GREGOIR');
    }
  );  
};

'use strict';

var assert = require('node:assert/strict');

module.exports = async function registerVaultAssetServiceTests(check) {
  await check(
    '[UNWIRED APPLICATION PATH — NO CONFIRMED LIVE CALLER] Asset service hashes original files and persists them atomically',
    async function (page) {
      var result = await page.evaluate(async function () {
        var databaseName =
          'gregoir-asset-service-test-' +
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
              reject(new Error('Asset service test database deletion was blocked'));
            };
          });
        }

        function makeFile(bytes, name, type) {
          var file = new Blob([bytes], {
            type: type || 'application/octet-stream'
          });

          Object.defineProperty(file, 'name', {
            value: name
          });

          Object.defineProperty(file, 'lastModified', {
            value: 1
          });

          return file;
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

          var assetService =
            window.Gregoir.vaultAssetService.create(service, window);

          var emptyFile = makeFile(
            new Uint8Array(0),
            'empty.json',
            'application/json'
          );

          var secondFile = makeFile(
            '{"source":"unchanged"}',
            'source.json',
            'application/json'
          );

          var imported = await assetService.importFiles(
            [emptyFile, secondFile],
            'Original source files'
          );

          if (
            imported.fileCount !== 2 ||
            imported.totalSize !== secondFile.size ||
            imported.assets.length !== 2
          ) {
            throw new Error('Asset import summary is incorrect');
          }

          var emptyAsset = imported.assets.find(function (asset) {
            return asset.name === 'empty.json';
          });

          var expectedEmptyHash =
            'cf83e1357eefb8bdf1542850d66d8007' +
            'd620e4050b5715dc83f4a921d36ce9ce' +
            '47d0d13c5d85f2b0ff8318d2877eec2f' +
            '63b931bd47417a81a538327af927da3e';

          if (
            !emptyAsset ||
            emptyAsset.hash !== expectedEmptyHash
          ) {
            throw new Error('SHA-512 known-answer test failed');
          }

          var loaded = await service.getAssetCollection(
            imported.collectionId
          );

          if (
            !loaded.collection ||
            loaded.assets.length !== 2
          ) {
            throw new Error('Imported collection could not be recovered');
          }

          var recovered = loaded.assets.find(function (asset) {
            return asset.name === 'source.json';
          });

          if (
            !recovered ||
            await recovered.blob.text() !== '{"source":"unchanged"}'
          ) {
            throw new Error('Original file bytes changed during storage');
          }

          return {
            importedTwoFiles: true,
            knownSha512VectorPassed: true,
            collectionRecovered: true,
            originalBytesPreserved: true,
            hashesPersisted: loaded.assets.every(function (asset) {
              return asset.hashAlgorithm === 'SHA-512' &&
                /^[0-9a-f]{128}$/.test(asset.hash);
            })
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

      assert.strictEqual(result.importedTwoFiles, true);
      assert.strictEqual(result.knownSha512VectorPassed, true);
      assert.strictEqual(result.collectionRecovered, true);
      assert.strictEqual(result.originalBytesPreserved, true);
      assert.strictEqual(result.hashesPersisted, true);
    }
  );

  await check(
    '[UNWIRED APPLICATION PATH — NO CONFIRMED LIVE CALLER] Asset service completes every hash before its single persistence call',
    async function (page) {
      var result = await page.evaluate(async function () {
        var completedHashes = 0;
        var saveCalls = 0;
        var savedCollection = null;
        var savedAssets = null;

        var host = {
          Blob: window.Blob,
          Uint8Array: window.Uint8Array,
          crypto: {
            getRandomValues: function (bytes) {
              return window.crypto.getRandomValues(bytes);
            },
            subtle: {
              digest: function (algorithm, buffer) {
                return window.crypto.subtle.digest(
                  algorithm,
                  buffer
                ).then(function (digest) {
                  completedHashes++;
                  return digest;
                });
              }
            }
          }
        };

        var fakeService = {
          saveAssetCollection: function (collection, assets) {
            saveCalls++;
            savedCollection = collection;
            savedAssets = assets;

            if (completedHashes !== 2) {
              throw new Error('Persistence started before every hash completed');
            }

            return Promise.resolve({
              ok: true,
              assetCount: assets.length
            });
          }
        };

        function makeFile(content, name) {
          var file = new Blob([content], {
            type: 'text/plain'
          });

          Object.defineProperty(file, 'name', {
            value: name
          });

          Object.defineProperty(file, 'lastModified', {
            value: 1
          });

          return file;
        }

        var assetService =
          window.Gregoir.vaultAssetService.create(fakeService, host);

        var result = await assetService.importFiles(
          [
            makeFile('one', 'one.txt'),
            makeFile('two', 'two.txt')
          ],
          'Hash ordering test'
        );

        return {
          completedHashes: completedHashes,
          saveCalls: saveCalls,
          savedCollection: !!savedCollection,
          savedAssets: !!savedAssets && savedAssets.length === 2,
          resultCount: result.fileCount
        };
      });

      assert.strictEqual(result.completedHashes, 2);
      assert.strictEqual(result.saveCalls, 1);
      assert.strictEqual(result.savedCollection, true);
      assert.strictEqual(result.savedAssets, true);
      assert.strictEqual(result.resultCount, 2);
    }
  );

  await check(
    '[UNWIRED APPLICATION PATH — NO CONFIRMED LIVE CALLER] Asset service rejects size limits and hash failures before persistence',
    async function (page) {
      var result = await page.evaluate(async function () {
        var saveCalls = 0;

        var fakeService = {
          saveAssetCollection: function () {
            saveCalls++;
            return Promise.resolve({ ok: true });
          }
        };

        function makeFile(size, name) {
          var file = new Blob(
            [new Uint8Array(size)],
            { type: 'application/octet-stream' }
          );

          Object.defineProperty(file, 'name', {
            value: name
          });

          Object.defineProperty(file, 'lastModified', {
            value: 1
          });

          return file;
        }

        var assetService =
          window.Gregoir.vaultAssetService.create(
            fakeService,
            window
          );

        var limits = assetService.limits();
        var oversizedFileRejected = false;
        var oversizedCollectionRejected = false;
        var excessiveFileCountRejected = false;

        try {
          await assetService.importFiles(
            [makeFile(limits.maxAssetBytes + 1, 'large.bin')],
            'Too large'
          );
        } catch (error) {
          oversizedFileRejected = true;
        }

        try {
          await assetService.importFiles(
            [
              makeFile(16 * 1024 * 1024, 'one.bin'),
              makeFile(16 * 1024 * 1024, 'two.bin'),
              makeFile(1, 'three.bin')
            ],
            'Collection too large'
          );
        } catch (error) {
          oversizedCollectionRejected = true;
        }

        try {
          var many = [];

          for (var i = 0; i < 101; i++) {
            many.push(makeFile(0, 'file-' + i + '.bin'));
          }

          await assetService.importFiles(many, 'Too many files');
        } catch (error) {
          excessiveFileCountRejected = true;
        }

        var failingHost = {
          Blob: window.Blob,
          Uint8Array: window.Uint8Array,
          crypto: {
            getRandomValues: function (bytes) {
              return window.crypto.getRandomValues(bytes);
            },
            subtle: {
              digest: function () {
                return Promise.reject(
                  new Error('Simulated digest failure')
                );
              }
            }
          }
        };

        var failingService =
          window.Gregoir.vaultAssetService.create(
            fakeService,
            failingHost
          );

        var hashFailureRejected = false;

        try {
          await failingService.importFiles(
            [makeFile(1, 'hash-failure.bin')],
            'Hash failure'
          );
        } catch (error) {
          hashFailureRejected = true;
        }

        return {
          oversizedFileRejected: oversizedFileRejected,
          oversizedCollectionRejected: oversizedCollectionRejected,
          excessiveFileCountRejected: excessiveFileCountRejected,
          hashFailureRejected: hashFailureRejected,
          saveCalls: saveCalls
        };
      });

      assert.strictEqual(result.oversizedFileRejected, true);
      assert.strictEqual(result.oversizedCollectionRejected, true);
      assert.strictEqual(result.excessiveFileCountRejected, true);
      assert.strictEqual(result.hashFailureRejected, true);
      assert.strictEqual(result.saveCalls, 0);
    }
  );
};

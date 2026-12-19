
'use strict';

const assertVaultRuntime = require('assert');

module.exports = function registerVaultRuntimeTests(test, boot) {
  test(
    'vault runtime rejects an unavailable IndexedDB host',
    function () {
      const win = boot({}, {});

      assertVaultRuntime.throws(
        function () {
          win.Gregoir.vaultRuntime.create({
            Gregoir: win.Gregoir
          });
        },
        /compatible IndexedDB host/
      );
    }
  );

  test(
    'vault runtime composes the domain repository and lifecycle without opening storage',
    async function () {
      const win = boot({}, {});
      let openCalls = 0;

      const host = {
        Gregoir: win.Gregoir,
        crypto: win.crypto,
        indexedDB: {
          open: function () {
            openCalls++;
            throw new Error(
              'Storage must not open during runtime construction'
            );
          }
        },
        IDBKeyRange: function () {}
      };

      const runtime =
        win.Gregoir.vaultRuntime.create(
          host,
          {
            databaseName: 'gregoir-runtime-unit-test'
          }
        );

      assertVaultRuntime.strictEqual(
        typeof runtime.initialise,
        'function'
      );

      assertVaultRuntime.strictEqual(
        typeof runtime.close,
        'function'
      );

      assertVaultRuntime.strictEqual(
        typeof runtime.service.get,
        'function'
      );

      assertVaultRuntime.strictEqual(
        typeof runtime.service.query,
        'function'
      );

      assertVaultRuntime.strictEqual(
        typeof runtime.service.commitBatch,
        'function'
      );

      assertVaultRuntime.strictEqual(openCalls, 0);

      await runtime.close();

      assertVaultRuntime.strictEqual(openCalls, 0);
    }
  );

  test(
    'vault runtime rejects unknown configuration options',
    function () {
      const win = boot({}, {});

      assertVaultRuntime.throws(
        function () {
          win.Gregoir.vaultRuntime.create(
            {
              Gregoir: win.Gregoir
            },
            {
              databaseName: 'gregoir-runtime-test',
              legacyFallback: true
            }
          );
        },
        /Unknown vault runtime option/
      );
    }
  );
};

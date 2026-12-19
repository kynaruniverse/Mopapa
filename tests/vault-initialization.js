
'use strict';

const assertVaultInitialization = require('assert');

module.exports = function registerVaultInitializationTests(test, boot) {
  function deferred() {
    let resolve;
    let reject;

    const promise = new Promise(function (res, rej) {
      resolve = res;
      reject = rej;
    });

    return {
      promise: promise,
      resolve: resolve,
      reject: reject
    };
  }

  function createHarness(win, overrides) {
    overrides = overrides || {};

    const calls = {
      open: 0,
      close: 0,
      get: 0,
      commitBatch: 0
    };

    const repository = {
      open: function () {
        calls.open++;

        if (overrides.open) {
          return overrides.open(calls.open);
        }

        return Promise.resolve({ ok: true });
      },

      close: function () {
        calls.close++;

        if (overrides.close) {
          return overrides.close(calls.close);
        }

        return Promise.resolve();
      },

      get: function (collection, id) {
        calls.get++;

        if (overrides.get) {
          return overrides.get(collection, id, calls.get);
        }

        return Promise.resolve({
          record: null,
          revision: null
        });
      },

      commitBatch: function (batch) {
        calls.commitBatch++;

        if (overrides.commitBatch) {
          return overrides.commitBatch(batch, calls.commitBatch);
        }

        return Promise.resolve({
          ok: true,
          commitRevision: 'commit-1',
          results: [{
            collection: 'system',
            id: 'dataset-manifest',
            revision: 'revision-1'
          }]
        });
      }
    };

    return {
      repository: repository,
      calls: calls,
      initialization: win.Gregoir.vaultInitialization.create(
        repository,
        win
      )
    };
  }

  test(
    'vault initialisation coalesces concurrent initialisation requests',
    async function () {
      const win = boot({}, {});
      const pendingOpen = deferred();

      const setup = createHarness(win, {
        open: function () {
          return pendingOpen.promise;
        }
      });

      const first = setup.initialization.initialise();
      const second = setup.initialization.initialise();

      assertVaultInitialization.strictEqual(first, second);

      await Promise.resolve();

      assertVaultInitialization.strictEqual(setup.calls.open, 1);

      pendingOpen.resolve({ ok: true });

      const results = await Promise.all([first, second]);

      assertVaultInitialization.strictEqual(
        results[0].ok,
        true
      );

      assertVaultInitialization.strictEqual(
        results[1],
        results[0]
      );

      assertVaultInitialization.strictEqual(
        setup.calls.commitBatch,
        1
      );

      await setup.initialization.close();

      assertVaultInitialization.strictEqual(
        setup.calls.close,
        1
      );
    }
  );

  test(
    'vault close waits for initialisation and closes the ready repository',
    async function () {
      const win = boot({}, {});
      const pendingOpen = deferred();

      const setup = createHarness(win, {
        open: function () {
          return pendingOpen.promise;
        }
      });

      const opening = setup.initialization.initialise();

      await Promise.resolve();

      const closing = setup.initialization.close();

      pendingOpen.resolve({ ok: true });

      const result = await opening;

      await closing;

      assertVaultInitialization.strictEqual(result.ok, true);
      assertVaultInitialization.strictEqual(setup.calls.open, 1);
      assertVaultInitialization.strictEqual(setup.calls.close, 1);

      const reopened = await setup.initialization.initialise();

      assertVaultInitialization.strictEqual(reopened.ok, true);
      assertVaultInitialization.strictEqual(setup.calls.open, 2);

      await setup.initialization.close();

      assertVaultInitialization.strictEqual(setup.calls.close, 2);
    }
  );

  test(
    'vault initialisation closes after a bootstrap failure and can retry',
    async function () {
      const win = boot({}, {});

      const setup = createHarness(win, {
        get: function (collection, id, call) {
          if (call === 1) {
            return Promise.reject(
              new Error('Simulated manifest read failure')
            );
          }

          return Promise.resolve({
            record: null,
            revision: null
          });
        }
      });

      await assertVaultInitialization.rejects(
        setup.initialization.initialise(),
        /Simulated manifest read failure/
      );

      assertVaultInitialization.strictEqual(
        setup.calls.open,
        1
      );

      assertVaultInitialization.strictEqual(
        setup.calls.close,
        1
      );

      const retry = await setup.initialization.initialise();

      assertVaultInitialization.strictEqual(retry.ok, true);
      assertVaultInitialization.strictEqual(
        setup.calls.open,
        2
      );

      await setup.initialization.close();
    }
  );

  test(
    'vault initialisation retries after the repository refuses to open',
    async function () {
      const win = boot({}, {});

      const setup = createHarness(win, {
        open: function (call) {
          return Promise.resolve(
            call === 1
              ? { ok: false }
              : { ok: true }
          );
        }
      });

      const failed = await setup.initialization.initialise();

      assertVaultInitialization.strictEqual(failed.ok, false);
      assertVaultInitialization.strictEqual(
        failed.reason,
        'repository-open-failed'
      );

      assertVaultInitialization.strictEqual(
        setup.calls.get,
        0
      );

      const retry = await setup.initialization.initialise();

      assertVaultInitialization.strictEqual(retry.ok, true);
      assertVaultInitialization.strictEqual(
        setup.calls.open,
        2
      );

      await setup.initialization.close();
    }
  );

  test(
    'vault close can be retried after a repository close failure',
    async function () {
      const win = boot({}, {});

      const setup = createHarness(win, {
        close: function (call) {
          if (call === 1) {
            return Promise.reject(
              new Error('Simulated repository close failure')
            );
          }

          return Promise.resolve();
        }
      });

      const ready = await setup.initialization.initialise();

      assertVaultInitialization.strictEqual(ready.ok, true);

      await assertVaultInitialization.rejects(
        setup.initialization.close(),
        /Simulated repository close failure/
      );

      assertVaultInitialization.strictEqual(
        setup.calls.close,
        1
      );

      await setup.initialization.close();

      assertVaultInitialization.strictEqual(
        setup.calls.close,
        2
      );

      const reopened = await setup.initialization.initialise();

      assertVaultInitialization.strictEqual(reopened.ok, true);
      assertVaultInitialization.strictEqual(
        setup.calls.open,
        2
      );

      await setup.initialization.close();
    }
  );
};

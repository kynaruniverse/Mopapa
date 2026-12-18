
'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.legacyVaultRepositoryProvider = (function () {
  function create(store) {
    if (
      !store ||
      typeof store.readPersistedSnapshot !== 'function'
    ) {
      throw new TypeError(
        'A compatible legacy vault store is required'
      );
    }

    var provider = {
      id: 'legacy-localstorage-readonly',

      capabilities: {
        atomicCommit: false,
        consistentSnapshots: false,
        revisionPreconditions: false,
        durableCommits: false,
        crossContextCoordination: false
      },

      open: function () {
        return Promise.resolve({
          ok: true
        });
      },

      readSnapshot: function () {
        return Promise.resolve().then(function () {
          var result = store.readPersistedSnapshot();

          if (!result || result.ok !== true) {
            throw new Error(
              'Legacy vault snapshot unavailable: ' +
              (
                result && result.reason
                  ? result.reason
                  : 'unknown'
              )
            );
          }

          return result;
        });
      },

      commit: function () {
        return Promise.resolve({
          ok: false,
          reason: 'read-only'
        });
      },

      close: function () {
        return Promise.resolve();
      }
    };

    return Gregoir.vaultRepositoryContract.create(provider);
  }

  return {
    create: create
  };
})();

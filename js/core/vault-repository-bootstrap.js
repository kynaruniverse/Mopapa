
'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.vaultRepositoryBootstrap = (function () {
  function verifyLegacySnapshot(store) {
    var repository;

    try {
      repository =
        Gregoir.legacyVaultRepositoryProvider.create(store);
    } catch (error) {
      return Promise.resolve({
        ok: false,
        reason: 'provider-unavailable'
      });
    }

    return repository.open()
      .then(function () {
        return repository.readSnapshot();
      })
      .then(function (snapshot) {
        var capabilities = repository.capabilities();
        var value = snapshot.value;

        var result = {
          ok: true,
          providerId: repository.id(),
          revision: snapshot.revision,
          capabilities: capabilities,
          schemaVersion:
            typeof value.schemaVersion === 'number'
              ? value.schemaVersion
              : null,
          entryCount: Array.isArray(value.entries)
            ? value.entries.length
            : null,
          conversationCount: Array.isArray(value.conversations)
            ? value.conversations.length
            : null,
          messageCount: Array.isArray(value.messages)
            ? value.messages.length
            : null
        };

        return repository.close().then(function () {
          return result;
        });
      })
      .catch(function () {
        return repository.close()
          .catch(function () {
            return null;
          })
          .then(function () {
            return {
              ok: false,
              reason: 'snapshot-unavailable'
            };
          });
      });
  }

  return {
    verifyLegacySnapshot: verifyLegacySnapshot
  };
})();


'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.archiveService = (function () {
  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function hasUnsafeState(data) {
    return !!(
      data.storageUnavailable ||
      data.corrupt ||
      data.recoveryBlocked ||
      data.corruptCopySaved ||
      data.recoveryCopySaved ||
      data.rejectedEntries ||
      data.rejectedCustomRooms ||
      data.rejectedAsk ||
      data.rejectedLearned
    );
  }

  function create(options) {
    options = options || {};

    var boundary = options.persistenceBoundary;

    if (
      !boundary ||
      typeof boundary.getActiveProvider !== 'function' ||
      typeof boundary.getLegacyStore !== 'function' ||
      boundary.getActiveProvider() !== 'legacy-localstorage'
    ) {
      throw new TypeError(
        'The active legacy archive persistence boundary is required'
      );
    }

    var store = boundary.getLegacyStore();

    var requiredMethods = [
      'data',
      'writeMode',
      'getArchiveSnapshot',
      'schemaV3MigrationPreflight',
      'ensureDatasetId',
      'migrateSchemaV3',
      'createConversation',
      'updateConversation',
      'addMessage',
      'inspectConversationImport',
      'importConversations'
    ];

    requiredMethods.forEach(function (name) {
      if (typeof store[name] !== 'function') {
        throw new TypeError(
          'The legacy archive store is missing ' + name
        );
      }
    });

    function writable() {
      var data = store.data();

      return (
        store.writeMode() !== 'readonly' &&
        !hasUnsafeState(data)
      );
    }

    function read() {
      return Promise.resolve().then(function () {
        var source = store.data();
        var copied;

        try {
          copied = clone(source);
        } catch (error) {
          return {
            ok: false,
            reason: 'snapshot-serialization'
          };
        }

        var conversations = copied.conversations || [];
        var messages = copied.messages || [];
        var snapshotVerified = false;

        if (
          copied.schemaVersion === 3 &&
          copied.datasetId
        ) {
          var verified = store.getArchiveSnapshot();

          if (!verified || verified.ok !== true) {
            return {
              ok: false,
              reason: verified && verified.reason
                ? verified.reason
                : 'archive-snapshot-unavailable'
            };
          }

          conversations = verified.conversations;
          messages = verified.messages;
          snapshotVerified = true;
        }

        try {
          conversations = clone(conversations);
          messages = clone(messages);
        } catch (error) {
          return {
            ok: false,
            reason: 'snapshot-serialization'
          };
        }

        return {
          ok: true,
          state: {
            schemaVersion: copied.schemaVersion,
            datasetId: copied.datasetId || null,
            conversations: conversations,
            messages: messages,
            writeMode: store.writeMode(),
            writable: writable(),
            unsafe: hasUnsafeState(copied),
            snapshotVerified: snapshotVerified,
            migrationPreflight:
              store.schemaV3MigrationPreflight()
          }
        };
      });
    }

    function invoke(method, args, requiresWrite) {
      return Promise.resolve().then(function () {
        if (requiresWrite && !writable()) {
          return {
            ok: false,
            reason: store.writeMode() === 'readonly'
              ? 'readonly'
              : 'recovery'
          };
        }

        return store[method].apply(store, args || []);
      });
    }

    return {
      provider: function () {
        return 'legacy-localstorage';
      },

      read: read,

      ensureDatasetIdentity: function () {
        return invoke('ensureDatasetId', [], true);
      },

      enable: function () {
        return invoke('migrateSchemaV3', [], true);
      },

      createConversation: function (record) {
        return invoke('createConversation', [record], true);
      },

      updateConversation: function (record) {
        return invoke('updateConversation', [record], true);
      },

      addMessage: function (record) {
        return invoke('addMessage', [record], true);
      },

      inspectConversationImport: function (batch) {
        return invoke('inspectConversationImport', [batch], true);
      },

      importConversations: function (batch) {
        return invoke('importConversations', [batch], true);
      }
    };
  }

  return {
    create: create
  };
})();

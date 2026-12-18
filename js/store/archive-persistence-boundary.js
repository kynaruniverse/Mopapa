
'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.archivePersistenceBoundary = (function () {
  var LEGACY_METHODS = [
    'data',
    'save',
    'exportJSON',
    'importJSON',
    'createConversation',
    'addMessage',
    'updateConversation',
    'importConversations'
  ];

  var REPOSITORY_METHODS = [
    'loadAll',
    'loadRuntimeState',
    'commitRuntimeState',
    'loadConversation',
    'replaceConversation',
    'deleteConversation'
  ];

  function hasMethods(value, methods) {
    if (!value || typeof value !== 'object') {
      return false;
    }

    for (var i = 0; i < methods.length; i++) {
      if (typeof value[methods[i]] !== 'function') {
        return false;
      }
    }

    return true;
  }

  function create(options) {
    options = options || {};

    var legacyStore = options.legacyStore;
    var indexedDBRepository =
      options.indexedDBRepository || null;

    if (!hasMethods(legacyStore, LEGACY_METHODS)) {
      throw new TypeError(
        'A compatible legacy store is required'
      );
    }

    if (
      indexedDBRepository !== null &&
      !hasMethods(indexedDBRepository, REPOSITORY_METHODS)
    ) {
      throw new TypeError(
        'The IndexedDB repository is incompatible'
      );
    }

    function activationPreflight() {
      return {
        ok: false,
        reason: 'production-integration-incomplete',
        blockers: [
          'The production archive UI still uses the legacy store.',
          'Backup and restore do not yet cover both persistence locations.',
          'Production migration, runtime activation and recovery are not integrated.',
          'Legacy archive writes have not been disabled behind a verified replacement.'
        ]
      };
    }

    return {
      getActiveProvider: function () {
        return 'legacy-localstorage';
      },

      getLegacyStore: function () {
        return legacyStore;
      },

      getIndexedDBRepository: function () {
        return indexedDBRepository;
      },

      activationPreflight: activationPreflight,

      status: function () {
        return {
          activeProvider: 'legacy-localstorage',
          indexedDBCandidateAvailable:
            indexedDBRepository !== null,
          indexedDBActive: false
        };
      }
    };
  }

  return {
    create: create
  };
})();

'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.vaultRepositoryContract = (function () {
  var CAPABILITIES = [
    'atomicCommit',
    'consistentSnapshots',
    'revisionPreconditions',
    'durableCommits',
    'crossContextCoordination'
  ];

  function isRecord(value) {
    return !!value &&
      typeof value === 'object' &&
      !Array.isArray(value);
  }

  function cloneJSON(value) {
    var serialized;

    try {
      serialized = JSON.stringify(value);

      if (typeof serialized !== 'string') {
        throw new Error('Value is not JSON serializable');
      }

      return JSON.parse(serialized);
    } catch (error) {
      throw new TypeError(
        'Vault repository values must be JSON serializable'
      );
    }
  }

  function validRevision(value, allowNull) {
    return (
      allowNull &&
      value === null
    ) || (
      typeof value === 'string' &&
      value.length > 0 &&
      value.trim().length > 0
    );
  }

  function normaliseCapabilities(value) {
    if (!isRecord(value)) {
      throw new TypeError(
        'Vault repository capabilities are required'
      );
    }

    var keys = Object.keys(value);

    if (keys.length !== CAPABILITIES.length) {
      throw new TypeError(
        'Vault repository capabilities are incomplete'
      );
    }

    var result = {};

    CAPABILITIES.forEach(function (name) {
      if (typeof value[name] !== 'boolean') {
        throw new TypeError(
          'Vault repository capability ' +
          name +
          ' must be boolean'
        );
      }

      result[name] = value[name];
    });

    keys.forEach(function (name) {
      if (CAPABILITIES.indexOf(name) === -1) {
        throw new TypeError(
          'Unknown vault repository capability: ' + name
        );
      }
    });

    if (
      result.revisionPreconditions &&
      !result.atomicCommit
    ) {
      throw new TypeError(
        'Revision preconditions require atomic commits'
      );
    }

    if (
      result.consistentSnapshots &&
      !result.revisionPreconditions
    ) {
      throw new TypeError(
        'Consistent revisioned snapshots require revision preconditions'
      );
    }

    return result;
  }

  function create(provider) {
    if (
      !isRecord(provider) ||
      typeof provider.id !== 'string' ||
      !provider.id.trim() ||
      typeof provider.open !== 'function' ||
      typeof provider.readSnapshot !== 'function' ||
      typeof provider.commit !== 'function' ||
      typeof provider.close !== 'function'
    ) {
      throw new TypeError(
        'A complete vault repository provider is required'
      );
    }

    var capabilities = normaliseCapabilities(
      provider.capabilities
    );

    var opened = false;
    var opening = null;

    function descriptor() {
      return {
        ok: true,
        providerId: provider.id,
        capabilities: cloneJSON(capabilities)
      };
    }

    function requireOpen() {
      if (!opened) {
        return Promise.reject(
          new Error('Vault repository is not open')
        );
      }
    }

    function open() {
      if (opened) {
        return Promise.resolve(descriptor());
      }

      if (opening) {
        return opening;
      }

      var pending = Promise.resolve().then(function () {
        return provider.open();
      }).then(function (result) {
        if (!result || result.ok !== true) {
          throw new Error(
            'Vault repository provider failed to open'
          );
        }

        opened = true;

        return descriptor();
      });

      opening = pending.then(
        function (result) {
          opening = null;
          return result;
        },
        function (error) {
          opening = null;
          throw error;
        }
      );

      return opening;
    }

    function readSnapshot() {
      var unavailable = requireOpen();

      if (unavailable) {
        return unavailable;
      }

      return Promise.resolve().then(function () {
        return provider.readSnapshot();
      }).then(function (snapshot) {
        if (
          !isRecord(snapshot) ||
          snapshot.ok !== true ||
          !validRevision(snapshot.revision, false) ||
          !isRecord(snapshot.value)
        ) {
          throw new TypeError(
            'Vault repository returned an invalid snapshot'
          );
        }

        return {
          revision: snapshot.revision,
          value: cloneJSON(snapshot.value)
        };
      });
    }

    function commit(expectedRevision, value) {
      var unavailable = requireOpen();

      if (unavailable) {
        return unavailable;
      }

      if (!validRevision(expectedRevision, true)) {
        return Promise.reject(
          new TypeError('Invalid expected vault revision')
        );
      }

      if (!isRecord(value)) {
        return Promise.reject(
          new TypeError('A vault state object is required')
        );
      }

      var detachedValue;

      try {
        detachedValue = cloneJSON(value);
      } catch (error) {
        return Promise.reject(error);
      }

      return Promise.resolve().then(function () {
        return provider.commit(
          expectedRevision,
          detachedValue
        );
      }).then(function (result) {
        if (!isRecord(result)) {
          throw new TypeError(
            'Vault repository returned an invalid commit result'
          );
        }

        if (result.ok === true) {
          if (!validRevision(result.revision, false)) {
            throw new TypeError(
              'Vault repository returned an invalid committed revision'
            );
          }

          return {
            ok: true,
            revision: result.revision
          };
        }

        if (
          result.ok === false &&
          typeof result.reason === 'string' &&
          result.reason.trim()
        ) {
          return {
            ok: false,
            reason: result.reason
          };
        }

        throw new TypeError(
          'Vault repository returned an invalid commit result'
        );
      });
    }

    function close() {
      if (!opened) {
        return Promise.resolve();
      }

      return Promise.resolve().then(function () {
        return provider.close();
      }).then(function () {
        opened = false;
      });
    }

    return {
      id: function () {
        return provider.id;
      },

      capabilities: function () {
        return cloneJSON(capabilities);
      },

      open: open,
      readSnapshot: readSnapshot,
      commit: commit,
      close: close
    };
  }

  return {
    create: create
  };
})();

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.asyncStoreStorage = (function () {
  function validBackend(backend) {
    return !!backend &&
      (
        typeof backend === 'object' ||
        typeof backend === 'function'
      ) &&
      typeof backend.getItem === 'function' &&
      typeof backend.setItem === 'function' &&
      typeof backend.removeItem === 'function' &&
      typeof backend.keys === 'function';
  }

  function create(backend) {
    if (!validBackend(backend)) {
      throw new TypeError(
        'A compatible asynchronous storage backend is required'
      );
    }

    function call(method, args) {
      return Promise.resolve().then(function () {
        return backend[method].apply(backend, args);
      });
    }

    return {
      getItem: function (key) {
        return call('getItem', [key]);
      },

      setItem: function (key, value) {
        return call('setItem', [key, value]);
      },

      removeItem: function (key) {
        return call('removeItem', [key]);
      },

      keys: function () {
        return call('keys', []).then(function (keys) {
          if (
            !Array.isArray(keys) ||
            !keys.every(function (key) {
              return typeof key === 'string';
            })
          ) {
            throw new TypeError(
              'Storage keys must be an array of strings'
            );
          }

          return keys.slice();
        });
      }
    };
  }

  function createLegacy(syncStorage) {
    if (
      !syncStorage ||
      typeof syncStorage.getItem !== 'function' ||
      typeof syncStorage.setItem !== 'function' ||
      typeof syncStorage.removeItem !== 'function' ||
      typeof syncStorage.key !== 'function' ||
      typeof syncStorage.length !== 'function'
    ) {
      throw new TypeError(
        'A compatible synchronous storage adapter is required'
      );
    }

    return create({
      getItem: function (key) {
        return syncStorage.getItem(key);
      },

      setItem: function (key, value) {
        return syncStorage.setItem(key, value);
      },

      removeItem: function (key) {
        return syncStorage.removeItem(key);
      },

      keys: function () {
        var result = [];
        var count = syncStorage.length();

        for (var i = 0; i < count; i++) {
          var key = syncStorage.key(i);

          if (key !== null) {
            result.push(key);
          }
        }

        return result;
      }
    });
  }

  return {
    create: create,
    createLegacy: createLegacy
  };
})();


var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.storeStorage = (function () {
  function create(host) {
    if (
      !host ||
      (
        typeof host !== 'object' &&
        typeof host !== 'function'
      )
    ) {
      throw new TypeError('A storage host is required');
    }

    function nativeStorage() {
      return host.localStorage;
    }

    return {
      getItem: function (key) {
        return nativeStorage().getItem(key);
      },

      setItem: function (key, value) {
        return nativeStorage().setItem(key, value);
      },

      removeItem: function (key) {
        return nativeStorage().removeItem(key);
      },

      key: function (index) {
        return nativeStorage().key(index);
      },

      length: function () {
        return nativeStorage().length;
      }
    };
  }

  return {
    create: create
  };
})();

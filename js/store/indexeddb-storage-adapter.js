
var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.indexedDBStorage = (function () {
  function validName(value) {
    return typeof value === 'string' && value.length > 0;
  }

  function create(host, options) {
    options = options || {};

    if (
      !host ||
      (typeof host !== 'object' && typeof host !== 'function') ||
      !host.indexedDB ||
      typeof host.indexedDB.open !== 'function'
    ) {
      throw new TypeError('A compatible IndexedDB host is required');
    }

    var databaseName = options.databaseName === undefined
      ? 'gregoir-async-storage'
      : options.databaseName;

    var storeName = options.storeName === undefined
      ? 'records'
      : options.storeName;
    var version = options.version === undefined ? 1 : options.version;

    if (!validName(databaseName)) {
      throw new TypeError('A non-empty database name is required');
    }

    if (!validName(storeName)) {
      throw new TypeError('A non-empty object store name is required');
    }

    if (
      typeof version !== 'number' ||
      !isFinite(version) ||
      Math.floor(version) !== version ||
      version < 1
    ) {
      throw new TypeError('Database version must be a positive integer');
    }

    var databasePromise = null;

    function openDatabase() {
      if (databasePromise) {
        return databasePromise;
      }

      databasePromise = new Promise(function (resolve, reject) {
        var request;

        try {
          request = host.indexedDB.open(databaseName, version);
        } catch (error) {
          reject(error);
          return;
        }

        var settled = false;

        request.onupgradeneeded = function () {
          var database = request.result;

          if (!database.objectStoreNames.contains(storeName)) {
            database.createObjectStore(storeName);
          }
        };

        request.onblocked = function () {
          if (!settled) {
            settled = true;
            reject(new Error('IndexedDB database opening was blocked'));
          }
        };

        request.onerror = function () {
          if (!settled) {
            settled = true;
            reject(
              request.error ||
              new Error('IndexedDB database could not be opened')
            );
          }
        };

        request.onsuccess = function () {
          var database = request.result;

          if (settled) {
            database.close();
            return;
          }

          settled = true;

          database.onversionchange = function () {
            database.close();
            databasePromise = null;
          };

          resolve(database);
        };
      });

      databasePromise = databasePromise.catch(function (error) {
        databasePromise = null;
        throw error;
      });

      return databasePromise;
    }

    function runTransaction(mode, perform) {
      return openDatabase().then(function (database) {
        return new Promise(function (resolve, reject) {
          var transaction;
          var result;
          var requestError = null;
          var finished = false;

          function fail(error) {
            if (finished) {
              return;
            }

            requestError = error ||
              new Error('IndexedDB transaction failed');

            try {
              transaction.abort();
            } catch (abortError) {
              if (!finished) {
                finished = true;
                reject(requestError);
              }
            }
          }

          try {
            transaction = database.transaction([storeName], mode);

            transaction.oncomplete = function () {
              if (!finished) {
                finished = true;
                resolve(result);
              }
            };

            transaction.onabort = function () {
              if (!finished) {
                finished = true;
                reject(
                  requestError ||
                  transaction.error ||
                  new Error('IndexedDB transaction was aborted')
                );
              }
            };

            transaction.onerror = function () {
              if (!requestError) {
                requestError = transaction.error ||
                  new Error('IndexedDB transaction failed');
              }
            };

            perform(
              transaction.objectStore(storeName),
              function (value) {
                result = value;
              },
              fail
            );
          } catch (error) {
            fail(error);
          }
        });
      });
    }

    function validateKey(key) {
      if (typeof key !== 'string') {
        throw new TypeError('Storage keys must be strings');
      }
    }

    function getItem(key) {
      return Promise.resolve().then(function () {
        validateKey(key);

        return runTransaction('readonly', function (store, setResult, fail) {
          var request = store.get(key);

          request.onsuccess = function () {
            setResult(
              request.result === undefined ? null : request.result
            );
          };

          request.onerror = function () {
            fail(request.error);
          };
        });
      });
    }

    function setItem(key, value) {
      return Promise.resolve().then(function () {
        validateKey(key);

        return runTransaction('readwrite', function (store, setResult, fail) {
          var request = store.put(value, key);

          request.onsuccess = function () {
            setResult(request.result);
          };

          request.onerror = function () {
            fail(request.error);
          };
        });
      });
    }

    function removeItem(key) {
      return Promise.resolve().then(function () {
        validateKey(key);

        return runTransaction('readwrite', function (store, setResult, fail) {
          var request = store.delete(key);

          request.onsuccess = function () {
            setResult(undefined);
          };

          request.onerror = function () {
            fail(request.error);
          };
        });
      });
    }

    function keys() {
      return runTransaction('readonly', function (store, setResult, fail) {
        var result = [];
        var request = store.openCursor();

        request.onsuccess = function () {
          var cursor = request.result;

          if (!cursor) {
            setResult(result);
            return;
          }

          if (typeof cursor.key !== 'string') {
            fail(
              new TypeError(
                'IndexedDB contains a non-string storage key'
              )
            );
            return;
          }

          result.push(cursor.key);
          cursor.continue();
        };

        request.onerror = function () {
          fail(request.error);
        };
      });
    }

    return {
      getItem: getItem,
      setItem: setItem,
      removeItem: removeItem,
      keys: keys
    };
  }

  return {
    create: create
  };
})();

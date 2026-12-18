
'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.indexedDBDomainRepository = (function () {
  var DEFAULT_DATABASE = 'gregoir-domain-vault';
  var DEFAULT_VERSION = 3;

  function isObject(value) {
    return !!value &&
      typeof value === 'object' &&
      !Array.isArray(value);
  }

  function clone(value) {
    var text;

    try {
      text = JSON.stringify(value);

      if (typeof text !== 'string') {
        throw new Error('Not serializable');
      }

      return JSON.parse(text);
    } catch (error) {
      throw new TypeError('Repository values must be JSON serializable');
    }
  }

  function validName(value) {
    return typeof value === 'string' &&
      value.length > 0 &&
      value.trim() === value;
  }

  function create(host, options) {
    options = options || {};

    if (
      !host ||
      !host.indexedDB ||
      typeof host.indexedDB.open !== 'function' ||
      !host.IDBKeyRange
    ) {
      throw new TypeError('A compatible IndexedDB host is required');
    }

    if (typeof options.indexFields !== 'function') {
      throw new TypeError(
        'An explicit per-collection index policy is required'
      );
    }

    var indexFields = options.indexFields;

    var databaseName = options.databaseName === undefined
      ? DEFAULT_DATABASE
      : options.databaseName;

    var version = options.version === undefined
      ? DEFAULT_VERSION
      : options.version;

    if (!validName(databaseName)) {
      throw new TypeError('A valid database name is required');
    }

    if (
      typeof version !== 'number' ||
      !isFinite(version) ||
      Math.floor(version) !== version ||
      version < DEFAULT_VERSION
    ) {
      throw new TypeError('Database version must be a positive integer');
    }

    var database = null;
    var opening = null;

    function openDatabase() {
      if (database) return Promise.resolve(database);
      if (opening) return opening;

      opening = new Promise(function (resolve, reject) {
        var request;

        try {
          request = host.indexedDB.open(databaseName, version);
        } catch (error) {
          reject(error);
          return;
        }

        var settled = false;

        request.onupgradeneeded = function (event) {
          var db = request.result;
          var records;
          var indexes;

          if (!db.objectStoreNames.contains('records')) {
            db.createObjectStore('records', {
              keyPath: ['collection', 'id']
            });
          }

          if (!db.objectStoreNames.contains('indexEntries')) {
            indexes = db.createObjectStore('indexEntries', {
              keyPath: ['collection', 'index', 'valueKey', 'id']
            });

            indexes.createIndex(
              'byRecord',
              ['collection', 'id'],
              { unique: false }
            );
          } else {
            indexes = request.transaction.objectStore('indexEntries');

            if (!indexes.indexNames.contains('byRecord')) {
              indexes.createIndex(
                'byRecord',
                ['collection', 'id'],
                { unique: false }
              );
            }
          }

          if (!db.objectStoreNames.contains('metadata')) {
            db.createObjectStore('metadata', {
              keyPath: 'key'
            });
          }

          records = request.transaction.objectStore('records');

          if (event.oldVersion < 3) {
            indexes.clear();

            var cursorRequest = records.openCursor();

            cursorRequest.onerror = function () {
              request.transaction.abort();
            };

            cursorRequest.onsuccess = function () {
              var cursor = cursorRequest.result;

              if (!cursor) return;

              try {
                var stored = cursor.value;

                recordIndexEntries(
                  stored.collection,
                  stored.record,
                  stored.revision
                ).forEach(function (entry) {
                  indexes.put(entry);
                });

                cursor.continue();
              } catch (error) {
                request.transaction.abort();
              }
            };
          }
        };

        request.onerror = function () {
          if (settled) return;
          settled = true;
          reject(
            request.error ||
            new Error('IndexedDB domain repository could not open')
          );
        };

        request.onblocked = function () {
          if (settled) return;
          settled = true;
          reject(new Error('IndexedDB domain repository opening was blocked'));
        };

        request.onsuccess = function () {
          var db = request.result;

          if (settled) {
            db.close();
            return;
          }

          settled = true;
          database = db;

          db.onversionchange = function () {
            db.close();
            database = null;
            opening = null;
          };

          resolve(db);
        };
      });

      opening = opening.then(
        function (db) {
          opening = null;
          return db;
        },
        function (error) {
          opening = null;
          throw error;
        }
      );

      return opening;
    }

    function transaction(storeNames, mode, perform) {
      return openDatabase().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx;
          var result;
          var failure = null;
          var settled = false;

          function fail(error) {
            if (settled || failure) return;

            failure = error ||
              new Error('IndexedDB transaction failed');

            try {
              tx.abort();
            } catch (abortError) {
              if (!settled) {
                settled = true;
                reject(failure);
              }
            }
          }

          try {
            tx = db.transaction(storeNames, mode);

            tx.oncomplete = function () {
              if (settled) return;
              settled = true;
              resolve(result);
            };

            tx.onerror = function () {
              if (!failure) {
                failure = tx.error ||
                  new Error('IndexedDB transaction failed');
              }
            };

            tx.onabort = function () {
              if (settled) return;
              settled = true;
              reject(
                failure ||
                tx.error ||
                new Error('IndexedDB transaction was aborted')
              );
            };

            perform(
              tx,
              function (value) {
                result = value;
              },
              fail
            );
          } catch (error) {
            if (tx) {
              fail(error);
            } else if (!settled) {
              settled = true;
              reject(error);
            }
          }
        });
      });
    }

    function isIndexValue(value) {
      return (
        (typeof value === 'string' && value.length > 0) ||
        (typeof value === 'number' && isFinite(value)) ||
        typeof value === 'boolean'
      );
    }

    function valueKey(value) {
      if (!isIndexValue(value)) {
        throw new TypeError(
          'Index values must be non-empty scalar values'
        );
      }

      return JSON.stringify(value);
    }

    function approvedIndexFields(collection) {
      var fields = indexFields(collection);

      if (!Array.isArray(fields)) {
        throw new TypeError(
          'Index policy must return an array of field names'
        );
      }

      var seen = Object.create(null);

      fields.forEach(function (field) {
        if (!validName(field) || seen[field]) {
          throw new TypeError(
            'Index policy contains an invalid or duplicate field'
          );
        }

        seen[field] = true;
      });

      return fields.slice();
    }

    function recordIndexEntries(collection, record, revision) {
      var entries = [];
      var fields = approvedIndexFields(collection);

      fields.forEach(function (field) {
        if (
          !Object.prototype.hasOwnProperty.call(record, field) ||
          record[field] === null ||
          record[field] === undefined
        ) {
          return;
        }

        if (!isIndexValue(record[field])) {
          throw new TypeError(
            'Approved index fields must contain scalar values'
          );
        }

        entries.push({
          collection: collection,
          index: field,
          valueKey: valueKey(record[field]),
          id: record.id,
          revision: revision
        });
      });

      return entries;
    }

    function deleteRecordIndexes(tx, collection, id, done, fail) {
      var store = tx.objectStore('indexEntries');
      var index = store.index('byRecord');
      var request = index.openCursor(
        host.IDBKeyRange.only([collection, id])
      );

      request.onerror = function () {
        fail(request.error);
      };

      request.onsuccess = function () {
        var cursor = request.result;

        if (!cursor) {
          done();
          return;
        }

        var deletion;

        try {
          deletion = cursor.delete();
        } catch (error) {
          fail(error);
          return;
        }

        deletion.onerror = function () {
          fail(deletion.error);
        };

        deletion.onsuccess = function () {
          cursor.continue();
        };
      };
    }

    function getRecord(collection, id) {
      return transaction(
        ['records'],
        'readonly',
        function (tx, setResult, fail) {
          var request = tx.objectStore('records').get([
            collection,
            id
          ]);

          request.onerror = function () {
            fail(request.error);
          };

          request.onsuccess = function () {
            var stored = request.result;

            setResult({
              ok: true,
              record: stored ? clone(stored.record) : null,
              revision: stored ? stored.revision : null
            });
          };
        }
      );
    }

    function encodeCursor(direction, id) {
      var cursor = encodeURIComponent(JSON.stringify({
        version: 1,
        direction: direction,
        id: id
      }));

      if (cursor.length > 4096) {
        throw new TypeError('Pagination cursor exceeds the supported size');
      }

      return cursor;
    }

    function decodeCursor(cursor, options) {
      var decoded;

      try {
        decoded = JSON.parse(decodeURIComponent(cursor));
      } catch (error) {
        throw new TypeError('Invalid pagination cursor');
      }

      if (
        !isObject(decoded) ||
        decoded.version !== 1 ||
        decoded.direction !== options.direction ||
        typeof decoded.id !== 'string' ||
        !decoded.id.length ||
        decoded.id.length > 256
      ) {
        throw new TypeError('Pagination cursor does not match this query');
      }

      return decoded.id;
    }
    
    function queryRecords(collection, options) {
      var encodedValue;

      try {
        if (
          approvedIndexFields(collection).indexOf(options.index) === -1
        ) {
          throw new TypeError(
            'Query index is not permitted by the collection index policy'
          );
        }

        encodedValue = valueKey(options.equals);
      } catch (error) {
        return Promise.reject(error);
      }

      var afterId = null;

      if (options.cursor !== null) {
        try {
          afterId = decodeCursor(
            options.cursor,
            options
          );
        } catch (error) {
          return Promise.reject(error);
        }
      }

      return transaction(
        ['indexEntries', 'records'],
        'readonly',
        function (tx, setResult, fail) {
          var store = tx.objectStore('indexEntries');
          var recordsStore = tx.objectStore('records');
          var lower = [
            collection,
            options.index,
            encodedValue,
            ''
          ];
          var upper = [
            collection,
            options.index,
            encodedValue,
            []
          ];
          var range = host.IDBKeyRange.bound(lower, upper);
          var direction = options.direction;
          var cursorRange = range;

          function openQueryCursor() {
            var request = store.openCursor(
              cursorRange,
              direction === 'previous' ? 'prev' : 'next'
            );
            var records = [];
            var lastId = null;

            request.onerror = function () {
              fail(request.error);
            };

            request.onsuccess = function () {
              var cursor = request.result;

              if (!cursor) {
                setResult({
                  ok: true,
                  records: records,
                  nextCursor: null
                });
                return;
              }

              var entry = cursor.value;

              if (
                entry.collection !== collection ||
                entry.index !== options.index ||
                entry.valueKey !== encodedValue
              ) {
                cursor.continue();
                return;
              }

              if (records.length === options.limit) {
                setResult({
                  ok: true,
                  records: records,
                  nextCursor: encodeCursor(
                    direction,
                    lastId
                  )
                });

                return;
              }

              var recordRequest = recordsStore.get([
                collection,
                entry.id
              ]);

              recordRequest.onerror = function () {
                fail(recordRequest.error);
              };

              recordRequest.onsuccess = function () {
                var stored = recordRequest.result;

                if (
                  !stored ||
                  stored.revision !== entry.revision ||
                  stored.id !== entry.id
                ) {
                  fail(
                    new Error(
                      'IndexedDB index entry does not match its record'
                    )
                  );
                  return;
                }

                records.push({
                  record: clone(stored.record),
                  revision: stored.revision
                });

                lastId = entry.id;
                cursor.continue();
              };
            };
          }

          if (afterId === null) {
            openQueryCursor();
            return;
          }

          var boundary = [
            collection,
            options.index,
            encodedValue,
            afterId
          ];

          var boundaryRequest = store.get(boundary);

          boundaryRequest.onerror = function () {
            fail(boundaryRequest.error);
          };

          boundaryRequest.onsuccess = function () {
            if (!boundaryRequest.result) {
              fail(
                new TypeError(
                  'Pagination cursor does not match this query'
                )
              );
              return;
            }

            cursorRange = direction === 'previous'
              ? host.IDBKeyRange.upperBound(boundary, true)
              : host.IDBKeyRange.lowerBound(boundary, true);

            openQueryCursor();
          };
        }
      );
    }

    function commitBatch(batch) {
      return transaction(
        ['records', 'indexEntries', 'metadata'],
        'readwrite',
        function (tx, setResult, fail) {
          var records = tx.objectStore('records');
          var indexes = tx.objectStore('indexEntries');
          var metadata = tx.objectStore('metadata');
          var operations = batch.operations;
          var existing = [];
          var remainingReads = operations.length;

          function rejectBatch(reason) {
            setResult({
              ok: false,
              reason: reason
            });
          }

          function prepareWrites() {
            var sequenceRequest = metadata.get('revision-sequence');

            sequenceRequest.onerror = function () {
              fail(sequenceRequest.error);
            };

            sequenceRequest.onsuccess = function () {
              var sequence = sequenceRequest.result
                ? sequenceRequest.result.value
                : 0;

              var prepared = operations.map(function (operation, index) {
                sequence++;

                return {
                  operation: operation,
                  revision: operation.type === 'delete'
                    ? null
                    : 'idb-revision-' + sequence,
                  record: operation.type === 'delete'
                    ? null
                    : clone(operation.record)
                };
              });

              var pendingDeletes = prepared.filter(function (item) {
                return item.operation.type !== 'create';
              }).length;

              function writePrepared() {
                try {
                  prepared.forEach(function (item) {
                    var operation = item.operation;

                    if (operation.type === 'delete') {
                      records.delete([
                        operation.collection,
                        operation.id
                      ]);
                      return;
                    }

                    records.put({
                      collection: operation.collection,
                      id: operation.id,
                      record: item.record,
                      revision: item.revision
                    });

                    recordIndexEntries(
                      operation.collection,
                      item.record,
                      item.revision
                    ).forEach(function (entry) {
                      indexes.put(entry);
                    });
                  });

                  sequence++;

                  metadata.put({
                    key: 'revision-sequence',
                    value: sequence
                  });

                  setResult({
                    ok: true,
                    commitRevision: 'idb-commit-' + sequence,
                    results: prepared.map(function (item) {
                      return {
                        collection: item.operation.collection,
                        id: item.operation.id,
                        revision: item.revision
                      };
                    })
                  });
                } catch (error) {
                  fail(error);
                }
              }

              if (!pendingDeletes) {
                writePrepared();
                return;
              }

              prepared.forEach(function (item) {
                if (item.operation.type === 'create') return;

                deleteRecordIndexes(
                  tx,
                  item.operation.collection,
                  item.operation.id,
                  function () {
                    pendingDeletes--;

                    if (pendingDeletes === 0) {
                      writePrepared();
                    }
                  },
                  fail
                );
              });
            };
          }

          operations.forEach(function (operation, index) {
            var request = records.get([
              operation.collection,
              operation.id
            ]);

            request.onerror = function () {
              fail(request.error);
            };

            request.onsuccess = function () {
              existing[index] = request.result || null;
              remainingReads--;

              if (remainingReads !== 0) return;

              for (var i = 0; i < operations.length; i++) {
                var current = operations[i];
                var stored = existing[i];

                if (
                  current.type === 'create' &&
                  stored
                ) {
                  rejectBatch('record-exists');
                  return;
                }

                if (
                  current.type !== 'create' &&
                  (
                    !stored ||
                    stored.revision !== current.expectedRevision
                  )
                ) {
                  rejectBatch('revision-conflict');
                  return;
                }
              }

              prepareWrites();
            };
          });
        }
      );
    }

    var provider = {
      id: 'indexeddb-domain-provider',

      capabilities: {
        atomicBatches: true,
        recordRevisions: true,
        indexedQueries: true,
        cursorPagination: true,
        durableCommits: false,
        crossContextCoordination: false,
        stagedImports: false
      },

      open: function () {
        return openDatabase().then(function () {
          return { ok: true };
        });
      },

      close: function () {
        if (database) {
          database.close();
          database = null;
        }

        return Promise.resolve();
      },

      getRecord: getRecord,
      queryRecords: queryRecords,
      commitBatch: commitBatch
    };

    return provider;
  }

  return {
    create: create
  };
})();

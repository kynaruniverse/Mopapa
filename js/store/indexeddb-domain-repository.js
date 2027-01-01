
'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.indexedDBDomainRepository = (function () {
  var DEFAULT_DATABASE = 'gregoir-domain-vault';
  var DEFAULT_VERSION = 5;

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

  function notifyDatabaseEvent(host, name, detail) {
    if (
      !host ||
      !host.document ||
      typeof host.CustomEvent !== 'function'
    ) {
      return;
    }

    host.document.dispatchEvent(
      new host.CustomEvent(name, {
        detail: detail
      })
    );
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

    if (typeof options.validateRecord !== 'function') {
      throw new TypeError(
        'The shared GREGOIR domain record validator is required'
      );
    }

    var indexFields = options.indexFields;
    var validateRecord = options.validateRecord;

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
      throw new TypeError(
        'Database version must be an integer of at least 5'
      );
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

          if (!db.objectStoreNames.contains('assets')) {
            db.createObjectStore('assets', {
              keyPath: 'id'
            });
          }
          
          records = request.transaction.objectStore('records');

          if (event.oldVersion < 4) {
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
          notifyDatabaseEvent(
            host,
            'gregoir:database-upgrade-blocked',
            {
              databaseName: databaseName,
              version: version,
              message:
                'GREGOIR needs to upgrade its local vault. Another open GREGOIR tab is preventing the upgrade. Please close or reload the other tab, then try again.'
            }
          );

          // Do not reject or settle this request.
          // It may succeed once the other connection closes.
        };

        request.onsuccess = function () {
          var db = request.result;

          if (settled) {
            db.close();
            return;
          }

          settled = true;
          database = db;

          db.onversionchange = function (event) {
            notifyDatabaseEvent(
              host,
              'gregoir:database-versionchange',
              {
                databaseName: databaseName,
                oldVersion: event.oldVersion,
                newVersion: event.newVersion,
                message:
                  'GREGOIR has upgraded its local vault in another tab. This tab has closed its old connection. Reload this tab before continuing.'
              }
            );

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

    function encodePageCursor(scope, id) {
      var cursor = encodeURIComponent(JSON.stringify({
        version: 1,
        scope: scope,
        id: id
      }));

      if (cursor.length > 4096) {
        throw new TypeError('Pagination cursor exceeds the supported size');
      }

      return cursor;
    }

    function decodePageCursor(cursor, scope) {
      var decoded;
    
      if (
        typeof cursor !== 'string' ||
        !cursor.length ||
        cursor.length > 4096
      ) {
        throw new TypeError('Invalid pagination cursor');
      }
    
      try {
        decoded = JSON.parse(decodeURIComponent(cursor));
      } catch (error) {
        throw new TypeError('Invalid pagination cursor');
      }
    
      if (
        !isObject(decoded) ||
        decoded.version !== 1 ||
        decoded.scope !== scope ||
        typeof decoded.id !== 'string' ||
        !decoded.id.length ||
        decoded.id.length > 256 ||
        decoded.id.trim() !== decoded.id
      ) {
        throw new TypeError('Pagination cursor does not match this operation');
      }
    
      return decoded.id;
    }

    function normalisePageOptions(options) {
      if (options === undefined || options === null) {
        options = {};
      }
    
      if (!isObject(options)) {
        throw new TypeError('Invalid pagination options');
      }
    
      var limit = options.limit === undefined ? 100 : options.limit;
      var cursor = options.cursor === undefined ? null : options.cursor;
    
      if (
        typeof limit !== 'number' ||
        !isFinite(limit) ||
        Math.floor(limit) !== limit ||
        limit < 1 ||
        limit > 100 ||
        !(
          cursor === null ||
          (
            typeof cursor === 'string' &&
            cursor.length > 0 &&
            cursor.length <= 4096
          )
        )
      ) {
        throw new TypeError('Invalid pagination options');
      }
    
      return {
        limit: limit,
        cursor: cursor
      };
    }   
    
    function listRecords(collection, options) {
      var page;

      try {
        if (!validName(collection) || collection.length > 64) {
          throw new TypeError('Invalid record collection');
        }
    
        page = normalisePageOptions(options);
      } catch (error) {
        return Promise.reject(error);
      }

      var scope = 'records:' + collection;
      var afterId;

      try {
        afterId = page.cursor === null
          ? null
          : decodePageCursor(page.cursor, scope);
      } catch (error) {
        return Promise.reject(error);
      }

      return transaction(
        ['records'],
        'readonly',
        function (tx, setResult, fail) {
          var store = tx.objectStore('records');
    
          function openPage() {
            var range = afterId === null
              ? host.IDBKeyRange.bound(
                  [collection, ''],
                  [collection, []]
                )
              : host.IDBKeyRange.bound(
                  [collection, afterId],
                  [collection, []],
                  true,
                  false
                );
    
            var request = store.openCursor(range, 'next');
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
    
              if (records.length === page.limit) {
                setResult({
                  ok: true,
                  records: records,
                  nextCursor: encodePageCursor(scope, lastId)
                });
                return;
              }
    
              var stored = cursor.value;
    
              if (
                !stored ||
                stored.collection !== collection ||
                typeof stored.id !== 'string' ||
                !stored.record ||
                stored.record.id !== stored.id ||
                typeof stored.revision !== 'string' ||
                !stored.revision.length
              ) {
                fail(new Error('Stored domain record is invalid'));
                return;
              }
    
              records.push({
                record: clone(stored.record),
                revision: stored.revision
              });
    
              lastId = stored.id;
              cursor.continue();
            };
          }
    
          if (afterId === null) {
            openPage();
            return;
          }
    
          var boundaryRequest = store.get([
            collection,
            afterId
          ]);
    
          boundaryRequest.onerror = function () {
            fail(boundaryRequest.error);
          };
    
          boundaryRequest.onsuccess = function () {
            var boundary = boundaryRequest.result;
    
            if (
              !boundary ||
              boundary.collection !== collection ||
              boundary.id !== afterId
            ) {
              fail(new TypeError('Pagination cursor is stale or invalid'));
              return;
            }
    
            openPage();
          };
        }
      );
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
      if (
        !isObject(batch) ||
        !Array.isArray(batch.operations) ||
        !batch.operations.length
      ) {
        return Promise.reject(
          new TypeError('A non-empty IndexedDB domain batch is required')
        );
      }

      var validatedOperations = [];

      for (var validationIndex = 0;
        validationIndex < batch.operations.length;
        validationIndex++) {
        var validationOperation = batch.operations[validationIndex];

        if (
          !isObject(validationOperation) ||
          (
            validationOperation.type !== 'create' &&
            validationOperation.type !== 'update' &&
            validationOperation.type !== 'delete'
          )
        ) {
          return Promise.reject(
            new TypeError('IndexedDB domain batch contains an invalid operation')
          );
        }

        var operationSnapshot = {
          type: validationOperation.type,
          collection: validationOperation.collection,
          id: validationOperation.id,
          expectedRevision: validationOperation.expectedRevision
        };

        if (validationOperation.type !== 'delete') {
          try {
            operationSnapshot.record = clone(validationOperation.record);
          } catch (error) {
            return Promise.reject(error);
          }

          var validation;

          try {
            validation = validateRecord(
              operationSnapshot.collection,
              operationSnapshot.record
            );
          } catch (error) {
            return Promise.reject(error);
          }

          if (!validation || validation.ok !== true) {
            return Promise.reject(
              new TypeError(
                'IndexedDB provider rejected a record that violates the GREGOIR domain model: ' +
                (
                  validation && validation.reason
                    ? validation.reason
                    : 'invalid-record'
                )
              )
            );
          }
        }

        validatedOperations.push(operationSnapshot);
      }

      batch = {
        operations: validatedOperations
      };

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
          var operationMap = Object.create(null);
    
          function operationKey(collection, id) {
            return collection + '\u0000' + id;
          }
    
          function rejectBatch(reason) {
            setResult({
              ok: false,
              reason: reason
            });
          }
    
          function finalRecord(collection, id, done) {
            var staged = operationMap[
              operationKey(collection, id)
            ];
    
            if (staged) {
              done(
                staged.type === 'delete'
                  ? null
                  : staged.record
              );
              return;
            }
    
            var request = records.get([
              collection,
              id
            ]);
    
            request.onerror = function () {
              fail(request.error);
            };
    
            request.onsuccess = function () {
              done(
                request.result
                  ? request.result.record
                  : null
              );
            };
          }
    
          function checkReference(collection, id, done) {
            if (
              (
                collection !== 'sources' &&
                collection !== 'knowledge' &&
                collection !== 'conversations'
              ) ||
              typeof id !== 'string' ||
              !id.length ||
              id.trim() !== id
            ) {
              rejectBatch('referential-integrity-violation');
              return;
            }
    
            finalRecord(collection, id, function (record) {
              if (!record) {
                rejectBatch('referential-integrity-violation');
                return;
              }
    
              done();
            });
          }
    
          function validateOutgoingReferences(operation, done) {
            var record = operation.record;
            var collection = operation.collection;
    
            if (collection === 'evidence') {
              if (
                (
                  record.leftCollection !== 'sources' &&
                  record.leftCollection !== 'knowledge'
                ) ||
                (
                  record.rightCollection !== 'sources' &&
                  record.rightCollection !== 'knowledge'
                )
              ) {
                rejectBatch('referential-integrity-violation');
                return;
              }
    
              checkReference(
                record.leftCollection,
                record.leftId,
                function () {
                  checkReference(
                    record.rightCollection,
                    record.rightId,
                    done
                  );
                }
              );
    
              return;
            }
    
            if (
              collection === 'knowledge' &&
              record.supersedesId !== undefined &&
              record.supersedesId !== null
            ) {
              if (
                record.supersedesId === operation.id
              ) {
                rejectBatch('referential-integrity-violation');
                return;
              }
    
              checkReference(
                'knowledge',
                record.supersedesId,
                done
              );
    
              return;
            }
    
            if (collection === 'messages') {
              checkReference(
                'conversations',
                record.conversationId,
                done
              );
    
              return;
            }
    
            done();
          }
    
          function referencesTarget(
            collection,
            record,
            targetCollection,
            targetId
          ) {
            if (collection === 'evidence') {
              return (
                (
                  record.leftCollection === targetCollection &&
                  record.leftId === targetId
                ) ||
                (
                  record.rightCollection === targetCollection &&
                  record.rightId === targetId
                )
              );
            }
    
            if (
              collection === 'knowledge' &&
              targetCollection === 'knowledge'
            ) {
              return record.supersedesId === targetId;
            }
    
            if (
              collection === 'messages' &&
              targetCollection === 'conversations'
            ) {
              return record.conversationId === targetId;
            }
    
            return false;
          }
    
          function scanDependents(
            dependentCollection,
            field,
            value,
            targetCollection,
            targetId,
            done
          ) {
            if (
              approvedIndexFields(dependentCollection)
                .indexOf(field) === -1
            ) {
              fail(
                new Error(
                  'Required referential-integrity index is unavailable: ' +
                  dependentCollection + '.' + field
                )
              );
              return;
            }
    
            var encoded;
    
            try {
              encoded = valueKey(value);
            } catch (error) {
              fail(error);
              return;
            }
    
            var lower = [
              dependentCollection,
              field,
              encoded,
              ''
            ];
    
            var upper = [
              dependentCollection,
              field,
              encoded,
              []
            ];
    
            var request = indexes.openCursor(
              host.IDBKeyRange.bound(lower, upper)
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
    
              var dependentId = cursor.value.id;
              var stagedDependent = operationMap[
                operationKey(dependentCollection, dependentId)
              ];

              if (
                stagedDependent &&
                stagedDependent.type === 'delete'
              ) {
                cursor.continue();
                return;
              }

              finalRecord(
                dependentCollection,
                dependentId,
                function (record) {
                  if (!record) {
                    fail(
                      new Error(
                        'A referential-integrity index entry has no record'
                      )
                    );
                    return;
                  }
    
                  if (
                    referencesTarget(
                      dependentCollection,
                      record,
                      targetCollection,
                      targetId
                    )
                  ) {
                    rejectBatch(
                      'referential-integrity-violation'
                    );
                    return;
                  }
    
                  cursor.continue();
                }
              );
            };
          }
    
          function validateDeleteDependencies(operation, done) {
            var collection = operation.collection;
            var id = operation.id;
            var tasks = [];
    
            if (
              collection === 'sources' ||
              collection === 'knowledge'
            ) {
              tasks.push(function (next) {
                scanDependents(
                  'evidence',
                  'leftId',
                  id,
                  collection,
                  id,
                  next
                );
              });
    
              tasks.push(function (next) {
                scanDependents(
                  'evidence',
                  'rightId',
                  id,
                  collection,
                  id,
                  next
                );
              });
            }
    
            if (collection === 'knowledge') {
              tasks.push(function (next) {
                scanDependents(
                  'knowledge',
                  'supersedesId',
                  id,
                  collection,
                  id,
                  next
                );
              });
            }
    
            if (collection === 'conversations') {
              tasks.push(function (next) {
                scanDependents(
                  'messages',
                  'conversationId',
                  id,
                  collection,
                  id,
                  next
                );
              });
            }
    
            function runTask(index) {
              if (index >= tasks.length) {
                done();
                return;
              }
    
              tasks[index](function () {
                runTask(index + 1);
              });
            }
    
            runTask(0);
          }

          function validateApprovedKnowledgeEvidence(done) {
            var candidates = Object.create(null);

            function addCandidate(collection, id) {
              if (
                collection === 'knowledge' &&
                typeof id === 'string' &&
                id.length > 0
              ) {
                candidates[id] = true;
              }
            }

            function addEvidenceCandidates(record) {
              if (!record) return;

              addCandidate(
                record.leftCollection,
                record.leftId
              );

              addCandidate(
                record.rightCollection,
                record.rightId
              );
            }

            operations.forEach(function (operation, index) {
              if (operation.collection === 'knowledge') {
                addCandidate('knowledge', operation.id);
              }

              if (operation.collection === 'evidence') {
                addEvidenceCandidates(
                  existing[index]
                    ? existing[index].record
                    : null
                );

                if (operation.type !== 'delete') {
                  addEvidenceCandidates(operation.record);
                }
              }
            });

            var ids = Object.keys(candidates);

            function hasEvidence(knowledgeId, next) {
              function supportsKnowledge(record) {
                return (
                  record &&
                  record.relationship === 'supports' &&
                  referencesTarget(
                    'evidence',
                    record,
                    'knowledge',
                    knowledgeId
                  )
                );
              }              
              var request = records.openCursor(
                host.IDBKeyRange.bound(
                  ['evidence', ''],
                  ['evidence', []]
                )
              );

              request.onerror = function () {
                fail(request.error);
              };

              request.onsuccess = function () {
                var cursor = request.result;

                if (!cursor) {
                  for (
                    var i = 0;
                    i < operations.length;
                    i++
                  ) {
                    var operation = operations[i];

                    if (
                      operation.collection === 'evidence' &&
                      operation.type === 'create' &&
                      supportsKnowledge(operation.record)
                    ) {
                      next(true);
                      return;
                    }
                  }

                  next(false);
                  return;
                }

                var stored = cursor.value;
                var staged = operationMap[
                  operationKey('evidence', stored.id)
                ];

                if (
                  staged &&
                  staged.type === 'delete'
                ) {
                  cursor.continue();
                  return;
                }

                var record = staged
                  ? staged.record
                  : stored.record;

                if (supportsKnowledge(record)) {
                  next(true);
                  return;
                }

                cursor.continue();
              };
            }

            function validateCandidate(index) {
              if (index >= ids.length) {
                done();
                return;
              }

              var id = ids[index];

              finalRecord('knowledge', id, function (record) {
                if (!record || record.status !== 'approved') {
                  validateCandidate(index + 1);
                  return;
                }

                hasEvidence(id, function (found) {
                  if (!found) {
                    rejectBatch(
                      'approved-knowledge-requires-evidence'
                    );
                    return;
                  }

                  validateCandidate(index + 1);
                });
              });
            }

            validateCandidate(0);
          }
          
          function validateFinalState(done) {
            var writes = operations.filter(function (operation) {
              return operation.type !== 'delete';
            });

            var deletions = operations.filter(function (operation) {
              return operation.type === 'delete';
            });

            function validateWrites(index) {
              if (index >= writes.length) {
                validateDeletes(0);
                return;
              }

              validateOutgoingReferences(
                writes[index],
                function () {
                  validateWrites(index + 1);
                }
              );
            }

            function validateDeletes(index) {
              if (index >= deletions.length) {
                validateApprovedKnowledgeEvidence(done);
                return;
              }

              validateDeleteDependencies(
                deletions[index],
                function () {
                  validateDeletes(index + 1);
                }
              );
            }

            validateWrites(0);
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

              if (
                typeof sequence !== 'number' ||
                !Number.isSafeInteger(sequence) ||
                sequence < 0 ||
                sequence > (
                  Number.MAX_SAFE_INTEGER -
                  operations.length -
                  1
                )
              ) {
                fail(
                  new Error(
                    'The stored vault revision sequence is invalid or exhausted'
                  )
                );
                return;
              }

              var prepared = operations.map(function (operation) {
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
    
          var seenTargets = Object.create(null);

          for (var targetIndex = 0; targetIndex < operations.length; targetIndex++) {
            var targetOperation = operations[targetIndex];
            var targetKey = operationKey(
              targetOperation.collection,
              targetOperation.id
            );

            if (seenTargets[targetKey]) {
              rejectBatch('duplicate-target');
              return;
            }

            seenTargets[targetKey] = true;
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
    
                operationMap[
                  operationKey(
                    current.collection,
                    current.id
                  )
                ] = current;
              }
    
              validateFinalState(prepareWrites);
            };
          });
        }
      );
    }

    var MAX_ASSET_BYTES = 16 * 1024 * 1024;
    var MAX_COLLECTION_BYTES = 32 * 1024 * 1024;
    var MAX_COLLECTION_FILES = 100;

    function validAssetId(value) {
      return typeof value === 'string' &&
        value.length > 0 &&
        value.length <= 256 &&
        value.trim() === value;
    }

    function validateAssetCollection(collection, assets) {
      if (
        !isObject(collection) ||
        !validAssetId(collection.id) ||
        collection.kind !== 'asset-collection' ||
        typeof collection.createdAt !== 'string' ||
        !isFinite(Date.parse(collection.createdAt)) ||
        typeof collection.name !== 'string' ||
        !collection.name.trim() ||
        collection.name.length > 160 ||
        !Array.isArray(collection.assetIds) ||
        !Array.isArray(assets) ||
        assets.length < 1 ||
        assets.length > MAX_COLLECTION_FILES ||
        collection.fileCount !== assets.length ||
        collection.assetIds.length !== assets.length ||
        typeof collection.totalSize !== 'number' ||
        !isFinite(collection.totalSize) ||
        Math.floor(collection.totalSize) !== collection.totalSize ||
        collection.totalSize < 0 ||
        collection.totalSize > MAX_COLLECTION_BYTES
      ) {
        throw new TypeError('Invalid asset collection');
      }

      var seen = Object.create(null);
      var totalSize = 0;

      assets.forEach(function (asset, index) {
        if (
          !isObject(asset) ||
          !validAssetId(asset.id) ||
          asset.id === collection.id ||
          asset.kind !== 'asset' ||
          asset.collectionId !== collection.id ||
          collection.assetIds[index] !== asset.id ||
          seen[asset.id] ||
          typeof host.Blob !== 'function' ||
          !(asset.blob instanceof host.Blob) ||
          typeof asset.name !== 'string' ||
          !asset.name.trim() ||
          asset.name.length > 255 ||
          typeof asset.mediaType !== 'string' ||
          asset.mediaType.length > 255 ||
          typeof asset.size !== 'number' ||
          !isFinite(asset.size) ||
          Math.floor(asset.size) !== asset.size ||
          asset.size < 0 ||
          asset.size > MAX_ASSET_BYTES ||
          asset.blob.size !== asset.size ||
          !(
            asset.lastModified === null ||
            (
              typeof asset.lastModified === 'number' &&
              isFinite(asset.lastModified) &&
              asset.lastModified >= 0 &&
              Math.floor(asset.lastModified) === asset.lastModified
            )
          ) ||
          asset.hashAlgorithm !== 'SHA-512' ||
          typeof asset.hash !== 'string' ||
          !/^[0-9a-f]{128}$/.test(asset.hash)
        ) {
          throw new TypeError('Invalid asset record');
        }

        seen[asset.id] = true;
        totalSize += asset.size;
      });

      if (
        totalSize !== collection.totalSize ||
        totalSize > MAX_COLLECTION_BYTES
      ) {
        throw new TypeError('Asset collection size does not match its files');
      }
    }

    function getVaultRevision() {
      return transaction(
        ['metadata'],
        'readonly',
        function (tx, setResult, fail) {
          var request = tx.objectStore('metadata').get(
            'revision-sequence'
          );

          request.onerror = function () {
            fail(request.error);
          };

          request.onsuccess = function () {
            var sequence = request.result
              ? request.result.value
              : 0;

            if (
              typeof sequence !== 'number' ||
              !Number.isSafeInteger(sequence) ||
              sequence < 0
            ) {
              fail(
                new Error(
                  'The stored vault revision sequence is invalid'
                )
              );
              return;
            }

            setResult({
              ok: true,
              sequence: sequence,
              revision: 'idb-commit-' + sequence
            });
          };
        }
      );
    }
    
    function saveAssetCollection(collection, assets) {
      try {
        validateAssetCollection(collection, assets);
      } catch (error) {
        return Promise.reject(error);
      }

      return transaction(
        ['assets', 'metadata'],
        'readwrite',
        function (tx, setResult, fail) {
          var store = tx.objectStore('assets');
          var metadata = tx.objectStore('metadata');

          var sequenceRequest = metadata.get(
            'revision-sequence'
          );

          sequenceRequest.onerror = function () {
            fail(sequenceRequest.error);
          };

          sequenceRequest.onsuccess = function () {
            var sequence = sequenceRequest.result
              ? sequenceRequest.result.value
              : 0;

            if (
              typeof sequence !== 'number' ||
              !Number.isSafeInteger(sequence) ||
              sequence < 0 ||
              sequence >= Number.MAX_SAFE_INTEGER
            ) {
              fail(
                new Error(
                  'The stored vault revision sequence is invalid or exhausted'
                )
              );
              return;
            }

            sequence++;

            try {
              assets.forEach(function (asset) {
                var request = store.add(asset);

                request.onerror = function () {
                  fail(request.error);
                };
              });

              var collectionRequest = store.add(collection);

              collectionRequest.onerror = function () {
                fail(collectionRequest.error);
              };

              metadata.put({
                key: 'revision-sequence',
                value: sequence
              });

              setResult({
                ok: true,
                collectionId: collection.id,
                assetCount: assets.length,
                totalSize: collection.totalSize,
                commitRevision: 'idb-commit-' + sequence
              });
            } catch (error) {
              fail(error);
            }
          };
        }
      );
    }
    
    function getAssetCollection(collectionId) {
      if (!validAssetId(collectionId)) {
        return Promise.reject(
          new TypeError('Invalid asset collection ID')
        );
      }

      return transaction(
        ['assets'],
        'readonly',
        function (tx, setResult, fail) {
          var store = tx.objectStore('assets');
          var request = store.get(collectionId);

          request.onerror = function () {
            fail(request.error);
          };

          request.onsuccess = function () {
            var collection = request.result;

            if (!collection) {
              setResult({
                ok: true,
                collection: null,
                assets: []
              });
              return;
            }

            if (
              collection.kind !== 'asset-collection' ||
              !Array.isArray(collection.assetIds)
            ) {
              fail(new Error('Stored asset collection is invalid'));
              return;
            }

            var results = new Array(collection.assetIds.length);
            var remaining = collection.assetIds.length;

            if (!remaining) {
              setResult({
                ok: true,
                collection: collection,
                assets: results
              });
              return;
            }

            collection.assetIds.forEach(function (assetId, index) {
              var assetRequest = store.get(assetId);

              assetRequest.onerror = function () {
                fail(assetRequest.error);
              };

              assetRequest.onsuccess = function () {
                var asset = assetRequest.result;

                if (
                  !asset ||
                  asset.kind !== 'asset' ||
                  asset.collectionId !== collection.id ||
                  asset.id !== assetId
                ) {
                  fail(new Error(
                    'Stored asset collection is incomplete'
                  ));
                  return;
                }

                results[index] = asset;
                remaining--;

                if (remaining === 0) {
                  setResult({
                    ok: true,
                    collection: collection,
                    assets: results
                  });
                }
              };
            });
          };
        }
      );
    }
    
    function listAssetCollections(options) {
      var page;

      try {
        page = normalisePageOptions(options);
      } catch (error) {
        return Promise.reject(error);
      }

      var scope = 'asset-collections';
      var afterId;

      try {
        afterId = page.cursor === null
          ? null
          : decodePageCursor(page.cursor, scope);
      } catch (error) {
        return Promise.reject(error);
      }

      return transaction(
        ['assets'],
        'readonly',
        function (tx, setResult, fail) {
          var store = tx.objectStore('assets');
    
          function openPage() {
            var range = afterId === null
              ? null
              : host.IDBKeyRange.lowerBound(afterId, true);
    
            var request = store.openCursor(range, 'next');
            var collections = [];
            var lastId = null;
    
            request.onerror = function () {
              fail(request.error);
            };
    
            request.onsuccess = function () {
              var cursor = request.result;
    
              if (!cursor) {
                setResult({
                  ok: true,
                  collections: collections,
                  nextCursor: null
                });
                return;
              }
    
              var stored = cursor.value;
    
              if (
                stored &&
                stored.kind === 'asset-collection'
              ) {
                if (
                  typeof stored.id !== 'string' ||
                  !stored.id.length ||
                  !Array.isArray(stored.assetIds) ||
                  typeof stored.fileCount !== 'number' ||
                  stored.fileCount !== stored.assetIds.length ||
                  typeof stored.totalSize !== 'number' ||
                  !isFinite(stored.totalSize) ||
                  stored.totalSize < 0
                ) {
                  fail(new Error('Stored asset collection metadata is invalid'));
                  return;
                }
    
                if (collections.length === page.limit) {
                  setResult({
                    ok: true,
                    collections: collections,
                    nextCursor: encodePageCursor(scope, lastId)
                  });
                  return;
                }
    
                collections.push(clone(stored));
                lastId = stored.id;
              }
    
              cursor.continue();
            };
          }
    
          if (afterId === null) {
            openPage();
            return;
          }
    
          var boundaryRequest = store.get(afterId);
    
          boundaryRequest.onerror = function () {
            fail(boundaryRequest.error);
          };
    
          boundaryRequest.onsuccess = function () {
            var boundary = boundaryRequest.result;
    
            if (
              !boundary ||
              boundary.kind !== 'asset-collection' ||
              boundary.id !== afterId
            ) {
              fail(new TypeError('Asset collection cursor is stale or invalid'));
              return;
            }
    
            openPage();
          };
        }
      );
    }

    function getAsset(assetId) {
      if (!validAssetId(assetId)) {
        return Promise.reject(
          new TypeError('Invalid asset ID')
        );
      }
    
      return transaction(
        ['assets'],
        'readonly',
        function (tx, setResult, fail) {
          var request = tx.objectStore('assets').get(assetId);
    
          request.onerror = function () {
            fail(request.error);
          };
    
          request.onsuccess = function () {
            var asset = request.result;
    
            if (!asset) {
              setResult({
                ok: true,
                asset: null
              });
              return;
            }
    
            if (
              asset.kind !== 'asset' ||
              asset.id !== assetId ||
              !validAssetId(asset.collectionId) ||
              typeof host.Blob !== 'function' ||
              !(asset.blob instanceof host.Blob) ||
              asset.blob.size !== asset.size ||
              typeof asset.size !== 'number' ||
              !isFinite(asset.size) ||
              asset.size < 0 ||
              asset.size > MAX_ASSET_BYTES ||
              asset.hashAlgorithm !== 'SHA-512' ||
              typeof asset.hash !== 'string' ||
              !/^[0-9a-f]{128}$/.test(asset.hash)
            ) {
              fail(new Error('Stored asset is invalid'));
              return;
            }
    
            setResult({
              ok: true,
              asset: asset
            });
          };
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
        crossContextCoordination: true,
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
      listRecords: listRecords,
      getVaultRevision: getVaultRevision,      
      commitBatch: commitBatch,
      saveAssetCollection: saveAssetCollection,
      getAssetCollection: getAssetCollection,
      listAssetCollections: listAssetCollections,
      getAsset: getAsset
    };

    return provider;
  }

  return {
    create: create
  };
})();

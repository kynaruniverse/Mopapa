'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.vaultDomainRepository = (function () {
  var CAPABILITIES = [
    'atomicBatches',
    'recordRevisions',
    'indexedQueries',
    'cursorPagination',
    'durableCommits',
    'crossContextCoordination',
    'stagedImports'
  ];

  var COLLECTION_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;

  function isObject(value) {
    return !!value &&
      typeof value === 'object' &&
      !Array.isArray(value);
  }

  function clone(value) {
    try {
      var text = JSON.stringify(value);

      if (typeof text !== 'string') {
        throw new Error('Not serializable');
      }

      return JSON.parse(text);
    } catch (error) {
      throw new TypeError('Repository values must be JSON serializable');
    }
  }

  function validId(value) {
    return typeof value === 'string' &&
      value.length > 0 &&
      value.length <= 256 &&
      value.trim() === value;
  }

  function validCollection(value) {
    return typeof value === 'string' &&
      COLLECTION_PATTERN.test(value);
  }

  function validCursor(value) {
    return typeof value === 'string' &&
      value.length > 0 &&
      value.length <= 4096;
  }

  function validatePageOptions(options) {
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
        validCursor(cursor)
      )
    ) {
      throw new TypeError('Invalid pagination options');
    }
  
    return {
      limit: limit,
      cursor: cursor
    };
  }

  function validRevision(value, allowNull) {
    return (
      allowNull &&
      value === null
    ) || (
      typeof value === 'string' &&
      value.length > 0 &&
      value.length <= 256 &&
      value.trim() === value
    );
  }

  function normaliseCapabilities(value) {
    if (!isObject(value)) {
      throw new TypeError('Repository capabilities are required');
    }

    var keys = Object.keys(value);
    var result = {};

    if (keys.length !== CAPABILITIES.length) {
      throw new TypeError('Repository capabilities are incomplete');
    }

    CAPABILITIES.forEach(function (name) {
      if (typeof value[name] !== 'boolean') {
        throw new TypeError(
          'Repository capability ' + name + ' must be boolean'
        );
      }

      result[name] = value[name];
    });

    keys.forEach(function (name) {
      if (CAPABILITIES.indexOf(name) === -1) {
        throw new TypeError(
          'Unknown repository capability: ' + name
        );
      }
    });

    if (
      result.recordRevisions &&
      !result.atomicBatches
    ) {
      throw new TypeError(
        'Record revisions require atomic batches'
      );
    }

    if (
      result.cursorPagination &&
      !result.indexedQueries
    ) {
      throw new TypeError(
        'Cursor pagination requires indexed queries'
      );
    }

    if (
      result.stagedImports &&
      !result.atomicBatches
    ) {
      throw new TypeError(
        'Staged imports require atomic batches'
      );
    }

    return result;
  }

  function validateQuery(options) {
    if (!isObject(options)) {
      throw new TypeError('Query options are required');
    }

    if (
      typeof options.index !== 'string' ||
      !options.index.trim()
    ) {
      throw new TypeError('A query index is required');
    }

    if (
      !Object.prototype.hasOwnProperty.call(options, 'equals')
    ) {
      throw new TypeError('An exact index value is required');
    }

    if (
      options.direction !== undefined &&
      options.direction !== 'next' &&
      options.direction !== 'previous'
    ) {
      throw new TypeError('Invalid query direction');
    }

    if (
      typeof options.limit !== 'number' ||
      !isFinite(options.limit) ||
      Math.floor(options.limit) !== options.limit ||
      options.limit < 1 ||
      options.limit > 100
    ) {
      throw new TypeError('Query limit must be between 1 and 100');
    }

    if (
      options.cursor !== undefined &&
      options.cursor !== null &&
      !validCursor(options.cursor)
    ) {
      throw new TypeError('Invalid query cursor');
    }

    return {
      index: options.index,
      equals: clone(options.equals),
      direction: options.direction || 'next',
      limit: options.limit,
      cursor: options.cursor === undefined
        ? null
        : options.cursor
    };
  }

  function validateBatch(batch) {
    if (
      !isObject(batch) ||
      !Array.isArray(batch.operations) ||
      !batch.operations.length ||
      batch.operations.length > 500
    ) {
      throw new TypeError(
        'A batch must contain between 1 and 500 operations'
      );
    }

    var operations = batch.operations.map(function (operation) {
      if (!isObject(operation)) {
        throw new TypeError('Invalid batch operation');
      }

      if (
        operation.type !== 'create' &&
        operation.type !== 'update' &&
        operation.type !== 'delete'
      ) {
        throw new TypeError('Unsupported batch operation type');
      }

      if (
        !validCollection(operation.collection) ||
        !validId(operation.id)
      ) {
        throw new TypeError(
          'Every operation requires a valid collection and record ID'
        );
      }

      if (
        !Object.prototype.hasOwnProperty.call(
          operation,
          'expectedRevision'
        ) ||
        !validRevision(
          operation.expectedRevision,
          operation.type === 'create'
        )
      ) {
        throw new TypeError('Invalid operation revision precondition');
      }

      if (
        operation.type === 'create' &&
        operation.expectedRevision !== null
      ) {
        throw new TypeError(
          'Create operations must require an absent record'
        );
      }

      if (
        operation.type !== 'create' &&
        operation.expectedRevision === null
      ) {
        throw new TypeError(
          'Update and delete operations require an existing revision'
        );
      }

      var result = {
        type: operation.type,
        collection: operation.collection,
        id: operation.id,
        expectedRevision: operation.expectedRevision
      };

      if (operation.type !== 'delete') {
        if (
          !isObject(operation.record) ||
          operation.record.id !== operation.id
        ) {
          throw new TypeError(
            'Written records must be objects with the matching ID'
          );
        }

        result.record = clone(operation.record);
      }

      return result;
    });

    var identities = Object.create(null);

    operations.forEach(function (operation) {
      var key = operation.collection + '\u0000' + operation.id;

      if (identities[key]) {
        throw new TypeError(
          'A batch cannot operate on the same record more than once'
        );
      }

      identities[key] = true;
    });

    return {
      operations: operations
    };
  }

  function validateRecordResult(result) {
    if (
      !isObject(result) ||
      result.ok !== true ||
      !Object.prototype.hasOwnProperty.call(result, 'record') ||
      !Object.prototype.hasOwnProperty.call(result, 'revision')
    ) {
      throw new TypeError('Provider returned an invalid record result');
    }

    if (result.record === null) {
      if (result.revision !== null) {
        throw new TypeError(
          'A missing record cannot have a revision'
        );
      }

      return {
        record: null,
        revision: null
      };
    }

    if (
      !isObject(result.record) ||
      !validId(result.record.id) ||
      !validRevision(result.revision, false)
    ) {
      throw new TypeError('Provider returned an invalid stored record');
    }

    return {
      record: clone(result.record),
      revision: result.revision
    };
  }

  function create(provider) {
    var required = [
      'open',
      'close',
      'getRecord',
      'queryRecords',
      'commitBatch'
    ];

    if (
      !isObject(provider) ||
      !validId(provider.id)
    ) {
      throw new TypeError('A valid repository provider is required');
    }

    required.forEach(function (name) {
      if (typeof provider[name] !== 'function') {
        throw new TypeError(
          'Repository provider is missing ' + name
        );
      }
    });

    var capabilities = normaliseCapabilities(
      provider.capabilities
    );

    if (
      capabilities.stagedImports &&
      (
        typeof provider.startImport !== 'function' ||
        typeof provider.appendImport !== 'function' ||
        typeof provider.finalizeImport !== 'function' ||
        typeof provider.abortImport !== 'function'
      )
    ) {
      throw new TypeError(
        'Staged import capability requires all import operations'
      );
    }

    var opened = false;
    var opening = null;
    var closing = null;
    var activeCalls = 0;
    var drainWaiters = [];

    function requireOpen() {
      if (!opened || closing) {
        return Promise.reject(
          new Error('Repository is not open')
        );
      }
    }

    function notifyDrained() {
      if (activeCalls !== 0) return;

      var waiters = drainWaiters;
      drainWaiters = [];

      waiters.forEach(function (resolve) {
        resolve();
      });
    }

    function waitForDrain() {
      if (activeCalls === 0) {
        return Promise.resolve();
      }

      return new Promise(function (resolve) {
        drainWaiters.push(resolve);
      });
    }

    function providerCall(method, args) {
      activeCalls++;

      return Promise.resolve()
        .then(function () {
          return provider[method].apply(provider, args);
        })
        .then(
          function (result) {
            activeCalls--;
            notifyDrained();
            return result;
          },
          function (error) {
            activeCalls--;
            notifyDrained();
            throw error;
          }
        );
    }

    function open() {
      if (closing) {
        return closing.then(open);
      }

      if (opened) {
        return Promise.resolve({
          ok: true,
          providerId: provider.id,
          capabilities: clone(capabilities)
        });
      }

      if (opening) return opening;

      opening = providerCall('open', []).then(function (result) {
        if (!result || result.ok !== true) {
          throw new Error('Repository provider failed to open');
        }

        opened = true;

        return {
          ok: true,
          providerId: provider.id,
          capabilities: clone(capabilities)
        };
      });

      opening = opening.then(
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

    function closeOpened() {
      return waitForDrain().then(function () {
        return Promise.resolve().then(function () {
          return provider.close();
        });
      }).then(function () {
        opened = false;
      });
    }

    function close() {
      if (closing) return closing;

      if (opening) {
        closing = opening.then(
          function () {
            return closeOpened();
          },
          function () {
            return undefined;
          }
        );
      } else if (opened) {
        closing = closeOpened();
      } else {
        return Promise.resolve();
      }

      closing = closing.then(
        function (result) {
          closing = null;
          return result;
        },
        function (error) {
          closing = null;
          throw error;
        }
      );

      return closing;
    }

    function get(collection, id) {
      var unavailable = requireOpen();
      if (unavailable) return unavailable;

      if (!validCollection(collection) || !validId(id)) {
        return Promise.reject(
          new TypeError('A valid collection and record ID are required')
        );
      }

      return providerCall('getRecord', [collection, id])
        .then(function (result) {
          var validated = validateRecordResult(result);

          if (
            validated.record !== null &&
            validated.record.id !== id
          ) {
            throw new TypeError(
              'Provider returned a record with the wrong ID'
            );
          }

          return validated;
        });
    }

    function query(collection, options) {
      var unavailable = requireOpen();
      if (unavailable) return unavailable;

      if (!validCollection(collection)) {
        return Promise.reject(
          new TypeError('A valid collection is required')
        );
      }

      var queryOptions;

      try {
        queryOptions = validateQuery(options);
      } catch (error) {
        return Promise.reject(error);
      }

      if (!capabilities.indexedQueries) {
        return Promise.reject(
          new Error('Indexed queries are not supported')
        );
      }

      if (
        queryOptions.cursor !== null &&
        !capabilities.cursorPagination
      ) {
        return Promise.reject(
          new Error('Cursor pagination is not supported')
        );
      }

      return providerCall(
        'queryRecords',
        [collection, queryOptions]
      ).then(function (result) {
        if (
          !isObject(result) ||
          result.ok !== true ||
          !Array.isArray(result.records) ||
          result.records.length > queryOptions.limit ||
          (
            result.nextCursor !== null &&
            !validCursor(result.nextCursor)
          )
        ) {
          throw new TypeError('Provider returned an invalid query result');
        }

        return {
          records: result.records.map(function (item) {
            if (
              !isObject(item) ||
              !Object.prototype.hasOwnProperty.call(item, 'record') ||
              !Object.prototype.hasOwnProperty.call(item, 'revision') ||
              !isObject(item.record) ||
              !validId(item.record.id) ||
              !validRevision(item.revision, false)
            ) {
              throw new TypeError(
                'Provider returned an invalid query record'
              );
            }

            return {
              record: clone(item.record),
              revision: item.revision
            };
          }),
          nextCursor: result.nextCursor
        };
      });
    }

    function listRecords(collection, options) {
      var unavailable = requireOpen();
      if (unavailable) return unavailable;
    
      if (!validCollection(collection)) {
        return Promise.reject(
          new TypeError('A valid collection is required')
        );
      }
    
      var page;
    
      try {
        page = validatePageOptions(options);
      } catch (error) {
        return Promise.reject(error);
      }
    
      if (typeof provider.listRecords !== 'function') {
        return Promise.reject(
          new Error('Record enumeration is unavailable')
        );
      }
    
      return providerCall(
        'listRecords',
        [collection, page]
      ).then(function (result) {
        if (
          !isObject(result) ||
          result.ok !== true ||
          !Array.isArray(result.records) ||
          result.records.length > page.limit ||
          !(
            result.nextCursor === null ||
            validCursor(result.nextCursor)
          )
        ) {
          throw new TypeError(
            'Provider returned an invalid record page'
          );
        }
    
        var seenIds = Object.create(null);
    
        var records = result.records.map(function (item) {
          if (
            !isObject(item) ||
            !isObject(item.record) ||
            !validId(item.record.id) ||
            !validRevision(item.revision, false)
          ) {
            throw new TypeError(
              'Provider returned an invalid enumerated record'
            );
          }
    
          if (seenIds[item.record.id]) {
            throw new TypeError(
              'Provider returned duplicate enumerated records'
            );
          }
    
          seenIds[item.record.id] = true;
    
          return {
            record: clone(item.record),
            revision: item.revision
          };
        });
    
        return {
          records: records,
          nextCursor: result.nextCursor
        };
      });
    }

    function listAssetCollections(options) {
      var unavailable = requireOpen();
      if (unavailable) return unavailable;
    
      var page;
    
      try {
        page = validatePageOptions(options);
      } catch (error) {
        return Promise.reject(error);
      }
    
      if (typeof provider.listAssetCollections !== 'function') {
        return Promise.reject(
          new Error('Asset collection enumeration is unavailable')
        );
      }
    
      return providerCall(
        'listAssetCollections',
        [page]
      ).then(function (result) {
        if (
          !isObject(result) ||
          result.ok !== true ||
          !Array.isArray(result.collections) ||
          result.collections.length > page.limit ||
          !(
            result.nextCursor === null ||
            validCursor(result.nextCursor)
          )
        ) {
          throw new TypeError(
            'Provider returned an invalid asset collection page'
          );
        }
    
        var seenIds = Object.create(null);
    
        var collections = result.collections.map(function (item) {
          if (
            !isObject(item) ||
            !validId(item.id) ||
            item.kind !== 'asset-collection' ||
            !Array.isArray(item.assetIds) ||
            typeof item.fileCount !== 'number' ||
            item.fileCount !== item.assetIds.length ||
            typeof item.totalSize !== 'number' ||
            !isFinite(item.totalSize) ||
            item.totalSize < 0
          ) {
            throw new TypeError(
              'Provider returned invalid asset collection metadata'
            );
          }
    
          if (seenIds[item.id]) {
            throw new TypeError(
              'Provider returned duplicate asset collections'
            );
          }
    
          seenIds[item.id] = true;
    
          return clone(item);
        });
    
        return {
          collections: collections,
          nextCursor: result.nextCursor
        };
      });
    }

    function getAsset(assetId) {
      var unavailable = requireOpen();
      if (unavailable) return unavailable;
    
      if (
        !validId(assetId) ||
        typeof provider.getAsset !== 'function'
      ) {
        return Promise.reject(
          new TypeError('Invalid or unavailable asset')
        );
      }
    
      return providerCall(
        'getAsset',
        [assetId]
      ).then(function (result) {
        if (
          !isObject(result) ||
          result.ok !== true ||
          !Object.prototype.hasOwnProperty.call(result, 'asset')
        ) {
          throw new TypeError(
            'Provider returned an invalid asset result'
          );
        }
    
        if (result.asset === null) {
          return { asset: null };
        }
    
        var asset = result.asset;
    
        if (
          !isObject(asset) ||
          asset.kind !== 'asset' ||
          asset.id !== assetId ||
          !validId(asset.collectionId) ||
          typeof asset.name !== 'string' ||
          typeof asset.mediaType !== 'string' ||
          typeof asset.size !== 'number' ||
          !isFinite(asset.size) ||
          asset.size < 0 ||
          typeof window.Blob !== 'function' ||
          !(asset.blob instanceof window.Blob) ||
          asset.blob.size !== asset.size ||
          asset.hashAlgorithm !== 'SHA-512' ||
          typeof asset.hash !== 'string' ||
          !/^[0-9a-f]{128}$/.test(asset.hash)
        ) {
          throw new TypeError(
            'Provider returned invalid asset data'
          );
        }
    
        return {
          asset: asset
        };
      });
    }

    function commitBatch(batch) {
      var unavailable = requireOpen();
      if (unavailable) return unavailable;

      if (!capabilities.atomicBatches) {
        return Promise.reject(
          new Error('Atomic batches are not supported')
        );
      }

      var submitted;

      try {
        submitted = validateBatch(batch);
      } catch (error) {
        return Promise.reject(error);
      }

      if (
        !capabilities.recordRevisions &&
        submitted.operations.some(function (operation) {
          return operation.expectedRevision !== null;
        })
      ) {
        return Promise.reject(
          new Error('Record revision preconditions are not supported')
        );
      }

      return providerCall('commitBatch', [clone(submitted)])
        .then(function (result) {
          if (
            !isObject(result) ||
            typeof result.ok !== 'boolean'
          ) {
            throw new TypeError('Provider returned an invalid batch result');
          }

          if (result.ok === false) {
            if (
              typeof result.reason !== 'string' ||
              !result.reason.trim()
            ) {
              throw new TypeError(
                'Provider returned an invalid batch failure'
              );
            }

            return {
              ok: false,
              reason: result.reason
            };
          }

          if (
            !validRevision(result.commitRevision, false) ||
            !Array.isArray(result.results) ||
            result.results.length !== submitted.operations.length
          ) {
            throw new TypeError(
              'Provider returned an invalid committed batch'
            );
          }

          var results = result.results.map(function (item, index) {
            if (
              !isObject(item) ||
              item.collection !== submitted.operations[index].collection ||
              item.id !== submitted.operations[index].id ||
              (
                submitted.operations[index].type === 'delete'
                  ? item.revision !== null
                  : !validRevision(item.revision, false)
              )
            ) {
              throw new TypeError(
                'Provider returned an invalid operation result'
              );
            }

            return {
              collection: item.collection,
              id: item.id,
              revision: item.revision === undefined
                ? null
                : item.revision
            };
          });

          return {
            ok: true,
            commitRevision: result.commitRevision,
            results: results
          };
        });
    }

    function getVaultRevision() {
      var unavailable = requireOpen();
      if (unavailable) return unavailable;

      if (typeof provider.getVaultRevision !== 'function') {
        return Promise.reject(
          new Error('Vault revision tracking is unavailable')
        );
      }

      return providerCall('getVaultRevision', [])
        .then(function (result) {
          if (
            !isObject(result) ||
            result.ok !== true ||
            !validRevision(result.revision, false) ||
            typeof result.sequence !== 'number' ||
            !Number.isSafeInteger(result.sequence) ||
            result.sequence < 0
          ) {
            throw new TypeError(
              'Provider returned an invalid vault revision'
            );
          }

          if (
            result.revision !==
            'idb-commit-' + result.sequence
          ) {
            throw new TypeError(
              'Provider returned inconsistent vault revision metadata'
            );
          }

          return {
            revision: result.revision,
            sequence: result.sequence
          };
        });
    }
    
    function saveAssetCollection(collection, assets) {
      var unavailable = requireOpen();
      if (unavailable) return unavailable;

      if (
        typeof provider.saveAssetCollection !== 'function' ||
        !isObject(collection) ||
        !Array.isArray(assets)
      ) {
        return Promise.reject(
          new TypeError('Asset collection storage is unavailable or invalid')
        );
      }

      var submittedCollection = {
        id: collection.id,
        kind: collection.kind,
        createdAt: collection.createdAt,
        name: collection.name,
        assetIds: collection.assetIds.slice(),
        totalSize: collection.totalSize,
        fileCount: collection.fileCount
      };

      if (collection.source !== undefined) {
        submittedCollection.source = collection.source;
      }

      var submittedAssets = assets.map(function (asset) {
        return {
          id: asset.id,
          kind: asset.kind,
          collectionId: asset.collectionId,
          name: asset.name,
          mediaType: asset.mediaType,
          size: asset.size,
          lastModified: asset.lastModified,
          hashAlgorithm: asset.hashAlgorithm,
          hash: asset.hash,
          blob: asset.blob
        };
      });

      return providerCall(
        'saveAssetCollection',
        [submittedCollection, submittedAssets]
      );
    }

    function getAssetCollection(collectionId) {
      var unavailable = requireOpen();
      if (unavailable) return unavailable;

      if (
        !validId(collectionId) ||
        typeof provider.getAssetCollection !== 'function'
      ) {
        return Promise.reject(
          new TypeError('Invalid or unavailable asset collection')
        );
      }

      return providerCall(
        'getAssetCollection',
        [collectionId]
      ).then(function (result) {
        if (
          !isObject(result) ||
          result.ok !== true ||
          !Array.isArray(result.assets) ||
          !(
            result.collection === null ||
            (
              isObject(result.collection) &&
              result.collection.id === collectionId
            )
          ) ||
          (
            result.collection === null &&
            result.assets.length !== 0
          )
        ) {
          throw new TypeError(
            'Provider returned an invalid asset collection'
          );
        }

        return result;
      });
    }
    
    function importCall(method, args) {
      var unavailable = requireOpen();
      if (unavailable) return unavailable;

      if (!capabilities.stagedImports) {
        return Promise.reject(
          new Error('Staged imports are not supported')
        );
      }

      return providerCall(method, args);
    }

    function startImport(metadata) {
      if (
        !isObject(metadata) ||
        !validId(metadata.idempotencyKey)
      ) {
        return Promise.reject(
          new TypeError(
            'Import metadata requires a valid idempotency key'
          )
        );
      }

      return importCall('startImport', [clone(metadata)])
        .then(function (result) {
          if (
            !isObject(result) ||
            result.ok !== true ||
            !validId(result.importId)
          ) {
            throw new TypeError(
              'Provider returned an invalid import handle'
            );
          }

          return { importId: result.importId };
        });
    }

    function appendImport(importId, chunkId, records) {
      if (
        !validId(importId) ||
        !validId(chunkId) ||
        !Array.isArray(records) ||
        !records.length ||
        records.length > 500
      ) {
        return Promise.reject(
          new TypeError('Invalid import chunk')
        );
      }

      var copied;

      try {
        copied = clone(records);
      } catch (error) {
        return Promise.reject(error);
      }

      return importCall(
        'appendImport',
        [importId, chunkId, copied]
      ).then(function (result) {
        if (!isObject(result) || result.ok !== true) {
          throw new Error('Import chunk was not accepted');
        }

        return { ok: true };
      });
    }

    function finalizeImport(importId) {
      if (!validId(importId)) {
        return Promise.reject(new TypeError('Invalid import ID'));
      }

      return importCall('finalizeImport', [importId])
        .then(function (result) {
          if (!isObject(result) || typeof result.ok !== 'boolean') {
            throw new TypeError('Invalid import finalisation result');
          }

          if (result.ok === false) {
            return {
              ok: false,
              reason: result.reason || 'import-finalisation-failed'
            };
          }

          if (!validRevision(result.commitRevision, false)) {
            throw new TypeError('Invalid import commit revision');
          }

          return {
            ok: true,
            commitRevision: result.commitRevision
          };
        });
    }

    function abortImport(importId) {
      if (!validId(importId)) {
        return Promise.reject(new TypeError('Invalid import ID'));
      }

      return importCall('abortImport', [importId])
        .then(function (result) {
          if (!result || result.ok !== true) {
            throw new Error('Import could not be aborted');
          }

          return { ok: true };
        });
    }

    return {
      id: function () {
        return provider.id;
      },
      capabilities: function () {
        return clone(capabilities);
      },
      open: open,
      close: close,
      get: get,
      query: query,
      listRecords: listRecords,
      commitBatch: commitBatch,
      getVaultRevision: getVaultRevision,
      saveAssetCollection: saveAssetCollection,
      getAssetCollection: getAssetCollection,
      listAssetCollections: listAssetCollections,
      getAsset: getAsset,
      startImport: startImport,
      appendImport: appendImport,
      finalizeImport: finalizeImport,
      abortImport: abortImport
    };
  }

  return {
    create: create
  };
})();
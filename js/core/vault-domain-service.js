
'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.vaultDomainService = (function () {
  function isObject(value) {
    return !!value &&
      typeof value === 'object' &&
      !Array.isArray(value);
  }

  function validId(value) {
    return typeof value === 'string' &&
      value.length > 0 &&
      value.length <= 256 &&
      value.trim() === value;
  }

  function validRevision(value, allowNull) {
    return (
      allowNull &&
      value === null
    ) || validId(value);
  }

  function create(repository, model) {
    if (
      !isObject(repository) ||
      typeof repository.open !== 'function' ||
      typeof repository.close !== 'function' ||
      typeof repository.get !== 'function' ||
      typeof repository.query !== 'function' ||
      typeof repository.commitBatch !== 'function'
    ) {
      throw new TypeError('A compatible domain repository is required');
    }

    if (
      !isObject(model) ||
      typeof model.collectionNames !== 'function' ||
      typeof model.indexFields !== 'function' ||
      typeof model.validateRecord !== 'function'
    ) {
      throw new TypeError('A compatible record model is required');
    }

    var collections = model.collectionNames();

    function knownCollection(collection) {
      return (
        typeof collection === 'string' &&
        collections.indexOf(collection) !== -1
      );
    }

    function validateStoredRecord(collection, record) {
      var result = model.validateRecord(collection, record);

      if (!result || result.ok !== true) {
        throw new TypeError(
          'Stored record violates the GREGOIR domain model'
        );
      }

      return record;
    }

    function open() {
      return repository.open();
    }

    function close() {
      return repository.close();
    }

    function get(collection, id) {
      if (!knownCollection(collection) || !validId(id)) {
        return Promise.reject(
          new TypeError('A valid domain collection and record ID are required')
        );
      }

      return repository.get(collection, id).then(function (result) {
        if (
          !isObject(result) ||
          !Object.prototype.hasOwnProperty.call(result, 'record') ||
          !Object.prototype.hasOwnProperty.call(result, 'revision')
        ) {
          throw new TypeError('Repository returned an invalid domain record');
        }

        if (result.record === null) {
          if (result.revision !== null) {
            throw new TypeError(
              'Missing domain records must not have a revision'
            );
          }

          return result;
        }

        if (
          !isObject(result.record) ||
          result.record.id !== id ||
          !validRevision(result.revision, false)
        ) {
          throw new TypeError('Repository returned invalid domain record metadata');
        }

        validateStoredRecord(collection, result.record);

        return result;
      });
    }


    function query(collection, options) {
      if (!knownCollection(collection)) {
        return Promise.reject(
          new TypeError('Unknown GREGOIR domain collection')
        );
      }

      if (
        !isObject(options) ||
        typeof options.index !== 'string' ||
        model.indexFields(collection).indexOf(options.index) === -1
      ) {
        return Promise.reject(
          new TypeError('Query index is not permitted by the domain model')
        );
      }

      return repository.query(collection, options).then(function (result) {
        if (
          !isObject(result) ||
          !Array.isArray(result.records) ||
          !(
            result.nextCursor === null ||
            (
              typeof result.nextCursor === 'string' &&
              result.nextCursor.length > 0 &&
              result.nextCursor.length <= 4096
            )
          )
        ) {
          throw new TypeError('Repository returned an invalid domain query');
        }

        if (
          typeof options.limit !== 'number' ||
          !isFinite(options.limit) ||
          Math.floor(options.limit) !== options.limit ||
          options.limit < 1 ||
          options.limit > 100 ||
          result.records.length > options.limit
        ) {
          throw new TypeError(
            'Repository returned an invalid domain query page size'
          );
        }

        var seenIds = Object.create(null);

        result.records.forEach(function (item) {
          if (
            !isObject(item) ||
            !isObject(item.record) ||
            !validId(item.record.id) ||
            !validRevision(item.revision, false)
          ) {
            throw new TypeError('Repository returned an invalid query record');
          }

          if (seenIds[item.record.id]) {
            throw new TypeError(
              'Repository returned a duplicate domain query record'
            );
          }

          seenIds[item.record.id] = true;

          if (item.record[options.index] !== options.equals) {
            throw new TypeError(
              'Repository returned a record outside the requested index query'
            );
          }

          validateStoredRecord(collection, item.record);
        });

        return result;
      });
    }

    function validateBatchResult(result, batch) {
      if (!isObject(result) || typeof result.ok !== 'boolean') {
        throw new TypeError(
          'Repository returned an invalid domain batch result'
        );
      }

      if (!result.ok) {
        if (
          typeof result.reason !== 'string' ||
          !result.reason.trim()
        ) {
          throw new TypeError(
            'Repository returned an invalid domain batch failure'
          );
        }

        return result;
      }

      if (
        !validRevision(result.commitRevision, false) ||
        !Array.isArray(result.results) ||
        result.results.length !== batch.operations.length
      ) {
        throw new TypeError(
          'Repository returned invalid domain batch metadata'
        );
      }

      batch.operations.forEach(function (operation, index) {
        var item = result.results[index];

        if (
          !isObject(item) ||
          item.collection !== operation.collection ||
          item.id !== operation.id ||
          !validRevision(
            item.revision,
            operation.type === 'delete'
          ) ||
          (
            operation.type === 'delete' &&
            item.revision !== null
          )
        ) {
          throw new TypeError(
            'Repository returned an invalid domain batch operation result'
          );
        }
      });

      return result;
    }

    function listRecords(collection, options) {
      if (!knownCollection(collection)) {
        return Promise.reject(
          new TypeError('Unknown GREGOIR domain collection')
        );
      }
    
      if (typeof repository.listRecords !== 'function') {
        return Promise.reject(
          new Error('Domain record enumeration is unavailable')
        );
      }
    
      return repository.listRecords(collection, options)
        .then(function (result) {
          if (
            !isObject(result) ||
            !Array.isArray(result.records) ||
            !(
              result.nextCursor === null ||
              (
                typeof result.nextCursor === 'string' &&
                result.nextCursor.length > 0 &&
                result.nextCursor.length <= 4096
              )
            )
          ) {
            throw new TypeError(
              'Repository returned an invalid domain record page'
            );
          }
    
          var seenIds = Object.create(null);
    
          result.records.forEach(function (item) {
            if (
              !isObject(item) ||
              !isObject(item.record) ||
              !validId(item.record.id) ||
              !validRevision(item.revision, false)
            ) {
              throw new TypeError(
                'Repository returned an invalid enumerated domain record'
              );
            }
    
            if (seenIds[item.record.id]) {
              throw new TypeError(
                'Repository returned duplicate domain records'
              );
            }
    
            seenIds[item.record.id] = true;
    
            validateStoredRecord(collection, item.record);
          });
    
          return result;
        });
    }

    function listAssetCollections(options) {
      if (typeof repository.listAssetCollections !== 'function') {
        return Promise.reject(
          new Error('Asset collection enumeration is unavailable')
        );
      }
    
      return repository.listAssetCollections(options);
    }

    function getAsset(assetId) {
      if (
        !validId(assetId) ||
        typeof repository.getAsset !== 'function'
      ) {
        return Promise.reject(
          new TypeError('Invalid or unavailable asset')
        );
      }
    
      return repository.getAsset(assetId);
    }

    function commitBatch(batch) {
      if (
        !isObject(batch) ||
        !Array.isArray(batch.operations) ||
        !batch.operations.length
      ) {
        return Promise.reject(
          new TypeError('A non-empty domain batch is required')
        );
      }

      for (var i = 0; i < batch.operations.length; i++) {
        var operation = batch.operations[i];

        if (
          !isObject(operation) ||
          !knownCollection(operation.collection)
        ) {
          return Promise.reject(
            new TypeError('Batch contains an unknown domain collection')
          );
        }

        if (!validId(operation.id)) {
          return Promise.reject(
            new TypeError('Batch contains an invalid domain record ID')
          );
        }

        for (var j = 0; j < i; j++) {
          var previous = batch.operations[j];

          if (
            previous.collection === operation.collection &&
            previous.id === operation.id
          ) {
            return Promise.reject(
              new TypeError(
                'Batch contains duplicate domain record targets'
              )
            );
          }
        }

        if (
          operation.type !== 'create' &&
          operation.type !== 'update' &&
          operation.type !== 'delete'
        ) {
          return Promise.reject(
            new TypeError('Batch contains an unsupported operation')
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
          ) ||
          (
            operation.type === 'create' &&
            operation.expectedRevision !== null
          )
        ) {
          return Promise.reject(
            new TypeError('Batch contains an invalid expected revision')
          );
        }

        if (operation.type !== 'delete') {
          if (
            !isObject(operation.record) ||
            !validId(operation.record.id) ||
            operation.record.id !== operation.id
          ) {
            return Promise.reject(
              new TypeError('Batch contains an invalid domain record')
            );
          }

          var validation = model.validateRecord(
            operation.collection,
            operation.record
          );

          if (!validation || validation.ok !== true) {
            return Promise.reject(
              new TypeError(
                'Batch record violates the GREGOIR domain model: ' +
                (validation && validation.reason
                  ? validation.reason
                  : 'invalid-record')
              )
            );
          }
        }
      }

      return repository.commitBatch(batch).then(function (result) {
        return validateBatchResult(result, batch);
      });
    }

    function getVaultRevision() {
      if (typeof repository.getVaultRevision !== 'function') {
        return Promise.reject(
          new Error('Vault revision tracking is unavailable')
        );
      }

      return repository.getVaultRevision().then(function (result) {
        if (
          !isObject(result) ||
          !validRevision(result.revision, false) ||
          typeof result.sequence !== 'number' ||
          !Number.isSafeInteger(result.sequence) ||
          result.sequence < 0 ||
          result.revision !== 'idb-commit-' + result.sequence
        ) {
          throw new TypeError(
            'Repository returned invalid vault revision metadata'
          );
        }

        return {
          revision: result.revision,
          sequence: result.sequence
        };
      });
    }
    
    function saveAssetCollection(collection, assets) {
      if (
        typeof repository.saveAssetCollection !== 'function' ||
        !isObject(collection) ||
        !Array.isArray(assets)
      ) {
        return Promise.reject(
          new TypeError('Asset collection storage is unavailable or invalid')
        );
      }

      return repository.saveAssetCollection(collection, assets);
    }

    function getAssetCollection(collectionId) {
      if (
        !validId(collectionId) ||
        typeof repository.getAssetCollection !== 'function'
      ) {
        return Promise.reject(
          new TypeError('Invalid or unavailable asset collection')
        );
      }

      return repository.getAssetCollection(collectionId);
    }
    
    return {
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
      getAsset: getAsset
    };
  }

  return {
    create: create
  };
})();

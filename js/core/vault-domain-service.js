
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
          !Object.prototype.hasOwnProperty.call(result, 'record')
        ) {
          throw new TypeError('Repository returned an invalid domain record');
        }

        if (result.record === null) {
          return result;
        }

        if (
          !isObject(result.record) ||
          result.record.id !== id
        ) {
          throw new TypeError('Repository returned the wrong domain record');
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
          !Array.isArray(result.records)
        ) {
          throw new TypeError('Repository returned an invalid domain query');
        }

        result.records.forEach(function (item) {
          if (
            !isObject(item) ||
            !isObject(item.record) ||
            !validId(item.record.id)
          ) {
            throw new TypeError('Repository returned an invalid query record');
          }

          validateStoredRecord(collection, item.record);
        });

        return result;
      });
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

      return repository.commitBatch(batch);
    }

    return {
      open: open,
      close: close,
      get: get,
      query: query,
      commitBatch: commitBatch
    };
  }

  return {
    create: create
  };
})();

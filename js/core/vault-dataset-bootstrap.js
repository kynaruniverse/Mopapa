
'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.vaultDatasetBootstrap = (function () {
  var MANIFEST_COLLECTION = 'system';
  var MANIFEST_ID = 'dataset-manifest';
  var DATA_MODEL_VERSION = 1;
  var FORMAT = 'gregoir-domain-vault';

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

  function createDatasetId(host) {
    if (
      !host ||
      !host.crypto ||
      typeof host.crypto.getRandomValues !== 'function'
    ) {
      throw new Error(
        'Secure random generation is required to initialise a dataset'
      );
    }

    var bytes = new Uint8Array(16);

    host.crypto.getRandomValues(bytes);

    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;

    var hex = [];

    for (var i = 0; i < bytes.length; i++) {
      hex.push(('0' + bytes[i].toString(16)).slice(-2));
    }

    return (
      hex.slice(0, 4).join('') + '-' +
      hex.slice(4, 6).join('') + '-' +
      hex.slice(6, 8).join('') + '-' +
      hex.slice(8, 10).join('') + '-' +
      hex.slice(10, 16).join('')
    );
  }

  function validateManifest(record) {
    if (
      !isObject(record) ||
      record.id !== MANIFEST_ID ||
      record.kind !== 'dataset-manifest' ||
      record.format !== FORMAT ||
      !validId(record.datasetId) ||
      typeof record.dataModelVersion !== 'number' ||
      !isFinite(record.dataModelVersion) ||
      Math.floor(record.dataModelVersion) !== record.dataModelVersion ||
      record.dataModelVersion < 1 ||
      typeof record.createdAt !== 'string' ||
      !isFinite(Date.parse(record.createdAt))
    ) {
      return {
        ok: false,
        reason: 'invalid-dataset-manifest'
      };
    }

    if (record.dataModelVersion > DATA_MODEL_VERSION) {
      return {
        ok: false,
        reason: 'unsupported-data-model-version',
        dataModelVersion: record.dataModelVersion
      };
    }

    if (record.dataModelVersion < DATA_MODEL_VERSION) {
      return {
        ok: false,
        reason: 'data-model-migration-required',
        dataModelVersion: record.dataModelVersion
      };
    }

    return {
      ok: true,
      datasetId: record.datasetId,
      dataModelVersion: record.dataModelVersion
    };
  }

  function create(repository, host) {
    host = host || window;

    if (
      !repository ||
      typeof repository.get !== 'function' ||
      typeof repository.commitBatch !== 'function'
    ) {
      throw new TypeError(
        'A compatible domain repository is required'
      );
    }

    function readManifest() {
      return repository.get(
        MANIFEST_COLLECTION,
        MANIFEST_ID
      ).then(function (result) {
        if (!result || !Object.prototype.hasOwnProperty.call(
          result,
          'record'
        )) {
          throw new Error(
            'Repository returned an invalid dataset manifest result'
          );
        }

        if (result.record === null) {
          return {
            exists: false
          };
        }

        var validation = validateManifest(result.record);

        if (!validation.ok) {
          return validation;
        }

        return {
          ok: true,
          exists: true,
          created: false,
          datasetId: validation.datasetId,
          dataModelVersion: validation.dataModelVersion,
          revision: result.revision
        };
      });
    }

    function initialise() {
      return readManifest().then(function (current) {
        if (current.exists === true || current.ok === false) {
          return current;
        }

        var manifest = {
          id: MANIFEST_ID,
          kind: 'dataset-manifest',
          format: FORMAT,
          datasetId: createDatasetId(host),
          dataModelVersion: DATA_MODEL_VERSION,
          createdAt: new Date().toISOString()
        };

        return repository.commitBatch({
          operations: [{
            type: 'create',
            collection: MANIFEST_COLLECTION,
            id: MANIFEST_ID,
            expectedRevision: null,
            record: manifest
          }]
        }).then(function (result) {
          if (result && result.ok === true) {
            return {
              ok: true,
              exists: true,
              created: true,
              datasetId: manifest.datasetId,
              dataModelVersion: DATA_MODEL_VERSION,
              revision: result.results[0].revision
            };
          }

          if (
            result &&
            result.ok === false &&
            result.reason === 'record-exists'
          ) {
            return readManifest();
          }

          return {
            ok: false,
            reason: result && result.reason
              ? result.reason
              : 'dataset-initialisation-failed'
          };
        });
      });
    }

    return {
      initialise: initialise
    };
  }

  return {
    create: create,
    dataModelVersion: function () {
      return DATA_MODEL_VERSION;
    }
  };
})();

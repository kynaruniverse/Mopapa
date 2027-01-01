
'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.vaultRuntime = (function () {
  function isObject(value) {
    return !!value &&
      typeof value === 'object' &&
      !Array.isArray(value);
  }

  function create(host, options) {
    host = host || window;
    options = options || {};

    if (!isObject(options)) {
      throw new TypeError('Vault runtime options must be an object');
    }

    Object.keys(options).forEach(function (key) {
      if (key !== 'databaseName' && key !== 'version') {
        throw new TypeError(
          'Unknown vault runtime option: ' + key
        );
      }
    });

    var namespace = host.Gregoir;

    if (
      !namespace ||
      !namespace.vaultRecordModel ||
      !namespace.indexedDBDomainRepository ||
      !namespace.vaultDomainRepository ||
      !namespace.vaultDomainService ||
      !namespace.vaultInitialization
    ) {
      throw new Error(
        'GREGOIR vault runtime dependencies are unavailable'
      );
    }

    var providerOptions = {
      indexFields: namespace.vaultRecordModel.indexFields,
      validateRecord: namespace.vaultRecordModel.validateRecord
    };

    if (options.databaseName !== undefined) {
      providerOptions.databaseName = options.databaseName;
    }

    if (options.version !== undefined) {
      providerOptions.version = options.version;
    }

    var provider =
      namespace.indexedDBDomainRepository.create(
        host,
        providerOptions
      );

    var repository =
      namespace.vaultDomainRepository.create(provider);

    var service =
      namespace.vaultDomainService.create(
        repository,
        namespace.vaultRecordModel
      );

    var initialization =
      namespace.vaultInitialization.create(
        service,
        host
      );

    return {
      initialise: function () {
        return initialization.initialise();
      },

      close: function () {
        return initialization.close();
      },

      service: service
    };
  }

  return {
    create: create
  };
})();

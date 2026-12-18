
'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.vaultInitialization = (function () {
  function create(repository, host) {
    host = host || window;

    if (
      !repository ||
      typeof repository.open !== 'function' ||
      typeof repository.close !== 'function' ||
      typeof repository.get !== 'function' ||
      typeof repository.commitBatch !== 'function'
    ) {
      throw new TypeError(
        'A compatible domain repository is required'
      );
    }

    if (
      !Gregoir.vaultDatasetBootstrap ||
      typeof Gregoir.vaultDatasetBootstrap.create !== 'function'
    ) {
      throw new Error('Dataset bootstrap is unavailable');
    }

    var bootstrap =
      Gregoir.vaultDatasetBootstrap.create(repository, host);

    var opened = false;
    var operation = null;
    var ready = null;
    var closing = null;

    function closeRepository() {
      if (!opened) {
        return Promise.resolve();
      }

      return Promise.resolve()
        .then(function () {
          return repository.close();
        })
        .then(function () {
          opened = false;
        });
    }

    function closeAfterFailure(error) {
      if (!opened) {
        throw error;
      }

      return closeRepository().then(
        function () {
          throw error;
        },
        function (closeError) {
          error.cleanupError = closeError;
          throw error;
        }
      );
    }

    function initialiseRepository() {
      return Promise.resolve()
        .then(function () {
          return repository.open();
        })
        .then(function (result) {
          if (!result || result.ok !== true) {
            return {
              ok: false,
              reason: 'repository-open-failed'
            };
          }

          opened = true;

          return bootstrap.initialise().then(function (dataset) {
            if (dataset && dataset.ok === true) {
              ready = {
                ok: true,
                repository: repository,
                dataset: dataset
              };

              return ready;
            }

            return closeRepository().then(function () {
              return dataset || {
                ok: false,
                reason: 'dataset-initialisation-failed'
              };
            });
          }, closeAfterFailure);
        });
    }

    function initialise() {
      if (closing) {
        return closing.then(initialise);
      }

      if (ready) {
        return Promise.resolve(ready);
      }

      if (operation) {
        return operation;
      }

      operation = initialiseRepository();

      operation = operation.then(
        function (result) {
          operation = null;
          return result;
        },
        function (error) {
          operation = null;
          throw error;
        }
      );

      return operation;
    }

    function close() {
      if (closing) {
        return closing;
      }

      if (operation) {
        return operation.then(
          function () {
            return close();
          },
          function () {
            return close();
          }
        );
      }

      if (!opened) {
        ready = null;
        return Promise.resolve();
      }

      closing = closeRepository().then(
        function () {
          ready = null;
          closing = null;
        },
        function (error) {
          closing = null;
          throw error;
        }
      );

      return closing;
    }

    return {
      initialise: initialise,
      close: close
    };
  }

  return {
    create: create
  };
})();


var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.applicationLifecycle = (function () {
  var FINAL_STATES = [
    'ready',
    'readonly',
    'degraded'
  ];

  function create(options) {
    options = options || {};

    if (
      typeof options.prepare !== 'function' ||
      typeof options.hydrate !== 'function' ||
      typeof options.activate !== 'function'
    ) {
      throw new TypeError(
        'Application lifecycle requires prepare, hydrate and activate functions'
      );
    }

    var state = 'idle';
    var attempt = 0;
    var operation = null;
    var failureMessage = null;

    function status() {
      return {
        state: state,
        attempt: attempt,
        failureMessage: failureMessage
      };
    }

    function notify(nextState, message) {
      state = nextState;
      failureMessage = message || null;

      if (typeof options.onStateChange === 'function') {
        try {
          options.onStateChange(status());
        } catch (error) {
          // A status-rendering failure must not change startup behaviour.
        }
      }
    }

    function start(context) {
      if (operation) {
        return operation;
      }

      if (state !== 'idle') {
        return Promise.reject(
          new Error('Application lifecycle cannot restart in this state')
        );
      }

      attempt++;

      notify('preparing');

      operation = Promise.resolve()
        .then(function () {
          return options.prepare(context);
        })
        .then(function () {
          notify('hydrating');
          return options.hydrate(context);
        })
        .then(function (hydrated) {
          notify('activating');

          return Promise.resolve(
            options.activate(context, hydrated)
          ).then(function (activated) {
            var finalState = typeof options.classify === 'function'
              ? options.classify(context, hydrated, activated)
              : 'ready';

            if (FINAL_STATES.indexOf(finalState) === -1) {
              throw new Error(
                'Application lifecycle returned an invalid final state'
              );
            }

            notify(finalState);

            return status();
          });
        })
        .catch(function (error) {
          notify(
            'failed',
            'Application startup could not complete safely.'
          );

          throw error;
        });

      return operation;
    }

    return {
      start: start,
      status: status
    };
  }

  return {
    create: create
  };
})();

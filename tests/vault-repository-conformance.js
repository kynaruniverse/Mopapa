'use strict';

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createMemoryBackend(initialValue) {
  return {
    revision: 'memory-0',
    sequence: 0,
    value: clone(initialValue || {
      entries: []
    }),
    failNextCommit: null
  };
}

function createInMemoryProvider(backend) {
  var opened = false;

  if (
    !backend ||
    typeof backend.revision !== 'string' ||
    typeof backend.sequence !== 'number' ||
    !backend.value
  ) {
    throw new TypeError('A valid shared memory backend is required');
  }

  return {
    id: 'conformance-memory-provider',

    capabilities: {
      atomicCommit: true,
      consistentSnapshots: true,
      revisionPreconditions: true,
      durableCommits: false,
      crossContextCoordination: false
    },

    open: function () {
      opened = true;

      return Promise.resolve({
        ok: true
      });
    },

    readSnapshot: function () {
      if (!opened) {
        return Promise.reject(
          new Error('Provider is not open')
        );
      }

      return Promise.resolve({
        ok: true,
        revision: backend.revision,
        value: clone(backend.value)
      });
    },

    commit: function (expectedRevision, value) {
      if (!opened) {
        return Promise.reject(
          new Error('Provider is not open')
        );
      }

      if (expectedRevision !== backend.revision) {
        return Promise.resolve({
          ok: false,
          reason: 'revision-conflict'
        });
      }

      var failureMode = backend.failNextCommit;
      backend.failNextCommit = null;

      if (failureMode === 'before-stage') {
        return Promise.resolve({
          ok: false,
          reason: 'injected-before-stage'
        });
      }

      var stagedValue;

      try {
        stagedValue = clone(value);
      } catch (error) {
        return Promise.reject(error);
      }

      if (failureMode === 'after-stage') {
        return Promise.resolve({
          ok: false,
          reason: 'injected-after-stage'
        });
      }

      var nextSequence = backend.sequence + 1;
      var nextRevision = 'memory-' + nextSequence;

      backend.value = stagedValue;
      backend.sequence = nextSequence;
      backend.revision = nextRevision;

      return Promise.resolve({
        ok: true,
        revision: nextRevision
      });
    },

    close: function () {
      opened = false;

      return Promise.resolve();
    }
  };
}

function createFailureController(backend) {
  if (!backend) {
    throw new TypeError('A shared test backend is required');
  }

  return {
    failNextCommit: function (mode) {
      if (
        mode !== 'before-stage' &&
        mode !== 'after-stage'
      ) {
        throw new TypeError('Unknown commit failure mode');
      }

      backend.failNextCommit = mode;
    }
  };
}

async function run(
  createRepository,
  assert,
  failureController
) {
  if (
    typeof createRepository !== 'function' ||
    !assert
  ) {
    throw new TypeError(
      'Repository factory and assertion library are required'
    );
  }

  var first = createRepository();
  var second = createRepository();

  var capabilities = first.capabilities();

  if (
    Object.prototype.hasOwnProperty.call(capabilities, 'durableCommits') ||
    capabilities.crossContextCoordination
  ) {
    throw new Error(
      'This suite does not verify crash durability or genuine cross-context coordination'
    );
  }

  var result = {
    snapshotIsolationChecks: 0,
    atomicRevisionChecks: 0,
    failureSafetyChecks: 0,
    postFailureRecoveryChecks: 0
  };

  await first.open();
  await second.open();

  try {
    var initial = await first.readSnapshot();

    assert.strictEqual(
      typeof initial.revision,
      'string'
    );

    var originalSnapshot = JSON.stringify(
      initial.value
    );

    initial.value.entries.push({
      id: 'detached-test-entry',
      text: 'Must not reach the backend'
    });

    var isolated = await second.readSnapshot();

    assert.strictEqual(
      JSON.stringify(isolated.value),
      originalSnapshot
    );

    result.snapshotIsolationChecks++;

    if (
      capabilities.atomicCommit &&
      capabilities.revisionPreconditions
    ) {
      var submitted = {
        entries: [
          {
            id: 'submitted-entry',
            text: 'Original submitted value'
          }
        ]
      };

      var submittedCommit = first.commit(
        initial.revision,
        submitted
      );

      submitted.entries[0].text =
        'Changed after submission';

      var submittedResult = await submittedCommit;

      assert.strictEqual(
        submittedResult.ok,
        true
      );

      var afterSubmission = await second.readSnapshot();

      assert.strictEqual(
        afterSubmission.value.entries[0].text,
        'Original submitted value'
      );

      var firstView = await first.readSnapshot();
      var secondView = await second.readSnapshot();

      assert.strictEqual(
        firstView.revision,
        secondView.revision
      );

      var candidateA = {
        entries: [
          {
            id: 'candidate-a',
            text: 'First competing commit'
          }
        ]
      };

      var candidateB = {
        entries: [
          {
            id: 'candidate-b',
            text: 'Second competing commit'
          }
        ]
      };

      var competingResults = await Promise.all([
        first.commit(
          firstView.revision,
          candidateA
        ),
        second.commit(
          secondView.revision,
          candidateB
        )
      ]);

      var successful = competingResults.filter(
        function (item) {
          return item.ok === true;
        }
      );

      var rejected = competingResults.filter(
        function (item) {
          return item.ok === false;
        }
      );

      assert.strictEqual(successful.length, 1);
      assert.strictEqual(rejected.length, 1);

      assert.strictEqual(
        rejected[0].reason,
        'revision-conflict'
      );

      var finalSnapshot = await first.readSnapshot();

      var winningId =
        successful[0] === competingResults[0]
          ? 'candidate-a'
          : 'candidate-b';

      assert.strictEqual(
        finalSnapshot.value.entries[0].id,
        winningId
      );

      var staleResult = await first.commit(
        initial.revision,
        {
          entries: []
        }
      );

      assert.strictEqual(staleResult.ok, false);
      assert.strictEqual(
        staleResult.reason,
        'revision-conflict'
      );

      result.atomicRevisionChecks++;

      if (
        failureController &&
        typeof failureController.failNextCommit === 'function'
      ) {
        var failureModes = [
          'before-stage',
          'after-stage'
        ];

        for (var i = 0; i < failureModes.length; i++) {
          var beforeFailure = await first.readSnapshot();

          var failedValue = {
            entries: [
              {
                id: 'failed-' + failureModes[i],
                text: 'Must not be published'
              }
            ]
          };

          failureController.failNextCommit(
            failureModes[i]
          );

          var failedCommit = await first.commit(
            beforeFailure.revision,
            failedValue
          );

          assert.strictEqual(
            failedCommit.ok,
            false
          );

          assert.strictEqual(
            failedCommit.reason,
            'injected-' + failureModes[i]
          );

          var afterFailure = await second.readSnapshot();

          assert.strictEqual(
            afterFailure.revision,
            beforeFailure.revision
          );

          assert.strictEqual(
            JSON.stringify(afterFailure.value),
            JSON.stringify(beforeFailure.value)
          );

          result.failureSafetyChecks++;
        }

        var recoveryBase = await first.readSnapshot();

        var recoveryValue = {
          entries: [
            {
              id: 'post-failure-recovery',
              text: 'Commit after injected failures'
            }
          ]
        };

        var recoveryResult = await first.commit(
          recoveryBase.revision,
          recoveryValue
        );

        assert.strictEqual(
          recoveryResult.ok,
          true
        );

        var recoveredSnapshot = await second.readSnapshot();

        assert.strictEqual(
          recoveredSnapshot.revision,
          recoveryResult.revision
        );

        assert.strictEqual(
          recoveredSnapshot.value.entries[0].id,
          'post-failure-recovery'
        );

        result.postFailureRecoveryChecks++;
      }
    }
  } finally {
    await first.close();
    await second.close();
  }

  return result;
}

module.exports = {
  createMemoryBackend: createMemoryBackend,
  createInMemoryProvider: createInMemoryProvider,
  createFailureController: createFailureController,
  run: run
};
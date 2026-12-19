'use strict';

// Legacy snapshot bridge coverage. Keep isolated until asynchronous
// domain startup and persistence replace the LocalStorage snapshot path.
const vaultRepositoryConformance =
  require('./vault-repository-conformance');

module.exports = function registerLegacyVaultSnapshotTests(
  test,
  boot,
  assert
) {
  test('vault repository contract rejects incomplete providers and invalid capabilities', function () {
    const w = boot();

    assert.throws(function () {
      w.Gregoir.vaultRepositoryContract.create({});
    }, /complete vault repository provider is required/);

    const methods = {
      id: 'test-provider',
      open: function () {
        return Promise.resolve({ ok: true });
      },
      readSnapshot: function () {},
      commit: function () {},
      close: function () {},
      capabilities: {
        atomicCommit: true,
        consistentSnapshots: true,
        revisionPreconditions: true,
        durableCommits: true,
        crossContextCoordination: true
      }
    };

    const invalid = [
      Object.assign({}, methods, {
        capabilities: {}
      }),
      Object.assign({}, methods, {
        capabilities: Object.assign({}, methods.capabilities, {
          atomicCommit: 'yes'
        })
      }),
      Object.assign({}, methods, {
        capabilities: Object.assign({}, methods.capabilities, {
          unknownCapability: true
        })
      }),
      Object.assign({}, methods, {
        capabilities: Object.assign({}, methods.capabilities, {
          atomicCommit: false
        })
      }),
      Object.assign({}, methods, {
        capabilities: Object.assign({}, methods.capabilities, {
          revisionPreconditions: false
        })
      })
    ];

    invalid.forEach(function (provider) {
      assert.throws(function () {
        w.Gregoir.vaultRepositoryContract.create(provider);
      });
    });
  });

  test('vault repository contract requires opening before reads and commits', async function () {
    const w = boot();

    const provider = {
      id: 'test-provider',
      capabilities: {
        atomicCommit: true,
        consistentSnapshots: true,
        revisionPreconditions: true,
        durableCommits: true,
        crossContextCoordination: true
      },
      open: function () {
        return Promise.resolve({ ok: true });
      },
      readSnapshot: function () {
        return Promise.resolve({
          ok: true,
          revision: 'rev-1',
          value: { entries: [] }
        });
      },
      commit: function () {
        return Promise.resolve({
          ok: true,
          revision: 'rev-2'
        });
      },
      close: function () {
        return Promise.resolve();
      }
    };

    const repository =
      w.Gregoir.vaultRepositoryContract.create(provider);

    await assert.rejects(
      repository.readSnapshot(),
      /not open/
    );

    await assert.rejects(
      repository.commit(null, { entries: [] }),
      /not open/
    );

    const opened = await repository.open();

    assert.strictEqual(opened.ok, true);
    assert.strictEqual(opened.providerId, 'test-provider');
    assert.strictEqual(
      opened.capabilities.atomicCommit,
      true
    );
  });

  test('vault repository contract shares concurrent opens and exposes detached capabilities', async function () {
    const w = boot();

    let openCount = 0;
    let releaseOpen;

    const capabilities = {
      atomicCommit: true,
      consistentSnapshots: true,
      revisionPreconditions: true,
      durableCommits: true,
      crossContextCoordination: true
    };

    const provider = {
      id: 'test-provider',
      capabilities: capabilities,
      open: function () {
        openCount++;

        return new Promise(function (resolve) {
          releaseOpen = resolve;
        });
      },
      readSnapshot: function () {},
      commit: function () {},
      close: function () {
        return Promise.resolve();
      }
    };

    const repository =
      w.Gregoir.vaultRepositoryContract.create(provider);

    const first = repository.open();
    const second = repository.open();

    assert.strictEqual(openCount, 0);

    await Promise.resolve();

    assert.strictEqual(openCount, 1);

    releaseOpen({ ok: true });

    await Promise.all([first, second]);

    const exposed = repository.capabilities();

    exposed.atomicCommit = false;

    assert.strictEqual(
      repository.capabilities().atomicCommit,
      true
    );

    assert.strictEqual(openCount, 1);
  });

  test('vault repository contract returns detached consistent snapshot values', async function () {
    const w = boot();

    const source = {
      entries: [
        { id: 'entry-1', text: 'Original' }
      ]
    };

    const provider = {
      id: 'snapshot-provider',
      capabilities: {
        atomicCommit: true,
        consistentSnapshots: true,
        revisionPreconditions: true,
        durableCommits: true,
        crossContextCoordination: true
      },
      open: function () {
        return Promise.resolve({ ok: true });
      },
      readSnapshot: function () {
        return Promise.resolve({
          ok: true,
          revision: 'revision-1',
          value: source
        });
      },
      commit: function () {},
      close: function () {
        return Promise.resolve();
      }
    };

    const repository =
      w.Gregoir.vaultRepositoryContract.create(provider);

    await repository.open();

    const snapshot = await repository.readSnapshot();

    snapshot.value.entries[0].text = 'Changed';

    assert.strictEqual(
      source.entries[0].text,
      'Original'
    );

    assert.strictEqual(snapshot.revision, 'revision-1');
  });

  test('vault repository contract detaches commit values and preserves revision conflicts', async function () {
    const w = boot();

    let receivedRevision = null;
    let receivedValue = null;

    const provider = {
      id: 'commit-provider',
      capabilities: {
        atomicCommit: true,
        consistentSnapshots: true,
        revisionPreconditions: true,
        durableCommits: true,
        crossContextCoordination: true
      },
      open: function () {
        return Promise.resolve({ ok: true });
      },
      readSnapshot: function () {},
      commit: function (expectedRevision, value) {
        receivedRevision = expectedRevision;
        receivedValue = value;

        return Promise.resolve({
          ok: false,
          reason: 'revision-conflict'
        });
      },
      close: function () {
        return Promise.resolve();
      }
    };

    const repository =
      w.Gregoir.vaultRepositoryContract.create(provider);

    await repository.open();

    const value = {
      entries: [
        { id: 'entry-1', text: 'Before' }
      ]
    };

    const result = await repository.commit(
      'revision-1',
      value
    );

    value.entries[0].text = 'After';

    assert.strictEqual(receivedRevision, 'revision-1');
    assert.strictEqual(
      receivedValue.entries[0].text,
      'Before'
    );

    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.reason, 'revision-conflict');
  });

  test('vault repository contract rejects malformed snapshots and commit results', async function () {
    const w = boot();

    let snapshot = {
      ok: true,
      revision: 'revision-1',
      value: { entries: [] }
    };

    let commitResult = {
      ok: true,
      revision: 'revision-2'
    };

    const provider = {
      id: 'validation-provider',
      capabilities: {
        atomicCommit: true,
        consistentSnapshots: true,
        revisionPreconditions: true,
        durableCommits: true,
        crossContextCoordination: true
      },
      open: function () {
        return Promise.resolve({ ok: true });
      },
      readSnapshot: function () {
        return Promise.resolve(snapshot);
      },
      commit: function () {
        return Promise.resolve(commitResult);
      },
      close: function () {
        return Promise.resolve();
      }
    };

    const repository =
      w.Gregoir.vaultRepositoryContract.create(provider);

    await repository.open();

    snapshot = {
      ok: true,
      revision: '',
      value: {}
    };

    await assert.rejects(
      repository.readSnapshot(),
      /invalid snapshot/
    );

    snapshot = {
      ok: true,
      revision: 'revision-1',
      value: []
    };

    await assert.rejects(
      repository.readSnapshot(),
      /invalid snapshot/
    );

    commitResult = {
      ok: true,
      revision: ''
    };

    await assert.rejects(
      repository.commit('revision-1', { entries: [] }),
      /invalid committed revision/
    );

    await assert.rejects(
      repository.commit('', { entries: [] }),
      /Invalid expected vault revision/
    );

    await assert.rejects(
      repository.commit('revision-1', []),
      /vault state object is required/
    );
  });

  test('vault repository contract closes providers and blocks later operations', async function () {
    const w = boot();

    let closeCount = 0;

    const provider = {
      id: 'close-provider',
      capabilities: {
        atomicCommit: true,
        consistentSnapshots: true,
        revisionPreconditions: true,
        durableCommits: true,
        crossContextCoordination: true
      },
      open: function () {
        return Promise.resolve({ ok: true });
      },
      readSnapshot: function () {
        return Promise.resolve({
          ok: true,
          revision: 'revision-1',
          value: { entries: [] }
        });
      },
      commit: function () {
        return Promise.resolve({
          ok: true,
          revision: 'revision-2'
        });
      },
      close: function () {
        closeCount++;

        return Promise.resolve();
      }
    };

    const repository =
      w.Gregoir.vaultRepositoryContract.create(provider);

    await repository.open();
    await repository.close();

    assert.strictEqual(closeCount, 1);

    await assert.rejects(
      repository.readSnapshot(),
      /not open/
    );

    await repository.open();

    assert.strictEqual(closeCount, 1);
  });

  test('legacy vault provider declares no unsupported persistence guarantees', async function () {
    const w = boot();
    w.Gregoir.store.load();

    const repository =
      w.Gregoir.legacyVaultRepositoryProvider.create(
        w.Gregoir.store
      );

    const opened = await repository.open();

    assert.strictEqual(opened.ok, true);

    const capabilities = repository.capabilities();

    assert.strictEqual(capabilities.atomicCommit, false);
    assert.strictEqual(capabilities.consistentSnapshots, false);
    assert.strictEqual(capabilities.revisionPreconditions, false);
    assert.strictEqual(capabilities.durableCommits, false);
    assert.strictEqual(capabilities.crossContextCoordination, false);
    assert.strictEqual(Object.keys(capabilities).length, 5);
  });

  test('legacy vault provider requires the store to load before reading', async function () {
    const w = boot();

    const repository =
      w.Gregoir.legacyVaultRepositoryProvider.create(
        w.Gregoir.store
      );

    await repository.open();

    await assert.rejects(
      repository.readSnapshot(),
      /not-loaded/
    );
  });

  test('legacy vault provider returns detached persisted snapshots, not unsaved mutations', async function () {
    const w = boot();

    w.Gregoir.store.load();

    w.Gregoir.store.data().entries.push({
      id: 'unsaved-entry',
      text: 'Not yet committed'
    });

    const repository =
      w.Gregoir.legacyVaultRepositoryProvider.create(
        w.Gregoir.store
      );

    await repository.open();

    const initial = await repository.readSnapshot();

    assert.strictEqual(
      initial.value.entries.length,
      0
    );

    initial.value.entries.push({
      id: 'external-mutation',
      text: 'Must not affect the store'
    });

    const second = await repository.readSnapshot();

    assert.strictEqual(
      second.value.entries.length,
      0
    );

    assert.strictEqual(
      w.Gregoir.store.data().entries.length,
      1
    );

    assert.strictEqual(
      w.Gregoir.store.save(),
      true
    );

    const committed = await repository.readSnapshot();

    assert.strictEqual(
      committed.value.entries.length,
      1
    );

    assert.strictEqual(
      committed.value.entries[0].id,
      'unsaved-entry'
    );

    assert.notStrictEqual(
      initial.revision,
      committed.revision
    );
  });

  test('legacy vault provider rejects snapshots after an external storage change', async function () {
    const w = boot();

    w.Gregoir.store.load();

    const repository =
      w.Gregoir.legacyVaultRepositoryProvider.create(
        w.Gregoir.store
      );

    await repository.open();

    await repository.readSnapshot();

    w.localStorage.setItem(
      'gregoir.v1',
      JSON.stringify({
        schemaVersion: 3,
        entries: [],
        learned: {},
        customRooms: [],
        ask: {
          aliases: [],
          boosts: {},
          unanswered: []
        },
        conversations: [],
        messages: []
      })
    );

    await assert.rejects(
      repository.readSnapshot(),
      /external-change/
    );
  });

  test('legacy vault provider reports storage read failures', async function () {
    const w = boot();

    w.Gregoir.store.load();

    const repository =
      w.Gregoir.legacyVaultRepositoryProvider.create(
        w.Gregoir.store
      );

    await repository.open();

    w.localStorage.getItem = function () {
      throw new Error('simulated read failure');
    };

    await assert.rejects(
      repository.readSnapshot(),
      /storage/
    );
  });

  test('legacy vault provider refuses commits without changing stored data', async function () {
    const w = boot();

    w.Gregoir.store.load();

    w.Gregoir.store.data().entries.push({
      id: 'existing-entry',
      text: 'Existing data'
    });

    assert.strictEqual(
      w.Gregoir.store.save(),
      true
    );

    const before = w.localStorage.getItem('gregoir.v1');

    const repository =
      w.Gregoir.legacyVaultRepositoryProvider.create(
        w.Gregoir.store
      );

    await repository.open();

    const result = await repository.commit(
      'legacy-readonly-1',
      {
        schemaVersion: 3,
        entries: []
      }
    );

    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.reason, 'read-only');

    assert.strictEqual(
      w.localStorage.getItem('gregoir.v1'),
      before
    );
  });

  test('legacy vault provider supports closing and reopening', async function () {
    const w = boot();

    w.Gregoir.store.load();

    const repository =
      w.Gregoir.legacyVaultRepositoryProvider.create(
        w.Gregoir.store
      );

    await repository.open();

    const first = await repository.readSnapshot();

    assert.strictEqual(first.value.entries.length, 0);

    await repository.close();

    await assert.rejects(
      repository.readSnapshot(),
      /not open/
    );

    await repository.open();

    const second = await repository.readSnapshot();

    assert.strictEqual(second.value.entries.length, 0);
  });

  test('vault repository provider conformance verifies atomic revisions and snapshot isolation', async function () {
    const w = boot();

    const backend =
      vaultRepositoryConformance.createMemoryBackend({
        entries: []
      });

    const failureController =
      vaultRepositoryConformance.createFailureController(
        backend
      );

    function createRepository() {
      const provider =
        vaultRepositoryConformance.createInMemoryProvider(
          backend
        );

      return w.Gregoir.vaultRepositoryContract.create(
        provider
      );
    }

    const result =
      await vaultRepositoryConformance.run(
        createRepository,
        assert,
        failureController
      );

    assert.strictEqual(
      result.snapshotIsolationChecks,
      1
    );

    assert.strictEqual(
      result.atomicRevisionChecks,
      1
    );

    assert.strictEqual(
      result.failureSafetyChecks,
      2
    );

    assert.strictEqual(
      result.postFailureRecoveryChecks,
      1
    );
  });

  test('vault repository bootstrap verifies the real legacy store snapshot without changing storage', async function () {
    const w = boot();

    w.Gregoir.store.load();
    w.Gregoir.store.migrate();

    const originalData = w.Gregoir.store.data();
    const originalRaw = w.localStorage.getItem('gregoir.v1');

    const result =
      await w.Gregoir.vaultRepositoryBootstrap
        .verifyLegacySnapshot(w.Gregoir.store);

    assert.strictEqual(result.ok, true);

    assert.strictEqual(
      result.providerId,
      'legacy-localstorage-readonly'
    );

    assert.strictEqual(
      typeof result.revision,
      'string'
    );

    assert.strictEqual(result.schemaVersion, 3);
    assert.strictEqual(result.entryCount, 0);
    assert.strictEqual(result.conversationCount, 0);
    assert.strictEqual(result.messageCount, 0);

    assert.strictEqual(
      result.capabilities.atomicCommit,
      false
    );

    assert.strictEqual(
      result.capabilities.durableCommits,
      false
    );

    assert.strictEqual(
      w.Gregoir.store.data(),
      originalData
    );

    assert.strictEqual(
      w.localStorage.getItem('gregoir.v1'),
      originalRaw
    );
  });

  test('vault repository bootstrap rejects a persisted snapshot changed outside the loaded store', async function () {
    const w = boot();

    w.Gregoir.store.load();
    w.Gregoir.store.migrate();

    w.localStorage.setItem(
      'gregoir.v1',
      JSON.stringify({
        externallyChanged: true
      })
    );

    const result =
      await w.Gregoir.vaultRepositoryBootstrap
        .verifyLegacySnapshot(w.Gregoir.store);

    assert.strictEqual(result.ok, false);

    assert.strictEqual(
      result.reason,
      'snapshot-unavailable'
    );
  });
};
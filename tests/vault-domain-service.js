
'use strict';

const assertVaultDomainService = require('assert');

module.exports = function registerVaultDomainServiceTests(test, boot) {
  const timestamp = '2026-12-18T10:00:00.000Z';

  function sourceRecord(id, extra) {
    return Object.assign({
      id: id,
      kind: 'source-record',
      schemaVersion: 2,
      createdAt: timestamp,
      updatedAt: timestamp,
      provenance: {
        origin: 'user',
        capturedAt: timestamp
      },
      sourceType: 'note',
      title: 'Original source note',
      content: 'Original user-supplied content'
    }, extra || {});
  }

  function createRepository() {
    const calls = {
      get: 0,
      query: 0,
      commitBatch: 0,
      getVaultRevision: 0      
    };

    const repository = {
      open: function () {
        return Promise.resolve({ ok: true });
      },

      close: function () {
        return Promise.resolve();
      },

      get: function () {
        calls.get++;

        return Promise.resolve({
          record: null,
          revision: null
        });
      },
      
      getVaultRevision: function () {
        calls.getVaultRevision++;

        return Promise.resolve({
          revision: 'idb-commit-7',
          sequence: 7
        });
      },
      
      query: function () {
        calls.query++;

        return Promise.resolve({
          records: [],
          nextCursor: null
        });
      },

      commitBatch: function (batch) {
        calls.commitBatch++;

        return Promise.resolve({
          ok: true,
          commitRevision: 'commit-1',
          results: batch.operations.map(function (operation) {
            return {
              collection: operation.collection,
              id: operation.id,
              revision: operation.type === 'delete'
                ? null
                : 'revision-1'
            };
          })
        });
      }
    };

    return {
      repository: repository,
      calls: calls
    };
  }

  test(
    'domain service exposes validated read-only vault revision metadata',
    async function () {
      const w = boot({});
      const setup = createRepository();

      const service = w.Gregoir.vaultDomainService.create(
        setup.repository,
        w.Gregoir.vaultRecordModel
      );

      const result = await service.getVaultRevision();

      assertVaultDomainService.deepStrictEqual(
        JSON.parse(JSON.stringify(result)),
        {
          revision: 'idb-commit-7',
          sequence: 7
        }
      );

      assertVaultDomainService.strictEqual(
        setup.calls.getVaultRevision,
        1
      );
    }
  );

  test(
    'domain service rejects inconsistent vault revision metadata',
    async function () {
      const w = boot({});
      const setup = createRepository();

      setup.repository.getVaultRevision = function () {
        return Promise.resolve({
          revision: 'idb-commit-8',
          sequence: 7
        });
      };

      const service = w.Gregoir.vaultDomainService.create(
        setup.repository,
        w.Gregoir.vaultRecordModel
      );

      await assertVaultDomainService.rejects(
        service.getVaultRevision(),
        /invalid vault revision metadata/i
      );
    }
  );
  
  test('domain service rejects incomplete dependencies', function () {
    const w = boot({});
    const create = w.Gregoir.vaultDomainService.create;

    assertVaultDomainService.throws(function () {
      create({}, w.Gregoir.vaultRecordModel);
    }, /repository/i);

    assertVaultDomainService.throws(function () {
      create(createRepository().repository, {});
    }, /record model/i);
  });

  test('domain service rejects unknown collections before repository access', async function () {
    const w = boot({});
    const setup = createRepository();
    const service = w.Gregoir.vaultDomainService.create(
      setup.repository,
      w.Gregoir.vaultRecordModel
    );

    await assertVaultDomainService.rejects(
      service.get('unknown', 'record-1'),
      /domain collection/i
    );

    await assertVaultDomainService.rejects(
      service.query('unknown', {
        index: 'kind',
        equals: 'source-record',
        limit: 10
      }),
      /domain collection/i
    );

    assertVaultDomainService.strictEqual(setup.calls.get, 0);
    assertVaultDomainService.strictEqual(setup.calls.query, 0);
  });

  test('domain service rejects queries outside the collection index policy', async function () {
    const w = boot({});
    const setup = createRepository();
    const service = w.Gregoir.vaultDomainService.create(
      setup.repository,
      w.Gregoir.vaultRecordModel
    );

    await assertVaultDomainService.rejects(
      service.query('sources', {
        index: 'content',
        equals: 'private content',
        limit: 10
      }),
      /index is not permitted/i
    );

    assertVaultDomainService.strictEqual(setup.calls.query, 0);
  });

  test('domain service rejects invalid records before repository writes', async function () {
    const w = boot({});
    const setup = createRepository();
    const service = w.Gregoir.vaultDomainService.create(
      setup.repository,
      w.Gregoir.vaultRecordModel
    );

    await assertVaultDomainService.rejects(
      service.commitBatch({
        operations: [{
          type: 'create',
          collection: 'sources',
          id: 'source-1',
          expectedRevision: null,
          record: sourceRecord('source-1', {
            content: '   '
          })
        }]
      }),
      /violates the GREGOIR domain model/i
    );

    assertVaultDomainService.strictEqual(
      setup.calls.commitBatch,
      0
    );
  });

  test('domain service rejects malformed and oversized notes before repository writes', async function () {
    const w = boot({});
    const setup = createRepository();
    const service = w.Gregoir.vaultDomainService.create(
      setup.repository,
      w.Gregoir.vaultRecordModel
    );

    const invalidNotes = [
      { title: '' },
      { title: '   ' },
      { title: 'T'.repeat(161) },
      { content: 'C'.repeat(10001) },
      { content: { text: 'Invalid note content' } }
    ];

    for (let i = 0; i < invalidNotes.length; i++) {
      await assertVaultDomainService.rejects(
        service.commitBatch({
          operations: [{
            type: 'create',
            collection: 'sources',
            id: 'invalid-note-' + i,
            expectedRevision: null,
            record: sourceRecord(
              'invalid-note-' + i,
              invalidNotes[i]
            )
          }]
        }),
        /violates the GREGOIR domain model/i
      );
    }

    assertVaultDomainService.strictEqual(
      setup.calls.commitBatch,
      0
    );
  });
  
  test('domain service rejects invalid operation IDs before repository writes', async function () {
    const w = boot({});
    const setup = createRepository();
    const service = w.Gregoir.vaultDomainService.create(
      setup.repository,
      w.Gregoir.vaultRecordModel
    );

    const invalidIds = [
      '',
      ' ',
      ' source-1',
      'source-1 ',
      'x'.repeat(257)
    ];

    for (const id of invalidIds) {
      await assertVaultDomainService.rejects(
        service.commitBatch({
          operations: [{
            type: 'delete',
            collection: 'sources',
            id: id,
            expectedRevision: null
          }]
        }),
        /invalid domain record ID/i
      );
    }

    await assertVaultDomainService.rejects(
      service.commitBatch({
        operations: [{
          type: 'delete',
          collection: 'sources',
          expectedRevision: null
        }]
      }),
      /invalid domain record ID/i
    );

    assertVaultDomainService.strictEqual(
      setup.calls.commitBatch,
      0
    );
  });

  test('domain service rejects duplicate record targets before repository writes', async function () {
    const w = boot({});
    const setup = createRepository();
    const service = w.Gregoir.vaultDomainService.create(
      setup.repository,
      w.Gregoir.vaultRecordModel
    );

    await assertVaultDomainService.rejects(
      service.commitBatch({
        operations: [
          {
            type: 'create',
            collection: 'sources',
            id: 'source-1',
            expectedRevision: null,
            record: sourceRecord('source-1')
          },
          {
            type: 'update',
            collection: 'sources',
            id: 'source-1',
            expectedRevision: 'revision-1',
            record: sourceRecord('source-1')
          }
        ]
      }),
      /duplicate domain record targets/i
    );

    assertVaultDomainService.strictEqual(
      setup.calls.commitBatch,
      0
    );
  });

  test('domain service permits batches targeting different records', async function () {
    const w = boot({});
    const setup = createRepository();
    const service = w.Gregoir.vaultDomainService.create(
      setup.repository,
      w.Gregoir.vaultRecordModel
    );

    const result = await service.commitBatch({
      operations: [
        {
          type: 'create',
          collection: 'sources',
          id: 'source-1',
          expectedRevision: null,
          record: sourceRecord('source-1')
        },
        {
          type: 'create',
          collection: 'sources',
          id: 'source-2',
          expectedRevision: null,
          record: sourceRecord('source-2')
        }
      ]
    });

    assertVaultDomainService.strictEqual(result.ok, true);
    assertVaultDomainService.strictEqual(
      setup.calls.commitBatch,
      1
    );
  });

  test('domain service permits the same ID in different collections', async function () {
    const w = boot({});
    const setup = createRepository();
    const service = w.Gregoir.vaultDomainService.create(
      setup.repository,
      w.Gregoir.vaultRecordModel
    );

    const result = await service.commitBatch({
      operations: [
        {
          type: 'create',
          collection: 'sources',
          id: 'shared-id',
          expectedRevision: null,
          record: sourceRecord('shared-id')
        },
        {
          type: 'create',
          collection: 'knowledge',
          id: 'shared-id',
          expectedRevision: null,
          record: {
            id: 'shared-id',
            kind: 'knowledge-record',
            schemaVersion: 2,
            createdAt: timestamp,
            updatedAt: timestamp,
            provenance: {
              origin: 'user',
              capturedAt: timestamp
            },
            statement: 'A valid knowledge statement',
            status: 'candidate'
          }
        }
      ]
    });

    assertVaultDomainService.strictEqual(result.ok, true);
    assertVaultDomainService.strictEqual(
      setup.calls.commitBatch,
      1
    );
    assertVaultDomainService.strictEqual(
      result.results.length,
      2
    );
  });
  
  test('domain service delegates valid domain records to the repository', async function () {
    const w = boot({});
    const setup = createRepository();
    const service = w.Gregoir.vaultDomainService.create(
      setup.repository,
      w.Gregoir.vaultRecordModel
    );

    const result = await service.commitBatch({
      operations: [{
        type: 'create',
        collection: 'sources',
        id: 'source-1',
        expectedRevision: null,
        record: sourceRecord('source-1')
      }]
    });

    assertVaultDomainService.strictEqual(result.ok, true);
    assertVaultDomainService.strictEqual(
      setup.calls.commitBatch,
      1
    );
  });

  test('domain service validates records returned by repository reads', async function () {
    const w = boot({});
    const setup = createRepository();

    setup.repository.get = function () {
      return Promise.resolve({
        record: sourceRecord('source-1', {
          content: '   '
        }),
        revision: 'revision-1'
      });
    };

    const service = w.Gregoir.vaultDomainService.create(
      setup.repository,
      w.Gregoir.vaultRecordModel
    );

    await assertVaultDomainService.rejects(
      service.get('sources', 'source-1'),
      /violates the GREGOIR domain model/i
    );
  });

  test('domain service validates records returned by repository queries', async function () {
    const w = boot({});
    const setup = createRepository();

    setup.repository.query = function () {
      return Promise.resolve({
        records: [{
          record: sourceRecord('source-1', {
            content: '   '
          }),
          revision: 'revision-1'
        }],
        nextCursor: null
      });
    };

    const service = w.Gregoir.vaultDomainService.create(
      setup.repository,
      w.Gregoir.vaultRecordModel
    );

    await assertVaultDomainService.rejects(
      service.query('sources', {
        index: 'kind',
        equals: 'source-record',
        limit: 10
      }),
      /violates the GREGOIR domain model/i
    );
  });

  test('domain service rejects query results that violate query boundaries', async function () {
    const w = boot({});
    const model = w.Gregoir.vaultRecordModel;

    const validRecord = sourceRecord('source-1');

    const scenarios = [
      {
        name: 'record with a different indexed value',
        limit: 10,
        records: [{
          record: sourceRecord('source-1', {
            kind: 'different-kind'
          }),
          revision: 'revision-1'
        }],
        message: /outside the requested index query/i
      },
      {
        name: 'duplicate record IDs',
        limit: 10,
        records: [
          {
            record: validRecord,
            revision: 'revision-1'
          },
          {
            record: sourceRecord('source-1'),
            revision: 'revision-2'
          }
        ],
        message: /duplicate domain query record/i
      },
      {
        name: 'page larger than the requested limit',
        limit: 1,
        records: [
          {
            record: sourceRecord('source-1'),
            revision: 'revision-1'
          },
          {
            record: sourceRecord('source-2'),
            revision: 'revision-2'
          }
        ],
        message: /invalid domain query page size/i
      }
    ];

    for (const scenario of scenarios) {
      const setup = createRepository();

      setup.repository.query = function () {
        return Promise.resolve({
          records: scenario.records,
          nextCursor: null
        });
      };

      const service = w.Gregoir.vaultDomainService.create(
        setup.repository,
        model
      );

      await assertVaultDomainService.rejects(
        service.query('sources', {
          index: 'kind',
          equals: 'source-record',
          limit: scenario.limit
        }),
        scenario.message,
        scenario.name
      );
    }
  });
  
  test('domain service rejects missing-record results with a revision', async function () {
    const w = boot({});
    const setup = createRepository();

    setup.repository.get = function () {
      return Promise.resolve({
        record: null,
        revision: 'unexpected-revision'
      });
    };

    const service = w.Gregoir.vaultDomainService.create(
      setup.repository,
      w.Gregoir.vaultRecordModel
    );

    await assertVaultDomainService.rejects(
      service.get('sources', 'source-1'),
      /must not have a revision/i
    );
  });

  test('domain service rejects records without valid revisions', async function () {
    const w = boot({});
    const setup = createRepository();

    setup.repository.get = function () {
      return Promise.resolve({
        record: sourceRecord('source-1'),
        revision: null
      });
    };

    const service = w.Gregoir.vaultDomainService.create(
      setup.repository,
      w.Gregoir.vaultRecordModel
    );

    await assertVaultDomainService.rejects(
      service.get('sources', 'source-1'),
      /invalid domain record metadata/i
    );
  });

  test('domain service rejects query results without valid revisions', async function () {
    const w = boot({});
    const setup = createRepository();

    setup.repository.query = function () {
      return Promise.resolve({
        records: [{
          record: sourceRecord('source-1'),
          revision: null
        }],
        nextCursor: null
      });
    };

    const service = w.Gregoir.vaultDomainService.create(
      setup.repository,
      w.Gregoir.vaultRecordModel
    );

    await assertVaultDomainService.rejects(
      service.query('sources', {
        index: 'kind',
        equals: 'source-record',
        limit: 10
      }),
      /invalid query record/i
    );
  });

  test('domain service rejects malformed successful batch results', async function () {
    const w = boot({});
    const setup = createRepository();

    setup.repository.commitBatch = function () {
      return Promise.resolve({
        ok: true,
        commitRevision: 'commit-1',
        results: []
      });
    };

    const service = w.Gregoir.vaultDomainService.create(
      setup.repository,
      w.Gregoir.vaultRecordModel
    );

    await assertVaultDomainService.rejects(
      service.commitBatch({
        operations: [{
          type: 'create',
          collection: 'sources',
          id: 'source-1',
          expectedRevision: null,
          record: sourceRecord('source-1')
        }]
      }),
      /invalid domain batch metadata/i
    );
  });

  test('domain service rejects batch results for the wrong record', async function () {
    const w = boot({});
    const setup = createRepository();

    setup.repository.commitBatch = function () {
      return Promise.resolve({
        ok: true,
        commitRevision: 'commit-1',
        results: [{
          collection: 'sources',
          id: 'different-record',
          revision: 'revision-1'
        }]
      });
    };

    const service = w.Gregoir.vaultDomainService.create(
      setup.repository,
      w.Gregoir.vaultRecordModel
    );

    await assertVaultDomainService.rejects(
      service.commitBatch({
        operations: [{
          type: 'create',
          collection: 'sources',
          id: 'source-1',
          expectedRevision: null,
          record: sourceRecord('source-1')
        }]
      }),
      /invalid domain batch operation result/i
    );
  });

  test('domain service rejects malformed repository failure results', async function () {
    const w = boot({});
    const setup = createRepository();

    setup.repository.commitBatch = function () {
      return Promise.resolve({
        ok: false
      });
    };

    const service = w.Gregoir.vaultDomainService.create(
      setup.repository,
      w.Gregoir.vaultRecordModel
    );

    await assertVaultDomainService.rejects(
      service.commitBatch({
        operations: [{
          type: 'create',
          collection: 'sources',
          id: 'source-1',
          expectedRevision: null,
          record: sourceRecord('source-1')
        }]
      }),
      /invalid domain batch failure/i
    );
  });

  test('domain service rejects malformed expected revisions before repository writes', async function () {
    const w = boot({});
    const setup = createRepository();
    const service = w.Gregoir.vaultDomainService.create(
      setup.repository,
      w.Gregoir.vaultRecordModel
    );

    await assertVaultDomainService.rejects(
      service.commitBatch({
        operations: [{
          type: 'update',
          collection: 'sources',
          id: 'source-1',
          expectedRevision: null,
          record: sourceRecord('source-1')
        }]
      }),
      /invalid expected revision/i
    );

    assertVaultDomainService.strictEqual(
      setup.calls.commitBatch,
      0
    );
  });
};

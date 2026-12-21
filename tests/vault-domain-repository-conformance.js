
'use strict';

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createBackend() {
  return {
    collections: Object.create(null),
    sequence: 0,
    failAfterStageCount: 0
  };
}

function collectionFor(backend, name) {
  if (!backend.collections[name]) {
    backend.collections[name] = Object.create(null);
  }

  return backend.collections[name];
}

function createReferenceProvider(backend) {
  backend = backend || createBackend();

  var opened = false;

  function revision() {
    backend.sequence++;
    return 'reference-revision-' + backend.sequence;
  }

  function getStored(collection, id) {
    return collectionFor(backend, collection)[id] || null;
  }

  return {
    id: 'domain-reference-provider',

    capabilities: {
      atomicBatches: true,
      recordRevisions: true,
      indexedQueries: true,
      cursorPagination: true,
      durableCommits: false,
      crossContextCoordination: false,
      stagedImports: false
    },

    open: async function () {
      opened = true;
      return { ok: true };
    },

    close: async function () {
      opened = false;
    },

    getRecord: async function (collection, id) {
      if (!opened) throw new Error('Provider is not open');

      var stored = getStored(collection, id);

      return {
        ok: true,
        record: stored ? clone(stored.record) : null,
        revision: stored ? stored.revision : null
      };
    },

    queryRecords: async function (collection, options) {
      if (!opened) throw new Error('Provider is not open');

      var records = Object.keys(collectionFor(backend, collection))
        .map(function (id) {
          return collectionFor(backend, collection)[id];
        })
        .filter(function (item) {
          return Object.prototype.hasOwnProperty.call(
            item.record,
            options.index
          ) && JSON.stringify(item.record[options.index]) ===
            JSON.stringify(options.equals);
        })
        .sort(function (a, b) {
          if (a.record.id < b.record.id) return -1;
          if (a.record.id > b.record.id) return 1;
          return 0;
        });

      if (options.direction === 'previous') {
        records.reverse();
      }

      var start = 0;
      var cursorPrefix = 'reference-cursor:';

      if (options.cursor !== null) {
        if (
          typeof options.cursor !== 'string' ||
          options.cursor.indexOf(cursorPrefix) !== 0
        ) {
          throw new Error('Invalid reference cursor');
        }

        var cursorId = options.cursor.slice(
          cursorPrefix.length
        );

        var cursorIndex = -1;

        for (var i = 0; i < records.length; i++) {
          if (records[i].record.id === cursorId) {
            cursorIndex = i;
            break;
          }
        }

        if (cursorIndex === -1) {
          throw new Error('Unknown reference cursor');
        }

        start = cursorIndex + 1;
      }

      var page = records.slice(
        start,
        start + options.limit
      );

      var hasMore = start + page.length < records.length;

      return {
        ok: true,
        records: page.map(function (item) {
          return {
            record: clone(item.record),
            revision: item.revision
          };
        }),
        nextCursor: hasMore && page.length
          ? cursorPrefix + page[page.length - 1].record.id
          : null
      };
    },

    commitBatch: async function (batch) {
      if (!opened) throw new Error('Provider is not open');

      var staged = Object.create(null);
      var failure = null;
      var seenTargets = Object.create(null);

      for (var targetIndex = 0; targetIndex < batch.operations.length; targetIndex++) {
        var targetOperation = batch.operations[targetIndex];
        var targetKey = targetOperation.collection +
          '\u0000' + targetOperation.id;

        if (seenTargets[targetKey]) {
          throw new TypeError(
            'A batch cannot operate on the same record more than once'
          );
        }

        seenTargets[targetKey] = true;
      }

      batch.operations.forEach(function (operation, index) {
        if (failure) return;

        var key = operation.collection + '\u0000' + operation.id;
        var stored = getStored(
          operation.collection,
          operation.id
        );

        if (operation.type === 'create') {
          if (stored) {
            failure = 'record-exists';
            return;
          }
        } else {
          if (
            !stored ||
            stored.revision !== operation.expectedRevision
          ) {
            failure = 'revision-conflict';
            return;
          }
        }

        staged[key] = {
          operation: operation
        };

        if (
          backend.failAfterStageCount > 0 &&
          Object.keys(staged).length ===
            backend.failAfterStageCount
        ) {
          backend.failAfterStageCount = 0;
          failure = 'injected-failure';
        }
      });

      if (failure) {
        return {
          ok: false,
          reason: failure
        };
      }

      var prepared = Object.keys(staged).map(function (key) {
        var item = staged[key];
        var operation = item.operation;

        return {
          operation: operation,
          revision: operation.type === 'delete'
            ? null
            : revision(),
          record: operation.type === 'delete'
            ? null
            : clone(operation.record)
        };
      });

      var results = prepared.map(function (item) {
        var operation = item.operation;

        return {
          collection: operation.collection,
          id: operation.id,
          revision: item.revision
        };
      });

      prepared.forEach(function (item) {
        var operation = item.operation;
        var target = collectionFor(
          backend,
          operation.collection
        );

        if (operation.type === 'delete') {
          delete target[operation.id];
        } else {
          target[operation.id] = {
            record: item.record,
            revision: item.revision
          };
        }
      });

      return {
        ok: true,
        commitRevision: revision(),
        results: results
      };
    },
  };
}

function createReferenceTestAdapter(backend) {
  if (!backend) {
    throw new TypeError('A reference backend is required');
  }

  return {
    failAfterStagedOperations: function (count) {
      if (
        !Number.isInteger(count) ||
        count < 1
      ) {
        throw new TypeError(
          'Failure stage count must be a positive integer'
        );
      }

      backend.failAfterStageCount = count;
    },

    revisionSequence: function () {
      return backend.sequence;
    }
  };
}

async function run(createProvider, assert, testAdapter) {
  if (
    typeof createProvider !== 'function' ||
    !assert
  ) {
    throw new TypeError(
      'A provider factory and assertion library are required'
    );
  }

  var provider = createProvider();

  var capabilities = provider.capabilities;

  if (
    !capabilities ||
    capabilities.atomicBatches !== true ||
    capabilities.recordRevisions !== true ||
    capabilities.indexedQueries !== true
  ) {
    throw new Error(
      'The core conformance suite requires atomic batches, record revisions and indexed queries'
    );
  }

  var results = {
    lifecycle: 0,
    closedLifecycle: 0,
    missingRecord: 0,
    createAndRead: 0,
    detachedRecords: 0,
    duplicateCreate: 0,
    duplicateTarget: 0,
    revisionConflict: 0,
    revisionSequenceStability: 0,
    atomicFailure: 0,
    atomicRevisionConflict: 0,
    crossCollectionBatch: 0,
    updateAndDelete: 0,
    exactQuery: 0,
    idQuery: 0,
    queryDirection: 0,
    caseSensitiveOrdering: 0,
    boundedQuery: 0,
    cursorPagination: 0,
    reverseCursorPagination: 0,
    reopenLifecycle: 0
  };

  await provider.open();

  try {
    var missing = await provider.getRecord(
      'entries',
      'missing-entry'
    );

    assert.strictEqual(missing.ok, true);
    assert.strictEqual(missing.record, null);
    assert.strictEqual(missing.revision, null);
    results.missingRecord++;

    var createResult = await provider.commitBatch({
      operations: [{
        type: 'create',
        collection: 'entries',
        id: 'entry-a',
        expectedRevision: null,
        record: {
          id: 'entry-a',
          room: 'ideas',
          text: 'Original value'
        }
      }]
    });

    assert.strictEqual(createResult.ok, true);
    assert.strictEqual(createResult.results.length, 1);

    var stored = await provider.getRecord(
      'entries',
      'entry-a'
    );

    assert.strictEqual(stored.record.text, 'Original value');
    assert.strictEqual(typeof stored.revision, 'string');
    results.createAndRead++;

    var sequenceBeforeDuplicate = testAdapter
      ? testAdapter.revisionSequence()
      : null;

    var duplicate = await provider.commitBatch({
      operations: [{
        type: 'create',
        collection: 'entries',
        id: 'entry-a',
        expectedRevision: null,
        record: {
          id: 'entry-a',
          room: 'ideas',
          text: 'Must not overwrite existing record'
        }
      }]
    });

    assert.strictEqual(duplicate.ok, false);
    assert.strictEqual(duplicate.reason, 'record-exists');

    var afterDuplicate = await provider.getRecord(
      'entries',
      'entry-a'
    );

    assert.strictEqual(
      afterDuplicate.record.text,
      'Original value'
    );

    assert.strictEqual(
      afterDuplicate.revision,
      stored.revision
    );

    if (testAdapter) {
      assert.strictEqual(
        testAdapter.revisionSequence(),
        sequenceBeforeDuplicate
      );

      results.revisionSequenceStability++;
    }

    results.duplicateCreate++;

    var duplicateTargetRejected = false;

    try {
      await provider.commitBatch({
        operations: [
          {
            type: 'update',
            collection: 'entries',
            id: 'entry-a',
            expectedRevision: stored.revision,
            record: {
              id: 'entry-a',
              room: 'ideas',
              text: 'First duplicate operation'
            }
          },
          {
            type: 'update',
            collection: 'entries',
            id: 'entry-a',
            expectedRevision: stored.revision,
            record: {
              id: 'entry-a',
              room: 'ideas',
              text: 'Second duplicate operation'
            }
          }
        ]
      });
    } catch (error) {
      duplicateTargetRejected = true;

      assert.strictEqual(error instanceof TypeError, true);
      assert.strictEqual(
        error.message,
        'A batch cannot operate on the same record more than once'
      );
    }

    assert.strictEqual(duplicateTargetRejected, true);

    var afterDuplicateTarget = await provider.getRecord(
      'entries',
      'entry-a'
    );

    assert.strictEqual(
      afterDuplicateTarget.record.text,
      'Original value'
    );

    assert.strictEqual(
      afterDuplicateTarget.revision,
      stored.revision
    );

    results.duplicateTarget++;

    stored.record.text = 'Mutated outside provider';

    var detached = await provider.getRecord(
      'entries',
      'entry-a'
    );

    assert.strictEqual(detached.record.text, 'Original value');
    results.detachedRecords++;

    var sequenceBeforeStale = testAdapter
      ? testAdapter.revisionSequence()
      : null;

    var stale = await provider.commitBatch({
      operations: [{
        type: 'update',
        collection: 'entries',
        id: 'entry-a',
        expectedRevision: 'stale-revision',
        record: {
          id: 'entry-a',
          room: 'ideas',
          text: 'Must not be written'
        }
      }]
    });

    assert.strictEqual(stale.ok, false);
    assert.strictEqual(stale.reason, 'revision-conflict');

    var afterStale = await provider.getRecord(
      'entries',
      'entry-a'
    );

    assert.strictEqual(
      afterStale.record.text,
      'Original value'
    );

    assert.strictEqual(
      afterStale.revision,
      detached.revision
    );

    if (testAdapter) {
      assert.strictEqual(
        testAdapter.revisionSequence(),
        sequenceBeforeStale
      );

      results.revisionSequenceStability++;
    }

    results.revisionConflict++;

    var beforeFailure = await provider.getRecord(
      'entries',
      'entry-a'
    );

    if (testAdapter) {
      var beforeFailureConversation =
        await provider.getRecord(
          'conversations',
          'failure-conversation'
        );

      assert.strictEqual(
        beforeFailureConversation.record,
        null
      );

      var sequenceBeforeFailure =
        testAdapter.revisionSequence();

      testAdapter.failAfterStagedOperations(2);

      var failed = await provider.commitBatch({
        operations: [
          {
            type: 'update',
            collection: 'entries',
            id: 'entry-a',
            expectedRevision: beforeFailure.revision,
            record: {
              id: 'entry-a',
              room: 'ideas',
              text: 'Partial update must not appear'
            }
          },
          {
            type: 'create',
            collection: 'conversations',
            id: 'failure-conversation',
            expectedRevision: null,
            record: {
              id: 'failure-conversation',
              title: 'Partial cross-collection create must not appear'
            }
          }
        ]
      });

      assert.strictEqual(failed.ok, false);
      assert.strictEqual(
        failed.reason,
        'injected-failure'
      );

      var afterFailureA = await provider.getRecord(
        'entries',
        'entry-a'
      );

      var afterFailureConversation =
        await provider.getRecord(
          'conversations',
          'failure-conversation'
        );

      assert.strictEqual(
        afterFailureA.record.text,
        'Original value'
      );

      assert.strictEqual(
        afterFailureA.revision,
        beforeFailure.revision
      );

      assert.strictEqual(
        afterFailureConversation.record,
        null
      );

      assert.strictEqual(
        testAdapter.revisionSequence(),
        sequenceBeforeFailure
      );

      results.atomicFailure++;
      results.revisionSequenceStability++;
    }

    var update = await provider.commitBatch({
      operations: [{
        type: 'update',
        collection: 'entries',
        id: 'entry-a',
        expectedRevision: beforeFailure.revision,
        record: {
          id: 'entry-a',
          room: 'ideas',
          text: 'Updated value'
        }
      }]
    });

    assert.strictEqual(update.ok, true);
    assert.notStrictEqual(
      update.results[0].revision,
      beforeFailure.revision
    );

    var updated = await provider.getRecord(
      'entries',
      'entry-a'
    );

    assert.strictEqual(updated.record.text, 'Updated value');

    var deleted = await provider.commitBatch({
      operations: [{
        type: 'delete',
        collection: 'entries',
        id: 'entry-a',
        expectedRevision: updated.revision
      }]
    });

    assert.strictEqual(deleted.ok, true);

    var afterDelete = await provider.getRecord(
      'entries',
      'entry-a'
    );

    assert.strictEqual(afterDelete.record, null);
    results.updateAndDelete++;

    var crossCollection = await provider.commitBatch({
      operations: [
        {
          type: 'create',
          collection: 'entries',
          id: 'cross-entry',
          expectedRevision: null,
          record: {
            id: 'cross-entry',
            text: 'Personal record'
          }
        },
        {
          type: 'create',
          collection: 'conversations',
          id: 'cross-conversation',
          expectedRevision: null,
          record: {
            id: 'cross-conversation',
            title: 'Archived conversation'
          }
        }
      ]
    });

    assert.strictEqual(crossCollection.ok, true);
    assert.strictEqual(crossCollection.results.length, 2);

    var crossEntry = await provider.getRecord(
      'entries',
      'cross-entry'
    );

    var crossConversation = await provider.getRecord(
      'conversations',
      'cross-conversation'
    );

    assert.strictEqual(crossEntry.record.text, 'Personal record');

    assert.strictEqual(
      crossConversation.record.title,
      'Archived conversation'
    );

    results.crossCollectionBatch++;

    var conflictEntryBefore = await provider.getRecord(
      'entries',
      'cross-entry'
    );

    var conflictConversationBefore =
      await provider.getRecord(
        'conversations',
        'cross-conversation'
      );

    var atomicConflict = await provider.commitBatch({
      operations: [
        {
          type: 'update',
          collection: 'entries',
          id: 'cross-entry',
          expectedRevision: conflictEntryBefore.revision,
          record: {
            id: 'cross-entry',
            text: 'This update must not partially commit'
          }
        },
        {
          type: 'update',
          collection: 'conversations',
          id: 'cross-conversation',
          expectedRevision: 'deliberately-stale-revision',
          record: {
            id: 'cross-conversation',
            title: 'This update must also not commit'
          }
        }
      ]
    });

    assert.strictEqual(atomicConflict.ok, false);
    assert.strictEqual(
      atomicConflict.reason,
      'revision-conflict'
    );

    var conflictEntryAfter = await provider.getRecord(
      'entries',
      'cross-entry'
    );

    var conflictConversationAfter =
      await provider.getRecord(
        'conversations',
        'cross-conversation'
      );

    assert.strictEqual(
      conflictEntryAfter.record.text,
      'Personal record'
    );

    assert.strictEqual(
      conflictEntryAfter.revision,
      conflictEntryBefore.revision
    );

    assert.strictEqual(
      conflictConversationAfter.record.title,
      'Archived conversation'
    );

    assert.strictEqual(
      conflictConversationAfter.revision,
      conflictConversationBefore.revision
    );

    results.atomicRevisionConflict++;
    
    await provider.commitBatch({
      operations: [
        {
          type: 'create',
          collection: 'entries',
          id: 'query-a',
          expectedRevision: null,
          record: {
            id: 'query-a',
            room: 'ideas',
            text: 'First'
          }
        },
        {
          type: 'create',
          collection: 'entries',
          id: 'query-b',
          expectedRevision: null,
          record: {
            id: 'query-b',
            room: 'ideas',
            text: 'Second'
          }
        },
        {
          type: 'create',
          collection: 'entries',
          id: 'query-c',
          expectedRevision: null,
          record: {
            id: 'query-c',
            room: 'work',
            text: 'Different index value'
          }
        },
        {
          type: 'create',
          collection: 'entries',
          id: 'query-d',
          expectedRevision: null,
          record: {
            id: 'query-d',
            room: 'ideas-extra',
            text: 'Must not match ideas'
          }
        },
        {
          type: 'create',
          collection: 'ordering',
          id: 'case-A',
          expectedRevision: null,
          record: {
            id: 'case-A',
            category: 'case-order'
          }
        },
        {
          type: 'create',
          collection: 'ordering',
          id: 'case-a',
          expectedRevision: null,
          record: {
            id: 'case-a',
            category: 'case-order'
          }
        }
      ]
    });

    var exact = await provider.queryRecords(
      'entries',
      {
        index: 'room',
        equals: 'ideas',
        direction: 'next',
        limit: 10,
        cursor: null
      }
    );

    assert.strictEqual(exact.records.length, 2);

    assert.deepStrictEqual(
      exact.records.map(function (item) {
        return item.record.id;
      }),
      ['query-a', 'query-b']
    );

    exact.records.forEach(function (item) {
      assert.strictEqual(item.record.room, 'ideas');
    });

    results.exactQuery++;

    var idQuery = await provider.queryRecords(
      'entries',
      {
        index: 'id',
        equals: 'query-b',
        direction: 'next',
        limit: 10,
        cursor: null
      }
    );

    assert.strictEqual(idQuery.records.length, 1);
    assert.strictEqual(
      idQuery.records[0].record.id,
      'query-b'
    );

    results.idQuery++;

    var caseOrder = await provider.queryRecords(
      'ordering',
      {
        index: 'category',
        equals: 'case-order',
        direction: 'next',
        limit: 10,
        cursor: null
      }
    );

    assert.deepStrictEqual(
      caseOrder.records.map(function (item) {
        return item.record.id;
      }),
      ['case-A', 'case-a']
    );

    results.caseSensitiveOrdering++;

    var previous = await provider.queryRecords(
      'entries',
      {
        index: 'room',
        equals: 'ideas',
        direction: 'previous',
        limit: 10,
        cursor: null
      }
    );

    assert.deepStrictEqual(
      previous.records.map(function (item) {
        return item.record.id;
      }),
      ['query-b', 'query-a']
    );

    results.queryDirection++;

    var bounded = await provider.queryRecords(
      'entries',
      {
        index: 'room',
        equals: 'ideas',
        direction: 'next',
        limit: 1,
        cursor: null
      }
    );

    assert.strictEqual(bounded.records.length, 1);
    assert.strictEqual(
      bounded.records[0].record.id,
      'query-a'
    );
    assert.notStrictEqual(
      bounded.nextCursor,
      null
    );

    results.boundedQuery++;

    var secondPage = await provider.queryRecords(
      'entries',
      {
        index: 'room',
        equals: 'ideas',
        direction: 'next',
        limit: 1,
        cursor: bounded.nextCursor
      }
    );

    assert.strictEqual(secondPage.records.length, 1);
    assert.strictEqual(
      secondPage.records[0].record.id,
      'query-b'
    );
    assert.strictEqual(secondPage.nextCursor, null);

    results.cursorPagination++;

    var reverseFirstPage = await provider.queryRecords(
      'entries',
      {
        index: 'room',
        equals: 'ideas',
        direction: 'previous',
        limit: 1,
        cursor: null
      }
    );

    assert.strictEqual(
      reverseFirstPage.records.length,
      1
    );
    assert.strictEqual(
      reverseFirstPage.records[0].record.id,
      'query-b'
    );
    assert.notStrictEqual(
      reverseFirstPage.nextCursor,
      null
    );

    var reverseSecondPage = await provider.queryRecords(
      'entries',
      {
        index: 'room',
        equals: 'ideas',
        direction: 'previous',
        limit: 1,
        cursor: reverseFirstPage.nextCursor
      }
    );

    assert.strictEqual(
      reverseSecondPage.records.length,
      1
    );
    assert.strictEqual(
      reverseSecondPage.records[0].record.id,
      'query-a'
    );
    assert.strictEqual(
      reverseSecondPage.nextCursor,
      null
    );

    results.reverseCursorPagination++;

    results.lifecycle++;
  } finally {
    await provider.close();
  }

  await assert.rejects(
    provider.getRecord('entries', 'entry-a'),
    /not open/
  );

  results.closedLifecycle++;

  var reopened = await provider.open();

  assert.strictEqual(reopened.ok, true);

  var recordAfterReopen = await provider.getRecord(
    'entries',
    'cross-entry'
  );

  assert.strictEqual(
    recordAfterReopen.record.text,
    'Personal record'
  );
  assert.strictEqual(
    typeof recordAfterReopen.revision,
    'string'
  );

  results.reopenLifecycle++;

  await provider.close();

  return results;
}

module.exports = {
  createBackend: createBackend,
  createReferenceProvider: createReferenceProvider,
  createReferenceTestAdapter: createReferenceTestAdapter,
  run: run
};

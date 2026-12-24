'use strict';

const assertVaultConversationImport = require('assert');

module.exports = function registerVaultConversationImportTests(test, boot) {
  const timestamp = '2026-12-23T12:00:00.000Z';

  function makeConversation(id, messageCount) {
    var conversationId = 'chatgpt:conversation:' + id;

    var conversation = {
      id: conversationId,
      title: 'Imported conversation ' + id,
      status: 'active',
      participants: [],
      origin: {
        type: 'user_supplied',
        sourceId: id,
        sourceGraph: {
          nodes: []
        }
      },
      createdAt: timestamp,
      updatedAt: timestamp,
      receivedAt: timestamp,
      governance: {}
    };

    var messages = [];

    for (var i = 0; i < messageCount; i++) {
      messages.push({
        id: 'chatgpt:message:' + id + ':message-' + i,
        conversationId: conversationId,
        sequence: i,
        role: 'user',
        text: 'Original message ' + i,
        receivedAt: timestamp,
        origin: {
          type: 'user_supplied',
          sourceConversationId: id,
          sourceMessageId: 'message-' + i,
          sourcePayload: {
            text: 'Original message ' + i
          },
          containsNonTextContent: false
        }
      });
    }

    return {
      conversation: conversation,
      messages: messages
    };
  }

  function createSetup(w, failureCall) {
    var records = new Map();
    var calls = {
      get: 0,
      commitBatch: 0
    };

    var service = {
      get: function (collection, id) {
        calls.get++;

        var stored = records.get(collection + ':' + id);

        return Promise.resolve({
          record: stored ? stored.record : null,
          revision: stored ? stored.revision : null
        });
      },
      query: function (collection, options) {
        var results = [];
      
        records.forEach(function (stored, key) {
          if (
            key.indexOf(collection + ':') === 0 &&
            stored.record[options.index] === options.equals
          ) {
            results.push({
              record: stored.record,
              revision: stored.revision
            });
          }
        });
      
        return Promise.resolve({
          records: results,
          nextCursor: null
        });
      },      
      commitBatch: function (batch) {
        calls.commitBatch++;

        if (calls.commitBatch === failureCall) {
          return Promise.resolve({
            ok: false,
            reason: 'simulated-commit-failure'
          });
        }

        for (var i = 0; i < batch.operations.length; i++) {
          var operation = batch.operations[i];

          if (
            records.has(
              operation.collection + ':' + operation.id
            )
          ) {
            return Promise.resolve({
              ok: false,
              reason: 'record-already-exists'
            });
          }
        }

        batch.operations.forEach(function (operation, index) {
          records.set(
            operation.collection + ':' + operation.id,
            {
              record: JSON.parse(
                JSON.stringify(operation.record)
              ),
              revision: 'revision-' + calls.commitBatch + '-' + index
            }
          );
        });

        return Promise.resolve({
          ok: true,
          commitRevision: 'commit-' + calls.commitBatch,
          results: batch.operations.map(function (operation, index) {
            return {
              collection: operation.collection,
              id: operation.id,
              revision: 'revision-' + calls.commitBatch + '-' + index
            };
          })
        });
      }
    };

    return {
      importer: w.Gregoir.vaultConversationImport.create(
        service,
        w.Gregoir.vaultRecordModel
      ),
      service: service,
      records: records,
      calls: calls
    };
  }

  function parsed(conversations) {
    return {
      ok: true,
      source: 'chatgpt',
      conversations: conversations
    };
  }

  test('conversation import inspects new records without writing them', async function () {
    const w = boot({});
    const setup = createSetup(w);
    const input = parsed([
      makeConversation('inspect-one', 2),
      makeConversation('inspect-two', 1)
    ]);

    const result = await setup.importer.inspect(input);

    assertVaultConversationImport.strictEqual(result.ok, true);
    assertVaultConversationImport.strictEqual(
      result.stats.total,
      2
    );
    assertVaultConversationImport.strictEqual(
      result.stats.newConversations,
      2
    );
    assertVaultConversationImport.strictEqual(
      result.stats.newMessages,
      3
    );
    assertVaultConversationImport.strictEqual(
      setup.calls.commitBatch,
      0
    );
    assertVaultConversationImport.strictEqual(
      setup.records.size,
      0
    );
  });

  test('conversation import saves each conversation and its messages as one batch', async function () {
    const w = boot({});
    const setup = createSetup(w);
    const input = parsed([
      makeConversation('save-one', 2),
      makeConversation('save-two', 1)
    ]);

    const result = await setup.importer.import(input);

    assertVaultConversationImport.strictEqual(result.ok, true);
    assertVaultConversationImport.strictEqual(
      result.stats.imported,
      2
    );
    assertVaultConversationImport.strictEqual(
      result.stats.importedMessages,
      3
    );
    assertVaultConversationImport.strictEqual(
      setup.calls.commitBatch,
      2
    );
    assertVaultConversationImport.strictEqual(
      setup.records.size,
      5
    );
  });

  test('conversation import recognises exact repeats without overwriting records', async function () {
    const w = boot({});
    const setup = createSetup(w);
    const input = parsed([
      makeConversation('repeat-one', 2)
    ]);

    const first = await setup.importer.import(input);
    const second = await setup.importer.import(input);

    assertVaultConversationImport.strictEqual(first.ok, true);
    assertVaultConversationImport.strictEqual(second.ok, true);
    assertVaultConversationImport.strictEqual(
      second.stats.alreadyPresent,
      1
    );
    assertVaultConversationImport.strictEqual(
      second.stats.imported,
      0
    );
    assertVaultConversationImport.strictEqual(
      setup.calls.commitBatch,
      1
    );
    assertVaultConversationImport.strictEqual(
      setup.records.size,
      3
    );
  });

  test('conversation import recognises the same source with a new received timestamp', async function () {
    const w = boot({});
    const setup = createSetup(w);

    const original = parsed([
      makeConversation('repeat-new-received-at', 2)
    ]);

    const first = await setup.importer.import(original);

    const laterConversation = makeConversation(
      'repeat-new-received-at',
      2
    );

    const laterTimestamp = '2026-12-24T18:00:00.000Z';

    laterConversation.conversation.receivedAt =
      laterTimestamp;

    laterConversation.messages.forEach(function (message) {
      message.receivedAt = laterTimestamp;
    });

    const repeated = parsed([laterConversation]);

    const inspection = await setup.importer.inspect(repeated);
    const second = await setup.importer.import(repeated);

    assertVaultConversationImport.strictEqual(first.ok, true);
    assertVaultConversationImport.strictEqual(
      inspection.ok,
      true
    );
    assertVaultConversationImport.strictEqual(
      inspection.stats.alreadyPresent,
      1
    );
    assertVaultConversationImport.strictEqual(
      inspection.stats.conflicts,
      0
    );
    assertVaultConversationImport.strictEqual(second.ok, true);
    assertVaultConversationImport.strictEqual(
      second.stats.alreadyPresent,
      1
    );
    assertVaultConversationImport.strictEqual(
      second.stats.imported,
      0
    );
    assertVaultConversationImport.strictEqual(
      setup.calls.commitBatch,
      1
    );
    assertVaultConversationImport.strictEqual(
      setup.records.size,
      3
    );
  });
  
  test('conversation import refuses changed content under an existing identity', async function () {
    const w = boot({});
    const setup = createSetup(w);
    const original = parsed([
      makeConversation('conflict-one', 1)
    ]);

    await setup.importer.import(original);

    const changedConversation = makeConversation(
      'conflict-one',
      1
    );

    changedConversation.conversation.title =
      'Changed source conversation';

    const changed = parsed([changedConversation]);
    const result = await setup.importer.import(changed);

    assertVaultConversationImport.strictEqual(result.ok, false);
    assertVaultConversationImport.strictEqual(
      result.reason,
      'conversation-conflicts'
    );
    assertVaultConversationImport.strictEqual(
      result.stats.conflicts,
      1
    );
    assertVaultConversationImport.strictEqual(
      setup.calls.commitBatch,
      1
    );

    const stored = await setup.service.get(
      'conversations',
      'chatgpt:conversation:conflict-one'
    );

    assertVaultConversationImport.strictEqual(
      stored.record.payload.title,
      'Imported conversation conflict-one'
    );
  });

  test('conversation import validates the complete input before committing anything', async function () {
    const w = boot({});
    const setup = createSetup(w);
    const invalid = makeConversation('invalid-one', 1);

    invalid.messages[0].conversationId = 'wrong-parent';

    const result = await setup.importer.import(parsed([
      makeConversation('valid-one', 1),
      invalid
    ]));

    assertVaultConversationImport.strictEqual(result.ok, false);
    assertVaultConversationImport.strictEqual(
      result.reason,
      'invalid-conversation-records'
    );
    assertVaultConversationImport.strictEqual(
      setup.calls.commitBatch,
      0
    );
    assertVaultConversationImport.strictEqual(
      setup.records.size,
      0
    );
  });

  test('conversation import resumes safely after a partial multi-conversation failure', async function () {
    const w = boot({});
    const setup = createSetup(w, 2);
    const input = parsed([
      makeConversation('resume-one', 2),
      makeConversation('resume-two', 1),
      makeConversation('resume-three', 2)
    ]);

    const first = await setup.importer.import(input);

    assertVaultConversationImport.strictEqual(first.ok, false);
    assertVaultConversationImport.strictEqual(
      first.reason,
      'simulated-commit-failure'
    );
    assertVaultConversationImport.strictEqual(
      first.stats.imported,
      1
    );
    assertVaultConversationImport.strictEqual(
      first.stats.failed,
      1
    );

    const firstStored = await setup.service.get(
      'conversations',
      'chatgpt:conversation:resume-one'
    );

    const secondStored = await setup.service.get(
      'conversations',
      'chatgpt:conversation:resume-two'
    );

    assertVaultConversationImport.ok(firstStored.record);
    assertVaultConversationImport.strictEqual(
      secondStored.record,
      null
    );

    const resumed = await setup.importer.import(input);

    assertVaultConversationImport.strictEqual(resumed.ok, true);
    assertVaultConversationImport.strictEqual(
      resumed.stats.alreadyPresent,
      1
    );
    assertVaultConversationImport.strictEqual(
      resumed.stats.imported,
      2
    );
    assertVaultConversationImport.strictEqual(
      resumed.stats.importedMessages,
      3
    );
    assertVaultConversationImport.strictEqual(
      setup.records.size,
      8
    );
  });

  test('conversation import rejects duplicate conversation identities inside one input', async function () {
    const w = boot({});
    const setup = createSetup(w);
    const input = parsed([
      makeConversation('duplicate-input', 1),
      makeConversation('duplicate-input', 2)
    ]);

    const result = await setup.importer.import(input);

    assertVaultConversationImport.strictEqual(result.ok, false);
    assertVaultConversationImport.strictEqual(
      result.reason,
      'invalid-conversation-records'
    );
    assertVaultConversationImport.strictEqual(
      setup.calls.commitBatch,
      0
    );
    assertVaultConversationImport.strictEqual(
      setup.records.size,
      0
    );
  });
  test('conversation import detects altered existing messages', async function () {
    const w = boot({});
    const setup = createSetup(w);
    const input = parsed([
      makeConversation('altered-message', 2)
    ]);
  
    await setup.importer.import(input);
  
    const messageId =
      'chatgpt:message:altered-message:message-0';
  
    const stored = setup.records.get('messages:' + messageId);
  
    stored.record.payload.text = 'Altered stored content';
  
    const result = await setup.importer.inspect(input);
  
    assertVaultConversationImport.strictEqual(result.ok, true);
    assertVaultConversationImport.strictEqual(
      result.stats.conflicts,
      1
    );
    assertVaultConversationImport.strictEqual(
      result.items[0].reason,
      'message-records-mismatch'
    );
  });

  test('conversation import detects missing existing messages', async function () {
    const w = boot({});
    const setup = createSetup(w);
    const input = parsed([
      makeConversation('missing-message', 2)
    ]);
  
    await setup.importer.import(input);
  
    setup.records.delete(
      'messages:chatgpt:message:missing-message:message-1'
    );
  
    const result = await setup.importer.inspect(input);
  
    assertVaultConversationImport.strictEqual(result.ok, true);
    assertVaultConversationImport.strictEqual(
      result.stats.conflicts,
      1
    );
    assertVaultConversationImport.strictEqual(
      result.items[0].reason,
      'message-records-mismatch'
    );
  });  
};
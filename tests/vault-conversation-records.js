
'use strict';

const assertVaultConversationRecords = require('assert');

module.exports = function registerVaultConversationRecordsTests(test, boot) {
  const receivedAt = '2026-12-20T12:00:00.000Z';

  function conversationInput(overrides) {
    const conversation = Object.assign({
      id: 'chatgpt:conversation:source-1',
      title: 'Imported conversation',
      status: 'active',
      participants: [],
      origin: {
        type: 'user_supplied',
        sourceId: 'source-1',
        sourceGraph: {
          nodes: []
        }
      },
      createdAt: '2026-12-19T10:00:00.000Z',
      updatedAt: '2026-12-19T11:00:00.000Z',
      receivedAt: receivedAt,
      governance: {}
    }, overrides || {});

    return {
      conversation: conversation,
      messages: [{
        id: 'chatgpt:message:source-1:message-1',
        conversationId: conversation.id,
        sequence: 0,
        role: 'user',
        text: 'Original imported message',
        receivedAt: receivedAt,
        origin: {
          type: 'user_supplied',
          sourceConversationId: 'source-1',
          sourceMessageId: 'message-1',
          sourcePayload: {
            message: {
              content: 'Original imported message'
            }
          },
          containsNonTextContent: false
        }
      }]
    };
  }

  test('conversation conversion creates canonical conversation and message records', function () {
    const w = boot({});
    const model = w.Gregoir.vaultRecordModel;
    const result = w.Gregoir.vaultConversationRecords.create(
      conversationInput(),
      model
    );

    assertVaultConversationRecords.strictEqual(result.ok, true);
    assertVaultConversationRecords.strictEqual(result.operations.length, 2);

    assertVaultConversationRecords.strictEqual(
      result.operations[0].collection,
      'conversations'
    );

    assertVaultConversationRecords.strictEqual(
      result.operations[1].collection,
      'messages'
    );

    result.operations.forEach(function (operation) {
      assertVaultConversationRecords.strictEqual(
        operation.type,
        'create'
      );

      assertVaultConversationRecords.strictEqual(
        operation.expectedRevision,
        null
      );

      assertVaultConversationRecords.strictEqual(
        model.validateRecord(
          operation.collection,
          operation.record
        ).ok,
        true
      );
    });

    assertVaultConversationRecords.strictEqual(
      result.stats.conversations,
      1
    );

    assertVaultConversationRecords.strictEqual(
      result.stats.messages,
      1
    );
  });

  test('conversation conversion preserves original payloads and provenance', function () {
    const w = boot({});
    const input = conversationInput();
    const result = w.Gregoir.vaultConversationRecords.create(
      input,
      w.Gregoir.vaultRecordModel
    );

    assertVaultConversationRecords.strictEqual(result.ok, true);

    assertVaultConversationRecords.deepStrictEqual(
      JSON.parse(JSON.stringify(
        result.operations[0].record.payload
      )),
      input.conversation
    );

    assertVaultConversationRecords.deepStrictEqual(
      JSON.parse(JSON.stringify(
        result.operations[1].record.payload
      )),
      input.messages[0]
    );

    assertVaultConversationRecords.strictEqual(
      result.operations[0].record.provenance.origin,
      'import'
    );

    assertVaultConversationRecords.strictEqual(
      result.operations[0].record.provenance.sourceId,
      'source-1'
    );

    assertVaultConversationRecords.strictEqual(
      result.operations[1].record.provenance.sourceId,
      input.messages[0].id
    );
  });

  test('conversation conversion uses received time when original dates are unavailable', function () {
    const w = boot({});
    const input = conversationInput({
      createdAt: null,
      updatedAt: null
    });

    const result = w.Gregoir.vaultConversationRecords.create(
      input,
      w.Gregoir.vaultRecordModel
    );

    assertVaultConversationRecords.strictEqual(result.ok, true);

    assertVaultConversationRecords.strictEqual(
      result.operations[0].record.createdAt,
      receivedAt
    );

    assertVaultConversationRecords.strictEqual(
      result.operations[0].record.updatedAt,
      receivedAt
    );
  });

  test('conversation conversion rejects invalid conversation input', function () {
    const w = boot({});
    const convert = w.Gregoir.vaultConversationRecords.create;

    assertVaultConversationRecords.strictEqual(
      convert(null, w.Gregoir.vaultRecordModel).reason,
      'invalid-conversation-input'
    );

    assertVaultConversationRecords.strictEqual(
      convert({}, w.Gregoir.vaultRecordModel).reason,
      'invalid-conversation-input'
    );

    assertVaultConversationRecords.strictEqual(
      convert(conversationInput({
        receivedAt: 'invalid-time'
      }), w.Gregoir.vaultRecordModel).reason,
      'invalid-conversation-metadata'
    );
  });

  test('conversation conversion rejects messages belonging to another conversation', function () {
    const w = boot({});
    const input = conversationInput();

    input.messages[0].conversationId = 'different-conversation';

    const result = w.Gregoir.vaultConversationRecords.create(
      input,
      w.Gregoir.vaultRecordModel
    );

    assertVaultConversationRecords.strictEqual(
      result.reason,
      'invalid-message-metadata'
    );
  });

  test('conversation conversion rejects invalid message sequences', function () {
    const w = boot({});
    const input = conversationInput();

    input.messages[0].sequence = -1;

    const result = w.Gregoir.vaultConversationRecords.create(
      input,
      w.Gregoir.vaultRecordModel
    );

    assertVaultConversationRecords.strictEqual(
      result.reason,
      'invalid-message-metadata'
    );
  });

  test('conversation conversion rejects invalid domain records before returning operations', function () {
    const w = boot({});
    const input = conversationInput();

    input.messages[0].id = '';

    const result = w.Gregoir.vaultConversationRecords.create(
      input,
      w.Gregoir.vaultRecordModel
    );

    assertVaultConversationRecords.strictEqual(
      result.ok,
      false
    );

    assertVaultConversationRecords.strictEqual(
      result.reason,
      'invalid-message-metadata'
    );
  });
};

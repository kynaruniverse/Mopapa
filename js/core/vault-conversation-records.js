
'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.vaultConversationRecords = (function () {
  function isObject(value) {
    return !!value &&
      typeof value === 'object' &&
      !Array.isArray(value);
  }

  function clone(value) {
    try {
      return JSON.parse(JSON.stringify(value));
    } catch (error) {
      throw new TypeError('Conversation payload must be JSON serializable');
    }
  }

  function validTimestamp(value) {
    return typeof value === 'string' &&
      !isNaN(Date.parse(value));
  }

  function laterTimestamp(first, second) {
    return Date.parse(first) >= Date.parse(second)
      ? first
      : second;
  }

  function fail(reason) {
    return {
      ok: false,
      reason: reason
    };
  }

  function create(parsedConversation, model) {
    if (
      !isObject(parsedConversation) ||
      !isObject(parsedConversation.conversation) ||
      !Array.isArray(parsedConversation.messages) ||
      !isObject(model) ||
      typeof model.validateRecord !== 'function'
    ) {
      return fail('invalid-conversation-input');
    }

    var conversation = parsedConversation.conversation;
    var receivedAt = conversation.receivedAt;

    if (
      typeof conversation.id !== 'string' ||
      !conversation.id.trim() ||
      !validTimestamp(receivedAt)
    ) {
      return fail('invalid-conversation-metadata');
    }

    var createdAt = validTimestamp(conversation.createdAt)
      ? conversation.createdAt
      : receivedAt;

    var updatedAt = validTimestamp(conversation.updatedAt)
      ? laterTimestamp(conversation.updatedAt, createdAt)
      : createdAt;

    var conversationRecord = {
      id: conversation.id,
      kind: 'conversation-record',
      schemaVersion: model.modelVersion(),
      createdAt: createdAt,
      updatedAt: updatedAt,
      provenance: {
        origin: 'import',
        capturedAt: receivedAt,
        sourceId: conversation.origin &&
          conversation.origin.sourceId
          ? conversation.origin.sourceId
          : conversation.id
      },
      status: conversation.status,
      receivedAt: receivedAt,
      payload: clone(conversation)
    };

    var validation = model.validateRecord(
      'conversations',
      conversationRecord
    );

    if (!validation || validation.ok !== true) {
      return fail('invalid-conversation-record');
    }

    var operations = [{
      type: 'create',
      collection: 'conversations',
      id: conversationRecord.id,
      expectedRevision: null,
      record: conversationRecord
    }];

    for (var i = 0; i < parsedConversation.messages.length; i++) {
      var message = parsedConversation.messages[i];

      if (
        !isObject(message) ||
        message.conversationId !== conversation.id ||
        typeof message.id !== 'string' ||
        !message.id.trim() ||
        typeof message.sequence !== 'number' ||
        !isFinite(message.sequence) ||
        Math.floor(message.sequence) !== message.sequence ||
        message.sequence < 0 ||
        message.receivedAt !== receivedAt
      ) {
        return fail('invalid-message-metadata');
      }

      var messageRecord = {
        id: message.id,
        kind: 'message-record',
        schemaVersion: model.modelVersion(),
        createdAt: receivedAt,
        updatedAt: receivedAt,
        provenance: {
          origin: 'import',
          capturedAt: receivedAt,
          sourceId: message.id
        },
        conversationId: message.conversationId,
        sequence: message.sequence,
        receivedAt: receivedAt,
        payload: clone(message)
      };

      validation = model.validateRecord(
        'messages',
        messageRecord
      );

      if (!validation || validation.ok !== true) {
        return fail('invalid-message-record');
      }

      operations.push({
        type: 'create',
        collection: 'messages',
        id: messageRecord.id,
        expectedRevision: null,
        record: messageRecord
      });
    }

    return {
      ok: true,
      operations: operations,
      stats: {
        conversations: 1,
        messages: parsedConversation.messages.length
      }
    };
  }

  return {
    create: create
  };
})();

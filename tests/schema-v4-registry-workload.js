
'use strict';

var DATASET_ID = '11111111-1111-4111-8111-111111111111';
var SOURCE_DATASET_ID = '22222222-2222-4222-8222-222222222222';
var RECEIVED_AT = '2026-11-29T12:00:00.000Z';
var IMPORTED_AT = '2026-11-29T12:30:00.000Z';
var SOURCE_CONVERSATION_ID = 'source_conversation_000000';

var WORKLOAD_SIZES = [0, 100, 500, 1000, 2000, 5000, 10000];

function pad(value, width) {
  var result = String(value);

  while (result.length < width) {
    result = '0' + result;
  }

  return result;
}

function digestFor(index) {
  var character = (index % 16).toString(16);

  return new Array(129).join(character);
}

function makeIdentity(type, index, localId, references, status) {
  return {
    sourceDatasetId: SOURCE_DATASET_ID,
    sourceRecordType: type,
    sourceRecordId:
      'source_' + type + '_' + pad(index, 6),
    localRecordId: localId,
    sourceDigestAlgorithm: 'sha512',
    sourceCanonicalisation: 'RFC8785',
    sourceDigestInputVersion: 1,
    sourceDigest: digestFor(index),
    sourceReferences: references,
    importedAt: IMPORTED_AT,
    status: status
  };
}

function makeConversation() {
  return {
    id: SOURCE_CONVERSATION_ID,
    title: 'Registry benchmark conversation',
    origin: {
      type: 'mopapa_native',
      sourceId: null,
      label: 'Created in Mopapa'
    },
    status: 'active',
    participants: [
      {
        id: 'participant_user',
        sourceParticipantId: null,
        kind: 'user',
        displayName: 'User',
        identityStatus: 'unresolved',
        identityKey: null,
        identityHistory: []
      },
      {
        id: 'participant_assistant',
        sourceParticipantId: null,
        kind: 'assistant',
        displayName: 'Assistant',
        identityStatus: 'unresolved',
        identityKey: null,
        identityHistory: []
      }
    ],
    createdAt: null,
    updatedAt: null,
    receivedAt: RECEIVED_AT,
    governance: {}
  };
}

function makeMessage(index) {
  var isUser = index % 2 === 0;

  return {
    id: 'source_message_' + pad(index, 6),
    conversationId: SOURCE_CONVERSATION_ID,
    sequence: index,
    role: null,
    author: {
      kind: 'participant',
      participantId: isUser
        ? 'participant_user'
        : 'participant_assistant',
      attribution: isUser ? 'user' : 'assistant'
    },
    text:
      'Benchmark message ' + pad(index, 6) +
      ': preserve this exact source text, including punctuation.',
    originalTimestamp: null,
    timestamp: null,
    timestampPrecision: 'unknown',
    sourceTimezone: null,
    timestampStatus: 'unknown',
    receivedAt: RECEIVED_AT,
    origin: {
      type: 'mopapa_native',
      sourceConversationId: null,
      sourceMessageId: null
    },
    quotedSpeakers: [],
    governance: {}
  };
}

function buildWorkload(registrySize) {
  if (
    typeof registrySize !== 'number' ||
    Math.floor(registrySize) !== registrySize ||
    registrySize < 0
  ) {
    throw new TypeError('Registry size must be a non-negative integer');
  }

  var data = {
    schemaVersion: 4,
    datasetId: DATASET_ID,
    importedRecordIdentities: [],
    entries: [],
    learned: {},
    customRooms: [],
    ask: {
      aliases: [],
      boosts: {},
      unanswered: []
    },
    conversations: [],
    messages: [],
    memories: [],
    memorySources: [],
    memoryRelations: []
  };

  if (registrySize === 0) {
    return data;
  }

  var conversationSourceId = SOURCE_CONVERSATION_ID;
  var conversationLocalId = SOURCE_CONVERSATION_ID;

  data.conversations.push(makeConversation());

  data.importedRecordIdentities.push(
    makeIdentity(
      'conversation',
      0,
      conversationLocalId,
      [],
      'active'
    )
  );

  for (var i = 1; i < registrySize; i++) {
    var messageIndex = i - 1;
    var suppressed = messageIndex > 0 &&
      messageIndex % 10 === 0;

    var messageLocalId =
      'source_message_' + pad(messageIndex, 6);

    var references = [{
      datasetId: SOURCE_DATASET_ID,
      recordId: conversationSourceId
    }];

    data.importedRecordIdentities.push(
      makeIdentity(
        'message',
        messageIndex,
        messageLocalId,
        references,
        suppressed ? 'suppressed' : 'active'
      )
    );

    if (!suppressed) {
      data.messages.push(makeMessage(messageIndex));
    }
  }

  return data;
}

function buildSchemaV3Projection(registrySize) {
  var workload = buildWorkload(registrySize);

  return {
    schemaVersion: 3,
    entries: [],
    learned: {},
    customRooms: [],
    ask: {
      aliases: [],
      boosts: {},
      unanswered: []
    },
    conversations: workload.conversations,
    messages: workload.messages,
    memories: [],
    memorySources: [],
    memoryRelations: []
  };
}

module.exports = {
  DATASET_ID: DATASET_ID,
  SOURCE_DATASET_ID: SOURCE_DATASET_ID,
  buildSchemaV3Projection: buildSchemaV3Projection,
  WORKLOAD_SIZES: WORKLOAD_SIZES.slice(),
  buildWorkload: buildWorkload
};

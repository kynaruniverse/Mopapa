
'use strict';

var crypto = require('crypto');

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

function canonicalizeForDigest(value) {
  if (value === null) {
    return 'null';
  }

  if (typeof value === 'string') {
    return JSON.stringify(value);
  }

  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }

  if (typeof value === 'number') {
    if (!isFinite(value)) {
      throw new TypeError('Digest input contains a non-finite number');
    }

    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return '[' + value.map(function (item) {
      return canonicalizeForDigest(item);
    }).join(',') + ']';
  }

  if (typeof value === 'object') {
    var keys = Object.keys(value).sort();

    return '{' + keys.map(function (key) {
      if (typeof value[key] === 'undefined') {
        throw new TypeError('Digest input contains an undefined value');
      }

      return JSON.stringify(key) + ':' +
        canonicalizeForDigest(value[key]);
    }).join(',') + '}';
  }

  throw new TypeError('Unsupported digest input value');
}

function buildSourceEnvelope(identity, record) {
  return {
    identity: {
      datasetId: identity.sourceDatasetId,
      recordId: identity.sourceRecordId
    },
    recordType: identity.sourceRecordType,
    record: record,
    references: identity.sourceReferences
  };
}

function digestEnvelope(envelope) {
  var canonical = canonicalizeForDigest(envelope);

  return crypto
    .createHash('sha512')
    .update(canonical, 'utf8')
    .digest('hex');
}

function verifyIdentityDigest(identity, record) {
  if (
    !identity ||
    identity.sourceDigestAlgorithm !== 'sha512' ||
    identity.sourceCanonicalisation !== 'RFC8785' ||
    identity.sourceDigestInputVersion !== 1
  ) {
    return false;
  }

  return digestEnvelope(
    buildSourceEnvelope(identity, record)
  ) === identity.sourceDigest.toLowerCase();
}

function makeIdentity(type, index, localId, references, status, record) {
  var identity = {
    sourceDatasetId: SOURCE_DATASET_ID,
    sourceRecordType: type,
    sourceRecordId:
      'source_' + type + '_' + pad(index, 6),
    localRecordId: localId,
    sourceDigestAlgorithm: 'sha512',
    sourceCanonicalisation: 'RFC8785',
    sourceDigestInputVersion: 1,
    sourceDigest: '',
    sourceReferences: references,
    importedAt: IMPORTED_AT,
    status: status
  };

  identity.sourceDigest = digestEnvelope(
    buildSourceEnvelope(identity, record)
  );

  return identity;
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

function makeSourceRecord(type, index) {
  if (type === 'conversation') {
    return makeConversation();
  }

  if (type === 'message') {
    return makeMessage(index);
  }

  throw new TypeError('Unsupported source record type: ' + type);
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

  var conversationRecord = makeSourceRecord('conversation', 0);

  data.conversations.push(conversationRecord);

  data.importedRecordIdentities.push(
    makeIdentity(
      'conversation',
      0,
      conversationLocalId,
      [],
      'active',
      conversationRecord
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

    var messageRecord = makeSourceRecord('message', messageIndex);

    data.importedRecordIdentities.push(
      makeIdentity(
        'message',
        messageIndex,
        messageLocalId,
        references,
        suppressed ? 'suppressed' : 'active',
        messageRecord
      )
    );

    if (!suppressed) {
      data.messages.push(messageRecord);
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
  canonicalizeForDigest: canonicalizeForDigest,
  buildSourceEnvelope: buildSourceEnvelope,
  buildSourceRecord: makeSourceRecord,
  verifyIdentityDigest: verifyIdentityDigest,
  WORKLOAD_SIZES: WORKLOAD_SIZES.slice(),
  buildWorkload: buildWorkload
};

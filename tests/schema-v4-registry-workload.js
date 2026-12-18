
'use strict';

var crypto = require('crypto');

var DATASET_ID = '11111111-1111-4111-8111-111111111111';
var SOURCE_DATASET_ID = '22222222-2222-4222-8222-222222222222';
var RECEIVED_AT = '2026-11-29T12:00:00.000Z';
var IMPORTED_AT = '2026-11-29T12:30:00.000Z';

var WORKLOAD_SIZES = [0, 100, 500, 1000, 2000, 5000, 10000];

function pad(value, width) {
  var result = String(value);

  while (result.length < width) {
    result = '0' + result;
  }

  return result;
}

function canonicalizeForDigest(value) {
  if (value === null) return 'null';

  if (typeof value === 'string') return JSON.stringify(value);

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

function digestEnvelope(envelope, algorithm) {
  var canonical = canonicalizeForDigest(envelope);

  return crypto
    .createHash(algorithm)
    .update(canonical, 'utf8')
    .digest('hex');
}

function verifyIdentityDigest(identity, record) {
  if (
    !identity ||
    (identity.sourceDigestAlgorithm !== 'sha512' &&
      identity.sourceDigestAlgorithm !== 'sha256') ||
    identity.sourceCanonicalisation !== 'RFC8785' ||
    identity.sourceDigestInputVersion !== 1
  ) {
    return false;
  }

  var expectedLength =
    identity.sourceDigestAlgorithm === 'sha512' ? 128 : 64;

  if (
    typeof identity.sourceDigest !== 'string' ||
    identity.sourceDigest.length !== expectedLength ||
    !/^[0-9a-fA-F]+$/.test(identity.sourceDigest)
  ) {
    return false;
  }

  return digestEnvelope(
    buildSourceEnvelope(identity, record),
    identity.sourceDigestAlgorithm
  ) === identity.sourceDigest.toLowerCase();
}

function makeIdentity(
  type,
  index,
  localId,
  references,
  status,
  record,
  algorithm
) {
  var identity = {
    sourceDatasetId: SOURCE_DATASET_ID,
    sourceRecordType: type,
    sourceRecordId: 'source_' + type + '_' + pad(index, 6),
    localRecordId: localId,
    sourceDigestAlgorithm: algorithm,
    sourceCanonicalisation: 'RFC8785',
    sourceDigestInputVersion: 1,
    sourceDigest: '',
    sourceReferences: references,
    importedAt: IMPORTED_AT,
    status: status
  };

  identity.sourceDigest = digestEnvelope(
    buildSourceEnvelope(identity, record),
    algorithm
  );

  return identity;
}

function makeConversation(index) {
  var suffix = pad(index, 6);

  return {
    id: 'source_conversation_' + suffix,
    title: 'Registry benchmark conversation ' + suffix,
    origin: {
      type: 'gregoir_native',
      sourceId: null,
      label: 'Created in Gregoir'
    },
    status: 'active',
    participants: [
      {
        id: 'participant_user_' + suffix,
        sourceParticipantId: null,
        kind: 'user',
        displayName: 'User',
        identityStatus: 'unresolved',
        identityKey: null,
        identityHistory: []
      },
      {
        id: 'participant_assistant_' + suffix,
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

function makeMessage(index, conversationIndex, sequence) {
  var isUser = index % 2 === 0;
  var suffix = pad(conversationIndex, 6);

  return {
    id: 'source_message_' + pad(index, 6),
    conversationId: 'source_conversation_' + suffix,
    sequence: sequence,
    role: null,
    author: {
      kind: 'participant',
      participantId: isUser
        ? 'participant_user_' + suffix
        : 'participant_assistant_' + suffix,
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
      type: 'gregoir_native',
      sourceConversationId: null,
      sourceMessageId: null
    },
    quotedSpeakers: [],
    governance: {}
  };
}

function makeSourceRecord(type, index, conversationIndex, sequence) {
  if (type === 'conversation') {
    return makeConversation(index);
  }

  if (type === 'message') {
    return makeMessage(index, conversationIndex, sequence);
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

  if (registrySize === 0) return data;

  var conversationCount = Math.max(
    1,
    Math.floor(registrySize / 10)
  );

  var messageCount = registrySize - conversationCount;

  for (var c = 0; c < conversationCount; c++) {
    var conversationRecord = makeSourceRecord(
      'conversation',
      c
    );

    data.conversations.push(conversationRecord);

    data.importedRecordIdentities.push(
      makeIdentity(
        'conversation',
        c,
        conversationRecord.id,
        [],
        'active',
        conversationRecord,
        c % 2 === 0 ? 'sha512' : 'sha256'
      )
    );
  }

  for (var i = 0; i < messageCount; i++) {
    var conversationIndex = i % conversationCount;
    var sequence = Math.floor(i / conversationCount);
    var suppressed = sequence % 9 === 8;

    var conversationId =
      data.conversations[conversationIndex].id;

    var references = [{
      datasetId: SOURCE_DATASET_ID,
      recordId: conversationId
    }];

    var messageRecord = makeSourceRecord(
      'message',
      i,
      conversationIndex,
      sequence
    );

    data.importedRecordIdentities.push(
      makeIdentity(
        'message',
        i,
        messageRecord.id,
        references,
        suppressed ? 'suppressed' : 'active',
        messageRecord,
        i % 2 === 0 ? 'sha512' : 'sha256'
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

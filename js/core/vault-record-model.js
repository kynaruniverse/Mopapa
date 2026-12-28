
'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.vaultRecordModel = (function () {
  var MODEL_VERSION = 2;

  var COLLECTIONS = {
    sources: {
      kinds: ['source-record'],
      indexFields: [
        'kind',
        'sourceType',
        'createdAt',
        'updatedAt'
      ]
    },

    knowledge: {
      kinds: ['knowledge-record'],
      indexFields: [
        'kind',
        'status',
        'supersedesId',
        'createdAt',
        'updatedAt'
      ]
    },

    evidence: {
      kinds: ['evidence-link'],
      indexFields: [
        'kind',
        'relationship',
        'leftCollection',
        'leftId',
        'rightCollection',
        'rightId',
        'createdAt'
      ]
    },

    governance: {
      kinds: [
        'context-contract',
        'disclosure-record',
        'action-contract',
        'approval-request',
        'execution-record',
        'audit-event'
      ],
      indexFields: [
        'kind',
        'createdAt',
        'updatedAt'
      ]
    },

    system: {
      kinds: ['dataset-manifest'],
      indexFields: [
        'kind',
        'format',
        'createdAt'
      ]
    },

    conversations: {
      kinds: ['conversation-record'],
      indexFields: [
        'kind',
        'status',
        'receivedAt',
        'updatedAt'
      ]
    },

    messages: {
      kinds: ['message-record'],
      indexFields: [
        'kind',
        'conversationId',
        'sequence',
        'receivedAt'
      ]
    }
  };

  var SOURCE_TYPES = [
    'conversation',
    'message',
    'document',
    'attachment',
    'note',
    'event',
    'other'
  ];

  var KNOWLEDGE_STATUSES = [
    'candidate',
    'approved',
    'rejected',
    'corrected',
    'disputed',
    'superseded'
  ];

  var EVIDENCE_RELATIONSHIPS = [
    'supports',
    'contradicts',
    'derived-from'
  ];

  var PROVENANCE_ORIGINS = [
    'user',
    'import',
    'application',
    'ai',
    'external'
  ];

  function isObject(value) {
    return !!value &&
      typeof value === 'object' &&
      !Array.isArray(value);
  }

  function validId(value) {
    return typeof value === 'string' &&
      value.length > 0 &&
      value.length <= 256 &&
      value.trim() === value;
  }

  function validTimestamp(value) {
    if (typeof value !== 'string' || !value) {
      return false;
    }
  
    var match = value.match(
      /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|([+-])(\d{2}):(\d{2}))$/
    );
  
    if (!match || isNaN(Date.parse(value))) {
      return false;
    }
  
    var year = Number(match[1]);
    var month = Number(match[2]);
    var day = Number(match[3]);
    var hour = Number(match[4]);
    var minute = Number(match[5]);
    var second = Number(match[6]);
  
    if (
      month < 1 ||
      month > 12 ||
      hour > 23 ||
      minute > 59 ||
      second > 59
    ) {
      return false;
    }
  
    var leapYear =
      year % 4 === 0 &&
      (year % 100 !== 0 || year % 400 === 0);
  
    var daysPerMonth = [
      31,
      leapYear ? 29 : 28,
      31,
      30,
      31,
      30,
      31,
      31,
      30,
      31,
      30,
      31
    ];
  
    if (
      day < 1 ||
      day > daysPerMonth[month - 1]
    ) {
      return false;
    }
  
    if (
      match[8] !== 'Z' &&
      (
        Number(match[10]) > 23 ||
        Number(match[11]) > 59
      )
    ) {
      return false;
    }
  
    return true;
  }

  function includes(list, value) {
    return list.indexOf(value) !== -1;
  }

  function validProvenance(value) {
    if (
      !isObject(value) ||
      !includes(PROVENANCE_ORIGINS, value.origin) ||
      !validTimestamp(value.capturedAt)
    ) {
      return false;
    }

    if (
      Object.prototype.hasOwnProperty.call(value, 'sourceId') &&
      value.sourceId !== null &&
      !validId(value.sourceId)
    ) {
      return false;
    }

    if (
      Object.prototype.hasOwnProperty.call(value, 'actorId') &&
      value.actorId !== null &&
      !validId(value.actorId)
    ) {
      return false;
    }

    return true;
  }


  function validEnvelope(record) {
    return (
      isObject(record) &&
      validId(record.id) &&
      typeof record.kind === 'string' &&
      typeof record.schemaVersion === 'number' &&
      record.schemaVersion === MODEL_VERSION &&
      validTimestamp(record.createdAt) &&
      validTimestamp(record.updatedAt) &&
      Date.parse(record.updatedAt) >= Date.parse(record.createdAt) &&
      validProvenance(record.provenance)
    );
  }

  function validSourceRecord(record) {
    if (!includes(SOURCE_TYPES, record.sourceType)) {
      return false;
    }

    if (record.sourceType === 'note') {
      return (
        typeof record.title === 'string' &&
        record.title.trim().length > 0 &&
        record.title.length <= 160 &&
        typeof record.content === 'string' &&
        record.content.trim().length > 0 &&
        record.content.length <= 10000
      );
    }

    return (
      (
        typeof record.content === 'string' &&
        record.content.trim().length > 0
      ) ||
      isObject(record.content)
    );
  }


  function validKnowledgeRecord(record) {
    if (
      typeof record.statement !== 'string' ||
      !record.statement.trim() ||
      !includes(KNOWLEDGE_STATUSES, record.status) ||
      Object.prototype.hasOwnProperty.call(record, 'evidenceIds')
    ) {
      return false;
    }

    if (
      Object.prototype.hasOwnProperty.call(record, 'supersedesId') &&
      record.supersedesId !== null &&
      (
        !validId(record.supersedesId) ||
        record.supersedesId === record.id
      )
    ) {
      return false;
    }

    if (
      Object.prototype.hasOwnProperty.call(record, 'validFrom') &&
      record.validFrom !== null &&
      !validTimestamp(record.validFrom)
    ) {
      return false;
    }

    if (
      Object.prototype.hasOwnProperty.call(record, 'validTo') &&
      record.validTo !== null &&
      !validTimestamp(record.validTo)
    ) {
      return false;
    }

    if (
      record.validFrom !== undefined &&
      record.validFrom !== null &&
      record.validTo !== undefined &&
      record.validTo !== null &&
      Date.parse(record.validTo) < Date.parse(record.validFrom)
    ) {
      return false;
    }

    return true;
  }

  function validEvidenceLink(record) {
    return (
      includes(
        EVIDENCE_RELATIONSHIPS,
        record.relationship
      ) &&
      (
        record.leftCollection === 'sources' ||
        record.leftCollection === 'knowledge' ||
        record.leftCollection === 'messages'
      ) &&
      validId(record.leftId) &&
      (
        record.rightCollection === 'sources' ||
        record.rightCollection === 'knowledge' ||
        record.rightCollection === 'messages'
      ) &&
      validId(record.rightId) &&
      !(
        record.leftCollection === record.rightCollection &&
        record.leftId === record.rightId
      )
    );
  }

  function validGovernanceRecord(record) {
    if (!isObject(record.details)) {
      return false;
    }

    if (
      Object.prototype.hasOwnProperty.call(record, 'status') &&
      (
        typeof record.status !== 'string' ||
        !record.status.trim() ||
        record.status.length > 64
      )
    ) {
      return false;
    }

    return true;
  }

  function validConversationRecord(record) {
    return (
      (record.status === 'active' || record.status === 'archived') &&
      validTimestamp(record.receivedAt) &&
      isObject(record.payload) &&
      record.payload.id === record.id &&
      record.payload.status === record.status &&
      record.payload.receivedAt === record.receivedAt
    );
  }

  function validMessageRecord(record) {
    return (
      validId(record.conversationId) &&
      typeof record.sequence === 'number' &&
      isFinite(record.sequence) &&
      record.sequence >= 0 &&
      Math.floor(record.sequence) === record.sequence &&
      validTimestamp(record.receivedAt) &&
      isObject(record.payload) &&
      record.payload.id === record.id &&
      record.payload.conversationId === record.conversationId &&
      record.payload.sequence === record.sequence &&
      record.payload.receivedAt === record.receivedAt
    );
  }
  
  function validSystemRecord(record) {
    return (
      record.kind === 'dataset-manifest' &&
      record.id === 'dataset-manifest' &&
      record.format === 'gregoir-domain-vault' &&
      validId(record.datasetId) &&
      typeof record.dataModelVersion === 'number' &&
      isFinite(record.dataModelVersion) &&
      Math.floor(record.dataModelVersion) === record.dataModelVersion &&
      record.dataModelVersion >= 1 &&
      validTimestamp(record.createdAt)
    );
  }

  function validateRecord(collection, record) {
    var definition = COLLECTIONS[collection];

    if (!definition) {
      return {
        ok: false,
        reason: 'unknown-collection'
      };
    }

    if (!isObject(record)) {
      return {
        ok: false,
        reason: 'invalid-record'
      };
    }

    if (!includes(definition.kinds, record.kind)) {
      return {
        ok: false,
        reason: 'unsupported-record-kind'
      };
    }

    if (collection === 'system') {
      return validSystemRecord(record)
        ? { ok: true, collection: collection, kind: record.kind }
        : { ok: false, reason: 'invalid-system-record' };
    }

    if (!validEnvelope(record)) {
      return {
        ok: false,
        reason: 'invalid-record-envelope'
      };
    }

    var valid = false;

    if (collection === 'sources') {
      valid = validSourceRecord(record);
    } else if (collection === 'knowledge') {
      valid = validKnowledgeRecord(record);
    } else if (collection === 'evidence') {
      valid = validEvidenceLink(record);
    } else if (collection === 'governance') {
      valid = validGovernanceRecord(record);
    } else if (collection === 'conversations') {
      valid = validConversationRecord(record);
    } else if (collection === 'messages') {
      valid = validMessageRecord(record);
    }

    return valid
      ? {
          ok: true,
          collection: collection,
          kind: record.kind
        }
      : {
          ok: false,
          reason: 'invalid-record-content'
        };
  }

  function indexFields(collection) {
    var definition = COLLECTIONS[collection];

    if (!definition) {
      return [];
    }

    return definition.indexFields.slice();
  }

  function collectionNames() {
    return Object.keys(COLLECTIONS);
  }

  function definition(collection) {
    var item = COLLECTIONS[collection];

    if (!item) {
      return null;
    }

    return {
      kinds: item.kinds.slice(),
      indexFields: item.indexFields.slice()
    };
  }

  return {
    modelVersion: function () {
      return MODEL_VERSION;
    },

    collectionNames: collectionNames,
    definition: definition,
    indexFields: indexFields,
    kinds: function (collection) {
      return COLLECTIONS[collection].kinds.slice();
    },
    validateRecord: validateRecord
  };
})();

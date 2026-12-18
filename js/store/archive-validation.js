
var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.archiveValidation = (function () {
  function validMemoryCollections(value, requireAll) {
    var names = [
      'conversations',
      'messages',
      'memories',
      'memorySources',
      'memoryRelations'
    ];

    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return false;
    }

    for (var i = 0; i < names.length; i++) {
      var name = names[i];
      var present = Object.prototype.hasOwnProperty.call(value, name);

      if (!present) {
        if (requireAll) return false;
        continue;
      }

      if (!Array.isArray(value[name]) || value[name].length !== 0) {
        return false;
      }
    }

    return true;
  }
  
  function validArchiveTimestamp(value, requireUtc) {
    if (typeof value !== 'string' || !value) return false;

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

    return !requireUtc || match[8] === 'Z';
  }

  function validDatasetId(value) {
    return (
      typeof value === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
    );
  }

  function validMigrationProof(value) {
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      typeof value.migrationType !== 'string' ||
      !value.migrationType.trim() ||
      value.formatVersion !== 1 ||
      value.sourceSchemaVersion !== 3 ||
      !validDatasetId(value.datasetId) ||
      typeof value.conversationCount !== 'number' ||
      !isFinite(value.conversationCount) ||
      value.conversationCount < 0 ||
      Math.floor(value.conversationCount) !== value.conversationCount ||
      typeof value.messageCount !== 'number' ||
      !isFinite(value.messageCount) ||
      value.messageCount < 0 ||
      Math.floor(value.messageCount) !== value.messageCount ||
      !Array.isArray(value.conversationOrder) ||
      !Array.isArray(value.messageOrder) ||
      value.conversationOrder.length !== value.conversationCount ||
      value.messageOrder.length !== value.messageCount ||
      value.digestAlgorithm !== 'sha256' ||
      typeof value.digest !== 'string' ||
      !/^[0-9a-f]{64}$/i.test(value.digest)
    ) {
      return false;
    }

    var conversationIds = Object.create(null);

    for (var i = 0; i < value.conversationOrder.length; i++) {
      var conversationId = value.conversationOrder[i];

      if (
        typeof conversationId !== 'string' ||
        !conversationId.trim() ||
        Object.prototype.hasOwnProperty.call(
          conversationIds,
          conversationId
        )
      ) {
        return false;
      }

      conversationIds[conversationId] = true;
    }

    var messageIds = Object.create(null);

    for (var j = 0; j < value.messageOrder.length; j++) {
      var messageId = value.messageOrder[j];

      if (
        typeof messageId !== 'string' ||
        !messageId.trim() ||
        Object.prototype.hasOwnProperty.call(
          messageIds,
          messageId
        )
      ) {
        return false;
      }

      messageIds[messageId] = true;
    }

    return true;
  }

  function validArchiveNullableString(value) {
    return value === null || typeof value === 'string';
  }

  function validArchiveOrigin(value, conversationOrigin) {
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      (
        value.type !== 'gregoir_native' &&
        value.type !== 'user_supplied'
      )
    ) {
      return false;
    }

    if (conversationOrigin) {
      return (
        (
          !Object.prototype.hasOwnProperty.call(value, 'sourceId') ||
          validArchiveNullableString(value.sourceId)
        ) &&
        (
          !Object.prototype.hasOwnProperty.call(value, 'label') ||
          (
            validArchiveNullableString(value.label) &&
            (value.label === null || value.label.length <= 100)
          )
        )
      );
    }

    return (
      Object.prototype.hasOwnProperty.call(value, 'sourceConversationId') &&
      validArchiveNullableString(value.sourceConversationId) &&
      Object.prototype.hasOwnProperty.call(value, 'sourceMessageId') &&
      validArchiveNullableString(value.sourceMessageId)
    );
  }
  function validSchemaV3ArchiveCollections(value) {
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      value.schemaVersion !== 3 ||
      !Array.isArray(value.conversations) ||
      !Array.isArray(value.messages) ||
      !Array.isArray(value.memories) ||
      !Array.isArray(value.memorySources) ||
      !Array.isArray(value.memoryRelations) ||
      value.memories.length !== 0 ||
      value.memorySources.length !== 0 ||
      value.memoryRelations.length !== 0
    ) {
      return false;
    }
  
    var conversations = Object.create(null);
    var messages = Object.create(null);
    var participantIndexes = Object.create(null);
  
    for (var i = 0; i < value.conversations.length; i++) {
      var conversation = value.conversations[i];
  
      if (
        !conversation ||
        typeof conversation !== 'object' ||
        Array.isArray(conversation) ||
        typeof conversation.id !== 'string' ||
        !conversation.id.trim() ||
        conversations[conversation.id] ||
        (
          conversation.title !== null &&
          conversation.title !== undefined &&
          (
            typeof conversation.title !== 'string' ||
            conversation.title.length > 200
          )
        ) ||
        (
          conversation.status !== 'active' &&
          conversation.status !== 'archived'
        ) ||
        !Array.isArray(conversation.participants) ||
        !validArchiveOrigin(conversation.origin, true) ||
        !Object.prototype.hasOwnProperty.call(conversation, 'createdAt') ||
        !validArchiveNullableString(conversation.createdAt) ||
        !Object.prototype.hasOwnProperty.call(conversation, 'updatedAt') ||
        !validArchiveNullableString(conversation.updatedAt) ||
        !validArchiveTimestamp(conversation.receivedAt, true) ||
        !conversation.governance ||
        typeof conversation.governance !== 'object' ||
        Array.isArray(conversation.governance)
      ) {
        return false;
      }
  
      conversations[conversation.id] = conversation;
  
      var participants = Object.create(null);
  
      for (var j = 0; j < conversation.participants.length; j++) {
        var participant = conversation.participants[j];
  
        if (
          !participant ||
          typeof participant !== 'object' ||
          Array.isArray(participant) ||
          typeof participant.id !== 'string' ||
          !participant.id.trim() ||
          participants[participant.id] ||
          (
            participant.sourceParticipantId !== undefined &&
            !validArchiveNullableString(participant.sourceParticipantId)
          ) ||
          (
            participant.kind !== 'user' &&
            participant.kind !== 'assistant' &&
            participant.kind !== 'third_party' &&
            participant.kind !== 'system' &&
            participant.kind !== 'unknown'
          ) ||
          (
            participant.displayName !== undefined &&
            participant.displayName !== null &&
            (
              typeof participant.displayName !== 'string' ||
              participant.displayName.length > 200
            )
          ) ||
          (
            participant.identityStatus !== 'unresolved' &&
            participant.identityStatus !== 'ambiguous' &&
            participant.identityStatus !== 'unknown'
          ) ||
          participant.identityKey !== null ||
          !Array.isArray(participant.identityHistory) ||
          participant.identityHistory.length !== 0
        ) {
          return false;
        }
  
        participants[participant.id] = participant;
      }
  
      participantIndexes[conversation.id] = participants;
    }
  
    var sequences = Object.create(null);
  
    for (var k = 0; k < value.messages.length; k++) {
      var message = value.messages[k];
  
      if (
        !message ||
        typeof message !== 'object' ||
        Array.isArray(message) ||
        typeof message.id !== 'string' ||
        !message.id.trim() ||
        messages[message.id] ||
        typeof message.conversationId !== 'string' ||
        !conversations[message.conversationId] ||
        typeof message.sequence !== 'number' ||
        !isFinite(message.sequence) ||
        message.sequence < 0 ||
        Math.floor(message.sequence) !== message.sequence ||
        (
          message.role !== null &&
          typeof message.role !== 'string'
        ) ||
        typeof message.text !== 'string' ||
        !message.text.trim() ||
        (
          message.originalTimestamp !== null &&
          typeof message.originalTimestamp !== 'string' &&
          typeof message.originalTimestamp !== 'number'
        ) ||
        (
          message.timestamp !== null &&
          !validArchiveTimestamp(message.timestamp, false)
        ) ||
        (
          message.timestampPrecision !== 'year' &&
          message.timestampPrecision !== 'month' &&
          message.timestampPrecision !== 'day' &&
          message.timestampPrecision !== 'minute' &&
          message.timestampPrecision !== 'second' &&
          message.timestampPrecision !== 'millisecond' &&
          message.timestampPrecision !== 'unknown'
        ) ||
        !validArchiveNullableString(message.sourceTimezone) ||
        (
          message.timestampStatus !== 'normalised' &&
          message.timestampStatus !== 'unknown' &&
          message.timestampStatus !== 'invalid' &&
          message.timestampStatus !== 'ambiguous'
        ) ||
        (
          message.timestampStatus === 'normalised' &&
    message.timestamp === null
        ) ||
        !validArchiveTimestamp(message.receivedAt, true) ||
        !validArchiveOrigin(message.origin, false) ||
        !Array.isArray(message.quotedSpeakers) ||
        !message.governance ||
        typeof message.governance !== 'object' ||
        Array.isArray(message.governance)
      ) {
        return false;
      }
  
      var parentConversation = conversations[message.conversationId];
      var participantIndex = participantIndexes[message.conversationId];
      var author = message.author;
  
      if (
        !author ||
        typeof author !== 'object' ||
        Array.isArray(author)
      ) {
        return false;
      }
  
      if (author.kind === 'participant') {
        var authorParticipant = participantIndex[author.participantId];
  
        if (
          !authorParticipant ||
          authorParticipant.kind === 'system' ||
          authorParticipant.kind === 'unknown' ||
          author.attribution !== authorParticipant.kind
        ) {
          return false;
        }
      } else if (
        author.kind === 'system'
      ) {
        if (
          author.participantId !== null ||
          author.attribution !== 'assistant'
        ) {
          return false;
        }
      } else if (
        author.kind === 'unknown'
      ) {
        if (
          author.participantId !== null ||
          author.attribution !== 'unknown'
        ) {
          return false;
        }
      } else {
        return false;
      }
  
      if (
        parentConversation.origin.sourceId !== undefined &&
        parentConversation.origin.sourceId !== null &&
        message.origin.sourceConversationId !== null &&
        message.origin.sourceConversationId !==
          parentConversation.origin.sourceId
      ) {
        return false;
      }
  
      var sequenceKey = message.conversationId + ':' + message.sequence;
  
      if (sequences[sequenceKey]) return false;
      sequences[sequenceKey] = true;
      messages[message.id] = message;
  
      var quoteIndex = Object.create(null);
  
      for (var q = 0; q < message.quotedSpeakers.length; q++) {
        var quote = message.quotedSpeakers[q];
  
        if (
          !quote ||
          typeof quote !== 'object' ||
          Array.isArray(quote) ||
          typeof quote.id !== 'string' ||
          !quote.id.trim() ||
          quoteIndex[quote.id] ||
          (
            quote.participantId !== null &&
            (
              typeof quote.participantId !== 'string' ||
              !participantIndex[quote.participantId]
            )
          ) ||
          (
            quote.speakerLabel !== null &&
            (
              typeof quote.speakerLabel !== 'string' ||
              quote.speakerLabel.length > 200
            )
          ) ||
          (
            quote.attribution !== 'user' &&
            quote.attribution !== 'assistant' &&
            quote.attribution !== 'third_party' &&
            quote.attribution !== 'unknown'
          ) ||
          (
            quote.status !== 'resolved' &&
            quote.status !== 'unresolved' &&
            quote.status !== 'ambiguous' &&
            quote.status !== 'unknown'
          ) ||
          (
            quote.quotationType !== 'direct_quote' &&
            quote.quotationType !== 'reported_speech' &&
            quote.quotationType !== 'paraphrase' &&
            quote.quotationType !== 'uncertain'
          ) ||
          (
            quote.parentQuoteId !== null &&
            typeof quote.parentQuoteId !== 'string'
          )
        ) {
          return false;
        }
  
        if (
          (quote.textStart === null) !==
          (quote.textEnd === null)
        ) {
          return false;
        }
  
        if (
          quote.textStart !== null &&
          (
            typeof quote.textStart !== 'number' ||
            typeof quote.textEnd !== 'number' ||
            Math.floor(quote.textStart) !== quote.textStart ||
            Math.floor(quote.textEnd) !== quote.textEnd ||
            quote.textStart < 0 ||
            quote.textEnd <= quote.textStart ||
            quote.textEnd > message.text.length
          )
        ) {
          return false;
        }
  
        if (quote.participantId !== null) {
          var quoteParticipant = participantIndex[quote.participantId];
  
          if (
            quoteParticipant.kind !== quote.attribution
          ) {
            return false;
          }
        }
  
        quoteIndex[quote.id] = quote;
      }
  
      for (var q2 = 0; q2 < message.quotedSpeakers.length; q2++) {
        var childQuote = message.quotedSpeakers[q2];
  
        if (childQuote.parentQuoteId !== null) {
          var parentQuote = quoteIndex[childQuote.parentQuoteId];
  
          if (
            !parentQuote ||
            parentQuote.id === childQuote.id ||
            (
              childQuote.textStart !== null &&
              parentQuote.textStart !== null &&
              (
                childQuote.textStart < parentQuote.textStart ||
                childQuote.textEnd > parentQuote.textEnd
              )
            )
          ) {
            return false;
          }
  
          var visited = Object.create(null);
          var currentQuote = childQuote;
  
          while (currentQuote.parentQuoteId !== null) {
            if (visited[currentQuote.id]) return false;
            visited[currentQuote.id] = true;
            currentQuote = quoteIndex[currentQuote.parentQuoteId];
  
            if (!currentQuote) return false;
          }
        }
      }
    }
    return true;
  }

  function validSchemaV3ArchiveRepositoryCollections(
    conversations,
    messages
  ) {
    if (
      !Array.isArray(conversations) ||
      !Array.isArray(messages)
    ) {
      return false;
    }

    return validSchemaV3ArchiveCollections({
      schemaVersion: 3,
      conversations: conversations,
      messages: messages,
      memories: [],
      memorySources: [],
      memoryRelations: []
    });
  }

  function createDatasetId() {
    var cryptoApi = window.crypto;

    if (
      !cryptoApi ||
      typeof cryptoApi.getRandomValues !== 'function' ||
      typeof Uint8Array !== 'function'
    ) {
      return null;
    }

    try {
      var bytes = new Uint8Array(16);
      cryptoApi.getRandomValues(bytes);

      bytes[6] = (bytes[6] & 15) | 64;
      bytes[8] = (bytes[8] & 63) | 128;

      var hex = [];

      for (var i = 0; i < bytes.length; i++) {
        hex.push(('0' + bytes[i].toString(16)).slice(-2));
      }

      var value = hex.join('');

      return (
        value.slice(0, 8) + '-' +
        value.slice(8, 12) + '-' +
        value.slice(12, 16) + '-' +
        value.slice(16, 20) + '-' +
        value.slice(20)
      );
    } catch (e) {
      return null;
    }
  }
  
  return {
    validMemoryCollections: validMemoryCollections,
    validSchemaV3ArchiveCollections: validSchemaV3ArchiveCollections,
    validSchemaV3ArchiveRepositoryCollections:
      validSchemaV3ArchiveRepositoryCollections,
    validArchiveTimestamp: validArchiveTimestamp,
    validDatasetId: validDatasetId,
    validMigrationProof: validMigrationProof,
    validArchiveNullableString: validArchiveNullableString,
    validArchiveOrigin: validArchiveOrigin,
    createDatasetId: createDatasetId
  };
})();

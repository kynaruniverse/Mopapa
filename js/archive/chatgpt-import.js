'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.chatgptImport = (function () {
  var EMPTY_TEXT =
    '[Original message contains no plain text. ' +
    'The original source payload is preserved.]';

  function fail(reason, detail) {
    return {
      ok: false,
      reason: reason,
      detail: detail || null
    };
  }

  function isObject(value) {
    return !!value &&
      typeof value === 'object' &&
      !Array.isArray(value);
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function validId(value) {
    return typeof value === 'string' &&
      value.trim().length > 0;
  }

  function validTime(value) {
    return typeof value === 'number' &&
      isFinite(value) &&
      isFinite(new Date(value * 1000).getTime());
  }

  function isoTime(value) {
    if (!validTime(value)) return null;

    try {
      return new Date(value * 1000).toISOString();
    } catch (error) {
      return null;
    }
  }

  function timestampFields(value) {
    if (value === null || value === undefined) {
      return {
        originalTimestamp: null,
        timestamp: null,
        timestampPrecision: 'unknown',
        timestampStatus: 'unknown'
      };
    }

    if (!validTime(value)) {
      return {
        originalTimestamp:
          typeof value === 'string' ||
          typeof value === 'number'
            ? value
            : null,
        timestamp: null,
        timestampPrecision: 'unknown',
        timestampStatus: 'invalid'
      };
    }

    return {
      originalTimestamp: value,
      timestamp: isoTime(value),
      timestampPrecision:
        value % 1 === 0 ? 'second' : 'millisecond',
      timestampStatus: 'normalised'
    };
  }

  function extractText(content) {
    if (!isObject(content)) return '';

    if (typeof content.text === 'string') {
      return content.text;
    }

    if (!Array.isArray(content.parts)) {
      return '';
    }

    var parts = [];

    content.parts.forEach(function (part) {
      if (typeof part === 'string') {
        parts.push(part);
      } else if (
        isObject(part) &&
        typeof part.text === 'string'
      ) {
        parts.push(part.text);
      }
    });

    return parts.join('\n');
  }

  function hasNonTextContent(content) {
    if (!isObject(content) || !Array.isArray(content.parts)) {
      return false;
    }

    return content.parts.some(function (part) {
      return typeof part !== 'string' &&
        !(
          isObject(part) &&
          typeof part.text === 'string'
        );
    });
  }

  function sourceConversationMetadata(source) {
    var metadata = Object.create(null);

    Object.keys(source).forEach(function (key) {
      if (key !== 'mapping') {
        metadata[key] = source[key];
      }
    });

    return clone(metadata);
  }

  function buildSourceGraph(source) {
    var mappingKeys = Object.keys(source.mapping);
    var records = [];
    var byKey = Object.create(null);
    var byAlias = Object.create(null);

    function addAlias(alias, record) {
      if (!validId(alias)) {
        throw new Error('invalid-source-graph');
      }

      if (
        Object.prototype.hasOwnProperty.call(byAlias, alias) &&
        byAlias[alias] !== record
      ) {
        throw new Error('invalid-source-graph');
      }

      byAlias[alias] = record;
    }

    mappingKeys.forEach(function (key, index) {
      var node = source.mapping[key];

      if (!validId(key) || !isObject(node)) {
        throw new Error('invalid-source-graph');
      }

      var record = {
        key: key,
        index: index,
        node: node,
        identity: validId(node.id) ? node.id : key,
        parentRecord: null,
        childRecords: [],
        hasChildren: Object.prototype.hasOwnProperty.call(
          node,
          'children'
        )
      };

      if (Object.prototype.hasOwnProperty.call(byKey, key)) {
        throw new Error('invalid-source-graph');
      }

      byKey[key] = record;
      records.push(record);

      addAlias(key, record);

      if (validId(node.id)) {
        addAlias(node.id, record);
      }
    });

    function resolveReference(value) {
      if (!validId(value)) {
        return null;
      }

      return byAlias[value] || null;
    }

    records.forEach(function (record) {
      var node = record.node;

      if (
        node.parent !== null &&
        node.parent !== undefined
      ) {
        record.parentRecord = resolveReference(node.parent);

        if (!record.parentRecord) {
          throw new Error('invalid-source-graph');
        }
      }

      var children = node.children === undefined
        ? []
        : node.children;

      if (!Array.isArray(children)) {
        throw new Error('invalid-source-graph');
      }

      var seenChildren = Object.create(null);

      children.forEach(function (childId) {
        var child = resolveReference(childId);

        if (!child || seenChildren[child.key]) {
          throw new Error('invalid-source-graph');
        }

        seenChildren[child.key] = true;
        record.childRecords.push(child);
      });
    });

    records.forEach(function (record) {
      if (record.parentRecord) {
        if (record.parentRecord.hasChildren) {
          if (
            record.parentRecord.childRecords.indexOf(record) === -1
          ) {
            throw new Error('invalid-source-graph');
          }
        } else if (
          record.parentRecord.childRecords.indexOf(record) === -1
        ) {
          record.parentRecord.childRecords.push(record);
        }
      }

      record.childRecords.forEach(function (child) {
        if (child.parentRecord !== record) {
          throw new Error('invalid-source-graph');
        }
      });
    });

    records.forEach(function (record) {
      var current = record;
      var visited = Object.create(null);

      while (current) {
        if (visited[current.key]) {
          throw new Error('invalid-source-graph');
        }

        visited[current.key] = true;
        current = current.parentRecord;
      }
    });

    var graphNodes = records.map(function (record) {
      var message = record.node.message;

      return {
        sourceNodeId: record.key,
        sourceNodeIdentity: record.identity,
        sourceOrder: record.index,
        parentNodeId: record.parentRecord
          ? record.parentRecord.key
          : null,
        childNodeIds: record.childRecords.map(
          function (child) {
            return child.key;
          }
        ),
        hasMessage:
          message !== null &&
          message !== undefined,
        sourceMessageId:
          isObject(message) && validId(message.id)
            ? message.id
            : null
      };
    });

    return {
      byKey: byKey,
      graph: {
        nodes: graphNodes,
        rootNodeIds: graphNodes.filter(
          function (node) {
            return node.parentNodeId === null;
          }
        ).map(function (node) {
          return node.sourceNodeId;
        })
      }
    };
  }
  
  function compareNodes(a, b) {
    var aTime = validTime(a.message.create_time)
      ? a.message.create_time
      : null;

    var bTime = validTime(b.message.create_time)
      ? b.message.create_time
      : null;

    if (aTime !== null && bTime === null) return -1;
    if (aTime === null && bTime !== null) return 1;

    if (aTime !== null && bTime !== null) {
      if (aTime < bTime) return -1;
      if (aTime > bTime) return 1;
    }

    if (a.nodeId < b.nodeId) return -1;
    if (a.nodeId > b.nodeId) return 1;

    return 0;
  }

  function authorFor(message, participants) {
    var author = isObject(message.author)
      ? message.author
      : {};

    var role = typeof author.role === 'string'
      ? author.role
      : null;

    var name = typeof author.name === 'string'
      ? author.name
      : null;

    if (role === 'system' || role === 'developer') {
      return {
        kind: 'system',
        participantId: null,
        attribution: 'assistant'
      };
    }

    if (role !== 'user' && role !== 'assistant' && !role) {
      return {
        kind: 'unknown',
        participantId: null,
        attribution: 'unknown'
      };
    }

    var kind = role === 'user'
      ? 'user'
      : role === 'assistant'
        ? 'assistant'
        : 'third_party';

    var sourceParticipantId =
      role + ':' + (name || '');

    var existing = participants.filter(
      function (participant) {
        return participant.sourceParticipantId ===
          sourceParticipantId;
      }
    )[0];

    if (existing) {
      return {
        kind: 'participant',
        participantId: existing.id,
        attribution: existing.kind
      };
    }

    var participant = {
      id: 'chatgpt:participant:' +
        participants.length + ':' +
        sourceParticipantId,
      sourceParticipantId: sourceParticipantId,
      kind: kind,
      displayName: (name || role).slice(0, 200),
      identityStatus: 'unresolved',
      identityKey: null,
      identityHistory: []
    };

    participants.push(participant);

    return {
      kind: 'participant',
      participantId: participant.id,
      attribution: participant.kind
    };
  }

  function parseConversation(source, receivedAt) {
    if (
      !isObject(source) ||
      !validId(source.id) ||
      !isObject(source.mapping)
    ) {
      return fail('invalid-conversation');
    }

    var nodes = [];
    var seenMessageIds = Object.create(null);
    var sourceGraph = buildSourceGraph(source);

    Object.keys(source.mapping).forEach(function (nodeId) {
      var node = source.mapping[nodeId];

      if (node.message === null ||
          node.message === undefined) {
        return;
      }

      if (!isObject(node.message)) {
        throw new TypeError('invalid-message');
      }

      var sourceMessageId = validId(node.message.id)
        ? node.message.id
        : null;

      var identity = sourceMessageId || nodeId;

      if (!validId(identity)) {
        throw new TypeError('invalid-message-id');
      }

      if (seenMessageIds[identity]) {
        throw new TypeError('duplicate-message-id');
      }

      seenMessageIds[identity] = true;

      nodes.push({
        nodeId: nodeId,
        node: node,
        message: node.message,
        sourceMessageId: sourceMessageId,
        sourceOrder: sourceGraph.byKey[nodeId].index
      });
    });

    nodes.sort(compareNodes);

    var participants = [];
    var conversationId =
      'chatgpt:conversation:' + source.id;

    var conversation = {
      id: conversationId,
      title: typeof source.title === 'string'
        ? source.title.slice(0, 200)
        : 'Imported ChatGPT conversation',
      origin: {
        type: 'user_supplied',
        sourceId: source.id,
        label: 'ChatGPT conversation export',
        sourceConversationMetadata:
          sourceConversationMetadata(source),
        sourceGraph: sourceGraph.graph
      },
      
      status: 'active',
      participants: participants,
      createdAt: isoTime(source.create_time),
      updatedAt: isoTime(source.update_time),
      receivedAt: receivedAt,
      governance: {}
    };

    var messages = [];

    nodes.forEach(function (item, index) {
      var sourceMessage = item.message;
      var content = extractText(sourceMessage.content);
      var hasPlainText = content.trim().length > 0;
      var text = hasPlainText ? content : EMPTY_TEXT;
      var timestamp = timestampFields(
        sourceMessage.create_time
      );

      var author = authorFor(
        sourceMessage,
        participants
      );

      messages.push({
        id: 'chatgpt:message:' +
          source.id + ':' +
          (item.sourceMessageId || item.nodeId),
        conversationId: conversationId,
        sequence: index,
        role: typeof sourceMessage.author === 'object' &&
          sourceMessage.author &&
          typeof sourceMessage.author.role === 'string'
            ? sourceMessage.author.role
            : null,
        author: author,
        text: text,
        originalTimestamp: timestamp.originalTimestamp,
        timestamp: timestamp.timestamp,
        timestampPrecision: timestamp.timestampPrecision,
        sourceTimezone: null,
        timestampStatus: timestamp.timestampStatus,
        receivedAt: receivedAt,
        origin: {
          type: 'user_supplied',
          sourceConversationId: source.id,
          sourceMessageId: item.sourceMessageId,
          sourceNodeId: item.nodeId,
          sourceOrder: item.sourceOrder,
          sourceParentNodeId:
            sourceGraph.byKey[item.nodeId].parentRecord
              ? sourceGraph.byKey[item.nodeId].parentRecord.key
              : null,
          sourceChildNodeIds:
            sourceGraph.byKey[item.nodeId].childRecords.map(
              function (child) {
                return child.key;
              }
            ),
          sourcePayload: clone(item.node),
          containsNonTextContent: hasNonTextContent(
            sourceMessage.content
          )
        },
        quotedSpeakers: [],
        governance: {}
      });
    });

    conversation.participants = participants;

    return {
      ok: true,
      conversation: conversation,
      messages: messages
    };
  }

  function parse(input, receivedAt) {
    var source;

    try {
      source = typeof input === 'string'
        ? JSON.parse(input)
        : clone(input);
    } catch (error) {
      return fail('invalid-json');
    }

    if (!Array.isArray(source)) {
      return fail('expected-conversation-array');
    }

    var received = receivedAt || new Date().toISOString();

    if (
      typeof received !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(received) ||
      isNaN(Date.parse(received))
    ) {
      return fail('invalid-received-time');
    }

    var conversations = [];
    var seenConversationIds = Object.create(null);
    var totalMessages = 0;

    try {
      for (var i = 0; i < source.length; i++) {
        var item = source[i];

        if (!isObject(item) || !validId(item.id)) {
          return fail('invalid-conversation', {
            index: i
          });
        }

        if (seenConversationIds[item.id]) {
          return fail('duplicate-conversation-id', {
            sourceId: item.id
          });
        }

        seenConversationIds[item.id] = true;

        var result = parseConversation(item, received);

        if (!result.ok) {
          return result;
        }

        conversations.push({
          conversation: result.conversation,
          messages: result.messages
        });

        totalMessages += result.messages.length;
      }
    } catch (error) {
      if (error.message === 'duplicate-message-id') {
        return fail('duplicate-message-id');
      }

      if (error.message === 'invalid-source-graph') {
        return fail('invalid-source-graph');
      }

      return fail('invalid-conversation-content');
    }

    return {
      ok: true,
      source: 'chatgpt',
      conversations: conversations,
      stats: {
        conversations: conversations.length,
        messages: totalMessages,
        participants: conversations.reduce(
          function (total, item) {
            return total +
              item.conversation.participants.length;
          },
          0
        ),
        messagesWithoutPlainText: conversations.reduce(
          function (total, item) {
            return total + item.messages.filter(
              function (message) {
                return message.text === EMPTY_TEXT;
              }
            ).length;
          },
          0
        ),
        messagesWithNonTextContent: conversations.reduce(
          function (total, item) {
            return total + item.messages.filter(
              function (message) {
                return message.origin.containsNonTextContent;
              }
            ).length;
          },
          0
        ),
        structuralNodes: conversations.reduce(
          function (total, item) {
            var graph =
              item.conversation.origin.sourceGraph;

            return total + graph.nodes.filter(
              function (node) {
                return !node.hasMessage;
              }
            ).length;
          },
          0
        ),        
      }
    };
  }

  return {
    parse: parse
  };
}());

'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.chatgptShards = (function () {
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

  function validId(value) {
    return typeof value === 'string' &&
      value.trim().length > 0;
  }

  function combine(shards) {
    if (!Array.isArray(shards)) {
      return fail('expected-shard-array');
    }

    var conversations = [];
    var provenance = [];
    var seenShardIds = Object.create(null);
    var seenConversationIds = Object.create(null);

    for (var i = 0; i < shards.length; i++) {
      var shard = shards[i];

      if (
        !isObject(shard) ||
        !validId(shard.id) ||
        !Array.isArray(shard.conversations)
      ) {
        return fail('invalid-shard', {
          shardIndex: i
        });
      }

      if (seenShardIds[shard.id]) {
        return fail('duplicate-shard-id', {
          shardIndex: i
        });
      }

      seenShardIds[shard.id] = true;

      for (
        var j = 0;
        j < shard.conversations.length;
        j++
      ) {
        var conversation = shard.conversations[j];

        if (
          !isObject(conversation) ||
          !validId(conversation.id)
        ) {
          return fail('invalid-conversation', {
            shardIndex: i,
            conversationIndex: j
          });
        }

        if (seenConversationIds[conversation.id]) {
          return fail('duplicate-conversation-id', {
            shardIndex: i,
            conversationIndex: j
          });
        }

        seenConversationIds[conversation.id] = true;

        conversations.push(conversation);

        provenance.push({
          conversationId: conversation.id,
          shardId: shard.id,
          shardIndex: i,
          conversationIndex: j,
          combinedIndex: conversations.length - 1
        });
      }
    }

    return {
      ok: true,
      conversations: conversations,
      provenance: provenance,
      stats: {
        shards: shards.length,
        conversations: conversations.length
      }
    };
  }

  return {
    combine: combine
  };
}());

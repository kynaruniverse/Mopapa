'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.vaultConversationImport = (function () {
  function isObject(value) {
    return !!value &&
      typeof value === 'object' &&
      !Array.isArray(value);
  }

  function samePayload(first, second) {
    if (!isObject(first) || !isObject(second)) {
      return false;
    }

    var firstComparable = {};
    var secondComparable = {};

    Object.keys(first).forEach(function (key) {
      if (key !== 'receivedAt') {
        firstComparable[key] = first[key];
      }
    });

    Object.keys(second).forEach(function (key) {
      if (key !== 'receivedAt') {
        secondComparable[key] = second[key];
      }
    });

    try {
      return JSON.stringify(firstComparable) ===
        JSON.stringify(secondComparable);
    } catch (error) {
      return false;
    }
  }

  function create(service, model) {
    if (
      !isObject(service) ||
      typeof service.get !== 'function' ||
      typeof service.query !== 'function' ||
      typeof service.commitBatch !== 'function'
    ) {
      throw new TypeError(
        'A compatible vault domain service is required'
      );
    }

    if (
      !isObject(model) ||
      typeof model.validateRecord !== 'function'
    ) {
      throw new TypeError(
        'A compatible vault record model is required'
      );
    }

    if (
      !Gregoir.vaultConversationRecords ||
      typeof Gregoir.vaultConversationRecords.create !== 'function'
    ) {
      throw new Error(
        'Conversation record preparation is unavailable'
      );
    }

    function prepare(parsed) {
      if (
        !isObject(parsed) ||
        parsed.ok !== true ||
        !Array.isArray(parsed.conversations)
      ) {
        return {
          ok: false,
          reason: 'invalid-import-input',
          items: []
        };
      }

      var items = [];
      var seen = Object.create(null);

      for (var i = 0; i < parsed.conversations.length; i++) {
        var prepared;

        try {
          prepared = Gregoir.vaultConversationRecords.create(
            parsed.conversations[i],
            model
          );
        } catch (error) {
          prepared = {
            ok: false,
            reason: 'conversation-preparation-failed'
          };
        }

        if (!prepared || prepared.ok !== true) {
          items.push({
            status: 'invalid',
            reason: prepared && prepared.reason
              ? prepared.reason
              : 'invalid-conversation-record',
            messageCount: 0,
            operations: []
          });

          continue;
        }

        var conversationOperation = prepared.operations[0];
        var record = conversationOperation.record;
        var id = record.id;

        if (seen[id]) {
          items.push({
            status: 'invalid',
            reason: 'duplicate-conversation-identity',
            conversationId: id,
            messageCount: prepared.stats.messages,
            operations: []
          });

          continue;
        }

        seen[id] = true;

        items.push({
          status: 'new',
          conversationId: id,
          sourceId: record.provenance.sourceId,
          messageCount: prepared.stats.messages,
          operations: prepared.operations,
          conversationRecord: record
        });
      }

      if (items.some(function (item) {
        return item.status === 'invalid';
      })) {
        return {
          ok: false,
          reason: 'invalid-conversation-records',
          items: items
        };
      }

      return {
        ok: true,
        items: items
      };
    }

    function readConversationMessages(conversationId) {
      var records = [];
      var cursor = null;
    
      function readPage() {
        return service.query('messages', {
          index: 'conversationId',
          equals: conversationId,
          limit: 100,
          direction: 'next',
          cursor: cursor
        }).then(function (result) {
          if (
            !isObject(result) ||
            !Array.isArray(result.records) ||
            !(
              result.nextCursor === null ||
              typeof result.nextCursor === 'string'
            )
          ) {
            throw new Error('invalid-existing-message-query');
          }
    
          result.records.forEach(function (entry) {
            records.push(entry);
          });
    
          cursor = result.nextCursor;
    
          return cursor === null ? records : readPage();
        });
      }
    
      return readPage();
    }

    function messagesMatch(item, existingMessages) {
      var expected = item.operations.slice(1);
    
      if (existingMessages.length !== expected.length) {
        return false;
      }
    
      var existingById = Object.create(null);
    
      for (var i = 0; i < existingMessages.length; i++) {
        var entry = existingMessages[i];
    
        if (
          !isObject(entry) ||
          !isObject(entry.record) ||
          typeof entry.record.id !== 'string' ||
          existingById[entry.record.id]
        ) {
          return false;
        }
    
        existingById[entry.record.id] = entry.record;
      }
    
      for (var j = 0; j < expected.length; j++) {
        var proposed = expected[j].record;
        var current = existingById[proposed.id];
    
        if (
          !current ||
          current.kind !== 'message-record' ||
          current.conversationId !== item.conversationId ||
          current.sequence !== proposed.sequence ||
          !current.provenance ||
          current.provenance.origin !== 'import' ||
          current.provenance.sourceId !== proposed.provenance.sourceId ||
          !samePayload(current.payload, proposed.payload)
        ) {
          return false;
        }
      }
    
      return true;
    }    
    function readExisting(plan) {
      var index = 0;

      function next() {
        if (index >= plan.items.length) {
          return Promise.resolve(plan);
        }

        var item = plan.items[index++];

        return service.get(
          'conversations',
          item.conversationId
        ).then(function (existing) {
          if (
            !isObject(existing) ||
            !Object.prototype.hasOwnProperty.call(
              existing,
              'record'
            ) ||
            !Object.prototype.hasOwnProperty.call(
              existing,
              'revision'
            )
          ) {
            throw new Error('invalid-existing-record-result');
          }

          if (existing.record === null) {
            return next();
          }

          var current = existing.record;
          var proposed = item.conversationRecord;

          if (
            current.kind !== 'conversation-record' ||
            !current.provenance ||
            current.provenance.origin !== 'import' ||
            current.provenance.sourceId !== item.sourceId ||
            !samePayload(current.payload, proposed.payload)
          ) {
            item.status = 'conflict';
            item.reason = 'conversation-record-mismatch';
          
            return next();
          }

          return readConversationMessages(item.conversationId).then(
            function (messages) {
              if (messagesMatch(item, messages)) {
                item.status = 'already-present';
              } else {
                item.status = 'conflict';
                item.reason = 'message-records-mismatch';
              }
          
              return next();
            }
          );
        });
      }

      return next();
    }

    function statistics(items) {
      return items.reduce(function (stats, item) {
        stats.total++;

        if (item.status === 'new') {
          stats.newConversations++;
          stats.newMessages += item.messageCount;
        } else if (item.status === 'already-present') {
          stats.alreadyPresent++;
        } else if (item.status === 'conflict') {
          stats.conflicts++;
        } else if (item.status === 'invalid') {
          stats.invalid++;
        } else if (item.status === 'imported') {
          stats.imported++;
          stats.importedMessages += item.messageCount;
        } else if (item.status === 'failed') {
          stats.failed++;
        }

        return stats;
      }, {
        total: 0,
        newConversations: 0,
        newMessages: 0,
        alreadyPresent: 0,
        conflicts: 0,
        invalid: 0,
        imported: 0,
        importedMessages: 0,
        failed: 0
      });
    }

    function publicItems(items) {
      return items.map(function (item) {
        return {
          status: item.status,
          conversationId: item.conversationId || null,
          sourceId: item.sourceId || null,
          messageCount: item.messageCount || 0,
          reason: item.reason || null
        };
      });
    }

    function inspect(parsed) {
      var plan = prepare(parsed);

      if (!plan.ok) {
        return Promise.resolve({
          ok: false,
          reason: plan.reason,
          stats: statistics(plan.items),
          items: publicItems(plan.items)
        });
      }

      return readExisting(plan).then(function (result) {
        return {
          ok: true,
          stats: statistics(result.items),
          items: publicItems(result.items)
        };
      }).catch(function () {
        return {
          ok: false,
          reason: 'existing-record-check-failed',
          stats: statistics(plan.items),
          items: publicItems(plan.items)
        };
      });
    }

    function importConversations(parsed) {
      var plan = prepare(parsed);

      if (!plan.ok) {
        return Promise.resolve({
          ok: false,
          reason: plan.reason,
          stats: statistics(plan.items),
          items: publicItems(plan.items)
        });
      }

      return readExisting(plan).then(function (result) {
        var items = result.items;

        if (items.some(function (item) {
          return item.status === 'conflict';
        })) {
          return {
            ok: false,
            reason: 'conversation-conflicts',
            stats: statistics(items),
            items: publicItems(items)
          };
        }

        function commitNext(index) {
          if (index >= items.length) {
            return {
              ok: true,
              stats: statistics(items),
              items: publicItems(items)
            };
          }

          var item = items[index];

          if (item.status !== 'new') {
            return commitNext(index + 1);
          }

          return service.commitBatch({
            operations: item.operations
          }).then(function (committed) {
            if (!committed || committed.ok !== true) {
              item.status = 'failed';

              return {
                ok: false,
                reason: committed && committed.reason
                  ? committed.reason
                  : 'conversation-commit-failed',
                stats: statistics(items),
                items: publicItems(items)
              };
            }

            item.status = 'imported';

            return commitNext(index + 1);
          }).catch(function () {
            item.status = 'failed';

            return {
              ok: false,
              reason: 'conversation-commit-failed',
              stats: statistics(items),
              items: publicItems(items)
            };
          });
        }

        return commitNext(0);
      }).catch(function () {
        return {
          ok: false,
          reason: 'existing-record-check-failed',
          stats: statistics(plan.items),
          items: publicItems(plan.items)
        };
      });
    }

    return {
      inspect: inspect,
      import: importConversations
    };
  }

  return {
    create: create
  };
})();
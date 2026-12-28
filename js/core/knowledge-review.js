'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

/* Suggests memories from vault sources. Nothing counts until approved. */
Gregoir.knowledgeReview = (function () {
  var BATCH = 20;

  function sentences(text) {
    return String(text).split(/\n+|(?<=[.!])\s+/).map(function (s) {
      var raw = s.trim();
      return /^#/.test(raw) ? '' : raw.replace(/^([-*+>]|\d+\.)\s+/, '').replace(/\*\*|__|`/g, '').trim();
    }).filter(function (s) {
      return s.length >= 12 && s.length <= 240 && s.split(/\s+/).length >= 3 &&
        !/\?$/.test(s);
    });
  }

  function create(service, host) {
    host = host || window;

    function all(collection, kind, cursor, out) {
      out = out || [];
      return service.query(collection, {
        index: 'kind', equals: kind, limit: 100, cursor: cursor || null
      }).then(function (page) {
        out.push.apply(out, page.records);
        return page.nextCursor ? all(collection, kind, page.nextCursor, out) : out;
      });
    }

    function idFor(statement) {
      var bytes = new host.TextEncoder().encode(statement.toLowerCase().replace(/\s+/g, ' '));
      return host.crypto.subtle.digest('SHA-256', bytes).then(function (hash) {
        return 'knowledge-' + Array.prototype.map.call(new Uint8Array(hash), function (b) {
          return ('0' + b.toString(16)).slice(-2);
        }).join('');
      });
    }

    function write(type, record, revision) {
      return service.commitBatch({ operations: [{ type: type, collection: 'knowledge',
        id: record.id, expectedRevision: revision, record: record }] })
        .then(function (result) {
          if (!result.ok) throw new Error('Not saved: ' + result.reason);
        });
    }

    /* Saves up to 20 new candidates. Reviewed statements never come back. */
    function suggest() {
      var found = [];
      return all('sources', 'source-record').then(function (items) {
        items.forEach(function (item) {
          var r = item.record;
          if (r.sourceType !== 'note') return;
          sentences(r.content).forEach(function (s) {
            found.push({ statement: s, reason: 'From your note “' + r.title + '”',
              source: { collection: 'sources', id: r.id } });
          });
        });
        return all('messages', 'message-record');
      }).then(function (items) {
        items.forEach(function (item) {
          var r = item.record, p = r.payload || {};
          /* Only your own words, never the assistant's. */
          if (p.role !== 'user') return;
          sentences(p.text).forEach(function (s) {
            if (!/\b(I|my|we|our)\b/i.test(s)) return;
            found.push({ statement: s, reason: 'You said this in a conversation',
              source: { collection: 'messages', id: r.id } });
          });
        });

        var added = 0;
        return found.reduce(function (chain, candidate) {
          return chain.then(function () {
            if (added >= BATCH) return;
            return idFor(candidate.statement).then(function (id) {
              return service.get('knowledge', id).then(function (existing) {
                if (existing.record) return;
                var now = new Date().toISOString();
                return write('create', {
                  id: id, kind: 'knowledge-record', schemaVersion: 2,
                  createdAt: now, updatedAt: now,
                  provenance: { origin: 'application', capturedAt: now },
                  statement: candidate.statement, status: 'candidate',
                  reason: candidate.reason, source: candidate.source,
                  excerpt: candidate.statement
                }, null).then(function () { added++; });
              });
            });
          });
        }, Promise.resolve()).then(function () { return added; });
      });
    }

    function list(status) {
      return all('knowledge', 'knowledge-record').then(function (items) {
        return items.filter(function (i) { return i.record.status === status; });
      });
    }

    function stamp(record) {
      var now = new Date().toISOString();
      record.updatedAt = now > record.createdAt ? now : record.createdAt;
      return record;
    }

    function op(type, collection, record, revision) {
      return { type: type, collection: collection, id: record.id,
        expectedRevision: revision, record: record };
    }

    function commit(operations) {
      return service.commitBatch({ operations: operations }).then(function (result) {
        if (!result.ok) throw new Error('Not saved: ' + result.reason);
      });
    }

    /* The create operation for a missing "derived from" link, or nothing. */
    function linkFor(record) {
      var id = 'evidence-' + record.id;
      return service.get('evidence', id).then(function (found) {
        if (found.record || !record.source) return [];
        var now = new Date().toISOString();
        return [op('create', 'evidence', {
          id: id, kind: 'evidence-link', schemaVersion: 2,
          createdAt: now, updatedAt: now,
          provenance: { origin: 'application', capturedAt: now },
          relationship: 'derived-from',
          leftCollection: 'knowledge', leftId: record.id,
          rightCollection: record.source.collection, rightId: record.source.id
        }, null)];
      });
    }

    function get(id) {
      return service.get('knowledge', id).then(function (found) {
        if (!found.record) throw new Error('That memory is gone.');
        return { record: JSON.parse(JSON.stringify(found.record)),
          revision: found.revision };
      });
    }

    function decide(id, status, statement) {
      return get(id).then(function (found) {
        var record = stamp(found.record);
        record.status = status;
        if (statement) record.statement = statement;
        return (status === 'approved' ? linkFor(record) : Promise.resolve([]))
          .then(function (links) {
            return commit([op('update', 'knowledge', record, found.revision)].concat(links));
          });
      });
    }

    /* Replaces an approved memory and keeps the old wording as history. */
    function correct(id, statement) {
      return Promise.all([get(id), idFor(statement)]).then(function (both) {
        var old = both[0], nextId = both[1];
        if (nextId === id) return decide(id, 'approved', statement);
        return service.get('knowledge', nextId).then(function (existing) {
          var record = existing.record
            ? JSON.parse(JSON.stringify(existing.record))
            : JSON.parse(JSON.stringify(old.record));
          if (!existing.record) {
            record.id = nextId;
            record.createdAt = new Date().toISOString();
          }
          record.statement = statement;
          record.status = 'approved';
          record.supersedesId = id;
          stamp(record);
          old.record.status = 'superseded';
          stamp(old.record);
          return linkFor(record).then(function (links) {
            return commit([
              op('update', 'knowledge', old.record, old.revision),
              op(existing.record ? 'update' : 'create', 'knowledge', record,
                existing.record ? existing.revision : null)
            ].concat(links));
          });
        });
      });
    }

    function sourceText(record) {
      if (!record.source) return Promise.resolve(null);
      return service.get(record.source.collection, record.source.id).then(function (found) {
        var r = found.record;
        if (!r) return null;
        return r.payload ? r.payload.text : r.content;
      });
    }

    /* Adds links for memories approved before links existed. */
    function linkApproved() {
      return list('approved').then(function (items) {
        return items.reduce(function (chain, item) {
          return chain.then(function () { return linkFor(item.record); })
            .then(function (links) { if (links.length) return commit(links); });
        }, Promise.resolve());
      });
    }

    return { suggest: suggest, list: list, decide: decide, correct: correct,
      sourceText: sourceText, linkApproved: linkApproved };
  }

  return { create: create };
})();

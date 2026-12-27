'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

/* Stores app entries in the vault. Each entry is kept exactly as it is. */
Gregoir.vaultEntries = (function () {
  var TYPE = 'gregoir-entry';

  function create(service) {
    function key(entryId) { return 'entry-' + entryId; }

    function toRecord(entry, previous) {
      var now = new Date().toISOString();
      var created = previous ? previous.createdAt :
        (isNaN(Date.parse(entry.created)) ? now : entry.created);
      return {
        id: key(entry.id), kind: 'source-record', schemaVersion: 2,
        createdAt: created,
        updatedAt: Date.parse(now) < Date.parse(created) ? created : now,
        provenance: previous ? previous.provenance : { origin: 'user', capturedAt: now },
        sourceType: 'other',
        content: { type: TYPE, entry: JSON.parse(JSON.stringify(entry)) }
      };
    }

    function commit(type, id, revision, record) {
      var op = { type: type, collection: 'sources', id: id, expectedRevision: revision };
      if (record) op.record = record;
      return service.commitBatch({ operations: [op] }).then(function (result) {
        if (!result.ok) throw new Error('Entry was not saved: ' + result.reason);
      });
    }

    function put(entry) {
      var id = key(entry.id);
      return service.get('sources', id).then(function (found) {
        return found.record
          ? commit('update', id, found.revision, toRecord(entry, found.record))
          : commit('create', id, null, toRecord(entry));
      });
    }

    function remove(entryId) {
      var id = key(entryId);
      return service.get('sources', id).then(function (found) {
        if (found.record) return commit('delete', id, found.revision);
      });
    }

    function list(cursor, out) {
      out = out || [];
      return service.query('sources', {
        index: 'kind', equals: 'source-record', limit: 100, cursor: cursor || null
      }).then(function (page) {
        page.records.forEach(function (item) {
          var content = item.record.content;
          if (content && content.type === TYPE) out.push(content.entry);
        });
        return page.nextCursor ? list(page.nextCursor, out) : out;
      });
    }

    /* Copies missing entries, never overwrites, and reports differences. */
    function copyFrom(entries) {
      var report = { added: 0, same: 0, different: [] };
      return entries.reduce(function (chain, entry) {
        return chain.then(function () {
          return service.get('sources', key(entry.id));
        }).then(function (found) {
          if (!found.record) {
            return commit('create', key(entry.id), null, toRecord(entry))
              .then(function () { report.added++; });
          }
          if (JSON.stringify(found.record.content.entry) === JSON.stringify(entry)) report.same++;
          else report.different.push(entry.id);
        });
      }, Promise.resolve()).then(function () { return report; });
    }

    return { put: put, remove: remove, list: list, copyFrom: copyFrom };
  }

  return { create: create };
})();

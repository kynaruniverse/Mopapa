'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

/* Stores app entries in the vault. Each entry is kept exactly as it is. */
Gregoir.vaultEntries = (function () {
  var TYPE = 'gregoir-entry';
  var SECTION = 'gregoir-section';
  var SECTIONS = ['customRooms', 'ask', 'learned', 'archive'];

  function isEmpty(value) {
    if (!value || typeof value !== 'object') return !value;
    return Object.keys(value).every(function (k) { return isEmpty(value[k]); });
  }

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

    function getSection(name) {
      return service.get('sources', 'section-' + name).then(function (found) {
        return found.record ? found.record.content.value : null;
      });
    }

    function putSection(name, value) {
      var id = 'section-' + name;
      return service.get('sources', id).then(function (found) {
        var record = toRecord({ id: name }, found.record);
        record.id = id;
        record.content = { type: SECTION, value: value };
        return found.record
          ? commit('update', id, found.revision, record)
          : commit('create', id, null, record);
      });
    }

    /* Keeps the vault in step with the app. The app copy stays in charge.
       Deletes only entries that this session saw and then saw removed. */
    function mirror(read, report, readSections) {
      var appSeen = {};

      var synced = null, seen = [], check = '', queue = Promise.resolve();
      var waiting = 0, failed = false;

      /* An untouched or never-used section must not replace a vault copy. */
      function syncSections(sections) {
        return SECTIONS.reduce(function (chain, name) {
          return chain.then(function () {
            var value = sections[name];
            var text = JSON.stringify(value);
            var first = !(name in appSeen);
            if (appSeen[name] === text || (first && isEmpty(value))) {
              appSeen[name] = text;
              return;
            }
            return getSection(name).then(function (stored) {
              if (stored === null && isEmpty(value)) return;
              if (JSON.stringify(stored) !== text) return putSection(name, value);
            }).then(function () { appSeen[name] = text; });
          });
        }, Promise.resolve());
      }

      function run(entries, sections) {
        var load = synced ? Promise.resolve() : list().then(function (stored) {
          synced = new Map(stored.map(function (e) { return [e.id, JSON.stringify(e)]; }));

          /* Compare before copying, to catch writes the vault missed. */
          var missing = 0, different = 0, matched = 0;
          entries.forEach(function (e) {
            if (!synced.has(e.id)) missing++;
            else if (synced.get(e.id) !== JSON.stringify(e)) different++;
            else matched++;
          });
          var extra = synced.size - matched - different;
          check = missing || different || extra
            ? ' Startup check: ' + missing + ' missing, ' + different +
              ' different, ' + extra + ' only in the vault.'
            : ' Startup check: vault matched the app.';
        });
        var ids = entries.map(function (e) { return e.id; });
        return load.then(function () {
          return entries.reduce(function (chain, entry) {
            var text = JSON.stringify(entry);
            if (synced.get(entry.id) === text) return chain;
            return chain.then(function () { return put(entry); })
              .then(function () { synced.set(entry.id, text); });
          }, Promise.resolve());
        }).then(function () {
          return seen.filter(function (id) { return ids.indexOf(id) === -1; })
            .reduce(function (chain, id) {
              return chain.then(function () { return remove(id); })
                .then(function () { synced.delete(id); });
            }, Promise.resolve());
        }).then(function () {
          return syncSections(sections);
        }).then(function () {
          seen = ids;
          failed = false;
          report(entries.length + ' entries copied to the vault.' + check);
        });
      }

      function sync() {
        var entries = JSON.parse(JSON.stringify(read()));
        var sections = JSON.parse(JSON.stringify(readSections ? readSections() : {}));
        waiting++;
        report('Saving to the vault…');
        queue = queue.then(function () { return run(entries, sections); }).catch(function (error) {
          failed = true;
          report('Vault copy failed: ' + error.message);
        }).then(function () { waiting--; });
        return queue;
      }

      /* True until the vault has confirmed the latest save. */
      sync.unconfirmed = function () { return waiting > 0 || failed; };
      return sync;
    }

    /* Builds app data with what only the vault has. Changes nothing. */
    function recovery(current) {
      var next = JSON.parse(JSON.stringify(current));
      var added = { rooms: 0, learning: 0, conversations: 0 };

      return getSection('customRooms').then(function (rooms) {
        (rooms || []).forEach(function (room) {
          if (next.customRooms.some(function (r) { return r.id === room.id; })) return;
          next.customRooms.push(room);
          added.rooms++;
        });
        var hasArchive = !isEmpty({
          c: next.conversations, m: next.messages
        });
        return getSection('archive').then(function (archive) {
          if (hasArchive || !archive || isEmpty(archive)) return;
          next.conversations = archive.conversations;
          next.messages = archive.messages;
          added.conversations = archive.conversations.length;
        });
      }).then(function () {
        return ['ask', 'learned'].reduce(function (chain, name) {
          return chain.then(function () { return getSection(name); })
            .then(function (stored) {
              if (isEmpty(stored) || !isEmpty(next[name])) return;
              next[name] = stored;
              added.learning = 1;
            });
        }, Promise.resolve());
      }).then(function () {
        return missingFrom(next.entries);
      }).then(function (found) {
        return { data: next, added: added, found: found };
      });
    }

    /* Vault entries the app does not have. */
    function missingFrom(entries) {
      var have = new Set(entries.map(function (e) { return e.id; }));
      return list().then(function (stored) {
        return stored.filter(function (e) { return !have.has(e.id); });
      });
    }

    return { put: put, remove: remove, list: list, copyFrom: copyFrom, mirror: mirror,
      missingFrom: missingFrom, recovery: recovery };
  }

  return { create: create };
})();

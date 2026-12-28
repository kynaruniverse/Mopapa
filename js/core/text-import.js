'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

/* Plain-text and Markdown files become vault notes, text unchanged. */
Gregoir.textImport = (function () {
  var LIMIT = 10000;

  function split(text) {
    var parts = [];
    while (text.length > LIMIT) {
      var cut = text.lastIndexOf('\n', LIMIT - 1) + 1;
      if (!cut) {
        cut = LIMIT;
        var code = text.charCodeAt(cut - 1);
        if (code >= 0xD800 && code <= 0xDBFF) cut--;
      }
      parts.push(text.slice(0, cut));
      text = text.slice(cut);
    }
    parts.push(text);
    return parts;
  }

  function create(service, host) {
    host = host || window;

    function idFor(title, content) {
      var bytes = new host.TextEncoder().encode(JSON.stringify([title, content]));
      return host.crypto.subtle.digest('SHA-256', bytes).then(function (hash) {
        return 'text-' + Array.prototype.map.call(new Uint8Array(hash), function (b) {
          return ('0' + b.toString(16)).slice(-2);
        }).join('');
      });
    }

    /* Reads only. Returns new notes, repeats and files left out. */
    function inspect(files) {
      var plan = { add: [], same: 0, skipped: [] };
      var planned = new Set();

      return files.reduce(function (chain, file) {
        return chain.then(function () {
          var reason = !/\.(txt|md|markdown)$/i.test(file.name) ? 'not text or Markdown'
            : !file.text.trim() ? 'empty'
            : /[\u0000\uFFFD]/.test(file.text) ? 'not readable as UTF-8 text' : '';
          var parts = reason ? [] : split(file.text);
          if (parts.some(function (p) { return !p.trim(); })) {
            reason = 'contains a very long blank section';
            parts = [];
          }
          if (reason) plan.skipped.push(file.name + ' (' + reason + ')');

          var name = file.name.replace(/\.[^.]+$/, '').slice(0, 140).trim() || 'Untitled';

          return parts.reduce(function (inner, content, index) {
            var title = parts.length > 1
              ? name + ' (part ' + (index + 1) + ' of ' + parts.length + ')' : name;
            return inner.then(function () {
              return idFor(title, content);
            }).then(function (id) {
              return service.get('sources', id).then(function (found) {
                if (found.record || planned.has(id)) { plan.same++; return; }
                planned.add(id);
                plan.add.push({ id: id, title: title, content: content });
              });
            });
          }, Promise.resolve());
        });
      }, Promise.resolve()).then(function () { return plan; });
    }

    function commit(plan) {
      var now = new Date().toISOString();
      var operations = plan.add.map(function (note) {
        return {
          type: 'create', collection: 'sources', id: note.id, expectedRevision: null,
          record: {
            id: note.id, kind: 'source-record', schemaVersion: 2,
            createdAt: now, updatedAt: now,
            provenance: { origin: 'user', capturedAt: now },
            sourceType: 'note', title: note.title, content: note.content
          }
        };
      });
      if (operations.length > 500) {
        return Promise.reject(new Error('Too much at once. Choose fewer files.'));
      }
      return service.commitBatch({ operations: operations }).then(function (result) {
        if (!result.ok) throw new Error('Nothing was imported: ' + result.reason);
        return operations.length;
      });
    }

    return { inspect: inspect, commit: commit };
  }

  return { create: create, split: split };
})();

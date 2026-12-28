'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

/* Read-only word search over vault notes and imported messages. */
Gregoir.vaultSearch = (function () {
  var STOP = ('the and for are was were what when where which who how did does ' +
    'can you your about with from that this have has any tell find show').split(' ');

  function words(text) {
    return String(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  }

  function create(service) {
    function scan(collection, kind, visit, cursor) {
      return service.query(collection, {
        index: 'kind', equals: kind, limit: 100, cursor: cursor || null
      }).then(function (page) {
        page.records.forEach(function (item) { visit(item.record); });
        if (page.nextCursor) return scan(collection, kind, visit, page.nextCursor);
      });
    }

    function snippet(text, term) {
      var match = new RegExp('(^|[^\\p{L}\\p{N}])' + term, 'iu').exec(text);
      var start = Math.max(0, (match ? match.index : 0) - 60);
      return (start ? '…' : '') + text.slice(start, start + 180).trim() +
        (start + 180 < text.length ? '…' : '');
    }

    function search(question) {
      var terms = words(question).filter(function (w, i, all) {
        return w.length > 2 && STOP.indexOf(w) === -1 && all.indexOf(w) === i;
      });
      if (!terms.length) return Promise.resolve([]);

      var needed = Math.min(2, terms.length);
      var hits = [];

      function consider(title, text, conversationId) {
        var have = words(title + ' ' + text);
        var found = terms.filter(function (term) {
          return have.some(function (w) { return w.indexOf(term) === 0; });
        });
        if (found.length >= needed) {
          hits.push({ title: title, conversationId: conversationId,
            score: found.length, snippet: snippet(text, found[0]) });
        }
      }

      /* Approved memories only. Candidates are never searched. */
      return scan('knowledge', 'knowledge-record', function (r) {
        if (r.status !== 'approved') return;
        var before = hits.length;
        consider('Approved memory', r.statement);
        if (hits.length > before) hits[before].score += 100;
      }).then(function () {
        return scan('sources', 'source-record', function (r) {
        if (r.sourceType === 'note') consider(r.title, r.content);
        });
      }).then(function () {
        return scan('messages', 'message-record', function (r) {
          var text = r.payload && r.payload.text;
          if (typeof text === 'string' && text) consider('', text, r.conversationId);
        });
      }).then(function () {
        var top = hits.sort(function (a, b) { return b.score - a.score; }).slice(0, 3);
        return Promise.all(top.map(function (hit) {
          if (!hit.conversationId) return hit;
          return service.get('conversations', hit.conversationId).then(function (found) {
            var payload = found.record && found.record.payload;
            hit.title = 'Conversation: ' + ((payload && payload.title) || 'untitled');
            return hit;
          });
        }));
      });
    }

    return { search: search };
  }

  return { create: create };
})();

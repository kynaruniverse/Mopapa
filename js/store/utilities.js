
var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.storeUtilities = (function () {
  function cleanAsk(a) {
    var out = {
      aliases: [],
      boosts: Object.create(null),
      unanswered: []
    };

    if (!a || typeof a !== 'object' || Array.isArray(a)) {
      return out;
    }

    if (Array.isArray(a.aliases)) {
      var seenAliases = Object.create(null);

      a.aliases.forEach(function (p) {
        if (
          !Array.isArray(p) ||
          p.length !== 2 ||
          typeof p[0] !== 'string' ||
          typeof p[1] !== 'string'
        ) {
          return;
        }

        var first = p[0].trim();
        var second = p[1].trim();

        if (
          !first ||
          !second ||
          first.length > 30 ||
          second.length > 30 ||
          /\s/.test(first) ||
          /\s/.test(second) ||
          first.toLowerCase() === second.toLowerCase()
        ) {
          return;
        }

        var pair = [
          first.toLowerCase(),
          second.toLowerCase()
        ].sort();

        var key = pair.join('\u0000');

        if (seenAliases[key] || out.aliases.length >= 50) {
          return;
        }

        seenAliases[key] = true;
        out.aliases.push([first, second]);
      });
    }

    if (
      a.boosts &&
      typeof a.boosts === 'object' &&
      !Array.isArray(a.boosts)
    ) {
      Object.keys(a.boosts).forEach(function (sig) {
        if (
          Object.keys(out.boosts).length >= 200 ||
          !sig ||
          sig.length > 500
        ) {
          return;
        }

        var ids = a.boosts[sig];

        if (!ids || typeof ids !== 'object' || Array.isArray(ids)) {
          return;
        }

        var clean = Object.create(null);

        Object.keys(ids).forEach(function (id) {
          if (
            Object.keys(clean).length >= 10 ||
            !id ||
            id.length > 100
          ) {
            return;
          }

          var count = ids[id];

          if (
            typeof count !== 'number' ||
            !isFinite(count) ||
            count < 1
          ) {
            return;
          }

          count = Math.min(Math.floor(count), 1000);

          if (count < 1) return;

          clean[id] = count;
        });

        if (Object.keys(clean).length) {
          out.boosts[sig] = clean;
        }
      });
    }

    if (Array.isArray(a.unanswered)) {
      var seenQuestions = Object.create(null);

      a.unanswered.forEach(function (u) {
        if (
          !u ||
          typeof u.q !== 'string' ||
          out.unanswered.length >= 30
        ) {
          return;
        }

        var question = u.q.trim();

        if (!question) return;

        question = question.slice(0, 200);

        var key = question.toLowerCase();

        if (seenQuestions[key]) return;

        seenQuestions[key] = true;

        out.unanswered.push({
          q: question,
          at: typeof u.at === 'string' ? u.at.slice(0, 40) : ''
        });
      });
    }

    return out;
  }

  function stableJSON(value) {
    if (Array.isArray(value)) {
      return '[' + value.map(stableJSON).join(',') + ']';
    }

    if (value && typeof value === 'object') {
      return '{' + Object.keys(value).sort().map(function (key) {
        return JSON.stringify(key) + ':' + stableJSON(value[key]);
      }).join(',') + '}';
    }

    return JSON.stringify(value);
  }

  return {
    cleanAsk: cleanAsk,
    stableJSON: stableJSON
  };
})();

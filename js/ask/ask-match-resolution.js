var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.askParts = Gregoir.askParts || {};

Gregoir.askParts.matchResolution = (function () {
  function resolveMatches(q, all, terms, room, date, sig, helpers) {
    function findMatches(roomFilter) {
      return all.filter(function (e) {
        if (roomFilter && e.room !== roomFilter) return false;

        if (date && date.due && e.done) return false;

        if (
          date &&
          !helpers.loggedOn(e, date) &&
          !helpers.textDateMatchesFilter(e, date)
        ) {
          return false;
        }

        return helpers.includesAllTerms(e, terms);
      });
    }

    // A room inferred from question wording is a preference, not
    // a hard restriction when the question contains a subject.
    // This allows a topic such as "garden ideas" to retrieve
    // related memories saved in Notes as well as Ideas.
    var matches = terms.length
      ? findMatches(null)
      : findMatches(room);

    // Exclude entries that explicitly identify the queried subject
    // as unrelated, in both exact matching and fallback suggestions.
    function isExplicitlyUnrelated(entry) {
      var text = helpers.norm(String(entry.text || ''));
      var markerIndex = text.lastIndexOf('unrelated to');

      if (markerIndex === -1) return false;

      var unrelatedText = text.slice(
        markerIndex + 'unrelated to'.length
      ).trim();

      var unrelatedTerms = unrelatedText.split(' ').map(
        helpers.stem
      );

      return terms.some(function (term) {
        return unrelatedTerms.indexOf(term) !== -1;
      });
    }

    matches = matches.filter(function (entry) {
      return !isExplicitlyUnrelated(entry);
    });

    // A question asking what was wrong with something needs
    // evidence describing a fault, not merely mentioning the subject.
    var asksWhatWasWrong =
      /\bwhat\s+(?:was|is)\s+wrong\s+with\b/.test(helpers.norm(q));

    if (asksWhatWasWrong && matches.length > 1) {
      var faultMatches = matches.filter(function (entry) {
        var text = helpers.norm(String(entry.text || ''));

        return /\b(?:losing|leaking|leaked|broken|faulty|damaged|cracked|worn|flat|punctured|puncture|defective|fault|malfunctioning|failed|overheating)\b/.test(text) ||
          /\bnot working\b|\bmaking (?:a )?(?:noise|sound)\b/.test(text);
      });

      if (faultMatches.length) {
        matches = faultMatches;
      }
    }

    // When a question asks for a task or job, prefer entries
    // that describe an action over entries that merely mention
    // the same subject or location.
    var isTaskQuestion =
      /\b(?:job|jobs|task|tasks|chore|chores|todo|to do)\b/.test(
        helpers.norm(q)
      );

    if (isTaskQuestion && matches.length > 1) {
      var actionMatches = matches.filter(function (entry) {
        var text = helpers.norm(String(entry.text || ''));

        return /\b(?:need(?:s|ed)?|must|should|replac(?:e|es|ed|ing|ement)|repair(?:s|ed|ing)?|fix(?:es|ed|ing)?|clean(?:s|ed|ing)?|book(?:s|ed|ing)?|measur(?:e|es|ed|ing|ement)|post(?:s|ed|ing)?|send(?:s|ing)?|wash(?:es|ed|ing)?|mow(?:s|ed|ing)?|install(?:s|ed|ing)?|chang(?:e|es|ed|ing)|call(?:s|ed|ing)?|pay(?:s|ing)?|renew(?:s|ed|ing)?|arrang(?:e|es|ed|ing)|collect(?:s|ed|ing)?|paint(?:s|ed|ing)?|check(?:s|ed|ing)?|sort(?:s|ed|ing)?|organis(?:e|es|ed|ing)|organiz(?:e|es|ed|ing))\b/.test(text);
      });

      if (actionMatches.length) {
        matches = actionMatches;
      }
    }

    // Prefer the inferred room in ordering without hiding
    // relevant matches from other rooms.
    if (room && matches.length > 1) {
      matches.sort(function (a, b) {
        var aRoom = a.room === room ? 1 : 0;
        var bRoom = b.room === room ? 1 : 0;
    
        return bRoom - aRoom;
      });
    }

    // Offer close matches when no exact result exists.
    if (!matches.length && terms.length && !helpers.isCostQuestion(q)) {
      var closest = helpers.rankedMatches(
        all.filter(function (e) {
          if (isExplicitlyUnrelated(e)) return false;

          if (date && date.due && e.done) return false;

          return !date ||
            helpers.loggedOn(e, date) ||
            helpers.textDateMatchesFilter(e, date);
        }),
        terms,
        room,
        sig
      );

      if (closest.length) {
        return {
          response: {
            answer: 'I could not find an exact match, but these are the closest saved entries:\n' +
              closest.map(function (entry) {
                return '• ' + entry.text;
              }).join('\n'),
            sources: closest
          },
          matches: [],
          isLocationQuestion: false
        };
      }
    }

    var isLocationQuestion =
      helpers.questionIntent.isLocationQuestion(q);

    // Prefer the most specific subject for location questions.
    if (isLocationQuestion && matches.length > 1) {
      var scoredMatches = matches.map(function (entry) {
        var text = helpers.norm(String(entry.text || ''));
        var subject = text.split(/\b(?:is|are)\b/)[0].trim();
        var score = helpers.locationMatchScore(
          entry,
          terms,
          helpers.norm,
          helpers.stem
        );

        var subjectWords = subject.split(' ').filter(Boolean);
        var extraWords = subjectWords.filter(function (word) {
          return terms.indexOf(helpers.stem(word)) === -1 &&
            ['my', 'the', 'a', 'an', 'spare'].indexOf(word) === -1;
        });

        score -= extraWords.length * 20;

        return {
          entry: entry,
          score: score
        };
      });

      scoredMatches.sort(function (a, b) {
        return b.score - a.score;
      });

      if (
        scoredMatches.length > 1 &&
        scoredMatches[0].score > scoredMatches[1].score
      ) {
        matches = [scoredMatches[0].entry];
      }
    }

    return {
      response: null,
      matches: matches,
      isLocationQuestion: isLocationQuestion
    };
  }

  return {
    resolveMatches: resolveMatches
  };
})();
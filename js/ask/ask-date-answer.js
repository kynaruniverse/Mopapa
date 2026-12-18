var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.askParts = Gregoir.askParts || {};

Gregoir.askParts.dateAnswer = (function () {
  function answerWhen(q, matches, sig, helpers) {
    if (!helpers.isWhenQuestion(q) || !matches.length) return null;

    // A question about when a note was saved asks for its creation
    // date, not its scheduled date.
    if (
      /\bwhen\b.*\b(?:last\s+)?(?:save|saved|record|recorded|add|added|write|wrote)\b/i.test(q)
    ) {
      var savedEntries = matches.filter(function (entry) {
        return entry.created &&
          !isNaN(Gregoir.rules.dateForEntry(entry.created, false).getTime());
      }).sort(function (a, b) {
        return Gregoir.rules.dateForEntry(b.created, false).getTime() -
          Gregoir.rules.dateForEntry(a.created, false).getTime();
      });

      if (savedEntries.length) {
        var savedEntry = savedEntries[0];
        var savedDate = Gregoir.rules.dateForEntry(
          savedEntry.created,
          false
        );

        return {
          answer: 'You last saved that note on ' +
            Gregoir.rules.describe(savedDate, false) + '.',
          sources: [savedEntry]
        };
      }

      return {
        answer: 'I found the matching note, but it has no readable saved date.',
        sources: matches.slice(0, 5)
      };
    }

    if (
      helpers.isHistoricalQuestion &&
      helpers.isHistoricalQuestion(q)
    ) {
      var asksPastDate =
        /\b(?:when|what date|what time)\s+(?:was|were)\b/i.test(q) &&
        !(helpers.isOriginalQuestion && helpers.isOriginalQuestion(q)) &&
        !(helpers.isPreviousQuestion && helpers.isPreviousQuestion(q));

      var historicalDated = matches.filter(function (e) {
        if (
          !e.when ||
          isNaN(Gregoir.rules.dateForEntry(e.when, e.hasTime).getTime())
        ) {
          return false;
        }

        if (!asksPastDate) return true;

        return e.done || Gregoir.rules.isPast(e.when, e.hasTime);
      }).sort(function (a, b) {
        return Gregoir.rules.dateForEntry(b.created, false).getTime() -
          Gregoir.rules.dateForEntry(a.created, false).getTime();
      });

      if (!historicalDated.length && asksPastDate) {
        return {
          answer: 'I could not find a past scheduled date for that appointment.',
          sources: []
        };
      }

      if (historicalDated.length) {
        var historicalSubjects = [];

        historicalDated.forEach(function (entry) {
          var subject = String(entry.text || '')
            .toLowerCase()
            .replace(/\s+/g, ' ')
            .trim();

          if (historicalSubjects.indexOf(subject) === -1) {
            historicalSubjects.push(subject);
          }
        });

        if (historicalSubjects.length > 1) {
          return {
            answer: 'I found different appointments in your saved history. Which appointment do you mean?',
            sources: historicalDated.slice(0, 5)
          };
        }

        if (asksPastDate) {
          var distinctHistoricalDates = [];

          historicalDated.forEach(function (entry) {
            var key = Gregoir.rules.dateForEntry(
              entry.when,
              entry.hasTime
            ).getTime();

            if (distinctHistoricalDates.indexOf(key) === -1) {
              distinctHistoricalDates.push(key);
            }
          });

          if (distinctHistoricalDates.length > 1) {
            return {
              answer: 'I found multiple past dates for this appointment. Which occurrence do you mean?',
              sources: historicalDated.slice(0, 5)
            };
          }
        }

        var historicalIndex = 0;
        var historicalAnswer = 'The original scheduled date was ';

        if (
          helpers.isPreviousQuestion &&
          helpers.isPreviousQuestion(q)
        ) {
          historicalIndex = 1;
          historicalAnswer = 'The previous scheduled date was ';

          if (historicalDated.length < 2) {
            return {
              answer: 'I found only one saved version of this appointment, so I cannot identify an earlier schedule.',
              sources: historicalDated.slice(0, 1)
            };
          }
        } else if (
          helpers.isOriginalQuestion &&
          helpers.isOriginalQuestion(q)
        ) {
          historicalIndex = historicalDated.length - 1;
        }

        var originalEntry = historicalDated[historicalIndex];
        var originalLabel = Gregoir.rules.describe(
          Gregoir.rules.dateForEntry(
            originalEntry.when,
            originalEntry.hasTime
          ),
          originalEntry.hasTime
        );

        return {
          answer: historicalAnswer + originalLabel + '.',
          sources: [originalEntry]
        };
      }
    }

    var dated = matches.filter(function (e) {
      return !e.done &&
        e.when &&
        !isNaN(Gregoir.rules.dateForEntry(e.when, e.hasTime).getTime()) &&
        !Gregoir.rules.isPast(e.when, e.hasTime);
    }).sort(helpers.sortByWhen);

    if (dated.length) {
      var distinctWhen = [];

      dated.forEach(function (entry) {
        var key = Gregoir.rules.dateForEntry(entry.when, entry.hasTime).getTime();

        if (distinctWhen.indexOf(key) === -1) {
          distinctWhen.push(key);
        }
      });

      var distinctSubjects = [];

      dated.forEach(function (entry) {
        var subject = String(entry.text || '')
          .toLowerCase()
          .replace(/\s+/g, ' ')
          .trim();

        if (distinctSubjects.indexOf(subject) === -1) {
          distinctSubjects.push(subject);
        }
      });

      if (/\bnext\b/i.test(q) && distinctWhen.length > 1) {
        var earliestWhen = distinctWhen[0];

        dated = dated.filter(function (entry) {
          return Gregoir.rules.dateForEntry(
            entry.when,
            entry.hasTime
          ).getTime() === earliestWhen;
        });

        distinctWhen = [earliestWhen];
        distinctSubjects = [];

        dated.forEach(function (entry) {
          var subject = String(entry.text || '')
            .toLowerCase()
            .replace(/\s+/g, ' ')
            .trim();

          if (distinctSubjects.indexOf(subject) === -1) {
            distinctSubjects.push(subject);
          }
        });
      }

      if (distinctWhen.length > 1 || distinctSubjects.length > 1) {
        var tappedWhen = helpers.confirmedBySig(dated, sig);

        if (tappedWhen) {
          dated = [tappedWhen];

          distinctWhen = [
            Gregoir.rules.dateForEntry(
              tappedWhen.when,
              tappedWhen.hasTime
            ).getTime()
          ];

          distinctSubjects = [
            String(tappedWhen.text || '')
              .toLowerCase()
              .replace(/\s+/g, ' ')
              .trim()
          ];
        }
      }

      if (distinctWhen.length > 1) {
        return {
          answer: 'I found different scheduled dates in your saved entries. Which entry do you mean?',
          sources: dated.slice(0, 5)
        };
      }

      if (distinctSubjects.length > 1) {
        if (/\b(anything|planned|tasks?|todo|to do)\b/i.test(q)) {
          var listDate = Gregoir.rules.describe(
            Gregoir.rules.dateForEntry(
              dated[0].when,
              dated[0].hasTime
            ),
            dated[0].hasTime
          );

          return {
            answer: 'You have ' + dated.length +
              ' items scheduled for ' + listDate + ':\n' +
              dated.map(function (entry) {
                return '• ' + entry.text;
              }).join('\n'),
            sources: dated
          };
        }

        return {
          answer: 'I found more than one appointment at that time. Which appointment do you mean?',
          sources: dated.slice(0, 5)
        };
      }

      var first = dated[0];
      var label = Gregoir.rules.describe(
        Gregoir.rules.dateForEntry(first.when, first.hasTime),
        first.hasTime
      );

      var nextSubject = String(first.text || '')
        .replace(/\s+(?:on|at)\s+\d.*$/i, '')
        .replace(/[.!?]+$/, '')
        .trim();

      return {
        answer: nextSubject
          ? '“' + nextSubject + '” is next: ' + label + '.'
          : 'The next one is ' + label + '.',
        sources: dated.slice(0, 5)
      };
    }

    var pastDated = matches.filter(function (e) {
      return !e.done &&
        e.when &&
        !isNaN(Gregoir.rules.dateForEntry(e.when, e.hasTime).getTime()) &&
        Gregoir.rules.isPast(e.when, e.hasTime);
    }).sort(helpers.sortByWhen);

    if (pastDated.length) {
      return {
        answer: 'I found a matching entry, but its date has already passed. Here it is so you can check.',
        sources: pastDated.slice(0, 5)
      };
    }

    var textDated = [];

    matches.forEach(function (e) {
      if (e.done) return;

      var foundDate = helpers.extractTextDate(e.text);

      if (foundDate) {
        textDated.push({
          entry: e,
          date: foundDate
        });
      }
    });

    if (textDated.length) {
      var distinctDates = [];

      textDated.forEach(function (item) {
        var key = item.date.label.toLowerCase();

        if (distinctDates.indexOf(key) === -1) {
          distinctDates.push(key);
        }
      });

      if (distinctDates.length > 1) {
        return {
          answer: 'I found different dates in your saved entries. Which entry do you mean?',
          sources: textDated.slice(0, 5).map(function (item) {
            return item.entry;
          })
        };
      }

      var firstItem = textDated[0];
      var firstEntry = firstItem.entry;
      var answerText = String(firstEntry.text || '').trim();

      if (textDated.length === 1 && answerText) {
        var conciseText = answerText.replace(
          new RegExp(
            '\\s+on\\s+' +
            firstItem.date.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
            'i'
          ),
          ''
        ).trim();

        var reply;

        if (/\btomorrow\b/i.test(q)) {
          reply = 'You need to take care of this tomorrow: ' +
            conciseText + '.';
        } else if (/\bwhen\b|\bwhat date\b|\bwhat time\b/i.test(q)) {
          if (/^(pay|renew|return|submit|call|book|check|pick up|follow up)\b/i.test(conciseText)) {
            reply = 'You need to ' +
              conciseText.charAt(0).toLowerCase() +
              conciseText.slice(1) + ' on ' +
              firstItem.date.label + '.';
          } else {
            reply = conciseText + ' is on ' +
              firstItem.date.label + '.';
          }
        } else {
          reply = conciseText + ' on ' +
            firstItem.date.label + '.';
        }

        return {
          answer: reply,
          sources: [firstEntry]
        };
      }

      return {
        answer: 'I found ' + textDated.length +
          ' matching items for ' + firstItem.date.label + '.',
        sources: textDated.slice(0, 5).map(function (item) {
          return item.entry;
        })
      };
    }

    return {
      answer: 'I found matching entries, but none has a date I can read. I will not guess the date.',
      sources: matches.slice(0, 5)
    };
  }

  return {
    answerWhen: answerWhen
  };
})();
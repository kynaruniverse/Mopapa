var Mopapa = window.Mopapa = window.Mopapa || {};

Mopapa.askParts = Mopapa.askParts || {};

Mopapa.askParts.personAnswer = (function () {
  var people = Mopapa.askParts.people;

  function answerWhoSomethingIsFor(q, matches) {
    if (!people.asksWhoSomethingIsFor(q)) return null;

    // A combined question about the item and its recipient needs
    // the full saved entry, not a recipient-only answer.
    if (
      /\b(?:what|which)\b.*\b(?:gift|present|parcel|item)\b/i.test(q)
    ) {
      return null;
    }

    var recipients = Object.create(null);
    var distinctNames = [];

    matches.forEach(function (entry) {
      var name = people.extractForPerson(entry.text);

      if (!name) return;

      var key = name.toLowerCase();

      if (!recipients[key]) {
        recipients[key] = {
          name: name,
          entries: []
        };

        distinctNames.push(key);
      }

      recipients[key].entries.push(entry);
    });

    if (distinctNames.length === 1) {
      var recipient = recipients[distinctNames[0]];

      return {
        answer: 'It looks like it is for ' + recipient.name + '.',
        sources: recipient.entries.slice(0, 5)
      };
    }

    if (distinctNames.length > 1) {
      return {
        answer: 'I found more than one possible recipient. Which parcel or item do you mean?',
        sources: distinctNames.reduce(function (all, key) {
          return all.concat(recipients[key].entries);
        }, []).slice(0, 5)
      };
    }

    return {
      answer: 'I could not find who that is for. I will not guess.',
      sources: []
    };
  }


  function answerPossessionsOfPerson(q, matches) {
    var question = String(q || '').trim();
    var personMatch = question.match(
      /\bwhat\s+does\s+([a-z][a-z'’-]*(?:\s+[a-z][a-z'’-]*)?)\s+have\s+of\s+mine\b/i
    );

    if (!personMatch || !matches.length) return null;

    var person = personMatch[1].trim();
    var escapedPerson = person.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    /*
     * Stop an item capture before a new coordinated action.
     * This prevents "drill and I lent Mum my ladder" from
     * being treated as one item belonging to Dave.
     */
    var clauseEnd =
      '(?=\\s+and\\s+(?:I\\s+)?(?:lent|loaned|gave|returned|borrowed)\\b|[.!?;]|$)';

    var loanPatterns = [
      {
        pattern: new RegExp(
          '\\b(?:lent|loaned)\\s+(?:my|our)\\s+(.+?)\\s+to\\s+' +
          escapedPerson + '\\b',
          'i'
        ),
        type: 'lent'
      },
      {
        pattern: new RegExp(
          '\\b(?:lent|loaned)\\s+' + escapedPerson +
          '\\s+(?:my|our)\\s+(.+?)' + clauseEnd,
          'i'
        ),
        type: 'lent'
      },
      {
        pattern: new RegExp(
          '\\b' + escapedPerson +
          '\\s+borrowed\\s+(?:my|our)\\s+(.+?)' + clauseEnd,
          'i'
        ),
        type: 'borrowed'
      },
      {
        pattern: new RegExp(
          '\\b(?:my|our)\\s+(.+?)\\s+(?:is|was)\\s+with\\s+' +
          escapedPerson + clauseEnd,
          'i'
        ),
        type: 'with'
      }
    ];

    var returnPatterns = [
      new RegExp(
        '\\b' + escapedPerson +
        '\\s+returned\\s+(?:my|our)\\s+(.+?)(?:\\s+to\\s+me)?' +
        clauseEnd,
        'i'
      ),
      new RegExp(
        '\\b' + escapedPerson +
        '\\s+gave\\s+(?:my|our)\\s+(.+?)\\s+back(?:\\s+to\\s+me)?' +
        clauseEnd,
        'i'
      ),
      new RegExp(
        '\\b(?:I|we)\\s+got\\s+(?:my|our)\\s+(.+?)\\s+back\\s+from\\s+' +
        escapedPerson + clauseEnd,
        'i'
      )
    ];

    function normalItem(value) {
      return String(value || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    /*
     * Split simple coordinated lists into individual items.
     * Supports:
     *   drill and ladder
     *   drill, ladder
     *   drill and my ladder
     *   drill, my ladder
     */
    function splitItems(value) {
      var cleaned = String(value || '')
        .replace(/^\s*(?:and|,)\s*/i, '')
        .replace(/\s+$/, '')
        .trim();

      if (!cleaned) return [];

      var parts = cleaned.split(
        /\s*,\s*(?:and\s+)?|\s+and\s+(?:(?:my|our)\s+)?/i
      );

      var items = [];

      parts.forEach(function (part) {
        var item = String(part || '')
          .replace(/^(?:my|our)\s+/i, '')
          .replace(/^(?:and|,)\s*/i, '')
          .replace(/[,\s]+$/, '')
          .trim();

        var normal = normalItem(item);

        if (!normal) return;

        var alreadyAdded = items.some(function (existing) {
          return existing.item === normal;
        });

        if (!alreadyAdded) {
          items.push({
            item: normal,
            originalItem: item
          });
        }
      });

      return items;
    }

    var loans = [];
    var returns = [];

    matches.forEach(function (entry) {
      var entryText = String(entry.text || '');

      loanPatterns.forEach(function (definition) {
        var loan = entryText.match(definition.pattern);

        if (!loan) return;

        splitItems(loan[1]).forEach(function (item) {
          var duplicate = loans.some(function (existing) {
            return existing.entry === entry &&
              existing.item === item.item &&
              existing.type === definition.type;
          });

          if (duplicate) return;

          loans.push({
            entry: entry,
            item: item.item,
            originalItem: item.originalItem,
            type: definition.type
          });
        });
      });

      returnPatterns.forEach(function (pattern) {
        var returned = entryText.match(pattern);

        if (!returned) return;

        splitItems(returned[1]).forEach(function (item) {
          var duplicate = returns.some(function (existing) {
            return existing.entry === entry &&
              existing.item === item.item;
          });

          if (duplicate) return;

          returns.push({
            entry: entry,
            item: item.item
          });
        });
      });
    });

    if (!loans.length) return null;

    var usedSources = [];

    function addSource(entry) {
      if (usedSources.indexOf(entry) === -1) {
        usedSources.push(entry);
      }
    }

    var descriptions = loans.map(function (loan) {
      addSource(loan.entry);

      /*
       * Match returns by exact normalised item name.
       * A return for one item must not close the other items
       * recorded in the same original loan.
       */
      var matchingReturns = returns.filter(function (record) {
        return record.item === loan.item;
      });

      matchingReturns.forEach(function (record) {
        addSource(record.entry);
      });

      var description;

      if (loan.type === 'borrowed') {
        description = person + ' is recorded as having borrowed your ' +
          loan.originalItem + '.';
      } else if (loan.type === 'with') {
        description = 'Your ' + loan.originalItem +
          ' is recorded as being with ' + person + '.';
      } else {
        description = 'You lent your ' + loan.originalItem +
          ' to ' + person + '.';
      }

      if (matchingReturns.length) {
        return description + ' A saved entry records it as returned.';
      }

      return description +
        ' I could not find a saved return record, so I cannot confirm whether ' +
        person + ' still has it.';
    });

    return {
      answer: descriptions.join('\n'),
      sources: usedSources.slice(0, 10)
    };
  }
  
  function answerCalledName(q, matches) {
    if (!matches.length || !people.isNameQuestion(q)) return null;

    var namedMatches = [];

    matches.forEach(function (entry) {
      var person = people.extractCalledPerson(entry.text);

      if (person) {
        namedMatches.push({
          entry: entry,
          person: person
        });
      }
    });

    if (!namedMatches.length) return null;

    var distinctNames = [];

    namedMatches.forEach(function (item) {
      var key = item.person.name.toLowerCase();

      if (distinctNames.indexOf(key) === -1) {
        distinctNames.push(key);
      }
    });

    if (distinctNames.length > 1) {
      return {
        answer: 'I found more than one possible person in your saved entries. Which job or appointment do you mean?',
        sources: namedMatches.slice(0, 5).map(function (item) {
          return item.entry;
        })
      };
    }

    return {
      answer: 'The ' + namedMatches[0].person.role +
        ' is called ' + namedMatches[0].person.name + '.',
      sources: [namedMatches[0].entry]
    };
  }

  return {
    answerWhoSomethingIsFor: answerWhoSomethingIsFor,
    answerCalledName: answerCalledName,
    answerPossessionsOfPerson: answerPossessionsOfPerson
  };
})();
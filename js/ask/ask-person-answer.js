var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.askParts = Gregoir.askParts || {};

Gregoir.askParts.personAnswer = (function () {
  var people = Gregoir.askParts.people;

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

  function answerPersonFact(q, matches) {
    var question = String(q || '').trim();
    var namePattern =
      "([a-z][a-z'’-]*(?:\\s+[a-z][a-z'’-]*){0,2})";

    var requested = null;
    var match;
    var requestedMode = 'current';

    match = question.match(new RegExp(
      '^\\s*what\\s+did\\s+' +
      namePattern +
      '\\s+(?:used\\s+to\\s+(?:like|love|enjoy|prefer)|(?:like|love|enjoy|prefer)\\s+before)' +
      '\\s*[?!.]*\\s*$',
      'i'
    ));

    if (match) {
      requested = {
        person: match[1],
        attribute: 'likes',
        kind: 'likes'
      };
      requestedMode = 'previous';
    }

    if (!requested) {
      match = question.match(new RegExp(
        '^\\s*has\\s+' +
        namePattern +
        "(?:'s|’s)\\s+(.+?)\\s+changed\\s*[?!.]*\\s*$",
        'i'
      ));

      if (match) {
        requested = {
          person: match[1],
          attribute: /^preference$/i.test(match[2])
            ? 'likes'
            : match[2],
          kind: /^preference$/i.test(match[2])
            ? 'likes'
            : 'attribute'
        };
        requestedMode = 'changed';
      }
    }

    match = question.match(new RegExp(
      '^\\s*what\\s+(?:is|was)\\s+' +
      namePattern +
      "(?:'s|’s)\\s+(.+?)\\s*[?!.]*\\s*$",
      'i'
    ));

    if (match) {
      requested = {
        person: match[1],
        attribute: match[2].replace(
          /^(?:previous|earlier|former)\s+/i,
          ''
        ),
        kind: 'attribute'
      };

      if (/^(?:previous|earlier|former)\s+/i.test(match[2])) {
        requestedMode = 'previous';
      }
    }

    if (!requested) {
      match = question.match(new RegExp(
        '^\\s*who\\s+(?:is|was)\\s+' +
        namePattern +
        '\\s+to\\s+me\\s*[?!.]*\\s*$',
        'i'
      ));

      if (match) {
        requested = {
          person: match[1],
          attribute: 'relationship',
          kind: 'relationship'
        };
      }
    }

    if (!requested) {
      match = question.match(new RegExp(
        '^\\s*what\\s+does\\s+' +
        namePattern +
        '\\s+(?:like|love|enjoy|prefer)\\s*[?!.]*\\s*$',
        'i'
      ));

      if (match) {
        requested = {
          person: match[1],
          attribute: 'likes',
          kind: 'likes'
        };
      }
    }

    if (!requested || !matches.length) return null;

    function normal(value) {
      return String(value || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    var personKey = normal(requested.person);
    var attributeKey = normal(requested.attribute);
    var records = [];

    matches.forEach(function (entry) {
      var fact = people.extractPersonFact(entry.text);

      if (!fact) return;

      if (normal(fact.person) !== personKey) return;
      if (normal(fact.attribute) !== attributeKey) return;
      if (fact.kind !== requested.kind) return;

      records.push({
        entry: entry,
        fact: fact,
        timestamp: new Date(entry.created).getTime()
      });
    });

    if (!records.length) return null;

    var values = [];

    records.forEach(function (record) {
      var key = normal(record.fact.value);

      if (values.indexOf(key) === -1) {
        values.push(key);
      }
    });

    if (values.length > 1 && records.some(function (record) {
      return !isFinite(record.timestamp);
    })) {
      return {
        answer: 'I found different saved facts about ' +
          requested.person +
          ', but at least one has no readable saved date. I cannot safely establish which is current.',
        sources: records.slice(0, 8).map(function (record) {
          return record.entry;
        })
      };
    }

    records.sort(function (a, b) {
      return b.timestamp - a.timestamp;
    });

    for (var i = 1; i < records.length; i++) {
      if (
        records[i - 1].timestamp === records[i].timestamp &&
        normal(records[i - 1].fact.value) !==
          normal(records[i].fact.value)
      ) {
        var tiedSources = [];

        records.forEach(function (record) {
          if (
            record.timestamp === records[i].timestamp &&
            tiedSources.indexOf(record.entry) === -1
          ) {
            tiedSources.push(record.entry);
          }
        });

        return {
          answer: 'I found conflicting saved facts about ' +
            requested.person +
            ' with the same saved date. I cannot safely decide which is current.',
          sources: tiedSources.slice(0, 8)
        };
      }
    }

    var latest = records[0];
    var previous = null;
    var latestValue = normal(latest.fact.value);

    for (var j = 1; j < records.length; j++) {
      if (normal(records[j].fact.value) !== latestValue) {
        previous = records[j];
        break;
      }
    }

    var answer;

    if (requestedMode === 'previous') {
      if (!previous) {
        return {
          answer: 'I could not find an earlier different saved value for ' +
            requested.person + "'s " +
            (requested.kind === 'likes' ? 'preferences' : requested.attribute) +
            '. I will not guess.',
          sources: [latest.entry]
        };
      }

      if (requested.kind === 'likes') {
        answer = 'An earlier saved entry says ' +
          requested.person + ' liked ' + previous.fact.value + '.';
      } else {
        answer = 'An earlier saved entry says ' +
          requested.person + "'s " +
          previous.fact.attribute + ' was ' +
          previous.fact.value + '.';
      }

      return {
        answer: answer,
        sources: [previous.entry]
      };
    }

    if (requestedMode === 'changed') {
      if (!previous) {
        return {
          answer: 'I found only one distinct saved value for ' +
            requested.person +
            '. I cannot establish whether the preference changed.',
          sources: [latest.entry]
        };
      }

      return {
        answer: requested.person +
          "'s recorded preference changed from " +
          previous.fact.value + ' to ' +
          latest.fact.value + ' in the saved entries.',
        sources: [latest.entry, previous.entry]
      };
    }

    if (requested.kind === 'relationship') {
      answer = 'The latest saved entry describes ' +
        requested.person + ' as "' + latest.fact.value + '".';

      if (previous) {
        answer += ' An earlier entry described ' +
          requested.person + ' as "' + previous.fact.value + '".';
      }
    } else if (requested.kind === 'likes') {
      answer = 'The latest saved entry says ' +
        requested.person + ' likes ' + latest.fact.value + '.';

      if (previous) {
        answer += ' An earlier entry recorded ' +
          previous.fact.value + '.';
      }
    } else {
      answer = 'The latest saved entry says ' +
        requested.person + "'s " +
        latest.fact.attribute + ' is ' +
        latest.fact.value + '.';

      if (previous) {
        answer += ' An earlier entry recorded ' +
          previous.fact.value + '.';
      }
    }

    var sources = [latest.entry];

    if (previous && sources.indexOf(previous.entry) === -1) {
      sources.push(previous.entry);
    }

    return {
      answer: answer,
      sources: sources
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
    answerPossessionsOfPerson: answerPossessionsOfPerson,
    answerPersonFact: answerPersonFact
  };
})();
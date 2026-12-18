
var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.askParts = Gregoir.askParts || {};

Gregoir.askParts.moneyAnswer = (function () {
  function isIncomingMoneyQuestion(n) {
    return /\b(receive|received|refund|refunded|money back|back)\b/.test(n);
  }

  function isQuoteQuestion(n) {
    return /\b(quote|quoted|quotation|estimate|estimated)\b/.test(n) ||
      /\b(?:would|might|could)\s+(?:it\s+)?cost\b/.test(n);
  }

  function isExcludedFromSpending(text, allowQuote, allowIncoming) {
    var value = String(text || '');

    if (/\b(?:sold|selling|sale|sales|earned|income|salary|wishlist|budget)\b/i.test(value)) {
      return true;
    }

    if (!allowQuote && /\b(?:quote|quoted|quotation|estimate|estimated)\b/i.test(value)) {
      return true;
    }

    if (!allowIncoming && /\b(?:refund|refunded|received)\b/i.test(value)) {
      return true;
    }

    return false;
  }

  function spendingExclusionNote(excluded) {
    if (!excluded.length) return '';

    return ' I excluded ' + excluded.length +
      ' matching entr' + (excluded.length === 1 ? 'y' : 'ies') +
      ' that may describe a sale, quote, estimate, refund or money received. Check the source entries before relying on this total.';
  }

  function answerCost(q, all, room, date, helpers) {
    var n = helpers.norm(q);
    var wantsLatest = /\b(latest|newest|most recent)\b/.test(n);
    var wantsOriginal = helpers.isOriginalQuestion(q);
    var wantsPrevious = helpers.isPreviousQuestion &&
      helpers.isPreviousQuestion(q);
    var wantsSpendingTotal = /\b(total|altogether|spend|spent|spending)\b/.test(n);
    var wantsIncomingMoney = isIncomingMoneyQuestion(n);
    var wantsQuote = isQuoteQuestion(n);

    var intent = /\b(cost|costs|price|priced|pricing|expensive|cheap|charge|charges|charged|pay|paid|spend|spent|spending|payment|payments|much|amount|total|money|according|latest|newest|recent|most|entry|entries|record|recorded|save|saved|saving|log|logged|logging|did|what|was|is|the|for|on|in|at|previous|previously|before|earlier|original|originally|initial|initially|receive|received|refund|refunded|back|yesterday|today|tomorrow)\b/g;

    var subject = n.replace(intent, ' ').replace(/\s+/g, ' ').trim();
    var subjectTerms = helpers.queryTerms(subject, room);

    var isGeneralSpendingTotal =
      !subjectTerms.length &&
      !room &&
      /\b(spend|spent|spending)\b/.test(n);

    if (!subjectTerms.length && !room && !isGeneralSpendingTotal) {
      return {
        answer: 'I can look up costs, but I need to know what the cost was for. Try “how much did the boiler cost?”',
        sources: []
      };
    }

    var excluded = [];

    var candidates = all.filter(function (e) {
      if (room && e.room !== room) return false;

      if (
        date &&
        !helpers.loggedOn(e, date) &&
        !helpers.textDateMatchesFilter(e, date)
      ) {
        return false;
      }

      if (isGeneralSpendingTotal) {
        return /\b(spend|spent|spending)\b/i.test(e.text) &&
          !!Gregoir.rules.money(e.text);
      }

      return subjectTerms.length > 0 &&
        helpers.includesAllTerms(e, subjectTerms);
    });

    candidates.sort(helpers.sortNewest);

    // Quotes, estimates, refunds and money received are not confirmed costs.
    candidates = candidates.filter(function (e) {
      if (isExcludedFromSpending(
        e.text,
        wantsQuote,
        wantsIncomingMoney
      )) {
        excluded.push(e);
        return false;
      }

      return true;
    });

    if (isGeneralSpendingTotal && !candidates.length) {
      return {
        answer: excluded.length
          ? 'I found matching entries, but none could safely be counted as spending.' +
            spendingExclusionNote(excluded)
          : 'I could not find any saved entries that explicitly record spending.',
        sources: excluded.slice(0, 5)
      };
    }

    var priced = candidates.filter(function (e) {
      return !!Gregoir.rules.money(e.text);
    });

    if (!priced.length) {
      if (candidates.length) {
        return {
          answer: 'I found matching saved entries, but none mentions a cost I can read. I will not guess an amount.' +
            spendingExclusionNote(excluded),
          sources: candidates.concat(excluded).slice(0, 5)
        };
      }

      if (excluded.length) {
        return {
          answer: 'I found matching entries, but excluded them because they may describe money received, a sale, a quote, an estimate or a refund.' +
            spendingExclusionNote(excluded),
          sources: excluded.slice(0, 5)
        };
      }

      return {
        answer: 'I could not find a saved entry for that cost. Try mentioning what it was for.',
        sources: []
      };
    }

    if (wantsIncomingMoney && priced.length === 1) {
      return {
        answer: 'You received ' +
          Gregoir.rules.money(priced[0].text) + ' back.',
        sources: [priced[0]]
      };
    }

    if (wantsQuote && priced.length === 1) {
      return {
        answer: 'The quoted amount was ' +
          Gregoir.rules.money(priced[0].text) + '.',
        sources: [priced[0]]
      };
    }
    
    if (wantsOriginal) {
      priced.sort(function (a, b) {
        return new Date(a.created).getTime() -
          new Date(b.created).getTime();
      });

      return {
        answer: 'The original recorded cost was ' +
          Gregoir.rules.money(priced[0].text) + '.',
        sources: [priced[0]]
      };
    }

    if (wantsPrevious) {
      priced.sort(helpers.sortNewest);

      if (priced.length < 2) {
        return {
          answer: 'I found only one saved cost for this item, so I cannot identify a previous amount.',
          sources: priced.slice(0, 1)
        };
      }

      return {
        answer: 'The previous recorded cost was ' +
          Gregoir.rules.money(priced[1].text) + '.',
        sources: [priced[1]]
      };
    }
    
    if (wantsLatest) {
      return {
        answer: 'The most recent cost was ' +
          Gregoir.rules.money(priced[0].text) + '.',
        sources: [priced[0]]
      };
    }

    if (
      priced.length === 1 &&
      candidates.length === 1 &&
      !(
        /\b(total|altogether|spend|spent|spending)\b/.test(n) &&
        Gregoir.rules.moneyAll(priced[0].text).length > 1
      )
    ) {
      var cost = Gregoir.rules.money(priced[0].text);
      var subjectWords = helpers.words(subject);
      var subjectText = subjectTerms.map(function (t) {
        var raw = subjectWords.filter(function (x) {
          return helpers.stem(x) === t;
        })[0];

        return raw || t;
      }).join(' ');

      if (/\b(spend|spent|spending)\b/.test(n)) {
        return {
          answer: 'You spent ' + cost +
            (subjectText ? ' on ' + subjectText : '.') +
            (subjectText ? '.' : '') +
            spendingExclusionNote(excluded),
          sources: [priced[0]].concat(excluded).slice(0, 8)
        };
      }

      return {
        answer: 'It cost ' + cost + '.',
        sources: [priced[0]]
      };
    }

    // "How much did I spend on the car" means add them up.
    if (/\b(total|altogether|spend|spent|spending)\b/.test(n)) {
      var sum = 0;
      var counted = [];

      priced.forEach(function (e) {
        var amounts = Gregoir.rules.moneyAll(e.text);
        var entryTotal = 0;
        var hasAmount = false;

        amounts.forEach(function (v) {
          if (!isNaN(v)) {
            entryTotal += v;
            hasAmount = true;
          }
        });

        if (hasAmount) {
          sum += entryTotal;
          counted.push(e);
        }
      });

      return {
        answer: 'You spent ' + helpers.formatMoney(sum) + ' in total across ' +
          counted.length + ' entries.' + spendingExclusionNote(excluded),
        sources: counted.concat(excluded).slice(0, 8)
      };
    }

    var tappedCost = helpers.confirmedBySig(priced, helpers.signatureOf(q));

    if (tappedCost) {
      return {
        answer: 'It cost ' + Gregoir.rules.money(tappedCost.text) + '.',
        sources: [tappedCost]
      };
    }

    return {
      answer: 'I found multiple matching entries with costs. Which job or purchase do you mean?',
      sources: priced.slice(0, 5)
    };
  }

  return {
    answerCost: answerCost
  };
})();

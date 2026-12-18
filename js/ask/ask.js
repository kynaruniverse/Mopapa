var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.ask = (function () {
  var norm = Gregoir.askParts.text.norm;
  var termsClose = Gregoir.askParts.match.termsClose;
  var extractTextDate = Gregoir.askParts.dateText.extractTextDate;
  var textDateMatchesFilter = Gregoir.askParts.dateText.textDateMatchesFilter;
  var dateFilter = Gregoir.askParts.dateFilter.dateFilter;
  var explicitDateFilter = Gregoir.askParts.dateFilter.explicitDateFilter;
  var loggedOn = Gregoir.askParts.dateFilter.loggedOn;
  var isLoggedQuestion = Gregoir.askParts.dateIntent.isLoggedQuestion;
  var isWhenQuestion = Gregoir.askParts.dateIntent.isWhenQuestion;
  var isScheduledDateQuestion = Gregoir.askParts.dateIntent.isScheduledDateQuestion;
  var isCostQuestion = Gregoir.askParts.moneyIntent.isCostQuestion;
  var MONTH_NAMES = Gregoir.askParts.dateText.MONTH_NAMES;
  var words = Gregoir.askParts.text.words;
  var stem = Gregoir.askParts.text.stem;
  var questionIntent = Gregoir.askParts.questionIntent;
  var isHistoricalQuestion = questionIntent.isHistoricalQuestion;
  var isOriginalQuestion = questionIntent.isOriginalQuestion;
  var isPreviousQuestion = questionIntent.isPreviousQuestion;
  var roomForQuestion = Gregoir.askParts.roomIntent.roomForQuestion;
  var queryTerms = Gregoir.askParts.query.queryTerms;

  var aliasModule = Gregoir.askParts.aliases;
  var learning = Gregoir.askParts.learning;

  var matchContext = Gregoir.askParts.matchContext.create({
    norm: norm,
    stem: stem,
    aliases: aliasModule.map,
    termsClose: termsClose,
    learnedData: learning.learnedData,
    sortNewest: sortNewest
  });

  function entryStems(e) {
    return matchContext.entryStems(e);
  }

  function includesAllTerms(e, terms) {
    return matchContext.includesAllTerms(e, terms);
  }
  
  function rankedMatches(entries, terms, room, sig) {
    return matchContext.rankedMatches(
      entries,
      terms,
      room,
      sig
    );
  }

  // ---- Structured facts ----

  var currentLocations = Gregoir.askParts.facts.currentLocations;
  var isStale = Gregoir.askParts.facts.isStale;

  function formatMoney(n) {
    return Gregoir.askParts.moneyFormat.formatMoney(n);
  }

  
  function roomName(id) {
    var r = Gregoir.roomById(id);
    return r ? r.name : 'Unknown room';
  }

  function sortNewest(a, b) {
    return new Date(b.created) - new Date(a.created);
  }

  function sortByWhen(a, b) {
    return Gregoir.rules.dateForEntry(a.when, a.hasTime) -
      Gregoir.rules.dateForEntry(b.when, b.hasTime);
  }
  
  function answerCost(q, all, room, date) {
    return Gregoir.askParts.moneyAnswer.answerCost(
      q,
      all,
      room,
      date,
      {
        norm: norm,
        queryTerms: queryTerms,
        loggedOn: loggedOn,
        textDateMatchesFilter: textDateMatchesFilter,
        sortNewest: sortNewest,
        includesAllTerms: includesAllTerms,
        words: words,
        stem: stem,
        formatMoney: formatMoney,
        confirmedBySig: learning.confirmedBySig,
          signatureOf: learning.signatureOf,
          isOriginalQuestion: isOriginalQuestion,
          isPreviousQuestion: isPreviousQuestion
      }
    );
  }

  function answer(q) {
    var now = new Date();
    var storeData = Gregoir.store && Gregoir.store.data
      ? Gregoir.store.data()
      : null;

    if (!storeData || !Array.isArray(storeData.entries)) {
      return {
        answer: 'I cannot read your saved entries right now.',
        sources: []
      };
    }

    var all = storeData.entries.slice();

    if (questionIntent.isNegatedLocationQuestion(q)) {
      return {
        answer: 'I cannot safely infer a negative location from a saved memory. Try asking where the item is saved instead.',
        sources: []
      };
    }

    var room = roomForQuestion(q);
    var date = explicitDateFilter(
      q,
      now,
      norm,
      extractTextDate,
      isLoggedQuestion,
      isScheduledDateQuestion,
      MONTH_NAMES
    ) || dateFilter(q, now, norm, isScheduledDateQuestion);
    learning.applyLearned();

    var terms = queryTerms(q, room);
    var sig = terms.slice().sort().join(' ');

    if (
      !terms.length &&
      !room &&
      !date &&
      !isLoggedQuestion(q) &&
      !Gregoir.askParts.people.asksWhoSomethingIsFor(q)
    ) {
      return {
        answer: 'Ask me about something specific, like “when is the dentist?”',
        sources: []
      };
    }

    var resolution = Gregoir.askParts.matchResolution.resolveMatches(
      q,
      all,
      terms,
      room,
      date,
      sig,
      {
        loggedOn: loggedOn,
        textDateMatchesFilter: textDateMatchesFilter,
        includesAllTerms: includesAllTerms,
        isCostQuestion: isCostQuestion,
        rankedMatches: rankedMatches,
        questionIntent: questionIntent,
        norm: norm,
        stem: stem,
        locationMatchScore: Gregoir.askParts.facts.locationMatchScore
      }
    );

    if (resolution.response) return resolution.response;

    var matches = resolution.matches;
    var isLocationQuestion = resolution.isLocationQuestion;
    

    return Gregoir.askParts.answerFlow.resolve(q, matches, {
      sortNewest: sortNewest,
      isCostQuestion: isCostQuestion,

      handlers: {
        structured: function () {
          return Gregoir.askParts.factAnswer.answerStructured(
            q,
            terms,
            all,
            date,
            isLocationQuestion,
            {
              norm: norm,
              words: words,
              stem: stem,
              aliases: aliasModule.map,
                confirmedBySig: learning.confirmedBySig,
              isHistoricalQuestion: isHistoricalQuestion,
              isOriginalQuestion: isOriginalQuestion,
              isPreviousQuestion: isPreviousQuestion
            }
          );
        },

        nextAppointment: function () {
          return Gregoir.askParts.dateOverview.answerNextAppointment(
            q,
            all,
            sortByWhen
          );
        },

        overdue: function () {
          return Gregoir.askParts.dateOverview.answerOverdueTasks(
            q,
            all,
            sortByWhen
          );
        },

        when: function () {
          return Gregoir.askParts.dateAnswer.answerWhen(
            q,
            matches,
            sig,
            {
              isWhenQuestion: isWhenQuestion,
              sortByWhen: sortByWhen,
              confirmedBySig: learning.confirmedBySig,
              extractTextDate: extractTextDate,
              isHistoricalQuestion: isHistoricalQuestion,
              isOriginalQuestion: isOriginalQuestion,
              isPreviousQuestion: isPreviousQuestion
            }
          );
        },

        personPossessions: function () {
          return Gregoir.askParts.personAnswer.answerPossessionsOfPerson(
            q,
            matches
          );
        },

        whoFor: function () {
          return Gregoir.askParts.personAnswer.answerWhoSomethingIsFor(
            q,
            matches
          );
        },

        location: function () {
          return Gregoir.askParts.locationAnswer.answerLocation(
            q,
            matches,
            isLocationQuestion,
            norm,
            isHistoricalQuestion(q)
          );
        },

        calledName: function () {
          return Gregoir.askParts.personAnswer.answerCalledName(
            q,
            matches
          );
        },

        personFact: function () {
          return Gregoir.askParts.personAnswer.answerPersonFact(
            q,
            all
          );
        },

        cost: function () {
          return answerCost(q, all, room, date);
        },

        fallback: function (question, sortedMatches) {
          return Gregoir.askParts.results.answerMatches(
            question,
            sortedMatches,
            {
              all: all,
              date: date,
              room: room,
              roomName: roomName,
              norm: norm,
              questionIntent: questionIntent,
              currentLocations: currentLocations,
              isStale: isStale
            }
          );
        }
      }
    });
  }

  return {
    answer: answer,
    addAlias: aliasModule.addAlias,
    teachAlias: learning.teachAlias,
    forgetAlias: learning.forgetAlias,
    confirmSource: learning.confirmSource,
    clearConfirmed: learning.clearConfirmed,
    logUnanswered: learning.logUnanswered,
    clearUnanswered: learning.clearUnanswered,
    learned: learning.learned
  };
})();
var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.askParts = Gregoir.askParts || {};

Gregoir.askParts.factAnswer = (function () {
  function answerStructured(q, terms, all, date, isLocationQuestion, helpers) {
    if (date) return null;

    var facts = Gregoir.askParts.facts;

    if (
      isLocationQuestion &&
      helpers.isHistoricalQuestion &&
      helpers.isHistoricalQuestion(q)
    ) {
      var mode = helpers.isPreviousQuestion &&
        helpers.isPreviousQuestion(q)
        ? 'previous'
        : 'original';

      return facts.structuredHistory(
        terms,
        all,
        {
          aliases: helpers.aliases
        },
        mode
      );
    }

    if (
      helpers.isHistoricalQuestion &&
      helpers.isHistoricalQuestion(q)
    ) return null;

    var placeList = facts.structuredItems(
      q,
      all,
      {
        norm: helpers.norm,
        words: helpers.words,
        stem: helpers.stem,
        dets: facts.dets,
        currentLocations: facts.currentLocations,
        whereStems: facts.whereStems
      }
    );

    if (placeList) return placeList;

    if (!isLocationQuestion) return null;

    return facts.structuredWhere(
      terms,
      all,
      {
        currentLocations: facts.currentLocations,
        aliases: helpers.aliases,
        confirmedBySig: helpers.confirmedBySig
      }
    );
  }

  return {
    answerStructured: answerStructured
  };
})();
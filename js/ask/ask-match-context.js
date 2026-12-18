var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.askParts = Gregoir.askParts || {};

Gregoir.askParts.matchContext = (function () {
  function create(helpers) {
    function entryStems(entry) {
      return Gregoir.askParts.match.entryStems(
        entry,
        helpers.norm,
        helpers.stem
      );
    }

    function includesAllTerms(entry, terms) {
      return Gregoir.askParts.match.includesAllTerms(
        entry,
        terms,
        entryStems,
        helpers.aliases
      );
    }

    function rankedMatches(entries, terms, room, signature) {
      return Gregoir.askParts.ranking.rankedMatches(
        entries,
        terms,
        room,
        signature,
        {
          aliases: helpers.aliases,
          termsClose: helpers.termsClose,
          learnedData: helpers.learnedData,
          entryStems: entryStems,
          sortNewest: helpers.sortNewest
        }
      );
    }

    return {
      entryStems: entryStems,
      includesAllTerms: includesAllTerms,
      rankedMatches: rankedMatches
    };
  }

  return {
    create: create
  };
})();
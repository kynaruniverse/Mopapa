
var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.askParts = Gregoir.askParts || {};

Gregoir.askParts.moneyIntent = (function () {
  var norm = Gregoir.askParts.text.norm;

  function isCostQuestion(q) {
    var n = norm(q);

    // A date question should be handled by date retrieval.
    if (Gregoir.askParts.dateIntent.isWhenQuestion(n)) {
      return false;
    }

    // Explicit requests for a price, cost, or amount.
    if (/\b(cost|costs|price|priced|pricing|expensive|cheap|charge|charges|charged|payment|payments|how much|what amount|what did .* cost)\b/.test(n)) {
      return true;
    }

    // Direct questions about what was spent on something are cost questions,
    // even when the user does not explicitly ask "how much".
    if (
      /\bwhat\s+(?:did|do|have)\s+i\s+(?:spend|spent|spending)\s+on\b/.test(n)
    ) {
      return true;
    }

    // Other payment and spending verbs still require an amount-related cue.
    return /\b(pay|paid|spend|spent|spending)\b/.test(n) &&
      /\b(amount|total|much|cost|price|money)\b/.test(n);
  }

  return {
    isCostQuestion: isCostQuestion
  };
})();

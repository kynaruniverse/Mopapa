
var Mopapa = window.Mopapa = window.Mopapa || {};

Mopapa.askParts = Mopapa.askParts || {};

Mopapa.askParts.people = (function () {
  var norm = Mopapa.askParts.text.norm;

  function isNameQuestion(q) {
    var n = norm(q);

    return /\bwhat(?: is| was|s)\s+the .+\s+called\b/.test(n) ||
      /\bwhat(?: is| was|s)\s+the .+\s+name\b/.test(n) ||
      /\bwhat(?: is| was|s)\s+the .+ name\b/.test(n) ||
      /\bwhat is the .+ called\b/.test(n) ||
      /\bwhat is the name of\b/.test(n) ||
      /\bwhat is .+ name\b/.test(n);
  }

  function asksWhoSomethingIsFor(q) {
    return /\bwho\b.*\b(?:is|was|will be)\b.*\bfor\b/.test(norm(q));
  }

  var PERSON_STOP_WORDS = [
    'at', 'on', 'in', 'by', 'from', 'until',
    'and', 'or', 'but', 'then', 'intended', 'also',
    'tomorrow', 'today', 'tonight', 'yesterday',
    'next', 'this', 'last',
    'monday', 'tuesday', 'wednesday', 'thursday',
    'friday', 'saturday', 'sunday',
    'january', 'february', 'march', 'april', 'may',
    'june', 'july', 'august', 'september', 'october',
    'november', 'december',
    'should', 'could', 'would', 'will', 'must',
    'needs', 'need', 'sent', 'using', 'be'
  ].join('|');


  function extractForPerson(text) {
    var pattern = new RegExp(
      "\\bfor\\s+([a-z][a-z'’-]*(?:\\s+(?!(?:" +
      PERSON_STOP_WORDS +
      ")\\b)[a-z][a-z'-]*)?)",
      'gi'
    );

    var source = String(text || '').replace(/\s+/g, ' ');
    var match;

    var possessiveMatch = source.match(
      /\b([A-Z][a-z'’-]*(?:\s+[A-Z][a-z'’-]*)?)['’]s\s+(?:birthday\s+)?(?:present|gift)\b/
    );

    if (possessiveMatch) {
      return possessiveMatch[1];
    }

    var nonNames = /^(a|an|the|my|your|our|their|his|her|this|that|these|those|someone|anyone|everyone|nobody|something|anything|everything|appointment|delivery|parcel|package|collection|pickup|dropoff|work|home|office|school|hospital|doctor|dentist|meeting|event|trip|holiday|tomorrow|today)$/i;

    while ((match = pattern.exec(source)) !== null) {
      var name = match[1].trim();
      var first = name.split(/\s+/)[0];

      if (nonNames.test(first)) continue;

      var remainder = source.slice(pattern.lastIndex);

      if (/^\s+(?:and|or)\s+(?!(?:the|a|an|my|your|our|their|his|her|this|that|these|those)\b)[a-z]/i.test(remainder)) {
        return null;
      }

      return name;
    }

    return null;
  }

  function extractPersonFact(text) {
    var source = String(text || '').replace(/\s+/g, ' ').trim();
    var name = "([a-z][a-z'’-]*(?:\\s+[a-z][a-z'’-]*)?)";
    var match;

    match = source.match(new RegExp(
      '^\\s*' + name +
      "(?:'s|’s)\\s+(.+?)\\s+(?:is|are|was|were)\\s+" +
      '(.+?)[.!?]*\\s*$',
      'i'
    ));

    if (match) {
      return {
        person: match[1].trim(),
        attribute: match[2].trim(),
        value: match[3].trim(),
        kind: 'attribute'
      };
    }

    // Compact notes such as:
    // Jasmine's favourite TV show: Friends
    match = source.match(new RegExp(
      '^\\s*' + name +
      "(?:'s|’s)\\s+([a-z][a-z0-9'’ -]{1,59}?)\\s*:\\s*" +
      '(.+?)[.!?]*\\s*$',
      'i'
    ));

    if (match) {
      return {
        person: match[1].trim(),
        attribute: match[2].trim(),
        value: match[3].trim(),
        kind: 'attribute'
      };
    }
    
    match = source.match(new RegExp(
      '^\\s*' + name +
      '\\s+(?:is|was)\\s+(my|our)\\s+(.+?)[.!?]*\\s*$',
      'i'
    ));

    if (match) {
      return {
        person: match[1].trim(),
        attribute: 'relationship',
        value: match[2].trim() + ' ' + match[3].trim(),
        kind: 'relationship'
      };
    }

    // Possessive contraction:
    // Jasmine's into gardening.
    match = source.match(new RegExp(
      '^\\s*' + name +
      "(?:'s|’s)\\s+(?:(?:really|very|quite)\\s+)?into" +
      '\\s+(.+?)[.!?]*\\s*$',
      'i'
    ));

    if (match) {
      return {
        person: match[1].trim(),
        attribute: 'likes',
        value: match[2].trim(),
        kind: 'likes'
      };
    }
    
    // Natural preference wording:
    // Jasmine is a fan of Friends.
    // Jasmine is really into gardening.
    // Jasmine is keen on painting.
    // Jasmine is fond of baking.
    // Jasmine's into gardening.
    match = source.match(new RegExp(
      '^\\s*' + name +
      "\\s+(?:(?:is\\s+(?:(?:really|very|quite)\\s+)?" +
      '(?:a\\s+fan\\s+of|into|keen\\s+on|passionate\\s+about|fond\\s+of))' +
      "|(?:'s|’s)\\s+(?:(?:really|very|quite)\\s+)?into)" +
      '\\s+(.+?)[.!?]*\\s*$',
      'i'
    ));

    if (match) {
      return {
        person: match[1].trim(),
        attribute: 'likes',
        value: match[2].trim(),
        kind: 'likes'
      };
    }

    match = source.match(new RegExp(
      '^\\s*' + name +
      '\\s+(likes|loves|enjoys|prefers)\\s+(.+?)[.!?]*\\s*$',
      'i'
    ));

    if (match) {
      return {
        person: match[1].trim(),
        attribute: 'likes',
        value: match[3].trim(),
        kind: 'likes'
      };
    }

    return null;
  }
  
  function extractCalledPerson(text) {
    var source = String(text || '').replace(/\s+/g, ' ').trim();

    var match = source.match(
      /\bthe\s+([a-z][a-z-]{0,20})\s+(?:is|was)\s+called\s+([a-z][a-z'’-]*(?:\s+[a-z][a-z'’-]*){0,2})(?=[.,!?;]|$)/i
    );

    if (!match) return null;

    var role = match[1].trim();
    var name = match[2].trim();

    var monthPattern = /^(january|february|march|april|may|june|july|august|september|october|november|december)$/i;

    if (!role || !name || monthPattern.test(name)) return null;

    return {
      role: role,
      name: name
    };
  }

  return {
    isNameQuestion: isNameQuestion,
    asksWhoSomethingIsFor: asksWhoSomethingIsFor,
    extractForPerson: extractForPerson,
    extractCalledPerson: extractCalledPerson,
    extractPersonFact: extractPersonFact
  };
})();


var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.askParts = Gregoir.askParts || {};

Gregoir.askParts.people = (function () {
  var norm = Gregoir.askParts.text.norm;

  var NAME_QUESTION_PATTERNS = [
    /\bwhat(?: is| was|s)\s+the\b.{1,80}\b(?:called|name)\b/,
    /\bwhat is the name of\b/,
    /\bwhat is\b.{1,80}\bname\b/
  ];

  var WHO_FOR_PATTERN =
    /\bwho\b[^.!?]{0,100}\b(?:is|was|will be)\b[^.!?]{0,100}\bfor\b/;

  var PERSON_MONTHS = [
    'january', 'february', 'march', 'april', 'may',
    'june', 'july', 'august', 'september', 'october',
    'november', 'december'
  ];

  var PERSON_STOP_WORDS = [
    'at', 'on', 'in', 'by', 'from', 'until',
    'and', 'or', 'but', 'then', 'intended', 'also',
    'tomorrow', 'today', 'tonight', 'yesterday',
    'next', 'this', 'last',
    'monday', 'tuesday', 'wednesday', 'thursday',
    'friday', 'saturday', 'sunday',
    'should', 'could', 'would', 'will', 'must',
    'needs', 'need', 'sent', 'using', 'be'
  ].concat(PERSON_MONTHS).join('|');

  var NON_PERSON_START_WORDS = [
    'a', 'an', 'the', 'my', 'your', 'our', 'their',
    'his', 'her', 'this', 'that', 'these', 'those',
    'someone', 'anyone', 'everyone', 'nobody',
    'something', 'anything', 'everything',
    'today', 'tomorrow', 'tonight', 'yesterday',
    'monday', 'tuesday', 'wednesday', 'thursday',
    'friday', 'saturday', 'sunday',
    'january', 'february', 'march', 'april', 'may',
    'june', 'july', 'august', 'september', 'october',
    'november', 'december',
    'weather', 'forecast', 'car', 'vehicle', 'engine',
    'computer', 'phone', 'laptop', 'house', 'garden',
    'kitchen', 'office', 'school', 'hospital',
    'appointment', 'delivery', 'parcel', 'package',
    'collection', 'pickup', 'dropoff', 'work', 'home',
    'meeting', 'event', 'trip', 'holiday',
    'appointment', 'dentist', 'doctor'
  ];

  // Supports one to three name parts, including apostrophes and hyphens.
  var PERSON_NAME_PATTERN =
    "([a-z][a-z'’-]*(?:-[a-z][a-z'’-]*)?" +
    "(?:\\s+[a-z][a-z'’-]*(?:-[a-z][a-z'’-]*)?){0,2})";

  function isLikelyPersonName(value) {
    var name = String(value || '').trim();
    var first = name.split(/\s+/)[0]
      .replace(/^['’]+|['’]+$/g, '')
      .toLowerCase();

    if (!name || !first) return false;

    return NON_PERSON_START_WORDS.indexOf(first) === -1;
  }

  function isNameQuestion(q) {
    var n = norm(q);

    return NAME_QUESTION_PATTERNS.some(function (pattern) {
      return pattern.test(n);
    });
  }

  function asksWhoSomethingIsFor(q) {
    return WHO_FOR_PATTERN.test(norm(q));
  }

  var FOR_PERSON_PATTERN = new RegExp(
    "\\bfor\\s+([a-z][a-z'’-]*(?:-[a-z][a-z'’-]*)?" +
    "(?:\\s+(?!(?:" + PERSON_STOP_WORDS +
    ")\\b)[a-z][a-z'’-]*(?:-[a-z][a-z'’-]*)?)?)",
    'gi'
  );

  var FOR_PERSON_NON_NAMES =
    /^(a|an|the|my|your|our|their|his|her|this|that|these|those|someone|anyone|everyone|nobody|something|anything|everything|appointment|delivery|parcel|package|collection|pickup|dropoff|work|home|office|school|hospital|doctor|dentist|meeting|event|trip|holiday|tomorrow|today)$/i;

  var POSSESSIVE_GIFT_PATTERN =
    /\b([A-Z][a-z'’-]*(?:-[A-Z][a-z'’-]*)?(?:\s+[A-Z][a-z'’-]*(?:-[A-Z][a-z'’-]*)?)?)['’]s\s+(?:birthday\s+)?(?:present|gift)\b/;

  function extractForPerson(text) {
    var source = String(text || '').replace(/\s+/g, ' ');
    var match;

    match = source.match(POSSESSIVE_GIFT_PATTERN);

    if (match && isLikelyPersonName(match[1])) {
      return match[1];
    }

    FOR_PERSON_PATTERN.lastIndex = 0;

    while ((match = FOR_PERSON_PATTERN.exec(source)) !== null) {
      var name = match[1].trim();
      var first = name.split(/\s+/)[0];

      if (FOR_PERSON_NON_NAMES.test(first) ||
          !isLikelyPersonName(name)) {
        continue;
      }

      var remainder = source.slice(FOR_PERSON_PATTERN.lastIndex);

      if (/^\s+(?:and|or)\s+(?!(?:the|a|an|my|your|our|their|his|her|this|that|these|those)\b)[a-z]/i.test(remainder)) {
        return null;
      }

      return name;
    }

    return null;
  }

  function extractPersonFact(text) {
    var source = String(text || '').replace(/\s+/g, ' ').trim();
    var name = PERSON_NAME_PATTERN;
    var match;

    // Possessive attribute:
    // Jasmine's favourite TV show is Friends.
    match = source.match(new RegExp(
      '^\\s*' + name +
      "(?:'s|’s)\\s+(.+?)\\s+(?:is|are|was|were)\\s+" +
      '(.+?)[.!?]*\\s*$',
      'i'
    ));

    if (match && isLikelyPersonName(match[1])) {
      return {
        person: match[1].trim(),
        attribute: match[2].trim(),
        value: match[3].trim(),
        kind: 'attribute'
      };
    }

    // Compact possessive note:
    // Jasmine's favourite TV show: Friends
    match = source.match(new RegExp(
      '^\\s*' + name +
      "(?:'s|’s)\\s+([a-z][a-z0-9'’ -]{1,59}?)\\s*:\\s*" +
      '(.+?)[.!?]*\\s*$',
      'i'
    ));

    if (match && isLikelyPersonName(match[1])) {
      return {
        person: match[1].trim(),
        attribute: match[2].trim(),
        value: match[3].trim(),
        kind: 'attribute'
      };
    }

    // Relationship:
    // Jasmine is my sister.
    match = source.match(new RegExp(
      '^\\s*' + name +
      '\\s+(?:is|was)\\s+(my|our)\\s+(.+?)[.!?]*\\s*$',
      'i'
    ));

    if (match && isLikelyPersonName(match[1])) {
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

    if (match && isLikelyPersonName(match[1])) {
      return {
        person: match[1].trim(),
        attribute: 'likes',
        value: match[2].trim(),
        kind: 'likes'
      };
    }

    // Natural preference:
    // Jasmine is a fan of Friends.
    // Jasmine is really into gardening.
    // Jasmine is keen on painting.
    // Jasmine is fond of baking.
    match = source.match(new RegExp(
      '^\\s*' + name +
      '\\s+is\\s+(?:(?:really|very|quite)\\s+)?' +
      '(?:a\\s+fan\\s+of|into|keen\\s+on|' +
      'passionate\\s+about|fond\\s+of)' +
      '\\s+(.+?)[.!?]*\\s*$',
      'i'
    ));

    if (match && isLikelyPersonName(match[1])) {
      return {
        person: match[1].trim(),
        attribute: 'likes',
        value: match[2].trim(),
        kind: 'likes'
      };
    }

    // Direct preference:
    // Jasmine likes gardening.
    match = source.match(new RegExp(
      '^\\s*' + name +
      '\\s+(likes|loves|enjoys|prefers)\\s+' +
      '(.+?)[.!?]*\\s*$',
      'i'
    ));

    if (match && isLikelyPersonName(match[1])) {
      return {
        person: match[1].trim(),
        attribute: 'likes',
        value: match[3].trim(),
        kind: 'likes'
      };
    }

    return null;
  }

  var CALLED_PERSON_PATTERN =
    /\bthe\s+([a-z][a-z-]{0,20})\s+(?:is|was)\s+called\s+([a-z][a-z'’-]*(?:-[a-z][a-z'’-]*)?(?:\s+[a-z][a-z'’-]*(?:-[a-z][a-z'’-]*)?){0,2})(?=[.,!?;]|$)/i;

  function extractCalledPerson(text) {
    var source = String(text || '').replace(/\s+/g, ' ').trim();
    var match = source.match(CALLED_PERSON_PATTERN);

    if (!match) return null;

    var role = match[1].trim();
    var name = match[2].trim();

    if (!role || !name ||
        PERSON_MONTHS.indexOf(name.toLowerCase()) !== -1) {
      return null;
    }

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

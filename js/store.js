var Mopapa = window.Mopapa = window.Mopapa || {};

Mopapa.store = (function () {
  var KEY = 'mopapa.v1';
  var SCHEMA_VERSION = 3;
  
  var MAX_PROTECTED_RECOVERY_COPIES = 10;
  var MAX_PROTECTED_RECOVERY_BYTES = 10 * 1024 * 1024;
  var lastKnownRaw = null;
  var saveError = null;
  var migrationPending = false;
  var migrationBlocked = false;
  var data = {
    schemaVersion: SCHEMA_VERSION,
    entries: [],
    learned: {},
    customRooms: [],
    ask: { aliases: [], boosts: Object.create(null), unanswered: [] },
    conversations: [],
    messages: [],
    memories: [],
    memorySources: [],
    memoryRelations: []
  };
  var writeMode = 'unprotected';

  function setWriteMode(mode) {
    writeMode = mode === 'owner' || mode === 'readonly'
      ? mode
      : 'unprotected';
  }

  function getWriteMode() {
    return writeMode;
  }

  function storagePersistenceStatus() {
    var storage = window.navigator && window.navigator.storage;

    if (!storage || typeof storage.persisted !== 'function') {
      return Promise.resolve({
        supported: false,
        persisted: false
      });
    }

    try {
      return Promise.resolve(storage.persisted()).then(
        function (persisted) {
          return {
            supported: true,
            persisted: persisted === true
          };
        },
        function () {
          return {
            supported: true,
            persisted: false,
            failed: true
          };
        }
      );
    } catch (e) {
      return Promise.resolve({
        supported: true,
        persisted: false,
        failed: true
      });
    }
  }

  function requestStoragePersistence() {
    var storage = window.navigator && window.navigator.storage;

    if (!storage || typeof storage.persist !== 'function') {
      return Promise.resolve({
        supported: false,
        granted: false
      });
    }

    try {
      return Promise.resolve(storage.persist()).then(
        function (granted) {
          return {
            supported: true,
            granted: granted === true
          };
        },
        function () {
          return {
            supported: true,
            granted: false,
            failed: true
          };
        }
      );
    } catch (e) {
      return Promise.resolve({
        supported: true,
        granted: false,
        failed: true
      });
    }
  }

  // What Ask has learned from the person. Kept apart from "learned",
  // which belongs to the room sorter and stays untouched.

function cleanAsk(a) {
  var out = {
    aliases: [],
    boosts: Object.create(null),
    unanswered: []
  };

  if (!a || typeof a !== 'object' || Array.isArray(a)) {
    return out;
  }

  if (Array.isArray(a.aliases)) {
    var seenAliases = Object.create(null);

    a.aliases.forEach(function (p) {
      if (
        !Array.isArray(p) ||
        p.length !== 2 ||
        typeof p[0] !== 'string' ||
        typeof p[1] !== 'string'
      ) {
        return;
      }

      var first = p[0].trim();
      var second = p[1].trim();

      if (
        !first ||
        !second ||
        first.length > 30 ||
        second.length > 30 ||
        /\s/.test(first) ||
        /\s/.test(second) ||
        first.toLowerCase() === second.toLowerCase()
      ) {
        return;
      }

      var pair = [
        first.toLowerCase(),
        second.toLowerCase()
      ].sort();

      var key = pair.join('\u0000');

      if (seenAliases[key] || out.aliases.length >= 50) {
        return;
      }

      seenAliases[key] = true;
      out.aliases.push([first, second]);
    });
  }

  if (a.boosts && typeof a.boosts === 'object' && !Array.isArray(a.boosts)) {
    Object.keys(a.boosts).forEach(function (sig) {
      if (
        Object.keys(out.boosts).length >= 200 ||
        !sig ||
        sig.length > 500
      ) {
        return;
      }

      var ids = a.boosts[sig];

      if (!ids || typeof ids !== 'object' || Array.isArray(ids)) {
        return;
      }

      var clean = Object.create(null);

      Object.keys(ids).forEach(function (id) {
        if (
          Object.keys(clean).length >= 10 ||
          !id ||
          id.length > 100
        ) {
          return;
        }

        var count = ids[id];

        if (
          typeof count !== 'number' ||
          !isFinite(count) ||
          count < 1
        ) {
          return;
        }

        count = Math.min(Math.floor(count), 1000);

        if (count < 1) return;

        clean[id] = count;
      });

      if (Object.keys(clean).length) {
        out.boosts[sig] = clean;
      }
    });
  }

  if (Array.isArray(a.unanswered)) {
    var seenQuestions = Object.create(null);

    a.unanswered.forEach(function (u) {
      if (
        !u ||
        typeof u.q !== 'string' ||
        out.unanswered.length >= 30
      ) {
        return;
      }

      var question = u.q.trim();

      if (!question) return;

      question = question.slice(0, 200);

      var key = question.toLowerCase();

      if (seenQuestions[key]) return;

      seenQuestions[key] = true;

      out.unanswered.push({
        q: question,
        at: typeof u.at === 'string' ? u.at.slice(0, 40) : ''
      });
    });
  }

  return out;
}

function stableJSON(value) {
  if (Array.isArray(value)) {
    return '[' + value.map(stableJSON).join(',') + ']';
  }

  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(function (key) {
      return JSON.stringify(key) + ':' + stableJSON(value[key]);
    }).join(',') + '}';
  }

  return JSON.stringify(value);
}

function normaliseLegacyAmounts(list) {
  if (!Array.isArray(list)) return list;

  return list.map(function (entry) {
    if (
      !entry ||
      typeof entry !== 'object' ||
      Array.isArray(entry) ||
      typeof entry.amount !== 'string' ||
      !/^\s*£/.test(entry.amount)
    ) {
      return entry;
    }

    var copy = Object.assign({}, entry);
    var match = String(entry.text || '').match(
      /£\s?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)(?![\d,.])/
    );

    copy.amount = match
      ? parseFloat(match[1].replace(/,/g, ''))
      : null;

    return copy;
  });
}

function cleanLegacyLearned(value) {
  var out = Object.create(null);

  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) {
    return out;
  }

  Object.keys(value).slice(0, 500).forEach(function (term) {
    if (
      !term ||
      term.length > 100 ||
      !term.trim()
    ) {
      return;
    }

    var scores = value[term];

    if (
      typeof scores === 'number' &&
      isFinite(scores) &&
      scores >= 1 &&
      scores <= 1000
    ) {
      out[term] = Math.floor(scores);
      return;
    }

    if (
      !scores ||
      typeof scores !== 'object' ||
      Array.isArray(scores)
    ) {
      return;
    }

    var cleanScores = Object.create(null);

    Object.keys(scores).slice(0, 20).forEach(function (room) {
      var score = scores[room];

      if (
        !room ||
        room.length > 50 ||
        typeof score !== 'number' ||
        !isFinite(score) ||
        score < 1 ||
        score > 1000
      ) {
        return;
      }

      cleanScores[room] = Math.floor(score);
    });

    if (Object.keys(cleanScores).length) {
      out[term] = cleanScores;
    }
  });

  return out;
}

function cleanEntries(list) {
  var seenIds = Object.create(null);

  return list.filter(function (e) {
    if (
      !e ||
      typeof e !== 'object' ||
      Array.isArray(e) ||
      typeof e.id !== 'string' ||
      !e.id.trim() ||
      e.id !== e.id.trim() ||
      e.id.length > 100 ||
      typeof e.text !== 'string' ||
      !e.text.trim() ||
      e.text.length > 1000 ||
      typeof e.room !== 'string' ||
      !e.room.trim() ||
      e.room !== e.room.trim() ||
      e.room.length > 50 ||
      seenIds[e.id]
    ) {
      return false;
    }

    if (!validImportedEntries([e])) return false;

    seenIds[e.id] = true;
    return true;
  });
}

function validDateValue(value) {
  if (
    typeof value !== 'string' ||
    !Number.isFinite(Date.parse(value))
  ) {
    return false;
  }

  var parts = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[^0-9])/);

  if (!parts) return true;

  var year = Number(parts[1]);
  var month = Number(parts[2]);
  var day = Number(parts[3]);
  var date = new Date(0);

  date.setUTCFullYear(year, month - 1, day);

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function validImportedEntries(list) {
  if (!Array.isArray(list)) return false;

  var ids = Object.create(null);

  return list.every(function (entry) {
    if (
      !entry ||
      typeof entry !== 'object' ||
      Array.isArray(entry) ||
      typeof entry.id !== 'string' ||
      !entry.id.trim() ||
      entry.id !== entry.id.trim() ||
      entry.id.length > 100 ||
      typeof entry.text !== 'string' ||
      !entry.text.trim() ||
      entry.text.length > 1000 ||
      typeof entry.room !== 'string' ||
      !entry.room.trim() ||
      entry.room !== entry.room.trim() ||
      entry.room.length > 50
    ) {
      return false;
    }

    if (ids[entry.id]) return false;
    ids[entry.id] = true;

    if (
      Object.prototype.hasOwnProperty.call(entry, 'when') &&
      entry.when !== null &&
      entry.when !== '' &&
      !validDateValue(entry.when)
    ) {
      return false;
    }

    if (
      Object.prototype.hasOwnProperty.call(entry, 'hasTime') &&
      typeof entry.hasTime !== 'boolean'
    ) {
      return false;
    }

    if (
      entry.hasTime === true &&
      (
        !entry.when ||
        !/(?:T|\s)\d{2}:\d{2}/.test(entry.when)
      )
    ) {
      return false;
    }

    if (
      Object.prototype.hasOwnProperty.call(entry, 'done') &&
      typeof entry.done !== 'boolean'
    ) {
      return false;
    }

    if (
      Object.prototype.hasOwnProperty.call(entry, 'pinned') &&
      typeof entry.pinned !== 'boolean'
    ) {
      return false;
    }

    if (
      Object.prototype.hasOwnProperty.call(entry, 'created') &&
      !validDateValue(entry.created)
    ) {
      return false;
    }

    if (
      Object.prototype.hasOwnProperty.call(entry, 'tags') &&
      (
        !Array.isArray(entry.tags) ||
        entry.tags.length > 8 ||
        !entry.tags.every(function (tag) {
          return (
            typeof tag === 'string' &&
            tag.trim().length > 0 &&
            tag.length <= 24
          );
        })
      )
    ) {
      return false;
    }

    if (
      Object.prototype.hasOwnProperty.call(entry, 'amounts') &&
      entry.amounts !== null &&
      (
        !Array.isArray(entry.amounts) ||
        !entry.amounts.every(function (amount) {
          return typeof amount === 'number' && Number.isFinite(amount);
        })
      )
    ) {
      return false;
    }

    if (
      Object.prototype.hasOwnProperty.call(entry, 'amount') &&
      entry.amount !== null &&
      (
        typeof entry.amount !== 'number' ||
        !Number.isFinite(entry.amount)
      )
    ) {
      return false;
    }

    if (
      Object.prototype.hasOwnProperty.call(entry, 'fact') &&
      entry.fact !== null
    ) {
      var fact = entry.fact;

      if (
        !fact ||
        typeof fact !== 'object' ||
        Array.isArray(fact) ||
        fact.attr !== 'location' ||
        !Array.isArray(fact.items) ||
        fact.items.length === 0 ||
        !fact.items.every(function (item) {
          return typeof item === 'string' && !!item.trim();
        }) ||
        typeof fact.prep !== 'string' ||
        [
          'in',
          'inside',
          'on',
          'under',
          'behind',
          'beside',
          'next to',
          'within',
          'at'
        ].indexOf(fact.prep) === -1 ||
        typeof fact.where !== 'string' ||
        !fact.where.trim() ||
        typeof fact.value !== 'string' ||
        !fact.value.trim() ||
        fact.value.toLowerCase() !==
          (fact.prep + ' ' + fact.where).toLowerCase() ||
        typeof fact.plural !== 'boolean'
      ) {
        return false;
      }
    }

    return true;
  });
}

function cleanImportedCustomRooms(list) {
  if (!Array.isArray(list) || list.length > 10) {
    return null;
  }

  var icons = [
    'book',
    'sprout',
    'palette',
    'paw',
    'music',
    'plane',
    'home',
    'briefcase',
    'telescope',
    'star'
  ];

  var legacyIcons = Object.create(null);

  legacyIcons['\ud83d\udcda'] = 'book';
  legacyIcons['\ud83c\udf31'] = 'sprout';
  legacyIcons['\ud83c\udfa8'] = 'palette';
  legacyIcons['\ud83d\udc3e'] = 'paw';
  legacyIcons['\ud83c\udfb5'] = 'music';
  legacyIcons['\u2708\ufe0f'] = 'plane';
  legacyIcons['\ud83c\udfe0'] = 'home';
  legacyIcons['\ud83d\udcbc'] = 'briefcase';
  legacyIcons['\ud83d\udd2d'] = 'telescope';
  legacyIcons['\u2b50'] = 'star';

  var builtInNames = [
    'to-dos',
    'appointments',
    'wish list',
    'feelings',
    'ideas',
    'notes'
  ];

  var ids = Object.create(null);
  var names = Object.create(null);
  var cleaned = [];

  for (var i = 0; i < list.length; i++) {
    var room = list[i];

    if (
      !room ||
      typeof room !== 'object' ||
      Array.isArray(room) ||
      typeof room.id !== 'string' ||
      !/^custom_[a-z0-9]+$/.test(room.id) ||
      typeof room.name !== 'string' ||
      typeof room.icon !== 'string'
    ) {
      return null;
    }

    var name = room.name.replace(/\s+/g, ' ').trim();
    var nameKey = name.toLowerCase();
    var icon = legacyIcons[room.icon] || room.icon;

    if (
      name.length < 2 ||
      name.length > 20 ||
      icons.indexOf(icon) === -1 ||
      ids[room.id] ||
      names[nameKey] ||
      builtInNames.indexOf(nameKey) !== -1
    ) {
      return null;
    }

    ids[room.id] = true;
    names[nameKey] = true;

    cleaned.push({
      id: room.id,
      name: name,
      icon: icon
    });
  }

  return cleaned;
}

function cleanSavedCustomRooms(list) {
  var result = {
    rooms: [],
    rejected: false
  };

  if (!Array.isArray(list)) {
    result.rejected = true;
    return result;
  }

  var ids = Object.create(null);
  var names = Object.create(null);

  list.forEach(function (room) {
    var cleaned = cleanImportedCustomRooms([room]);

    if (!cleaned) {
      result.rejected = true;
      return;
    }

    var candidate = cleaned[0];
    var nameKey = candidate.name.toLowerCase();

    if (
      ids[candidate.id] ||
      names[nameKey] ||
      result.rooms.length >= 10
    ) {
      result.rejected = true;
      return;
    }

    ids[candidate.id] = true;
    names[nameKey] = true;

    result.rooms.push(candidate);
  });

  return result;
}

function hasStoredCopy(prefix, rawData) {
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var key = localStorage.key(i);

      if (
        key &&
        key.indexOf(prefix) === 0 &&
        localStorage.getItem(key) === rawData
      ) {
        return true;
      }
    }
  } catch (e) {
    return null;
  }


  return false;
}

function protectedRecoveryUsage() {
  var recoveryPrefix = KEY + '.recovery.';
  var corruptPrefix = KEY + '.corrupt.';

  var usage = {
    count: 0,
    estimatedBytes: 0
  };

  try {
    for (var i = 0; i < localStorage.length; i++) {
      var key = localStorage.key(i);

      if (!key) continue;

      var isCorrupt = key.indexOf(corruptPrefix) === 0;
      var isRecovery = key.indexOf(recoveryPrefix) === 0;

      if (!isCorrupt && !isRecovery) continue;

      var protectedCopy = isCorrupt;

      if (isRecovery) {
        var suffix = key.slice(recoveryPrefix.length);
        var match = suffix.match(/^(\d+)(?:\.(\d+))?$/);
        var timestamp = match ? Number(match[1]) : null;

        protectedCopy =
          timestamp === null || !isFinite(timestamp);
      }

      if (!protectedCopy) continue;

      var raw = localStorage.getItem(key);

      if (raw === null) return null;

      usage.count++;
      usage.estimatedBytes += raw.length * 2;
    }
  } catch (e) {
    return null;
  }

  return usage;
}

function preserveCorruptCopy(rawData) {
  var prefix = KEY + '.corrupt.';

  var existing = hasStoredCopy(prefix, rawData);

  if (existing === true) {
    return true;
  }

  if (existing === null) {
    return false;
  }

  var usage = protectedRecoveryUsage();

  if (usage === null) {
    return false;
  }

  var newEstimatedBytes = rawData.length * 2;

  if (
    usage.count >= MAX_PROTECTED_RECOVERY_COPIES ||
    usage.estimatedBytes + newEstimatedBytes >
      MAX_PROTECTED_RECOVERY_BYTES
  ) {
    data.corruptCopyLimitReached = true;
    return false;
  }

  var base = prefix + Date.now();
  var key = base;
  var suffix = 1;

  try {
    while (localStorage.getItem(key) !== null) {
      key = base + '.' + suffix;
      suffix++;
    }

    localStorage.setItem(key, rawData);

    if (localStorage.getItem(key) !== rawData) {
      return false;
    }

    var verifiedUsage = protectedRecoveryUsage();

    if (verifiedUsage === null) {
      return false;
    }

    if (
      verifiedUsage.count > MAX_PROTECTED_RECOVERY_COPIES ||
      verifiedUsage.estimatedBytes >
        MAX_PROTECTED_RECOVERY_BYTES
    ) {
      data.corruptCopyLimitReached = true;
      return false;
    }

    return true;
  } catch (e) {
    return false;
  }
}

function recoveryCopyKey(rawData) {
  var prefix = KEY + '.recovery.';

  try {
    for (var i = 0; i < localStorage.length; i++) {
      var key = localStorage.key(i);

      if (
        key &&
        key.indexOf(prefix) === 0 &&
        localStorage.getItem(key) === rawData
      ) {
        return key;
      }
    }
  } catch (e) {
    return undefined;
  }

  return null;
}

function pruneRecoveryCopies(protectedKey) {
  var prefix = KEY + '.recovery.';
  var copies = [];

  try {
    for (var i = 0; i < localStorage.length; i++) {
      var key = localStorage.key(i);

      if (!key || key.indexOf(prefix) !== 0) continue;

      var suffix = key.slice(prefix.length);
      var match = suffix.match(/^(\d+)(?:\.(\d+))?$/);

      if (!match) continue;

      copies.push({
        key: key,
        timestamp: Number(match[1]),
        sequence: match[2] ? Number(match[2]) : 0
      });
    }
  } catch (e) {
    return false;
  }

  copies.sort(function (a, b) {
    if (a.timestamp !== b.timestamp) {
      return b.timestamp - a.timestamp;
    }

    if (a.sequence !== b.sequence) {
      return b.sequence - a.sequence;
    }

    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  });

  var keep = Object.create(null);

  copies.slice(0, 20).forEach(function (copy) {
    keep[copy.key] = true;
  });

  keep[protectedKey] = true;

  for (var j = 0; j < copies.length; j++) {
    var candidate = copies[j];

    if (keep[candidate.key]) continue;

    try {
      localStorage.removeItem(candidate.key);

      if (localStorage.getItem(candidate.key) !== null) {
        return false;
      }
    } catch (e) {
      return false;
    }
  }

  return true;
}

function preserveRecoveryCopy(rawData) {
  var existingKey = recoveryCopyKey(rawData);
  var inventoryAvailable = existingKey !== undefined;
  var recoveryKey = existingKey;

  if (existingKey === undefined || existingKey === null) {
    var prefix = KEY + '.recovery.';
    var base = prefix + Date.now();
    recoveryKey = base;
    var suffix = 1;

    try {
      while (localStorage.getItem(recoveryKey) !== null) {
        recoveryKey = base + '.' + suffix;
        suffix++;
      }

      localStorage.setItem(recoveryKey, rawData);

      if (localStorage.getItem(recoveryKey) !== rawData) {
        return false;
      }
    } catch (e) {
      return false;
    }
  } else {
    try {
      if (localStorage.getItem(recoveryKey) !== rawData) {
        return false;
      }
    } catch (e) {
      return false;
    }
  }

  if (inventoryAvailable) {
    pruneRecoveryCopies(recoveryKey);
  }

  return true;
}

function validMemoryCollections(value, requireAll) {
  var names = [
    'conversations',
    'messages',
    'memories',
    'memorySources',
    'memoryRelations'
  ];

  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }

  for (var i = 0; i < names.length; i++) {
    var name = names[i];
    var present = Object.prototype.hasOwnProperty.call(value, name);

    if (!present) {
      if (requireAll) return false;
      continue;
    }

    if (!Array.isArray(value[name]) || value[name].length !== 0) {
      return false;
    }
  }

  return true;
}


function validArchiveTimestamp(value, requireUtc) {
  if (typeof value !== 'string' || !value) return false;

  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
    isNaN(Date.parse(value))
  ) {
    return false;
  }

  return !requireUtc || /Z$/.test(value);
}

function validDatasetId(value) {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
  );
}

function createDatasetId() {
  var cryptoApi = window.crypto;

  if (
    !cryptoApi ||
    typeof cryptoApi.getRandomValues !== 'function' ||
    typeof Uint8Array !== 'function'
  ) {
    return null;
  }

  try {
    var bytes = new Uint8Array(16);
    cryptoApi.getRandomValues(bytes);

    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;

    var hex = [];

    for (var i = 0; i < bytes.length; i++) {
      hex.push(('0' + bytes[i].toString(16)).slice(-2));
    }

    var value = hex.join('');

    return (
      value.slice(0, 8) + '-' +
      value.slice(8, 12) + '-' +
      value.slice(12, 16) + '-' +
      value.slice(16, 20) + '-' +
      value.slice(20)
    );
  } catch (e) {
    return null;
  }
}

function validArchiveNullableString(value) {
  return value === null || typeof value === 'string';
}

function validArchiveOrigin(value, conversationOrigin) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    (
      value.type !== 'mopapa_native' &&
      value.type !== 'user_supplied'
    )
  ) {
    return false;
  }

  if (conversationOrigin) {
    return (
      (
        !Object.prototype.hasOwnProperty.call(value, 'sourceId') ||
        validArchiveNullableString(value.sourceId)
      ) &&
      (
        !Object.prototype.hasOwnProperty.call(value, 'label') ||
        (
          validArchiveNullableString(value.label) &&
          (value.label === null || value.label.length <= 100)
        )
      )
    );
  }

  return (
    Object.prototype.hasOwnProperty.call(value, 'sourceConversationId') &&
    validArchiveNullableString(value.sourceConversationId) &&
    Object.prototype.hasOwnProperty.call(value, 'sourceMessageId') &&
    validArchiveNullableString(value.sourceMessageId)
  );
}

function validSchemaV3ArchiveCollections(value) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value.schemaVersion !== 3 ||
    !Array.isArray(value.conversations) ||
    !Array.isArray(value.messages) ||
    !Array.isArray(value.memories) ||
    !Array.isArray(value.memorySources) ||
    !Array.isArray(value.memoryRelations) ||
    value.memories.length !== 0 ||
    value.memorySources.length !== 0 ||
    value.memoryRelations.length !== 0
  ) {
    return false;
  }

  var conversations = Object.create(null);
  var messages = Object.create(null);
  var participantIndexes = Object.create(null);

  for (var i = 0; i < value.conversations.length; i++) {
    var conversation = value.conversations[i];

    if (
      !conversation ||
      typeof conversation !== 'object' ||
      Array.isArray(conversation) ||
      typeof conversation.id !== 'string' ||
      !conversation.id.trim() ||
      conversations[conversation.id] ||
      (
        conversation.title !== null &&
        conversation.title !== undefined &&
        (
          typeof conversation.title !== 'string' ||
          conversation.title.length > 200
        )
      ) ||
      (
        conversation.status !== 'active' &&
        conversation.status !== 'archived'
      ) ||
      !Array.isArray(conversation.participants) ||
      !validArchiveOrigin(conversation.origin, true) ||
      !Object.prototype.hasOwnProperty.call(conversation, 'createdAt') ||
      !validArchiveNullableString(conversation.createdAt) ||
      !Object.prototype.hasOwnProperty.call(conversation, 'updatedAt') ||
      !validArchiveNullableString(conversation.updatedAt) ||
      !validArchiveTimestamp(conversation.receivedAt, true) ||
      !conversation.governance ||
      typeof conversation.governance !== 'object' ||
      Array.isArray(conversation.governance)
    ) {
      return false;
    }

    conversations[conversation.id] = conversation;

    var participants = Object.create(null);

    for (var j = 0; j < conversation.participants.length; j++) {
      var participant = conversation.participants[j];

      if (
        !participant ||
        typeof participant !== 'object' ||
        Array.isArray(participant) ||
        typeof participant.id !== 'string' ||
        !participant.id.trim() ||
        participants[participant.id] ||
        (
          participant.sourceParticipantId !== undefined &&
          !validArchiveNullableString(participant.sourceParticipantId)
        ) ||
        (
          participant.kind !== 'user' &&
          participant.kind !== 'assistant' &&
          participant.kind !== 'third_party' &&
          participant.kind !== 'system' &&
          participant.kind !== 'unknown'
        ) ||
        (
          participant.displayName !== undefined &&
          participant.displayName !== null &&
          (
            typeof participant.displayName !== 'string' ||
            participant.displayName.length > 200
          )
        ) ||
        (
          participant.identityStatus !== 'unresolved' &&
          participant.identityStatus !== 'ambiguous' &&
          participant.identityStatus !== 'unknown'
        ) ||
        participant.identityKey !== null ||
        !Array.isArray(participant.identityHistory) ||
        participant.identityHistory.length !== 0
      ) {
        return false;
      }

      participants[participant.id] = participant;
    }

    participantIndexes[conversation.id] = participants;
  }

  var sequences = Object.create(null);

  for (var k = 0; k < value.messages.length; k++) {
    var message = value.messages[k];

    if (
      !message ||
      typeof message !== 'object' ||
      Array.isArray(message) ||
      typeof message.id !== 'string' ||
      !message.id.trim() ||
      messages[message.id] ||
      typeof message.conversationId !== 'string' ||
      !conversations[message.conversationId] ||
      typeof message.sequence !== 'number' ||
      !isFinite(message.sequence) ||
      message.sequence < 0 ||
      Math.floor(message.sequence) !== message.sequence ||
      (
        message.role !== null &&
        typeof message.role !== 'string'
      ) ||
      typeof message.text !== 'string' ||
      !message.text.trim() ||
      (
        message.originalTimestamp !== null &&
        typeof message.originalTimestamp !== 'string' &&
        typeof message.originalTimestamp !== 'number'
      ) ||
      (
        message.timestamp !== null &&
        !validArchiveTimestamp(message.timestamp, false)
      ) ||
      (
        message.timestampPrecision !== 'year' &&
        message.timestampPrecision !== 'month' &&
        message.timestampPrecision !== 'day' &&
        message.timestampPrecision !== 'minute' &&
        message.timestampPrecision !== 'second' &&
        message.timestampPrecision !== 'millisecond' &&
        message.timestampPrecision !== 'unknown'
      ) ||
      !validArchiveNullableString(message.sourceTimezone) ||
      (
        message.timestampStatus !== 'normalised' &&
        message.timestampStatus !== 'unknown' &&
        message.timestampStatus !== 'invalid' &&
        message.timestampStatus !== 'ambiguous'
      ) ||
      (
        message.timestampStatus === 'normalised' &&
  message.timestamp === null
      ) ||
      !validArchiveTimestamp(message.receivedAt, true) ||
      !validArchiveOrigin(message.origin, false) ||
      !Array.isArray(message.quotedSpeakers) ||
      !message.governance ||
      typeof message.governance !== 'object' ||
      Array.isArray(message.governance)
    ) {
      return false;
    }

    var parentConversation = conversations[message.conversationId];
    var participantIndex = participantIndexes[message.conversationId];
    var author = message.author;

    if (
      !author ||
      typeof author !== 'object' ||
      Array.isArray(author)
    ) {
      return false;
    }

    if (author.kind === 'participant') {
      var authorParticipant = participantIndex[author.participantId];

      if (
        !authorParticipant ||
        authorParticipant.kind === 'system' ||
        authorParticipant.kind === 'unknown' ||
        author.attribution !== authorParticipant.kind
      ) {
        return false;
      }
    } else if (
      author.kind === 'system'
    ) {
      if (
        author.participantId !== null ||
        author.attribution !== 'assistant'
      ) {
        return false;
      }
    } else if (
      author.kind === 'unknown'
    ) {
      if (
        author.participantId !== null ||
        author.attribution !== 'unknown'
      ) {
        return false;
      }
    } else {
      return false;
    }

    if (
      parentConversation.origin.sourceId !== undefined &&
      parentConversation.origin.sourceId !== null &&
      message.origin.sourceConversationId !== null &&
      message.origin.sourceConversationId !==
        parentConversation.origin.sourceId
    ) {
      return false;
    }

    var sequenceKey = message.conversationId + ':' + message.sequence;

    if (sequences[sequenceKey]) return false;
    sequences[sequenceKey] = true;
    messages[message.id] = message;

    var quoteIndex = Object.create(null);

    for (var q = 0; q < message.quotedSpeakers.length; q++) {
      var quote = message.quotedSpeakers[q];

      if (
        !quote ||
        typeof quote !== 'object' ||
        Array.isArray(quote) ||
        typeof quote.id !== 'string' ||
        !quote.id.trim() ||
        quoteIndex[quote.id] ||
        (
          quote.participantId !== null &&
          (
            typeof quote.participantId !== 'string' ||
            !participantIndex[quote.participantId]
          )
        ) ||
        (
          quote.speakerLabel !== null &&
          (
            typeof quote.speakerLabel !== 'string' ||
            quote.speakerLabel.length > 200
          )
        ) ||
        (
          quote.attribution !== 'user' &&
          quote.attribution !== 'assistant' &&
          quote.attribution !== 'third_party' &&
          quote.attribution !== 'unknown'
        ) ||
        (
          quote.status !== 'resolved' &&
          quote.status !== 'unresolved' &&
          quote.status !== 'ambiguous' &&
          quote.status !== 'unknown'
        ) ||
        (
          quote.quotationType !== 'direct_quote' &&
          quote.quotationType !== 'reported_speech' &&
          quote.quotationType !== 'paraphrase' &&
          quote.quotationType !== 'uncertain'
        ) ||
        (
          quote.parentQuoteId !== null &&
          typeof quote.parentQuoteId !== 'string'
        )
      ) {
        return false;
      }

      if (
        (quote.textStart === null) !==
        (quote.textEnd === null)
      ) {
        return false;
      }

      if (
        quote.textStart !== null &&
        (
          typeof quote.textStart !== 'number' ||
          typeof quote.textEnd !== 'number' ||
          Math.floor(quote.textStart) !== quote.textStart ||
          Math.floor(quote.textEnd) !== quote.textEnd ||
          quote.textStart < 0 ||
          quote.textEnd <= quote.textStart ||
          quote.textEnd > message.text.length
        )
      ) {
        return false;
      }

      if (quote.participantId !== null) {
        var quoteParticipant = participantIndex[quote.participantId];

        if (
          quoteParticipant.kind !== quote.attribution
        ) {
          return false;
        }
      }

      quoteIndex[quote.id] = quote;
    }

    for (var q2 = 0; q2 < message.quotedSpeakers.length; q2++) {
      var childQuote = message.quotedSpeakers[q2];

      if (childQuote.parentQuoteId !== null) {
        var parentQuote = quoteIndex[childQuote.parentQuoteId];

        if (
          !parentQuote ||
          parentQuote.id === childQuote.id ||
          (
            childQuote.textStart !== null &&
            parentQuote.textStart !== null &&
            (
              childQuote.textStart < parentQuote.textStart ||
              childQuote.textEnd > parentQuote.textEnd
            )
          )
        ) {
          return false;
        }

        var visited = Object.create(null);
        var currentQuote = childQuote;

        while (currentQuote.parentQuoteId !== null) {
          if (visited[currentQuote.id]) return false;
          visited[currentQuote.id] = true;
          currentQuote = quoteIndex[currentQuote.parentQuoteId];

          if (!currentQuote) return false;
        }
      }
    }
  }
  return true;
}

function copyUnknownSchemaV3Fields(source, target) {
  var known = Object.create(null);

  [
    'schemaVersion',
    'datasetId',
    'entries',
    'learned',
    'customRooms',
    'ask',
    'conversations',
    'messages',
    'memories',
    'memorySources',
    'memoryRelations',
    'storageUnavailable',
    'corrupt',
    'corruptCopySaved',
    'recoveryCopySaved',
    'recoveryBlocked',
    'rejectedEntries',
    'rejectedCustomRooms',
    'rejectedAsk',
    'rejectedLearned'
  ].forEach(function (name) {
    known[name] = true;
  });

  Object.keys(source).forEach(function (key) {
    if (
      Object.prototype.hasOwnProperty.call(known, key) ||
      Object.prototype.hasOwnProperty.call(target, key)
    ) {
      return;
    }

    var copiedValue;

    try {
      copiedValue = JSON.parse(
        JSON.stringify(source[key])
      );
    } catch (e) {
      return;
    }

    Object.defineProperty(target, key, {
      value: copiedValue,
      enumerable: true,
      writable: true,
      configurable: true
    });
  });
}

function validSchemaV3Envelope(value) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value.schemaVersion !== 3 ||
    (
      Object.prototype.hasOwnProperty.call(value, 'datasetId') &&
      !validDatasetId(value.datasetId)
    ) ||    
    !Array.isArray(value.entries) ||
    !validImportedEntries(value.entries) ||
    !value.learned ||
    typeof value.learned !== 'object' ||
    Array.isArray(value.learned) ||
    stableJSON(cleanLegacyLearned(value.learned)) !==
      stableJSON(value.learned) ||
    !Array.isArray(value.customRooms)
  ) {
    return false;
  }

  var cleanedRooms = cleanImportedCustomRooms(value.customRooms);

  if (
    !cleanedRooms ||
    stableJSON(cleanedRooms) !== stableJSON(value.customRooms) ||
    !value.ask ||
    typeof value.ask !== 'object' ||
    Array.isArray(value.ask) ||
    stableJSON(cleanAsk(value.ask)) !== stableJSON(value.ask)
  ) {
    return false;
  }

  return validSchemaV3ArchiveCollections(value);
}

function validSchemaV3EmptyArchiveEnvelope(value) {
  if (!validSchemaV3Envelope(value)) {
    return false;
  }

  return (
    value.conversations.length === 0 &&
    value.messages.length === 0 &&
    value.memories.length === 0 &&
    value.memorySources.length === 0 &&
    value.memoryRelations.length === 0
  );
}

function schemaV3MigrationCandidate(currentRaw) {
  var candidate;

  if (currentRaw === null) {
    candidate = {
      schemaVersion: 3,
      datasetId: createDatasetId(),      
      entries: [],
      learned: {},
      customRooms: [],
      ask: {
        aliases: [],
        boosts: {},
        unanswered: []
      },
      conversations: [],
      messages: [],
      memories: [],
      memorySources: [],
      memoryRelations: []
    };
  } else {
    try {
      candidate = JSON.parse(currentRaw);
    } catch (e) {
      return null;
    }

    if (
      !candidate ||
      typeof candidate !== 'object' ||
      Array.isArray(candidate)
    ) {
      return null;
    }

    candidate = JSON.parse(JSON.stringify(candidate));
    candidate.schemaVersion = 3;

    if (!Object.prototype.hasOwnProperty.call(candidate, 'datasetId')) {
      candidate.datasetId = createDatasetId();
    }

    if (!Object.prototype.hasOwnProperty.call(candidate, 'learned')) {
      candidate.learned = {};
    }

    if (!Object.prototype.hasOwnProperty.call(candidate, 'customRooms')) {
      candidate.customRooms = [];
    }

    if (!Object.prototype.hasOwnProperty.call(candidate, 'ask')) {
      candidate.ask = {
        aliases: [],
        boosts: {},
        unanswered: []
      };
    }
  }

  if (!validSchemaV3EmptyArchiveEnvelope(candidate)) {
    return null;
  }

  return candidate;
}

function schemaV3MigrationPreflight() {
  function blocked(reason) {
    return {
      ok: false,
      reason: reason
    };
  }

  if (writeMode === 'readonly') {
    return blocked('readonly');
  }

  if (migrationPending || migrationBlocked) {
    return blocked('migration-state');
  }

  if (
    data.storageUnavailable ||
    data.corrupt ||
    data.recoveryBlocked ||
    data.recoveryCopySaved ||
    data.corruptCopySaved ||
    data.rejectedEntries ||
    data.rejectedCustomRooms ||
    data.rejectedAsk ||
    data.rejectedLearned
  ) {
    return blocked('unsafe-state');
  }

  var currentRaw;

  try {
    currentRaw = localStorage.getItem(KEY);
  } catch (e) {
    return blocked('storage');
  }

  if (currentRaw !== lastKnownRaw) {
    return blocked('conflict');
  }

  if (currentRaw !== null) {
    var parsed;

    try {
      parsed = JSON.parse(currentRaw);
    } catch (e) {
      return blocked('invalid-json');
    }

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed) ||
      parsed.schemaVersion !== 2
    ) {
      return blocked('source-version');
    }

    if (!validMemoryCollections(parsed, true)) {
      return blocked('source-collections');
    }

    if (
      !Array.isArray(parsed.entries) ||
      cleanEntries(
        normaliseLegacyAmounts(parsed.entries)
      ).length !== parsed.entries.length
    ) {
      return blocked('source-entries');
    }

    if (
      Object.prototype.hasOwnProperty.call(parsed, 'learned') &&
      stableJSON(cleanLegacyLearned(parsed.learned)) !==
        stableJSON(parsed.learned)
    ) {
      return blocked('source-learned');
    }

    if (
      Object.prototype.hasOwnProperty.call(parsed, 'customRooms')
    ) {
      var sourceRooms = cleanImportedCustomRooms(
        parsed.customRooms
      );

      if (
        !sourceRooms ||
        stableJSON(sourceRooms) !== stableJSON(parsed.customRooms)
      ) {
        return blocked('source-custom-rooms');
      }
    }

    if (
      Object.prototype.hasOwnProperty.call(parsed, 'ask') &&
      stableJSON(cleanAsk(parsed.ask)) !==
        stableJSON(parsed.ask)
    ) {
      return blocked('source-ask');
    }

    if (data.schemaVersion !== 2) {
      return blocked('loaded-version');
    }
  }

  var candidate = schemaV3MigrationCandidate(currentRaw);

  if (!candidate) {
    return blocked('candidate-invalid');
  }

  return {
    ok: true,
    sourceVersion: 2,
    targetVersion: 3,
    emptyStore: currentRaw === null
  };
}

function migrateSchemaV3() {
  var preflight = schemaV3MigrationPreflight();

  if (!preflight.ok) {
    return preflight;
  }

  var currentRaw;
  var candidate;
  var nextRaw;

  try {
    currentRaw = localStorage.getItem(KEY);
  } catch (e) {
    return {
      ok: false,
      reason: 'storage'
    };
  }

  if (currentRaw !== lastKnownRaw) {
    return {
      ok: false,
      reason: 'conflict'
    };
  }

  candidate = schemaV3MigrationCandidate(currentRaw);

  if (!candidate) {
    return {
      ok: false,
      reason: 'candidate-invalid'
    };
  }

  try {
    nextRaw = JSON.stringify(candidate);
  } catch (e) {
    return {
      ok: false,
      reason: 'serialisation'
    };
  }

  if (currentRaw !== null) {
    if (!preserveRecoveryCopy(currentRaw)) {
      return {
        ok: false,
        reason: 'recovery-copy'
      };
    }

    try {
      if (localStorage.getItem(KEY) !== currentRaw) {
        return {
          ok: false,
          reason: 'conflict'
        };
      }
    } catch (e) {
      return {
        ok: false,
        reason: 'storage'
      };
    }
  }

  try {
    localStorage.setItem(KEY, nextRaw);

    if (localStorage.getItem(KEY) !== nextRaw) {
      throw new Error('schema-v3 read-back mismatch');
    }

    var verified = JSON.parse(nextRaw);

    if (
      !validSchemaV3EmptyArchiveEnvelope(verified) ||
      stableJSON(verified) !== stableJSON(candidate)
    ) {
      throw new Error('schema-v3 verification failed');
    }

    data = candidate;
    lastKnownRaw = nextRaw;

    return {
      ok: true,
      sourceVersion: 2,
      targetVersion: 3,
      recoveryCopyPreserved: currentRaw !== null
    };
  } catch (e) {
    var observedRaw = null;
    var observedSuccessfully = false;

    try {
      observedRaw = localStorage.getItem(KEY);
      observedSuccessfully = true;
    } catch (readError) {}

    /*
     * Roll back only when the primary value is still the exact
     * candidate written by this migration. Never overwrite a
     * value that may have been written by another tab.
     */
    if (observedSuccessfully && observedRaw === nextRaw) {
      try {
        if (currentRaw === null) {
          localStorage.removeItem(KEY);
        } else {
          localStorage.setItem(KEY, currentRaw);
        }

        if (localStorage.getItem(KEY) !== currentRaw) {
          return {
            ok: false,
            reason: 'rollback-failed'
          };
        }
      } catch (rollbackError) {
        return {
          ok: false,
          reason: 'rollback-failed'
        };
      }
    }

    return {
      ok: false,
      reason: 'write-or-verification'
    };
  }
}

function load() {
  lastKnownRaw = null;
  saveError = null;
  migrationPending = false;
  migrationBlocked = false;

  data = {
    schemaVersion: SCHEMA_VERSION,
    entries: [],
    learned: {},
    customRooms: [],
    ask: { aliases: [], boosts: Object.create(null), unanswered: [] },
    conversations: [],
    messages: [],
    memories: [],
    memorySources: [],
    memoryRelations: []
  };

  var raw = null;
  var storedVersion = 0;

  try {
    raw = localStorage.getItem(KEY);
  } catch (e) {
    data.storageUnavailable = true;
    saveError = 'storage';
    return data;
  }

  lastKnownRaw = raw;

  try {
    if (raw !== null) {
      var p = JSON.parse(raw);

      storedVersion = p &&
        Object.prototype.hasOwnProperty.call(p, 'schemaVersion')
          ? p.schemaVersion
          : 0;

      if (
        typeof storedVersion !== 'number' ||
        !isFinite(storedVersion) ||
        Math.floor(storedVersion) !== storedVersion ||
        storedVersion < 0 ||
        storedVersion > SCHEMA_VERSION ||
        !(
          storedVersion >= 3
            ? validSchemaV3Envelope(p)
            : validMemoryCollections(
                p,
                storedVersion >= 2
              )
        )
      ) {
        throw new Error('unsupported schema or memory collections');
      }

      if (p && Array.isArray(p.entries)) {
        var cleanedEntries = cleanEntries(
          normaliseLegacyAmounts(p.entries)
        );

        if (cleanedEntries.length < p.entries.length) {
          data.rejectedEntries = p.entries.length - cleanedEntries.length;
          data.recoveryCopySaved = preserveRecoveryCopy(raw);
          data.recoveryBlocked = !data.recoveryCopySaved;
        }

        data.entries = cleanedEntries;

        var cleanedLearned = cleanLegacyLearned(p.learned);

        if (
          Object.prototype.hasOwnProperty.call(p, 'learned') &&
          stableJSON(cleanedLearned) !== stableJSON(p.learned)
        ) {
          data.rejectedLearned = true;

          var learnedRecoverySaved = preserveRecoveryCopy(raw);

          data.recoveryCopySaved =
            data.recoveryCopySaved === true || learnedRecoverySaved;

          data.recoveryBlocked =
            data.recoveryBlocked || !learnedRecoverySaved;
        }

        data.learned = cleanedLearned;

        var hasCustomRooms = Object.prototype.hasOwnProperty.call(
          p,
          'customRooms'
        );

        var storedCustomRooms = hasCustomRooms
          ? p.customRooms
          : [];

        var cleanedSavedRooms = cleanSavedCustomRooms(
          storedCustomRooms
        );

        data.customRooms = cleanedSavedRooms.rooms;

        if (cleanedSavedRooms.rejected) {
          data.rejectedCustomRooms = true;

          var customRoomsRecoverySaved = preserveRecoveryCopy(raw);

          data.recoveryCopySaved =
            data.recoveryCopySaved === true || customRoomsRecoverySaved;

          data.recoveryBlocked =
            data.recoveryBlocked || !customRoomsRecoverySaved;
        }

        var cleanedAsk = cleanAsk(p.ask);

        if (
          Object.prototype.hasOwnProperty.call(p, 'ask') &&
          stableJSON(cleanedAsk) !== stableJSON(p.ask)
        ) {
          data.rejectedAsk = true;

          var askRecoverySaved = preserveRecoveryCopy(raw);

          data.recoveryCopySaved =
            data.recoveryCopySaved === true || askRecoverySaved;

          data.recoveryBlocked =
            data.recoveryBlocked || !askRecoverySaved;
        }

        data.ask = cleanedAsk;

        if (storedVersion >= 3) {
          data.conversations = JSON.parse(
            JSON.stringify(p.conversations)
          );

          data.messages = JSON.parse(
            JSON.stringify(p.messages)
          );

          if (Object.prototype.hasOwnProperty.call(p, 'datasetId')) {
            data.datasetId = p.datasetId;
          }

          copyUnknownSchemaV3Fields(p, data);
        }

        data.schemaVersion = storedVersion >= 2
          ? storedVersion
          : 2;

        migrationPending = storedVersion < 2;
      } else {
        throw new Error('unexpected shape');
      }
    }
  } catch (e) {
    migrationPending = false;

    if (raw !== null) {
      data.corruptCopySaved = preserveCorruptCopy(raw);
      data.corrupt = true;
    }
  }

  return data;
}


function migrate() {
  if (!migrationPending) {
    return !migrationBlocked;
  }

  saveError = null;

  if (writeMode === 'readonly') {
    migrationBlocked = true;
    saveError = 'readonly';
    return false;
  }

  if (data.storageUnavailable || data.corrupt || data.recoveryBlocked) {
    migrationBlocked = true;
    saveError = data.recoveryBlocked ? 'recovery' : 'storage';
    return false;
  }

  var currentRaw;

  try {
    currentRaw = localStorage.getItem(KEY);
  } catch (e) {
    migrationBlocked = true;
    saveError = 'storage';
    return false;
  }

  if (currentRaw !== lastKnownRaw) {
    migrationBlocked = true;
    saveError = 'conflict';
    return false;
  }

  if (currentRaw === null) {
    migrationPending = false;
    return true;
  }

  if (!preserveRecoveryCopy(currentRaw)) {
    migrationBlocked = true;
    data.recoveryBlocked = true;
    saveError = 'recovery';
    return false;
  }

  var nextRaw;

  try {
    nextRaw = JSON.stringify(data);
    localStorage.setItem(KEY, nextRaw);

    if (localStorage.getItem(KEY) !== nextRaw) {
      throw new Error('migration read-back mismatch');
    }

    lastKnownRaw = nextRaw;
    migrationPending = false;
    migrationBlocked = false;

    return true;
  } catch (e) {
    var restored = false;

    try {
      localStorage.setItem(KEY, currentRaw);
      restored = localStorage.getItem(KEY) === currentRaw;
    } catch (restoreError) {}

    if (restored) {
      lastKnownRaw = currentRaw;
    } else {
      data.recoveryBlocked = true;
    }

    migrationBlocked = true;
    saveError = (
      e && (
        e.name === 'QuotaExceededError' ||
        e.code === 22 ||
        e.code === 1014
      )
    ) ? 'quota' : 'storage';

    return false;
  }
}


  function preserveCurrentRecoveryCopy() {
    var currentRaw;

    saveError = null;

    if (writeMode === 'readonly') {
      saveError = 'readonly';
      return false;
    }

    if (data.storageUnavailable) {
      saveError = 'storage';
      return false;
    }

    if (data.corrupt) {
      saveError = 'corrupt';
      return false;
    }

    if (data.recoveryBlocked) {
      saveError = 'recovery';
      return false;
    }

    try {
      currentRaw = localStorage.getItem(KEY);
    } catch (e) {
      saveError = 'storage';
      return false;
    }

    if (currentRaw !== lastKnownRaw) {
      saveError = 'conflict';
      return false;
    }

    if (currentRaw === null) {
      return true;
    }

    if (!preserveRecoveryCopy(currentRaw)) {
      saveError = 'recovery';
      return false;
    }

    return true;
  }
  

  function restoreFailedWrite(currentRaw) {
    var restored = false;

    try {
      if (currentRaw === null) {
        localStorage.removeItem(KEY);
      } else {
        localStorage.setItem(KEY, currentRaw);
      }
    } catch (e) {}

    try {
      restored = localStorage.getItem(KEY) === currentRaw;
    } catch (readError) {
      restored = false;
    }

    if (!restored) {
      if (currentRaw !== null) {
        data.recoveryCopySaved = preserveRecoveryCopy(currentRaw);
      } else {
        data.recoveryCopySaved = false;
      }

      data.recoveryBlocked = true;
      saveError = 'recovery';
      return false;
    }

    return true;
  }


  function save() {
    var currentRaw;
    var nextRaw;
    var failureReason;

    saveError = null;

    if (migrationPending && !migrate()) {
      return false;
    }

    if (migrationBlocked) {
      saveError = saveError || 'migration';
      return false;
    }

    if (writeMode === 'readonly') {
      saveError = 'readonly';
      return false;
    }

    if (data.storageUnavailable) {
      saveError = 'storage';
      return false;
    }

    if (data.corrupt) {
      saveError = 'corrupt';
      return false;
    }

    if (data.recoveryBlocked) {
      saveError = 'recovery';
      return false;
    }

    try {
      currentRaw = localStorage.getItem(KEY);
    } catch (e) {
      saveError = 'storage';
      return false;
    }

    if (currentRaw !== lastKnownRaw) {
      saveError = 'conflict';
      return false;
    }

    try {
      nextRaw = JSON.stringify(data);
      localStorage.setItem(KEY, nextRaw);

      if (localStorage.getItem(KEY) !== nextRaw) {
        if (!restoreFailedWrite(currentRaw)) {
          return false;
        }

        saveError = 'storage';
        return false;
      }

      lastKnownRaw = nextRaw;
      return true;
    } catch (e) {
      failureReason = e && (
        e.name === 'QuotaExceededError' ||
        e.code === 22 ||
        e.code === 1014
      ) ? 'quota' : 'storage';

      if (!restoreFailedWrite(currentRaw)) {
        return false;
      }

      saveError = failureReason;
      return false;
    }
  }

  function ensureDatasetId() {
    var candidate;
    var previousData;
    var reason;
    var recoveryBlocked;
    var recoveryCopySaved;

    if (data.schemaVersion !== 3) {
      return {
        ok: false,
        reason: 'schema'
      };
    }

    if (Object.prototype.hasOwnProperty.call(data, 'datasetId')) {
      if (!validDatasetId(data.datasetId)) {
        return {
          ok: false,
          reason: 'invalid-identity'
        };
      }

      return {
        ok: true,
        datasetId: data.datasetId
      };
    }

    if (writeMode === 'readonly') {
      return {
        ok: false,
        reason: 'readonly'
      };
    }

    if (migrationPending || migrationBlocked) {
      return {
        ok: false,
        reason: 'migration'
      };
    }

    var datasetId = createDatasetId();

    if (!datasetId) {
      return {
        ok: false,
        reason: 'secure-random-unavailable'
      };
    }

    try {
      candidate = JSON.parse(JSON.stringify(data));
      candidate.datasetId = datasetId;
    } catch (e) {
      return {
        ok: false,
        reason: 'serialisation'
      };
    }

    if (!validSchemaV3Envelope(candidate)) {
      return {
        ok: false,
        reason: 'validation'
      };
    }

    previousData = data;
    data = candidate;

    if (!save()) {
      reason = saveError || 'storage';
      recoveryBlocked = !!data.recoveryBlocked;
      recoveryCopySaved = data.recoveryCopySaved;

      data = previousData;

      if (recoveryBlocked) {
        data.recoveryBlocked = true;
      }

      if (recoveryCopySaved !== undefined) {
        data.recoveryCopySaved = recoveryCopySaved;
      }

      return {
        ok: false,
        reason: reason
      };
    }

    return {
      ok: true,
      datasetId: datasetId
    };
  }
  
  function exportJSON() {
    var currentRaw;

    saveError = null;
    if (migrationPending && !migrate()) {
      throw new Error(
        'Mopapa could not safely complete its data migration. No backup was created.'
      );
    }

    if (migrationBlocked) {
      saveError = saveError || 'migration';
      throw new Error(
        'Mopapa could not safely complete its data migration. Resolve the migration problem before creating a backup.'
      );
    }
    
    if (data.storageUnavailable) {
      saveError = 'storage';
      throw new Error('Storage is unavailable. Reload Mopapa before creating a backup.');
    }

    if (data.corrupt) {
      saveError = 'corrupt';
      throw new Error('Saved data is unreadable. Export a recovery copy or restore a valid backup instead.');
    }

    try {
      currentRaw = localStorage.getItem(KEY);
    } catch (e) {
      saveError = 'storage';
      throw new Error('Mopapa could not check the saved data. No backup was created.');
    }

    if (currentRaw !== lastKnownRaw) {
      saveError = 'conflict';
      throw new Error('Saved data changed in another tab. Reload Mopapa before creating a backup.');
    }

    if (data.schemaVersion === 3) {
      var identityResult = ensureDatasetId();

      if (!identityResult.ok) {
        saveError = identityResult.reason;

        throw new Error(
          'Mopapa could not safely establish the archive dataset identity. ' +
          'No backup was created (' + identityResult.reason + ').'
        );
      }
    }
    
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');

    a.href = url;
    a.download = 'mopapa-backup-' + new Date().toISOString().slice(0, 10) + '.json';

    document.body.appendChild(a);
    a.click();
    a.remove();

    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 2000);
  }

  function exportOriginalRecoveryCopy() {
    if (
      (
        !data.recoveryBlocked &&
        !(data.corrupt && !data.corruptCopySaved)
      ) ||
      lastKnownRaw === null
    ) {
      return false;
    }

    try {
      if (localStorage.getItem(KEY) !== lastKnownRaw) {
        return false;
      }
    } catch (e) {
      return false;
    }

    var url;

    try {
      var blob = new Blob(
        [lastKnownRaw],
        { type: 'application/json' }
      );

      url = URL.createObjectURL(blob);

      var a = document.createElement('a');

      a.href = url;
      a.download = 'mopapa-original-unrecovered-' +
        new Date().toISOString().slice(0, 10) + '.json';

      document.body.appendChild(a);
      a.click();
      a.remove();

      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 2000);

      return true;
    } catch (e) {
      if (url) {
        try {
          URL.revokeObjectURL(url);
        } catch (e2) {}
      }

      return false;
    }
  }


  function recoveryCopies() {
    var copies = [];
    var recoveryPrefix = KEY + '.recovery.';
    var corruptPrefix = KEY + '.corrupt.';

    try {
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (!key) continue;

        var kind = null;
        var suffix = '';

        if (key.indexOf(recoveryPrefix) === 0) {
          kind = 'recovery';
          suffix = key.slice(recoveryPrefix.length);
        } else if (key.indexOf(corruptPrefix) === 0) {
          kind = 'corrupt';
          suffix = key.slice(corruptPrefix.length);
        }

        if (!kind) continue;

        var raw = localStorage.getItem(key);
        var match = suffix.match(/^(\d+)(?:\.(\d+))?$/);
        var timestamp = match ? Number(match[1]) : null;
        var sequence = match && match[2]
          ? Number(match[2])
          : 0;

        copies.push({
          key: key,
          kind: kind,
          timestamp: timestamp !== null && isFinite(timestamp)
            ? timestamp
            : null,
          sequence: isFinite(sequence) ? sequence : 0,
          protected: kind === 'corrupt' || timestamp === null,
          estimatedBytes: raw === null ? 0 : raw.length * 2
        });
      }
    } catch (e) {
      return null;
    }

    copies.sort(function (a, b) {
      if (a.timestamp === null && b.timestamp !== null) return 1;
      if (a.timestamp !== null && b.timestamp === null) return -1;

      if (a.timestamp !== b.timestamp) {
        return b.timestamp - a.timestamp;
      }

      if (a.sequence !== b.sequence) {
        return b.sequence - a.sequence;
      }

      return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    });

    return copies;
  }

  function deleteRecoveryCopy(key, confirmation) {
    if (confirmation !== 'VERIFIED EXTERNAL COPY') {
      return false;
    }

    var copies = recoveryCopies();

    if (copies === null || typeof key !== 'string') {
      return false;
    }

    var found = false;

    for (var i = 0; i < copies.length; i++) {
      if (copies[i].key === key) {
        found = true;
        break;
      }
    }

    if (!found) return false;

    try {
      if (localStorage.getItem(key) === null) {
        return false;
      }

      localStorage.removeItem(key);

      return localStorage.getItem(key) === null;
    } catch (e) {
      return false;
    }
  }
  
  function exportRecoveryCopy(key) {
    var copies = recoveryCopies();

    if (copies === null) return false;

    if (
      key !== undefined &&
      key !== null &&
      typeof key !== 'string'
    ) {
      return false;
    }

    if (!key) {
      if (!copies.length) return false;
      key = copies[0].key;
    }

    var recoveryPrefix = KEY + '.recovery.';
    var corruptPrefix = KEY + '.corrupt.';
    var isRecovery = key.indexOf(recoveryPrefix) === 0;
    var isCorrupt = key.indexOf(corruptPrefix) === 0;

    if (!isRecovery && !isCorrupt) return false;

    var copy = null;

    for (var i = 0; i < copies.length; i++) {
      if (copies[i].key === key) {
        copy = copies[i];
        break;
      }
    }

    if (!copy) return false;

    var raw;

    try {
      raw = localStorage.getItem(key);
    } catch (e) {
      return false;
    }

    if (raw === null) return false;

    var blob;
    var url;
    var a;

    try {
      var keyPrefix = isCorrupt
        ? corruptPrefix
        : recoveryPrefix;

      var filenameSuffix = key.slice(keyPrefix.length);

      try {
        filenameSuffix = encodeURIComponent(filenameSuffix);
      } catch (e) {
        filenameSuffix = filenameSuffix.replace(
          /[^a-zA-Z0-9._-]/g,
          '_'
        );
      }

      if (!filenameSuffix) {
        filenameSuffix = 'unnamed';
      }

      blob = new Blob([raw], { type: 'application/json' });
      url = URL.createObjectURL(blob);
      a = document.createElement('a');

      a.href = url;
      a.download = 'mopapa-' +
        (isCorrupt ? 'corrupt' : 'recovery') +
        '-copy-' + filenameSuffix + '.json';

      document.body.appendChild(a);
      a.click();
      a.remove();

      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 2000);

      return true;
    } catch (e) {
      if (url) {
        try {
          URL.revokeObjectURL(url);
        } catch (e2) {}
      }

      return false;
    }
  }
  
  function importJSON(file, cb) {
    saveError = null;

    var completed = false;

    if (writeMode === 'readonly') {
      saveError = 'readonly';
      if (typeof cb === 'function') cb(false);
      return;
    }

    function finish(ok) {
      if (completed) return;
      completed = true;
      if (typeof cb === 'function') cb(ok);
    }

    if (
      !file ||
      (typeof file.size === 'number' && file.size > 5 * 1024 * 1024)
    ) {
      finish(false);
      return;
    }

    var r;

    try {
      r = new FileReader();
    } catch (e) {
      finish(false);
      return;
    }

    r.onload = function () {
      if (completed) return;

      if (writeMode === 'readonly') {
        saveError = 'readonly';
        finish(false);
        return;
      }

      try {
        var p = JSON.parse(r.result);
        var importedVersion = p &&
          Object.prototype.hasOwnProperty.call(p, 'schemaVersion')
            ? p.schemaVersion
            : 0;

        if (p && Array.isArray(p.entries)) {
          p.entries = normaliseLegacyAmounts(p.entries);
        }

        var importedCustomRooms = [];

        if (
          p &&
          Object.prototype.hasOwnProperty.call(p, 'customRooms')
        ) {
          importedCustomRooms = cleanImportedCustomRooms(
            p.customRooms
          );
        }

        if (
          !p ||
          typeof p !== 'object' ||
          Array.isArray(p) ||
          (
            Object.prototype.hasOwnProperty.call(p, 'schemaVersion') &&
            (
              typeof importedVersion !== 'number' ||
                !isFinite(importedVersion) ||
                Math.floor(importedVersion) !== importedVersion ||
                importedVersion < 0 ||
                importedVersion > SCHEMA_VERSION
                ) ||
            !(
              importedVersion >= 3
                ? validSchemaV3Envelope(p)
                : validMemoryCollections(p, importedVersion >= 2)
            ) ||
          !validImportedEntries(p.entries) ||
          (
            Object.prototype.hasOwnProperty.call(p, 'learned') &&
            (
              !p.learned ||
              typeof p.learned !== 'object' ||
              Array.isArray(p.learned) ||
              stableJSON(cleanLegacyLearned(p.learned)) !==
                stableJSON(p.learned)
            )
          ) ||
          (
            Object.prototype.hasOwnProperty.call(p, 'ask') &&
            stableJSON(cleanAsk(p.ask)) !== stableJSON(p.ask)
          ) ||
          !importedCustomRooms
        )) {
          throw new Error('bad file');
        }

        var importedDatasetId =
          importedVersion >= 3 &&
          validDatasetId(p.datasetId)
            ? p.datasetId
            : createDatasetId();

        if (!validDatasetId(importedDatasetId)) {
          saveError = 'secure-random-unavailable';
          finish(false);
          return;
        }
        
        var currentRaw;

        try {
          currentRaw = localStorage.getItem(KEY);
        } catch (e) {
          saveError = 'storage';
          finish(false);
          return;
        }

        if (currentRaw !== lastKnownRaw) {
          saveError = 'conflict';
          finish(false);
          return;
        }

        if (
          currentRaw !== null &&
          !preserveRecoveryCopy(currentRaw)
        ) {
          saveError = 'recovery';
          finish(false);
          return;
        }

        var previous = data;
        var previousMigrationPending = migrationPending;
        var previousMigrationBlocked = migrationBlocked;
        
        migrationPending = false;
        migrationBlocked = false;

        data = {
          schemaVersion: SCHEMA_VERSION,
          datasetId: importedDatasetId,          
          entries: cleanEntries(normaliseLegacyAmounts(p.entries)),
          learned: cleanLegacyLearned(p.learned),
          customRooms: importedCustomRooms,
          ask: cleanAsk(p.ask),
          conversations: importedVersion >= 3 ?
          JSON.parse(JSON.stringify(p.conversations)) :
          [],
          messages: importedVersion >= 3 ?
          JSON.parse(JSON.stringify(p.messages)) :
          [],
          memories: [],
          memorySources: [],
          memoryRelations: []
        };

        if (importedVersion >= 3) {
          copyUnknownSchemaV3Fields(p, data);
        }

        if (!save()) {
          data = previous;
          migrationPending = previousMigrationPending;
          migrationBlocked = previousMigrationBlocked;
          finish(false);
          return;
        }

        finish(true);
      } catch (e) {
        finish(false);
      }
    };

    r.onerror = function () {
      finish(false);
    };

    try {
      r.readAsText(file);
    } catch (e) {
      finish(false);
    }
  }

  function archiveWrite(collectionName, record) {
    var recordCopy;
    var candidate;
    var previousData;
    var reason;
    var recoveryBlocked;
    var recoveryCopySaved;

    saveError = null;

    if (
      collectionName !== 'conversations' &&
      collectionName !== 'messages'
    ) {
      return {
        ok: false,
        reason: 'unsupported-collection'
      };
    }

    if (
      !record ||
      typeof record !== 'object' ||
      Array.isArray(record)
    ) {
      return {
        ok: false,
        reason: 'invalid-record'
      };
    }

    if (
      data.schemaVersion !== 3 ||
      migrationPending ||
      migrationBlocked
    ) {
      return {
        ok: false,
        reason: 'schema'
      };
    }

    if (
      !record.origin ||
      (
        record.origin.type !== 'mopapa_native' &&
        record.origin.type !== 'user_supplied'
      )
    ) {
      return {
        ok: false,
        reason: 'unsupported-origin'
      };
    }

    if (
      collectionName === 'messages' &&
      (
        typeof record.text !== 'string' ||
        record.text.trim().length === 0
      )
    ) {
      return {
        ok: false,
        reason: 'empty-message'
      };
    }

    try {
      recordCopy = JSON.parse(JSON.stringify(record));

      candidate = JSON.parse(JSON.stringify(data));

      candidate[collectionName].push(recordCopy);
    } catch (e) {
      return {
        ok: false,
        reason: 'invalid-record'
      };
    }

    if (!validSchemaV3Envelope(candidate)) {
      return {
        ok: false,
        reason: 'validation'
      };
    }

    previousData = data;
    data = candidate;

    if (!save()) {
      reason = saveError || 'storage';
      recoveryBlocked = !!data.recoveryBlocked;
      recoveryCopySaved = data.recoveryCopySaved;

      data = previousData;

      if (recoveryBlocked) {
        data.recoveryBlocked = true;
      }

      if (recoveryCopySaved !== undefined) {
        data.recoveryCopySaved = recoveryCopySaved;
      }

      return {
        ok: false,
        reason: reason,
        id: recordCopy.id || null
      };
    }

    return {
      ok: true,
      id: recordCopy.id
    };
  }

  function createConversation(record) {
    return archiveWrite('conversations', record);
  }

  function addMessage(record) {
    return archiveWrite('messages', record);
  }

  function updateConversation(record) {
    var recordCopy;
    var candidate;
    var previousData;
    var reason;
    var recoveryBlocked;
    var recoveryCopySaved;
    var index = -1;

    saveError = null;

    if (
      !record ||
      typeof record !== 'object' ||
      Array.isArray(record) ||
      typeof record.id !== 'string' ||
      !record.id.trim()
    ) {
      return {
        ok: false,
        reason: 'invalid-record'
      };
    }

    if (
      data.schemaVersion !== 3 ||
      migrationPending ||
      migrationBlocked
    ) {
      return {
        ok: false,
        reason: 'schema'
      };
    }

    if (
      !record.origin ||
      (
        record.origin.type !== 'mopapa_native' &&
        record.origin.type !== 'user_supplied'
      )
    ) {
      return {
        ok: false,
        reason: 'unsupported-origin'
      };
    }

    for (var i = 0; i < data.conversations.length; i++) {
      if (data.conversations[i].id === record.id) {
        index = i;
        break;
      }
    }

    if (index === -1) {
      return {
        ok: false,
        reason: 'not-found'
      };
    }

    try {
      recordCopy = JSON.parse(JSON.stringify(record));
      candidate = JSON.parse(JSON.stringify(data));
      candidate.conversations[index] = recordCopy;
    } catch (e) {
      return {
        ok: false,
        reason: 'invalid-record'
      };
    }

    if (!validSchemaV3Envelope(candidate)) {
      return {
        ok: false,
        reason: 'validation'
      };
    }

    previousData = data;
    data = candidate;

    if (!save()) {
      reason = saveError || 'storage';
      recoveryBlocked = !!data.recoveryBlocked;
      recoveryCopySaved = data.recoveryCopySaved;

      data = previousData;

      if (recoveryBlocked) {
        data.recoveryBlocked = true;
      }

      if (recoveryCopySaved !== undefined) {
        data.recoveryCopySaved = recoveryCopySaved;
      }

      return {
        ok: false,
        reason: reason,
        id: recordCopy.id
      };
    }

    return {
      ok: true,
      id: recordCopy.id
    };
  }

  function prepareConversationImport(batch) {
    if (
      !batch ||
      typeof batch !== 'object' ||
      batch.source !== 'chatgpt' ||
      !Array.isArray(batch.conversations) ||
      !batch.conversations.length
    ) {
      return { ok: false, reason: 'invalid-import' };
    }

    if (
      data.schemaVersion !== 3 ||
      migrationPending ||
      migrationBlocked
    ) {
      return { ok: false, reason: 'schema' };
    }

    if (writeMode === 'readonly') {
      return { ok: false, reason: 'readonly' };
    }

    var sourceIds = Object.create(null);
    var conversationIds = Object.create(null);
    var messageIds = Object.create(null);
    var candidate;

    data.conversations.forEach(function (conversation) {
      if (
        conversation.origin &&
        conversation.origin.type === 'user_supplied' &&
        typeof conversation.origin.sourceId === 'string'
      ) {
        sourceIds[conversation.origin.sourceId] = true;
      }

      conversationIds[conversation.id] = true;
    });

    data.messages.forEach(function (message) {
      messageIds[message.id] = true;
    });

    try {
      candidate = JSON.parse(JSON.stringify(data));
    } catch (e) {
      return { ok: false, reason: 'serialisation' };
    }

    var importedConversations = 0;
    var importedMessages = 0;

    for (var i = 0; i < batch.conversations.length; i++) {
      var item = batch.conversations[i];

      if (
        !item ||
        typeof item !== 'object' ||
        !item.conversation ||
        !Array.isArray(item.messages)
      ) {
        return {
          ok: false,
          reason: 'invalid-conversation',
          index: i
        };
      }

      var conversation = item.conversation;
      var sourceId = conversation.origin &&
        conversation.origin.sourceId;

      if (
        conversation.origin.type !== 'user_supplied' ||
        typeof sourceId !== 'string' ||
        !sourceId.trim()
      ) {
        return {
          ok: false,
          reason: 'invalid-source-identity',
          index: i
        };
      }

      if (sourceIds[sourceId]) {
        return {
          ok: false,
          reason: 'duplicate-source-conversation',
          sourceId: sourceId
        };
      }

      if (
        typeof conversation.id !== 'string' ||
        conversationIds[conversation.id]
      ) {
        return {
          ok: false,
          reason: 'duplicate-conversation-id',
          id: conversation.id || null
        };
      }

      sourceIds[sourceId] = true;
      conversationIds[conversation.id] = true;

      candidate.conversations.push(conversation);
      importedConversations++;

      for (var j = 0; j < item.messages.length; j++) {
        var message = item.messages[j];

        if (
          !message ||
          typeof message !== 'object' ||
          typeof message.id !== 'string' ||
          messageIds[message.id]
        ) {
          return {
            ok: false,
            reason: 'duplicate-message-id',
            id: message && message.id || null
          };
        }

        messageIds[message.id] = true;
        candidate.messages.push(message);
        importedMessages++;
      }
    }

    if (!validSchemaV3Envelope(candidate)) {
      return {
        ok: false,
        reason: 'validation'
      };
    }

    var estimatedStorageBytes;

    try {
      estimatedStorageBytes =
        JSON.stringify(candidate).length * 2;
    } catch (e) {
      return {
        ok: false,
        reason: 'serialisation'
      };
    }

    return {
      ok: true,
      candidate: candidate,
      stats: {
        conversations: importedConversations,
        messages: importedMessages,
        totalConversations: candidate.conversations.length,
        totalMessages: candidate.messages.length,
        estimatedStorageBytes: estimatedStorageBytes
      }
    };
  }

  function inspectConversationImport(batch) {
    var prepared = prepareConversationImport(batch);

    if (!prepared.ok) {
      return {
        ok: false,
        reason: prepared.reason,
        sourceId: prepared.sourceId || null,
        id: prepared.id || null,
        index: prepared.index
      };
    }

    return {
      ok: true,
      stats: prepared.stats
    };
  }

  function importConversations(batch) {
    var prepared = prepareConversationImport(batch);

    if (!prepared.ok) {
      return {
        ok: false,
        reason: prepared.reason,
        sourceId: prepared.sourceId || null,
        id: prepared.id || null,
        index: prepared.index
      };
    }

    var previousData = data;
    var reason;
    var recoveryBlocked;
    var recoveryCopySaved;

    data = prepared.candidate;

    if (!save()) {
      reason = saveError || 'storage';
      recoveryBlocked = !!data.recoveryBlocked;
      recoveryCopySaved = data.recoveryCopySaved;

      data = previousData;

      if (recoveryBlocked) {
        data.recoveryBlocked = true;
      }

      if (recoveryCopySaved !== undefined) {
        data.recoveryCopySaved = recoveryCopySaved;
      }

      return {
        ok: false,
        reason: reason
      };
    }

    return {
      ok: true,
      stats: prepared.stats
    };
  }  
  
  return {
    data: function () { return data; },
    load: load,
    ensureDatasetId: ensureDatasetId,
    createConversation: createConversation,
    addMessage: addMessage,
    updateConversation: updateConversation,
    inspectConversationImport: inspectConversationImport,
    importConversations: importConversations,
    migrate: migrate,
    schemaV3MigrationPreflight: schemaV3MigrationPreflight,
    migrateSchemaV3: migrateSchemaV3,
    migrationBlocked: function () { return migrationBlocked; },
    save: save,
    preserveCurrentRecoveryCopy: preserveCurrentRecoveryCopy,
    saveError: function () { return saveError; },
    setWriteMode: setWriteMode,
    writeMode: getWriteMode,
    storagePersistenceStatus: storagePersistenceStatus,
    requestStoragePersistence: requestStoragePersistence,
    exportJSON: exportJSON,
    exportOriginalRecoveryCopy: exportOriginalRecoveryCopy,
    recoveryCopies: recoveryCopies,
    deleteRecoveryCopy: deleteRecoveryCopy,
    exportRecoveryCopy: exportRecoveryCopy,
    importJSON: importJSON
  };
})();

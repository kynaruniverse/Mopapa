const fs = require('fs'),
  vm = require('vm'),
  assert = require('assert'),
  crypto = require('crypto');
const loadAskEvaluationCorpus = require('./ask-evaluation-50');
const registryWorkload = require('./schema-v4-registry-workload');
const vaultRepositoryConformance =
  require('./vault-repository-conformance');
const vaultDomainRepositoryConformance =
  require('./vault-domain-repository-conformance');  
const chatgptExportShards =
  require('./chatgpt-export-shards');
const chatgptExportManifest =
  require('./chatgpt-export-manifest');
const chatgptZipFixture =
  require('./chatgpt-zip');
const registerChatgptZipRealTests =
  require('./chatgpt-zip-real');
const registerVaultRecordModelTests =
  require('./vault-record-model');
const registerVaultDomainServiceTests =
  require('./vault-domain-service');
const ASK_EVALUATION_NOW = Date.UTC(2026, 10, 17, 12, 0, 0, 0);
let activeTestNow = null;
let activeAskEvaluationTest = null;

function boot(storage, storageApi) {
  const ls = {
    _: Object.assign({}, storage),
    failWrites: false,
    get length() { return Object.keys(this._).length; },
    key(i) { return Object.keys(this._)[i] || null; },
    getItem(k) { return k in this._ ? this._[k] : null; },
    setItem(k, v) {
      if (this.failWrites) throw new Error('simulated storage failure');
      this._[k] = String(v);
    },
    removeItem(k) {
      if (this.failRemovals) {
        throw new Error('simulated storage removal failure');
      }
      delete this._[k];
    }
  };
  const win = {
    localStorage: ls,
    console,
    crypto: crypto.webcrypto,
    navigator: {
      storage: storageApi
    }
  };
  
  if (activeTestNow !== null) {
    const NativeDate = Date;

    function FixedDate() {
      if (!(this instanceof FixedDate)) {
        return new NativeDate(activeTestNow).toString();
      }

      const args = Array.prototype.slice.call(arguments);

      return Reflect.construct(
        NativeDate,
        args.length ? args : [activeTestNow]
      );
    }

    FixedDate.prototype = NativeDate.prototype;
    FixedDate.now = function () {
      return activeTestNow;
    };
    FixedDate.parse = NativeDate.parse;
    FixedDate.UTC = NativeDate.UTC;

    win.Date = FixedDate;
  }
  
  win.window = win;
  vm.createContext(win);

  [
    'understand/rooms',
    'core/vault-repository-contract',
    'core/vault-domain-repository-contract',
    'core/vault-record-model',
    'core/vault-domain-service',
    'core/vault-dataset-bootstrap',
    'core/vault-initialization',
    'app/application-lifecycle',
    'store/utilities',
    'store/archive-validation',
    'store/storage-adapter',
    'store/async-storage-adapter',
    'store/indexeddb-storage-adapter',
    'store/archive-repository',
    'store',
    'core/legacy-vault-readonly-provider',
    'core/vault-repository-bootstrap',
    'archive/integrity',
    'store/archive-migration',
    'store/archive-persistence-boundary',
    'store/archive-backup',
    'store/portable-backup',
    'archive/chatgpt-import',
    'archive/chatgpt-shards',
    'archive/chatgpt-manifest',
    'archive/chatgpt-zip',
    'understand/rules',
    'understand/custom-rooms',
    'understand/sorter',
    'memory/entries',
    'memory/search',
    'ask/ask-text',
    'ask/ask-people',
    'ask/ask-person-answer',
    'ask/ask-results',
    'ask/ask-match',
    'ask/ask-match-resolution',
    'ask/ask-ranking',
    'ask/ask-match-context',
    'ask/ask-facts',
    'ask/ask-fact-answer',
    'ask/ask-date-text',
    'ask/ask-date-filter',
    'ask/ask-date-intent',
    'ask/ask-date-overview',
    'ask/ask-money-intent',
    'ask/ask-date-answer',
    'ask/ask-location-answer',
    'ask/ask-money-answer',
    'ask/ask-money-format',
    'ask/ask-question-intent',
    'ask/ask-room-intent',
    'ask/ask-query',
    'ask/ask-aliases',
    'ask/ask-learning',
    'ask/ask-answer-flow',
    'ask/ask',
    'memory/agenda',
    'memory/resurface'
  ].forEach(function (f) {
    vm.runInContext(fs.readFileSync(__dirname + '/../js/' + f + '.js', 'utf8'), win, { filename: f });
  });

  // Unit tests exercise the store as the tab holding the write lock.
  win.Gregoir.store.setWriteMode('owner');

  return win;
}

function makeTalkElement() {
  const listeners = {};

  const element = {
    children: [],
    value: '',
    textContent: '',
    hidden: false,
    disabled: false,
    attributes: {},
    className: '',
    classList: {
      values: [],
      add: function (name) {
        if (!this.values.includes(name)) this.values.push(name);
      },
      remove: function () {
        const names = Array.from(arguments);
        this.values = this.values.filter(function (name) {
          return !names.includes(name);
        });
      },
      contains: function (name) {
        return this.values.includes(name);
      }
    },
    addEventListener: function (name, fn) {
      if (!listeners[name]) listeners[name] = [];
      listeners[name].push(fn);
    },
    dispatch: function (name, event) {
      (listeners[name] || []).forEach(function (fn) {
        fn(event || {});
      });
    },
    appendChild: function (child) {
      this.children.push(child);
      return child;
    },
    setAttribute: function (name, value) {
      this.attributes[name] = value;
    },
    click: function () {
      this.dispatch('click', {});
    },
    focus: function () {}
  };

  Object.defineProperty(element, 'innerHTML', {
    get: function () {
      return '';
    },
    set: function () {
      element.children = [];
    }
  });

  return element;
}


function bootTalk() {
  const elements = {
    'talk-input': makeTalkElement(),
    'talk-form': makeTalkElement(),
    'talk-mode-keep': makeTalkElement(),
    'talk-mode-ask': makeTalkElement(),
    'send': makeTalkElement(),
    'confirm': makeTalkElement(),
    'answer-sources': makeTalkElement()
  };
  elements.confirm.hidden = true;
  elements['answer-sources'].hidden = true;
  
  const calls = [];

  const M = {
    rules: {
      questionLevel: function () {
        return 'sure';
      },
      parse: function () {
        return null;
      },
      money: function () {
        return null;
      },
      dateForEntry: function (value) {
        return new Date(value);
      },
      describe: function () {
        return 'A saved date';
      }
    },

    sorter: {
      classify: function () {
        return { confident: false };
      }
    },

    pet: {
      say: function (message) {
        calls.push({ type: 'say', message: message });
      },
      react: function (state) {
        calls.push({ type: 'react', state: state });
      },
      bounce: function () {
        calls.push({ type: 'bounce' });
      }
    },

    ask: {
      answer: function (question) {
        calls.push({ type: 'answer', question: question });
        return app.answerResult;
      },
      logUnanswered: function (question) {
        calls.push({ type: 'logUnanswered', question: question });
        return true;
      },
      confirmSource: function (question, id) {
        calls.push({
          type: 'confirmSource',
          question: question,
          id: id
        });
        return app.confirmSourceResult;
      }
    },

    askLearningUI: {
      render: function () {
        calls.push({ type: 'learningRender' });
      }
    },

    roomById: function () {
      return { name: 'Notes', dated: false };
    },

    entries: {
      add: function (entry) {
        calls.push({ type: 'save', entry: entry });
        return { saved: app.saveResult };
      }
    },

    store: {
      saveError: function () {
        return 'storage';
      }
    },

    room: {
      renderRooms: function () {
        calls.push({ type: 'renderRooms' });
      },
      open: function (room, id) {
        calls.push({
          type: 'openEntry',
          room: room,
          id: id
        });
      }
    },

    refreshPanels: function () {
      calls.push({ type: 'refreshPanels' });
    }
  };

  const document = {
    getElementById: function (id) {
      return elements[id] || null;
    },
    createElement: function () {
      return makeTalkElement();
    }
  };

  const win = {
    document: document,
    console: console,
    Gregoir: M
  };

  win.window = win;
  vm.createContext(win);

  vm.runInContext(
    fs.readFileSync(__dirname + '/../js/ui/ask-sources.js', 'utf8'),
    win,
    { filename: 'ui/ask-sources' }
  );

  vm.runInContext(
    fs.readFileSync(__dirname + '/../js/ui/talk.js', 'utf8'),
    win,
    { filename: 'ui/talk' }
  );

  M.talk.init();

  const app = {
    elements: elements,
    calls: calls,
    Gregoir: M,
    answerResult: {
      answer: 'I could not find anything.',
      missed: true,
      sources: []
    },
    saveResult: true,
    confirmSourceResult: true
  };

  return app;
}

const tests = [];
const registeredTestNames = Object.create(null);

function test(name, fn) {
  if (registeredTestNames[name]) {
    throw new Error('Duplicate test name: ' + name);
  }

  registeredTestNames[name] = true;

  if (name.indexOf('ask evaluation:') !== 0) {
    tests.push([name, fn]);
    return;
  }

tests.push([name, async function () {
  const originalDateNow = Date.now;
  const previousEvaluationTest = activeAskEvaluationTest;

  activeAskEvaluationTest = name;
  activeTestNow = ASK_EVALUATION_NOW;

  Date.now = function () {
    return ASK_EVALUATION_NOW;
  };

  try {
    await fn();
  } finally {
    Date.now = originalDateNow;
    activeTestNow = null;
    activeAskEvaluationTest = previousEvaluationTest;
  }
}]);
}

test('store utilities clean Ask learning data independently', function () {
  const w = boot({});

  const result = w.Gregoir.storeUtilities.cleanAsk({
    aliases: [
      ['Mum', 'Mother'],
      ['Mother', 'Mum'],
      ['Invalid Alias', 'Other'],
      ['Dad', 'Father']
    ],
    boosts: {
      question: {
        entry_one: 3,
        entry_two: 0,
        entry_three: 2.8
      }
    },
    unanswered: [
      { q: 'Where is my notebook?', at: '2026-12-04' },
      { q: 'where is my notebook?', at: '2026-12-05' },
      { q: 'What did I decide?', at: '2026-12-04' }
    ]
  });

  const clean = JSON.parse(JSON.stringify(result));

  assert.deepStrictEqual(clean.aliases, [
    ['Mum', 'Mother'],
    ['Dad', 'Father']
  ]);

  assert.strictEqual(clean.boosts.question.entry_one, 3);
  assert.strictEqual(clean.boosts.question.entry_three, 2);

  assert.deepStrictEqual(clean.unanswered, [
    {
      q: 'Where is my notebook?',
      at: '2026-12-04'
    },
    {
      q: 'What did I decide?',
      at: '2026-12-04'
    }
  ]);
});

test('store utilities produce deterministic JSON independently', function () {
  const w = boot({});

  const first = {
    z: 1,
    nested: {
      y: 2,
      a: 3
    },
    a: true
  };

  const second = {
    a: true,
    nested: {
      a: 3,
      y: 2
    },
    z: 1
  };

  const firstJSON = w.Gregoir.storeUtilities.stableJSON(first);
  const secondJSON = w.Gregoir.storeUtilities.stableJSON(second);

  assert.strictEqual(firstJSON, secondJSON);

  assert.strictEqual(
    firstJSON,
    '{"a":true,"nested":{"a":3,"y":2},"z":1}'
  );
});


test('archive validation utilities validate timestamps and dataset identities', function () {
  const w = boot({});
  const validation = w.Gregoir.archiveValidation;

  assert.strictEqual(
    validation.validArchiveTimestamp(
      '2026-12-04T12:30:00Z',
      true
    ),
    true
  );

  assert.strictEqual(
    validation.validArchiveTimestamp(
      '2026-12-04T12:30:00+01:00',
      true
    ),
    false
  );

  assert.strictEqual(
    validation.validArchiveTimestamp(
      '2026-12-04T12:30:00+01:00',
      false
    ),
    true
  );

  assert.strictEqual(
    validation.validArchiveTimestamp('not-a-date', false),
    false
  );

  assert.strictEqual(
    validation.validDatasetId(
      '123e4567-e89b-42d3-a456-426614174000'
    ),
    true
  );

  assert.strictEqual(
    validation.validDatasetId(
      '123e4567-e89b-12d3-a456-426614174000'
    ),
    false
  );
});

test('archive validation utilities validate conversation and message origins', function () {
  const w = boot({});
  const validation = w.Gregoir.archiveValidation;

  assert.strictEqual(
    validation.validArchiveNullableString(null),
    true
  );

  assert.strictEqual(
    validation.validArchiveNullableString('source'),
    true
  );

  assert.strictEqual(
    validation.validArchiveNullableString(42),
    false
  );

  assert.strictEqual(
    validation.validArchiveOrigin({
      type: 'user_supplied',
      sourceId: 'source-1',
      label: 'Imported conversation'
    }, true),
    true
  );

  assert.strictEqual(
    validation.validArchiveOrigin({
      type: 'user_supplied',
      sourceConversationId: 'conversation-1',
      sourceMessageId: 'message-1'
    }, false),
    true
  );

  assert.strictEqual(
    validation.validArchiveOrigin({
      type: 'unknown'
    }, true),
    false
  );

  assert.strictEqual(
    validation.validArchiveOrigin({
      type: 'user_supplied',
      sourceConversationId: 'conversation-1'
    }, false),
    false
  );
});

test('archive validation utilities generate valid dataset identities', function () {
  const w = boot({});
  const validation = w.Gregoir.archiveValidation;

  const first = validation.createDatasetId();
  const second = validation.createDatasetId();

  assert.strictEqual(
    validation.validDatasetId(first),
    true
  );

  assert.strictEqual(
    validation.validDatasetId(second),
    true
  );

  assert.notStrictEqual(first, second);
});

test('archive validation utilities validate memory collections', function () {
  const w = boot({});
  const validation = w.Gregoir.archiveValidation;

  const complete = {
    conversations: [],
    messages: [],
    memories: [],
    memorySources: [],
    memoryRelations: []
  };

  assert.strictEqual(
    validation.validMemoryCollections(complete, true),
    true
  );

  assert.strictEqual(
    validation.validMemoryCollections({
      conversations: [],
      messages: []
    }, false),
    true
  );

  assert.strictEqual(
    validation.validMemoryCollections({
      conversations: [],
      messages: [{ id: 'not-empty' }]
    }, false),
    false
  );

  assert.strictEqual(
    validation.validMemoryCollections({
      conversations: [],
      messages: [],
      memories: [],
      memorySources: []
    }, true),
    false
  );

  assert.strictEqual(
    validation.validMemoryCollections([], false),
    false
  );
});

test('schema-v3 archive repository validation delegates to the complete domain validator', function () {
  const w = boot({});
  const validation = w.Gregoir.archiveValidation;

  assert.strictEqual(
    validation.validSchemaV3ArchiveRepositoryCollections(
      [],
      []
    ),
    true
  );

  assert.strictEqual(
    validation.validSchemaV3ArchiveRepositoryCollections(
      null,
      []
    ),
    false
  );

  assert.strictEqual(
    validation.validSchemaV3ArchiveRepositoryCollections(
      [],
      null
    ),
    false
  );

  assert.strictEqual(
    validation.validSchemaV3ArchiveRepositoryCollections(
      [{
        id: 'invalid-conversation',
        title: 'Missing schema-v3 fields'
      }],
      []
    ),
    false
  );

  assert.strictEqual(
    validation.validSchemaV3ArchiveRepositoryCollections(
      [],
      [{
        id: 'orphan-message',
        conversationId: 'missing-conversation'
      }]
    ),
    false
  );
});

test('registry benchmark generator exposes the agreed workload sizes', function () {
  assert.deepStrictEqual(
    registryWorkload.WORKLOAD_SIZES,
    [0, 100, 500, 1000, 2000, 5000, 10000]
  );
});

test('registry benchmark generator rejects invalid workload sizes', function () {
  [-1, 1.5, '100', null, NaN].forEach(function (size) {
    assert.throws(function () {
      registryWorkload.buildWorkload(size);
    });
  });
});

test('registry benchmark empty workload has no records or identities', function () {
  const data = registryWorkload.buildWorkload(0);

  assert.strictEqual(data.schemaVersion, 4);
  assert.strictEqual(data.datasetId, registryWorkload.DATASET_ID);
  assert.deepStrictEqual(data.importedRecordIdentities, []);
  assert.deepStrictEqual(data.conversations, []);
  assert.deepStrictEqual(data.messages, []);
  assert.deepStrictEqual(data.memories, []);
  assert.deepStrictEqual(data.memorySources, []);
  assert.deepStrictEqual(data.memoryRelations, []);
});

test('production archive canonicalisation follows RFC 8785 ordering and number serialisation', function () {
  const w = boot({});
  const integrity = w.Gregoir.archiveIntegrity;

  assert.ok(integrity);

  assert.strictEqual(
    integrity.canonicalize({
      z: 3,
      nested: {
        b: 2,
        a: 1
      },
      a: 1
    }),
    '{"a":1,"nested":{"a":1,"b":2},"z":3}'
  );

  assert.strictEqual(
    integrity.canonicalize({
      value: 333333333.33333329
    }),
    '{"value":333333333.3333333}'
  );

  assert.strictEqual(
    integrity.canonicalize({
      value: -0
    }),
    '{"value":0}'
  );

  assert.strictEqual(
    integrity.canonicalize({
      value: 1e30
    }),
    '{"value":1e+30}'
  );

  assert.strictEqual(
    integrity.canonicalize({
      '\uE000': 1,
      '\uD800\uDC00': 2
    }),
    '{"\uD800\uDC00":2,"\uE000":1}'
  );
});


test('production archive canonicalisation rejects invalid JSON values', function () {
  const w = boot({});
  const integrity = w.Gregoir.archiveIntegrity;

  [
    undefined,
    Infinity,
    NaN,
    function () {},
    new Date(),
    '\uD800',
    '\uDC00'
  ].forEach(function (value) {
    assert.throws(function () {
      integrity.canonicalize({
        invalid: value
      });
    });
  });

  assert.throws(function () {
    integrity.canonicalize({
      invalid: undefined
    });
  });

  assert.throws(function () {
    integrity.canonicalize([, 1]);
  });

  const circular = {};
  circular.self = circular;

  assert.throws(function () {
    integrity.canonicalize(circular);
  });
});


test('production archive digest creates and verifies SHA-512 and SHA-256', async function () {
  const w = boot({});
  const integrity = w.Gregoir.archiveIntegrity;

  const value = 'abc';

  const sha512 = await integrity.digest(value, 'sha512');
  const sha256 = await integrity.digest(value, 'sha256');

  assert.strictEqual(
    sha512,
    '60b7e079eb5dbdb674156850d75d3eae2dc16e08a70aeeb9a658fa5a7546fbc8c5f14328cf5d5321451fec7deba5258a56d81c1ac70b064facba8127da5c18e8'
  );

  assert.strictEqual(
    sha256,
    '6cc43f858fbb763301637b5af970e2a46b46f461f27e5a0f41e009c59b827b25'
  );

  assert.strictEqual(
    await integrity.verify(value, 'sha512', sha512),
    true
  );

  assert.strictEqual(
    await integrity.verify(value, 'sha256', sha256),
    true
  );

  assert.strictEqual(
    await integrity.verify(value + ' altered', 'sha512', sha512),
    false
  );

  assert.strictEqual(
    await integrity.verify(value, 'sha512', '0'.repeat(128)),
    false
  );
});


test('production archive digest rejects unsupported algorithms and malformed digests', async function () {
  const w = boot({});
  const integrity = w.Gregoir.archiveIntegrity;

  await assert.rejects(function () {
    return integrity.digest('abc', 'md5');
  });

  assert.strictEqual(
    await integrity.verify('abc', 'md5', '0'.repeat(32)),
    false
  );

  assert.strictEqual(
    await integrity.verify('abc', 'sha512', 'not-a-digest'),
    false
  );

  assert.strictEqual(
    await integrity.verify('abc', 'sha256', '0'.repeat(128)),
    false
  );
});

test('ChatGPT importer parses conversations and preserves source message payloads', function () {
  const w = boot({});

  const source = [{
    id: 'conversation-1',
    title: 'Test conversation',
    create_time: 1760000000,
    update_time: 1760000100,
    mapping: {
      node_user: {
        id: 'node_user',
        parent: null,
        children: ['node_assistant'],
        message: {
          id: 'message-user',
          author: {
            role: 'user'
          },
          create_time: 1760000001,
          content: {
            content_type: 'text',
            parts: ['Original user message']
          }
        }
      },
      node_assistant: {
        id: 'node_assistant',
        parent: 'node_user',
        children: [],
        message: {
          id: 'message-assistant',
          author: {
            role: 'assistant'
          },
          create_time: 1760000002,
          content: {
            content_type: 'text',
            parts: ['Original assistant response']
          }
        }
      }
    }
  }];

  const result = w.Gregoir.chatgptImport.parse(
    source,
    '2026-12-04T12:00:00.000Z'
  );

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.stats.conversations, 1);
  assert.strictEqual(result.stats.messages, 2);
  assert.strictEqual(result.stats.participants, 2);

  const imported = result.conversations[0];

  assert.strictEqual(
    imported.conversation.origin.sourceId,
    'conversation-1'
  );

  assert.strictEqual(
    imported.messages[0].text,
    'Original user message'
  );

  assert.strictEqual(
    imported.messages[1].text,
    'Original assistant response'
  );

  assert.strictEqual(
    imported.messages[0].origin.sourceMessageId,
    'message-user'
  );

  assert.strictEqual(
    imported.messages[0].origin.sourcePayload.message.id,
    'message-user'
  );

  assert.strictEqual(
    imported.messages[0].timestampStatus,
    'normalised'
  );
});

test('ChatGPT importer preserves special property names in conversation metadata', function () {
  const w = boot({});

  const source = JSON.parse(
    '[{"id":"metadata-prototype-test",' +
    '"title":"Metadata preservation",' +
    '"__proto__":{"preserved":"yes"},' +
    '"mapping":{}}]'
  );

  const result = w.Gregoir.chatgptImport.parse(
    source,
    '2026-12-04T12:00:00.000Z'
  );

  assert.strictEqual(result.ok, true);

  const metadata =
    result.conversations[0].conversation.origin.sourceConversationMetadata;

  assert.strictEqual(
    Object.prototype.hasOwnProperty.call(metadata, '__proto__'),
    true
  );

  assert.strictEqual(
    metadata.__proto__.preserved,
    'yes'
  );
});

test('ChatGPT importer retains every message when conversations contain branches', function () {
  const w = boot({});

  const source = [{
    id: 'branch-conversation',
    title: 'Branch test',
    mapping: {
      root: {
        id: 'root',
        message: null,
        parent: null,
        children: ['branch-a', 'branch-b']
      },
      branch_a: {
        id: 'branch-a',
        parent: 'root',
        children: [],
        message: {
          id: 'branch-message-a',
          author: { role: 'user' },
          create_time: 100,
          content: { parts: ['Branch A'] }
        }
      },
      branch_b: {
        id: 'branch-b',
        parent: 'root',
        children: [],
        message: {
          id: 'branch-message-b',
          author: { role: 'assistant' },
          create_time: 101,
          content: { parts: ['Branch B'] }
        }
      }
    }
  }];

  const result = w.Gregoir.chatgptImport.parse(
    source,
    '2026-12-04T12:00:00.000Z'
  );

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.stats.messages, 2);

  const messages = result.conversations[0].messages;

  assert.strictEqual(
    messages.map(function (message) {
      return message.text;
    }).join('|'),
    'Branch A|Branch B'
  );
});

test('ChatGPT importer preserves non-text source payloads without silently dropping messages', function () {
  const w = boot({});

  const source = [{
    id: 'multimodal-conversation',
    title: 'Multimodal test',
    mapping: {
      node: {
        id: 'node',
        parent: null,
        children: [],
        message: {
          id: 'image-message',
          author: { role: 'user' },
          content: {
            content_type: 'multimodal',
            parts: [{
              content_type: 'image',
              asset_pointer: 'original-image-reference'
            }]
          }
        }
      }
    }
  }];

  const result = w.Gregoir.chatgptImport.parse(
    source,
    '2026-12-04T12:00:00.000Z'
  );

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.stats.messages, 1);
  assert.strictEqual(result.stats.messagesWithoutPlainText, 1);

  const message = result.conversations[0].messages[0];

  assert.ok(message.text.indexOf('[Original message contains no plain text') === 0);

  assert.strictEqual(
    message.origin.sourcePayload.message.content.parts[0].asset_pointer,
    'original-image-reference'
  );

  assert.strictEqual(
    message.origin.containsNonTextContent,
    true
  );
});

test('ChatGPT importer distinguishes mixed content from messages without text', function () {
  const w = boot({});

  const source = [{
    id: 'mixed-content-conversation',
    title: 'Mixed content test',
    mapping: {
      mixed: {
        id: 'mixed',
        message: {
          id: 'mixed-message',
          author: { role: 'user' },
          content: {
            content_type: 'multimodal',
            parts: [
              'This text must be retained.',
              {
                content_type: 'image',
                asset_pointer: 'image-reference'
              }
            ]
          }
        }
      },
      empty: {
        id: 'empty',
        message: {
          id: 'empty-message',
          author: { role: 'assistant' },
          content: {
            content_type: 'text',
            parts: []
          }
        }
      },
      text: {
        id: 'text',
        message: {
          id: 'text-message',
          author: { role: 'assistant' },
          content: {
            content_type: 'text',
            parts: ['Plain text only.']
          }
        }
      }
    }
  }];

  const result = w.Gregoir.chatgptImport.parse(
    source,
    '2026-12-04T12:00:00.000Z'
  );

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.stats.messages, 3);
  assert.strictEqual(result.stats.messagesWithoutPlainText, 1);
  assert.strictEqual(result.stats.messagesWithNonTextContent, 1);

  const messages = result.conversations[0].messages;

  const mixed = messages.find(function (message) {
    return message.id.indexOf('mixed-message') !== -1;
  });

  const empty = messages.find(function (message) {
    return message.id.indexOf('empty-message') !== -1;
  });

  const plain = messages.find(function (message) {
    return message.id.indexOf('text-message') !== -1;
  });

  assert.strictEqual(
    mixed.text,
    'This text must be retained.'
  );

  assert.strictEqual(
    mixed.origin.containsNonTextContent,
    true
  );

  assert.strictEqual(
    mixed.origin.sourcePayload.message.content.parts[1].asset_pointer,
    'image-reference'
  );

  assert.strictEqual(
    empty.origin.containsNonTextContent,
    false
  );

  assert.strictEqual(
    empty.text.indexOf('[Original message contains no plain text.') === 0,
    true
  );

  assert.strictEqual(
    plain.origin.containsNonTextContent,
    false
  );

  assert.strictEqual(
    plain.text,
    'Plain text only.'
  );
});

test('ChatGPT importer rejects malformed and non-array exports', function () {
  const w = boot({});

  assert.strictEqual(
    w.Gregoir.chatgptImport.parse('{broken').reason,
    'invalid-json'
  );

  assert.strictEqual(
    w.Gregoir.chatgptImport.parse({
      id: 'not-an-array'
    }).reason,
    'expected-conversation-array'
  );

  assert.strictEqual(
    w.Gregoir.chatgptImport.parse([{
      title: 'Missing ID',
      mapping: {}
    }]).reason,
    'invalid-conversation'
  );
});

test('ChatGPT importer rejects duplicate conversation and message identities', function () {
  const w = boot({});

  const duplicateConversation = [
    {
      id: 'same-id',
      mapping: {}
    },
    {
      id: 'same-id',
      mapping: {}
    }
  ];

  assert.strictEqual(
    w.Gregoir.chatgptImport.parse(
      duplicateConversation
    ).reason,
    'duplicate-conversation-id'
  );

  const duplicateMessage = [{
    id: 'conversation-duplicate-message',
    mapping: {
      first: {
        id: 'first',
        message: {
          id: 'duplicate',
          author: { role: 'user' },
          content: { parts: ['First'] }
        }
      },
      second: {
        id: 'second',
        message: {
          id: 'duplicate',
          author: { role: 'user' },
          content: { parts: ['Second'] }
        }
      }
    }
  }];

  assert.strictEqual(
    w.Gregoir.chatgptImport.parse(
      duplicateMessage
    ).reason,
    'duplicate-message-id'
  );
});

test('ChatGPT importer produces stable source identities and timestamp uncertainty', function () {
  const w = boot({});

  const source = [{
    id: 'stable-source',
    title: 'Stable test',
    mapping: {
      node: {
        id: 'node',
        message: {
          id: 'stable-message',
          author: { role: 'user' },
          create_time: 'unknown-time',
          content: { parts: ['Preserve this'] }
        }
      }
    }
  }];

  const first = w.Gregoir.chatgptImport.parse(
    source,
    '2026-12-04T12:00:00.000Z'
  );

  const second = w.Gregoir.chatgptImport.parse(
    source,
    '2026-12-04T12:00:00.000Z'
  );

  assert.strictEqual(first.ok, true);
  assert.strictEqual(second.ok, true);

  assert.strictEqual(
    first.conversations[0].conversation.id,
    second.conversations[0].conversation.id
  );

  assert.strictEqual(
    first.conversations[0].messages[0].id,
    second.conversations[0].messages[0].id
  );

  assert.strictEqual(
    first.conversations[0].messages[0].timestampStatus,
    'invalid'
  );

  assert.strictEqual(
    first.conversations[0].messages[0].timestamp,
    null
  );
});

test('ChatGPT importer preserves structural nodes and graph relationships across combined shards', function () {
  const w = boot({});

  const combined = chatgptExportShards.shardA.concat(
    chatgptExportShards.shardB
  );

  const result = w.Gregoir.chatgptImport.parse(
    combined,
    '2026-12-04T12:00:00.000Z'
  );

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.stats.conversations, 2);
  assert.strictEqual(result.stats.messages, 3);
  assert.strictEqual(result.stats.structuralNodes, 1);

  const first = result.conversations[0];
  const graph = first.conversation.origin.sourceGraph;

  assert.deepStrictEqual(
    Array.from(graph.rootNodeIds),
    ['root']
  );

  const root = graph.nodes.find(function (node) {
    return node.sourceNodeId === 'root';
  });

  assert.ok(root);
  assert.strictEqual(root.hasMessage, false);

  assert.deepStrictEqual(
    Array.from(root.childNodeIds),
    ['branch_a', 'branch_b']
  );

  const branchA = first.messages.find(function (message) {
    return message.origin.sourceMessageId ===
      'fixture-message-a';
  });

  const branchB = first.messages.find(function (message) {
    return message.origin.sourceMessageId ===
      'fixture-message-b';
  });

  assert.ok(branchA);
  assert.ok(branchB);

  assert.strictEqual(
    branchA.origin.sourceParentNodeId,
    'root'
  );

  assert.strictEqual(
    branchB.origin.sourceParentNodeId,
    'root'
  );

  assert.strictEqual(
    branchA.origin.sourceOrder,
    1
  );

  assert.strictEqual(
    branchB.origin.sourceOrder,
    2
  );

  assert.strictEqual(
    branchB.origin.sourcePayload.message.content.parts[1].asset_pointer,
    'fixture-asset-reference'
  );

  assert.strictEqual(
    result.conversations[1].conversation.origin.sourceId,
    'fixture-second-conversation'
  );
});

test('ChatGPT importer rejects unresolved source graph references', function () {
  const w = boot({});

  const source = [{
    id: 'invalid-graph-conversation',
    mapping: {
      child: {
        id: 'child',
        parent: 'missing-parent',
        children: [],
        message: {
          id: 'invalid-graph-message',
          author: { role: 'user' },
          content: {
            content_type: 'text',
            parts: ['Fixture']
          }
        }
      }
    }
  }];

  const result = w.Gregoir.chatgptImport.parse(
    source,
    '2026-12-04T12:00:00.000Z'
  );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'invalid-source-graph');
});

test('ChatGPT importer rejects parent references missing from the parent children list', function () {
  const w = boot({});

  const result = w.Gregoir.chatgptImport.parse(
    [{
      id: 'parent-child-mismatch',
      mapping: {
        root: {
          id: 'root',
          parent: null,
          children: [],
          message: null
        },
        child: {
          id: 'child',
          parent: 'root',
          children: [],
          message: {
            id: 'mismatched-child-message',
            author: { role: 'user' },
            content: {
              content_type: 'text',
              parts: ['Fixture']
            }
          }
        }
      }
    }],
    '2026-12-04T12:00:00.000Z'
  );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'invalid-source-graph'
  );
});

test('ChatGPT importer rejects child references that disagree with the child parent', function () {
  const w = boot({});

  const result = w.Gregoir.chatgptImport.parse(
    [{
      id: 'child-parent-mismatch',
      mapping: {
        root: {
          id: 'root',
          parent: null,
          children: ['child'],
          message: null
        },
        child: {
          id: 'child',
          parent: null,
          children: [],
          message: {
            id: 'mismatched-parent-message',
            author: { role: 'user' },
            content: {
              content_type: 'text',
              parts: ['Fixture']
            }
          }
        }
      }
    }],
    '2026-12-04T12:00:00.000Z'
  );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'invalid-source-graph'
  );
});

test('ChatGPT importer reconstructs child relationships when source nodes omit children lists', function () {
  const w = boot({});

  const result = w.Gregoir.chatgptImport.parse(
    [{
      id: 'parent-only-source-graph',
      mapping: {
        root: {
          id: 'root',
          parent: null,
          message: null
        },
        child: {
          id: 'child',
          parent: 'root',
          message: {
            id: 'parent-only-message',
            author: { role: 'user' },
            content: {
              content_type: 'text',
              parts: ['Fixture']
            }
          }
        }
      }
    }],
    '2026-12-04T12:00:00.000Z'
  );

  assert.strictEqual(result.ok, true);

  const graph =
    result.conversations[0].conversation.origin.sourceGraph;

  const root = graph.nodes.find(function (node) {
    return node.sourceNodeId === 'root';
  });

  const child = graph.nodes.find(function (node) {
    return node.sourceNodeId === 'child';
  });

  assert.ok(root);
  assert.ok(child);

  assert.deepStrictEqual(
    Array.from(root.childNodeIds),
    ['child']
  );

  assert.strictEqual(
    child.parentNodeId,
    'root'
  );
});

test('ChatGPT importer reconciles the sanitised full-export structural profile', function () {
  const w = boot({});
  const source =
    chatgptExportShards.buildStructuralProfile();

  assert.strictEqual(source.length, 182);

  source.forEach(function (conversation) {
    Object.keys(conversation.mapping).forEach(
      function (nodeId) {
        assert.strictEqual(
          Object.prototype.hasOwnProperty.call(
            conversation.mapping[nodeId],
            'children'
          ),
          false
        );
      }
    );
  });

  const result = w.Gregoir.chatgptImport.parse(
    source,
    '2026-12-04T12:00:00.000Z'
  );

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.stats.conversations, 182);
  assert.strictEqual(result.stats.messages, 7491);
  assert.strictEqual(result.stats.structuralNodes, 182);
  assert.strictEqual(
    result.stats.messagesWithoutPlainText,
    3231
  );
  assert.strictEqual(
    result.stats.messagesWithNonTextContent,
    41
  );

  const messages = [];
  const graphNodes = [];
  const roots = [];
  const fanouts = Object.create(null);
  const roles = Object.create(null);

  result.conversations.forEach(function (item) {
    item.messages.forEach(function (message) {
      messages.push(message);

      roles[message.role] =
        (roles[message.role] || 0) + 1;
    });

    const graph = item.conversation.origin.sourceGraph;

    graphNodes.push.apply(graphNodes, graph.nodes);
    roots.push.apply(roots, graph.rootNodeIds);
  });

  assert.strictEqual(messages.length, 7491);
  assert.strictEqual(graphNodes.length, 7673);
  assert.strictEqual(roots.length, 182);

  assert.strictEqual(roles.assistant, 5376);
  assert.strictEqual(roles.user, 2115);

  graphNodes.forEach(function (node) {
    var childCount = node.childNodeIds.length;

    if (childCount > 0) {
      fanouts[childCount] =
        (fanouts[childCount] || 0) + 1;
    }
  });

  assert.strictEqual(fanouts[1], 7434);
  assert.strictEqual(fanouts[2], 24);
  assert.strictEqual(fanouts[3], 1);
  assert.strictEqual(fanouts[6], 1);

  const recap = messages.find(function (message) {
    return message.origin.sourcePayload.message.content
      .content_type === 'reasoning_recap';
  });

  const thoughts = messages.find(function (message) {
    return message.origin.sourcePayload.message.content
      .content_type === 'thoughts';
  });

  assert.ok(recap);
  assert.ok(thoughts);

  assert.strictEqual(
    recap.origin.sourcePayload.message.content.content,
    'Fixture reasoning recap'
  );

  assert.deepStrictEqual(
    Array.from(
      thoughts.origin.sourcePayload.message.content.thoughts
    ),
    ['Fixture thought']
  );

  assert.strictEqual(
    messages.filter(function (message) {
      return message.timestampStatus !== 'normalised';
    }).length,
    0
  );
});


test('ChatGPT shard boundary combines conversations in deterministic source order and preserves provenance', function () {
  const w = boot({});

  const first = chatgptExportShards.shardA[0];
  const second = chatgptExportShards.shardB[0];

  const result = w.Gregoir.chatgptShards.combine([
    {
      id: 'shard-000',
      conversations: [first]
    },
    {
      id: 'shard-001',
      conversations: [second]
    }
  ]);

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.stats.shards, 2);
  assert.strictEqual(result.stats.conversations, 2);

  assert.strictEqual(result.conversations[0], first);
  assert.strictEqual(result.conversations[1], second);

  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(result.provenance)),
    [
      {
        conversationId: 'fixture-branch-conversation',
        shardId: 'shard-000',
        shardIndex: 0,
        conversationIndex: 0,
        combinedIndex: 0
      },
      {
        conversationId: 'fixture-second-conversation',
        shardId: 'shard-001',
        shardIndex: 1,
        conversationIndex: 0,
        combinedIndex: 1
      }
    ]
  );

  const parsed = w.Gregoir.chatgptImport.parse(
    result.conversations,
    '2026-12-04T12:00:00.000Z'
  );

  assert.strictEqual(parsed.ok, true);
  assert.strictEqual(parsed.stats.conversations, 2);
  assert.strictEqual(parsed.stats.messages, 3);
});

test('ChatGPT shard boundary rejects duplicate conversation identities across shards', function () {
  const w = boot({});

  const conversation = chatgptExportShards.shardA[0];

  const result = w.Gregoir.chatgptShards.combine([
    {
      id: 'shard-000',
      conversations: [conversation]
    },
    {
      id: 'shard-001',
      conversations: [
        Object.assign({}, conversation)
      ]
    }
  ]);

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'duplicate-conversation-id'
  );
});

test('ChatGPT shard boundary rejects malformed shards and conversations', function () {
  const w = boot({});

  const malformedShard =
    w.Gregoir.chatgptShards.combine([
      {
        id: 'shard-000',
        conversations: {}
      }
    ]);

  assert.strictEqual(malformedShard.ok, false);
  assert.strictEqual(
    malformedShard.reason,
    'invalid-shard'
  );

  const malformedConversation =
    w.Gregoir.chatgptShards.combine([
      {
        id: 'shard-001',
        conversations: [
          {
            mapping: {}
          }
        ]
      }
    ]);

  assert.strictEqual(malformedConversation.ok, false);
  assert.strictEqual(
    malformedConversation.reason,
    'invalid-conversation'
  );
});

test('ChatGPT shard boundary rejects duplicate shard identities', function () {
  const w = boot({});

  const result = w.Gregoir.chatgptShards.combine([
    {
      id: 'duplicate-shard',
      conversations: []
    },
    {
      id: 'duplicate-shard',
      conversations: []
    }
  ]);

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'duplicate-shard-id'
  );
});

test('ChatGPT shard boundary accepts empty shards without changing source ordering', function () {
  const w = boot({});

  const conversation = chatgptExportShards.shardB[0];

  const result = w.Gregoir.chatgptShards.combine([
    {
      id: 'empty-shard',
      conversations: []
    },
    {
      id: 'populated-shard',
      conversations: [conversation]
    }
  ]);

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.stats.shards, 2);
  assert.strictEqual(result.stats.conversations, 1);
  assert.strictEqual(result.conversations[0], conversation);
  assert.strictEqual(
    result.provenance[0].shardIndex,
    1
  );
  assert.strictEqual(
    result.provenance[0].conversationIndex,
    0
  );
  assert.strictEqual(
    result.provenance[0].combinedIndex,
    0
  );
});

test('ChatGPT export manifest validates the real manifest structure and archive inventory', function () {
  const w = boot({});
  const manifest = chatgptExportManifest.buildManifest();
  const entries = chatgptExportManifest.buildEntries();

  const result =
    w.Gregoir.chatgptManifest.validateExport(
      manifest,
      entries
    );

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.version, 1);
  assert.strictEqual(result.logicalFiles, 3);
  assert.strictEqual(result.exportFiles, 4);
  assert.strictEqual(result.archiveFiles, 5);
    assert.strictEqual(
    JSON.stringify(result.unexpectedFiles),
    '[]'
  );
  assert.strictEqual(
    JSON.stringify(result.unreferencedFiles),
    '[]'
  );
});

test('ChatGPT export manifest rejects unsupported versions', function () {
  const w = boot({});
  const manifest = chatgptExportManifest.buildManifest();

  manifest.version = 2;

  const result =
    w.Gregoir.chatgptManifest.validateExport(
      manifest,
      chatgptExportManifest.buildEntries()
    );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'unsupported-manifest-version'
  );
});

test('ChatGPT export manifest rejects malformed top-level structures', function () {
  const w = boot({});

  const result =
    w.Gregoir.chatgptManifest.validateExport(
      [],
      []
    );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'invalid-manifest');
});

test('ChatGPT export manifest rejects unsafe export paths', function () {
  const w = boot({});
  const manifest = chatgptExportManifest.buildManifest();

  manifest.export_files[0].path = '../outside.json';

  const result =
    w.Gregoir.chatgptManifest.validateExport(
      manifest,
      chatgptExportManifest.buildEntries()
    );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'invalid-export-file');
});

test('ChatGPT export manifest rejects duplicate declared export paths', function () {
  const w = boot({});
  const manifest = chatgptExportManifest.buildManifest();

  manifest.export_files.push(
    Object.assign({}, manifest.export_files[0])
  );

  const result =
    w.Gregoir.chatgptManifest.validateExport(
      manifest,
      chatgptExportManifest.buildEntries()
    );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'duplicate-export-path');
});

test('ChatGPT export manifest rejects missing archive entries', function () {
  const w = boot({});
  const entries = chatgptExportManifest.buildEntries()
    .filter(function (entry) {
      return entry.path !== 'conversations-001.json';
    });

  const result =
    w.Gregoir.chatgptManifest.validateExport(
      chatgptExportManifest.buildManifest(),
      entries
    );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'missing-export-files');
  assert.strictEqual(
    JSON.stringify(result.detail.paths),
    '["conversations-001.json"]'
  );
});

test('ChatGPT export manifest rejects declared size mismatches', function () {
  const w = boot({});
  const entries = chatgptExportManifest.buildEntries();

  entries[1].sizeBytes = 99;

  const result =
    w.Gregoir.chatgptManifest.validateExport(
      chatgptExportManifest.buildManifest(),
      entries
    );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'export-file-size-mismatch'
  );
});

test('ChatGPT export manifest rejects duplicate archive entries', function () {
  const w = boot({});
  const entries = chatgptExportManifest.buildEntries();

  entries.push(Object.assign({}, entries[1]));

  const result =
    w.Gregoir.chatgptManifest.validateExport(
      chatgptExportManifest.buildManifest(),
      entries
    );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'duplicate-archive-entry'
  );
});

test('ChatGPT export manifest rejects missing manifest archive entry', function () {
  const w = boot({});
  const entries = chatgptExportManifest.buildEntries()
    .filter(function (entry) {
      return entry.path !== 'export_manifest.json';
    });

  const result =
    w.Gregoir.chatgptManifest.validateExport(
      chatgptExportManifest.buildManifest(),
      entries
    );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'missing-manifest-file');
});

test('ChatGPT export manifest validates shard counts against physical files', function () {
  const w = boot({});
  const manifest = chatgptExportManifest.buildManifest();

  manifest.logical_files['conversations.json'].shard_count = 3;

  const result =
    w.Gregoir.chatgptManifest.validateExport(
      manifest,
      chatgptExportManifest.buildEntries()
    );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'invalid-shard-count');
});

test('ChatGPT export manifest rejects logical references absent from the export inventory', function () {
  const w = boot({});
  const manifest = chatgptExportManifest.buildManifest();

  manifest.logical_files['conversations.json'].files[0] =
    'missing-conversations.json';

  const result =
    w.Gregoir.chatgptManifest.validateExport(
      manifest,
      chatgptExportManifest.buildEntries()
    );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'unknown-logical-file-reference'
  );
});

test('ChatGPT sites manifest validates its independent structure', function () {
  const w = boot({});

  const result =
    w.Gregoir.chatgptManifest.validateSitesManifest(
      chatgptExportManifest.sitesManifest
    );

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.artifacts, 0);
  assert.strictEqual(result.omissions, 0);
});

test('ChatGPT sites manifest rejects missing inventory arrays', function () {
  const w = boot({});
  const manifest = Object.assign(
    {},
    chatgptExportManifest.sitesManifest
  );

  delete manifest.redactions;

  const result =
    w.Gregoir.chatgptManifest.validateSitesManifest(
      manifest
    );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'invalid-sites-manifest-field'
  );
});


function createChatgptZipTest(entries, state) {
  const w = boot({});

  w.WritableStream = WritableStream;
  w.TextDecoder = TextDecoder;

  const setup = chatgptZipFixture.createLibrary(
    entries,
    state || {}
  );

  w.zip = setup.library;

  return {
    window: w,
    state: setup.state
  };
}

test('ChatGPT ZIP boundary reports an unavailable ZIP library', async function () {
  const w = boot({});

  const result = await w.Gregoir.chatgptZip.inspect(
    chatgptZipFixture.createFile(100)
  );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'zip-library-unavailable'
  );
});

test('ChatGPT ZIP boundary rejects invalid archive files', async function () {
  const setup = createChatgptZipTest([], {});

  const result = await setup.window.Gregoir.chatgptZip.inspect({
    size: 100
  });

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'invalid-archive-file'
  );
});

test('ChatGPT ZIP boundary rejects archives above its configured size limit', async function () {
  const setup = createChatgptZipTest([], {});

  const limits = setup.window.Gregoir.chatgptZip.limits();

  const result = await setup.window.Gregoir.chatgptZip.inspect(
    chatgptZipFixture.createFile(
      limits.maxArchiveBytes + 1
    )
  );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'archive-size-limit-exceeded'
  );
});

test('ChatGPT ZIP boundary inventories safe entries without extracting them', async function () {
  const state = {};

  const entry = chatgptZipFixture.createEntry(
    'conversations-000.json',
    '[]',
    {},
    state
  );

  const setup = createChatgptZipTest([entry], state);

  const result = await setup.window.Gregoir.chatgptZip.inspect(
    chatgptZipFixture.createFile(100)
  );

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.stats.entries, 1);
  assert.strictEqual(result.stats.files, 1);
  assert.strictEqual(result.entries.length, 1);
  assert.strictEqual(
    result.entries[0].path,
    'conversations-000.json'
  );
  assert.strictEqual(result.entries[0].sizeBytes, 2);
  assert.strictEqual(state.readerOptions.strictness, 'strict');
  assert.strictEqual(state.readerOptions.checkAmbiguity, true);
  assert.strictEqual(state.readerOptions.checkOverlappingEntry, true);
  assert.strictEqual(state.readOptions, undefined);
});

test('ChatGPT ZIP boundary rejects path traversal entries', async function () {
  const entry = chatgptZipFixture.createEntry(
    '../outside.json',
    '{}',
    {},
    {}
  );

  const setup = createChatgptZipTest([entry], {});

  const result = await setup.window.Gregoir.chatgptZip.inspect(
    chatgptZipFixture.createFile(100)
  );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'unsafe-archive-entry-path'
  );
});

test('ChatGPT ZIP boundary rejects duplicate entry paths', async function () {
  const entries = [
    chatgptZipFixture.createEntry(
      'same.json',
      '{}',
      {},
      {}
    ),
    chatgptZipFixture.createEntry(
      'same.json',
      '{}',
      {},
      {}
    )
  ];

  const setup = createChatgptZipTest(entries, {});

  const result = await setup.window.Gregoir.chatgptZip.inspect(
    chatgptZipFixture.createFile(100)
  );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'duplicate-archive-entry-path'
  );
});

test('ChatGPT ZIP boundary rejects encrypted entries', async function () {
  const entry = chatgptZipFixture.createEntry(
    'conversations.json',
    '[]',
    {
      encrypted: true
    },
    {}
  );

  const setup = createChatgptZipTest([entry], {});

  const result = await setup.window.Gregoir.chatgptZip.inspect(
    chatgptZipFixture.createFile(100)
  );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'encrypted-entry-not-supported'
  );
});

test('ChatGPT ZIP boundary rejects symbolic links', async function () {
  const entry = chatgptZipFixture.createEntry(
    'linked.json',
    '{}',
    {
      symlink: true
    },
    {}
  );

  const setup = createChatgptZipTest([entry], {});

  const result = await setup.window.Gregoir.chatgptZip.inspect(
    chatgptZipFixture.createFile(100)
  );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'symbolic-link-entry-not-supported'
  );
});

test('ChatGPT ZIP boundary rejects entries from another volume', async function () {
  const entry = chatgptZipFixture.createEntry(
    'conversations.json',
    '[]',
    {
      diskNumberStart: 1
    },
    {}
  );

  const setup = createChatgptZipTest([entry], {});

  const result = await setup.window.Gregoir.chatgptZip.inspect(
    chatgptZipFixture.createFile(100)
  );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'multi-volume-entry-not-supported'
  );
});

test('ChatGPT ZIP boundary enforces its archive entry-count limit', async function () {
  const entries = [];

  for (let i = 0; i < 10001; i++) {
    entries.push(
      chatgptZipFixture.createEntry(
        'file-' + i + '.txt',
        '',
        {},
        {}
      )
    );
  }

  const setup = createChatgptZipTest(entries, {});

  const result = await setup.window.Gregoir.chatgptZip.inspect(
    chatgptZipFixture.createFile(100)
  );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'archive-entry-limit-exceeded'
  );
});

test('ChatGPT ZIP boundary extracts JSON sequentially with integrity checks', async function () {
  const state = {};

  const entry = chatgptZipFixture.createEntry(
    'conversations-000.json',
    '{"valid":true,"text":"✓"}',
    {},
    state
  );

  const setup = createChatgptZipTest([entry], state);

  const inspected = await setup.window.Gregoir.chatgptZip.inspect(
    chatgptZipFixture.createFile(100)
  );

  assert.strictEqual(inspected.ok, true);

  const result = await inspected.readText(
    'conversations-000.json'
  );

  assert.strictEqual(result.ok, true);
  assert.strictEqual(
    JSON.parse(result.text).valid,
    true
  );
  assert.strictEqual(
    JSON.parse(result.text).text,
    '✓'
  );

  assert.strictEqual(state.readOptions.strictness, 'strict');
  assert.strictEqual(state.readOptions.checkCrc32, true);
  assert.strictEqual(state.readOptions.checkAmbiguity, true);
  assert.strictEqual(state.readOptions.checkLocalDirectory, true);
  assert.strictEqual(state.readOptions.checkLocalFilename, true);
  assert.strictEqual(state.readOptions.checkOverlappingEntry, true);
  assert.strictEqual(state.readOptions.useWebWorkers, false);

  await inspected.close();

  assert.strictEqual(state.closeCount, 1);
});

test('ChatGPT ZIP boundary rejects unsupported compression methods', async function () {
  const entry = chatgptZipFixture.createEntry(
    'conversations.json',
    '[]',
    {
      compressionMethod: 99
    },
    {}
  );

  const setup = createChatgptZipTest([entry], {});

  const inspected = await setup.window.Gregoir.chatgptZip.inspect(
    chatgptZipFixture.createFile(100)
  );

  assert.strictEqual(inspected.ok, true);

  const result = await inspected.readText(
    'conversations.json'
  );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'unsupported-compression-method'
  );
});

test('ChatGPT ZIP boundary enforces declared extraction limits before reading', async function () {
  const state = {};

  const entry = chatgptZipFixture.createEntry(
    'conversations.json',
    '12345',
    {},
    state
  );

  const setup = createChatgptZipTest([entry], state);

  const inspected = await setup.window.Gregoir.chatgptZip.inspect(
    chatgptZipFixture.createFile(100),
    {
      maxEntryBytes: 4
    }
  );

  assert.strictEqual(inspected.ok, true);

  const result = await inspected.readText(
    'conversations.json'
  );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'extraction-size-limit-exceeded'
  );
  assert.strictEqual(state.readOptions, undefined);
});

test('ChatGPT ZIP boundary enforces actual streamed output limits', async function () {
  const state = {};

  const entry = chatgptZipFixture.createEntry(
    'conversations.json',
    '12345',
    {
      uncompressedSize: 2
    },
    state
  );

  const setup = createChatgptZipTest([entry], state);

  const inspected = await setup.window.Gregoir.chatgptZip.inspect(
    chatgptZipFixture.createFile(100),
    {
      maxEntryBytes: 4,
      maxTotalExtractedBytes: 4
    }
  );

  assert.strictEqual(inspected.ok, true);

  const result = await inspected.readText(
    'conversations.json'
  );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'extraction-limit-exceeded'
  );
});

test('ChatGPT ZIP boundary prevents reads after the archive reader closes', async function () {
  const entry = chatgptZipFixture.createEntry(
    'conversations.json',
    '[]',
    {},
    {}
  );

  const setup = createChatgptZipTest([entry], {});

  const inspected = await setup.window.Gregoir.chatgptZip.inspect(
    chatgptZipFixture.createFile(100)
  );

  assert.strictEqual(inspected.ok, true);

  const closed = await inspected.close();

  assert.strictEqual(closed.ok, true);

  const result = await inspected.readText(
    'conversations.json'
  );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'archive-reader-closed'
  );
});


test('registry benchmark canonicalisation sorts object keys recursively', function () {
  const value = {
    z: 3,
    nested: {
      b: 2,
      a: 1
    },
    a: 1
  };

  assert.strictEqual(
    registryWorkload.canonicalizeForDigest(value),
    '{"a":1,"nested":{"a":1,"b":2},"z":3}'
  );
});

test('registry benchmark canonicalisation rejects unsupported values', function () {
  assert.throws(function () {
    registryWorkload.canonicalizeForDigest({
      invalid: undefined
    });
  });

  assert.throws(function () {
    registryWorkload.canonicalizeForDigest({
      invalid: Infinity
    });
  });
});


test('registry benchmark identities contain genuine SHA-512 and SHA-256 envelope digests at every workload size', function () {
  registryWorkload.WORKLOAD_SIZES.forEach(function (size) {
    const data = registryWorkload.buildWorkload(size);

    assert.strictEqual(
      data.importedRecordIdentities.length,
      size
    );

    const algorithms = {
      sha512: 0,
      sha256: 0
    };

    data.importedRecordIdentities.forEach(function (identity) {
      algorithms[identity.sourceDigestAlgorithm]++;

      const collection = identity.sourceRecordType === 'conversation'
        ? data.conversations
        : data.messages;

      let record = collection.find(function (item) {
        return item.id === identity.localRecordId;
      });

      if (!record) {
        assert.strictEqual(identity.status, 'suppressed');
        assert.strictEqual(identity.sourceRecordType, 'message');

        const suffix = identity.sourceRecordId.slice(
          identity.sourceRecordId.lastIndexOf('_') + 1
        );

        const conversationSuffix =
          identity.sourceReferences[0].recordId.slice(
            identity.sourceReferences[0].recordId.lastIndexOf('_') + 1
          );

        const messageIndex = Number(suffix);
        const conversationIndex = Number(conversationSuffix);

        record = registryWorkload.buildSourceRecord(
          'message',
          messageIndex,
          conversationIndex,
          Math.floor(messageIndex / data.conversations.length)
        );
      }

      assert.ok(record, 'Source record must exist for digest verification');

      const envelope = registryWorkload.buildSourceEnvelope(
        identity,
        record
      );

      assert.deepStrictEqual(
        Object.keys(envelope).sort(),
        ['identity', 'recordType', 'record', 'references'].sort()
      );

      assert.deepStrictEqual(
        Object.keys(envelope.identity).sort(),
        ['datasetId', 'recordId'].sort()
      );

      assert.strictEqual(
        envelope.recordType,
        identity.sourceRecordType
      );

      const independentlyCalculated = crypto
        .createHash(identity.sourceDigestAlgorithm)
        .update(
          registryWorkload.canonicalizeForDigest(envelope),
          'utf8'
        )
        .digest('hex');

      const expectedLength =
        identity.sourceDigestAlgorithm === 'sha512' ? 128 : 64;

      assert.strictEqual(independentlyCalculated.length, expectedLength);
      assert.match(independentlyCalculated, /^[0-9a-f]+$/);
      assert.strictEqual(identity.sourceDigest, independentlyCalculated);

      assert.strictEqual(
        registryWorkload.verifyIdentityDigest(identity, record),
        true
      );
    });

    if (size >= 100) {
      assert.ok(algorithms.sha512 > 0);
      assert.ok(algorithms.sha256 > 0);
    }
  });
});


test('registry benchmark digest verification detects changed records and digests', function () {
  const data = registryWorkload.buildWorkload(100);
  const identity = data.importedRecordIdentities.find(function (item) {
    return item.sourceRecordType === 'message' &&
      item.sourceDigestAlgorithm === 'sha256';
  });

  const original = data.messages.find(function (item) {
    return item.id === identity.localRecordId;
  });

  assert.ok(identity);
  assert.ok(original);

  assert.strictEqual(
    registryWorkload.verifyIdentityDigest(identity, original),
    true
  );

  const altered = Object.assign({}, original, {
    text: original.text + ' altered'
  });

  assert.strictEqual(
    registryWorkload.verifyIdentityDigest(identity, altered),
    false
  );

  const alteredIdentity = Object.assign({}, identity, {
    sourceDigest: '0'.repeat(64)
  });

  assert.strictEqual(
    registryWorkload.verifyIdentityDigest(alteredIdentity, original),
    false
  );
});


test('registry benchmark workload preserves multi-conversation identity and reference invariants', function () {
  const data = registryWorkload.buildWorkload(100);

  assert.strictEqual(data.importedRecordIdentities.length, 100);
  assert.strictEqual(data.conversations.length, 10);

  const conversationIdentities =
    data.importedRecordIdentities.filter(function (identity) {
      return identity.sourceRecordType === 'conversation';
    });

  const messageIdentities =
    data.importedRecordIdentities.filter(function (identity) {
      return identity.sourceRecordType === 'message';
    });

  assert.strictEqual(conversationIdentities.length, 10);
  assert.strictEqual(messageIdentities.length, 90);

  const conversationsById = {};
  const portableKeys = {};
  const activeIds = {};
  const suppressedIds = {};
  const algorithms = {
    sha512: 0,
    sha256: 0
  };

  conversationIdentities.forEach(function (identity) {
    assert.strictEqual(identity.status, 'active');
    assert.deepStrictEqual(identity.sourceReferences, []);

    const record = data.conversations.find(function (item) {
      return item.id === identity.localRecordId;
    });

    assert.ok(record);
    conversationsById[record.id] = true;
  });

  messageIdentities.forEach(function (identity) {
    assert.strictEqual(identity.sourceCanonicalisation, 'RFC8785');
    assert.strictEqual(identity.sourceDigestInputVersion, 1);
    assert.strictEqual(identity.sourceReferences.length, 1);

    algorithms[identity.sourceDigestAlgorithm]++;

    const reference = identity.sourceReferences[0];

    assert.strictEqual(
      reference.datasetId,
      registryWorkload.SOURCE_DATASET_ID
    );

    const sourceConversation = conversationIdentities.find(function (item) {
      return item.sourceRecordId === reference.recordId;
    });

    assert.ok(sourceConversation);
    assert.strictEqual(
      sourceConversation.localRecordId,
      reference.recordId
    );

    assert.strictEqual(
      conversationsById[reference.recordId],
      true
    );

    assert.strictEqual(
      identity.localRecordId,
      identity.sourceRecordId
    );

    const key = [
      identity.sourceDatasetId.toLowerCase(),
      identity.sourceRecordType,
      identity.sourceRecordId
    ].join('|');

    assert.strictEqual(portableKeys[key], undefined);
    portableKeys[key] = true;

    if (identity.status === 'active') {
      activeIds[identity.localRecordId] = true;
    } else {
      assert.strictEqual(identity.status, 'suppressed');
      suppressedIds[identity.localRecordId] = true;
    }
  });

  assert.ok(algorithms.sha512 > 0);
  assert.ok(algorithms.sha256 > 0);

  const sequenceByConversation = {};

  data.messages.forEach(function (message) {
    assert.strictEqual(
      activeIds[message.id],
      true
    );

    assert.strictEqual(
      suppressedIds[message.id],
      undefined
    );

    assert.strictEqual(
      conversationsById[message.conversationId],
      true
    );

    if (!sequenceByConversation[message.conversationId]) {
      sequenceByConversation[message.conversationId] = [];
    }

    sequenceByConversation[message.conversationId].push(
      message.sequence
    );
  });

  conversationIdentities.forEach(function (identity) {
    assert.ok(
      data.messages.some(function (message) {
        return message.conversationId === identity.localRecordId;
      }),
      'Every benchmark conversation must contain at least one active message'
    );
  });
    
  Object.keys(sequenceByConversation).forEach(function (conversationId) {
    const sequences = sequenceByConversation[conversationId];

    assert.deepStrictEqual(
      sequences,
      sequences.slice().sort(function (a, b) {
        return a - b;
      })
    );

    assert.strictEqual(
      new Set(sequences).size,
      sequences.length
    );
  });

  Object.keys(activeIds).forEach(function (id) {
    assert.strictEqual(
      data.messages.filter(function (message) {
        return message.id === id;
      }).length,
      1
    );
  });

  Object.keys(suppressedIds).forEach(function (id) {
    assert.strictEqual(
      data.messages.some(function (message) {
        return message.id === id;
      }),
      false
    );
  });

  assert.ok(Object.keys(sequenceByConversation).length > 1);
});


test('registry benchmark workload preserves exact records through JSON round-trip', function () {
  const original = registryWorkload.buildWorkload(500);
  const serialized = JSON.stringify(original);
  const restored = JSON.parse(serialized);

  assert.deepStrictEqual(restored, original);
  assert.strictEqual(
    restored.importedRecordIdentities.length,
    500
  );

  assert.strictEqual(
    restored.messages[0].text,
    original.messages[0].text
  );

  assert.strictEqual(
    restored.messages[restored.messages.length - 1].text,
    original.messages[original.messages.length - 1].text
  );
});

test('registry benchmark generator scales to the largest planned workload', function () {
  const data = registryWorkload.buildWorkload(10000);

  assert.strictEqual(
    data.importedRecordIdentities.length,
    10000
  );

  assert.strictEqual(
    data.importedRecordIdentities.filter(function (identity) {
      return identity.status === 'suppressed';
    }).length > 0,
    true
  );

  assert.strictEqual(
    data.importedRecordIdentities.filter(function (identity) {
      return identity.status === 'active';
    }).length > 0,
    true
  );
});

test('registry benchmark records pass the actual schema-v3 store validator', function () {
  const projection =
    registryWorkload.buildSchemaV3Projection(100);

  const raw = JSON.stringify(projection);
  const w = boot({
    'gregoir.v1': raw
  });

  const loaded = w.Gregoir.store.load();

  assert.strictEqual(loaded.corrupt, undefined);
  assert.strictEqual(loaded.schemaVersion, 3);
  assert.strictEqual(
    loaded.conversations.length,
    projection.conversations.length
  );
  assert.strictEqual(
    loaded.messages.length,
    projection.messages.length
  );

  assert.strictEqual(
    loaded.messages[0].text,
    projection.messages[0].text
  );

  assert.strictEqual(
    loaded.messages[loaded.messages.length - 1].text,
    projection.messages[projection.messages.length - 1].text
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    raw
  );
});

test('registry benchmark schema-v3 projection rejects invalid message relationships', function () {
  const mutations = [
    function (data) {
      data.messages[0].conversationId = 'missing-conversation';
    },
    function (data) {
      data.messages[0].author.participantId = 'missing-participant';
    },
    function (data) {
      const first = data.messages[0];
    
      const sameConversation = data.messages.find(function (message, index) {
        return index > 0 &&
          message.conversationId === first.conversationId;
      });
    
      assert.ok(sameConversation);
    
      sameConversation.sequence = first.sequence;
    }
  ];

  mutations.forEach(function (mutate) {
    const projection =
      registryWorkload.buildSchemaV3Projection(100);

    mutate(projection);

    const raw = JSON.stringify(projection);
    const w = boot({
      'gregoir.v1': raw
    });

    const loaded = w.Gregoir.store.load();

    assert.strictEqual(loaded.corrupt, true);
    assert.strictEqual(
      w.localStorage.getItem('gregoir.v1'),
      raw
    );
  });
});

test('talk interface loads and attaches its submit handler', function () {
  const app = bootTalk();

  assert.strictEqual(typeof app.Gregoir.talk.init, 'function');
  assert.strictEqual(
    typeof app.elements['talk-form'].dispatch,
    'function'
  );
});

test('composer starts in Keep mode', function () {
  const app = bootTalk();

  assert.strictEqual(
    app.elements['talk-mode-keep'].attributes['aria-pressed'],
    'true'
  );

  assert.strictEqual(
    app.elements['talk-mode-ask'].attributes['aria-pressed'],
    'false'
  );

  assert.strictEqual(
    app.elements['talk-input'].placeholder,
    'Write something to remember…'
  );
});

test('switching composer modes updates the selected state', function () {
  const app = bootTalk();

  app.elements['talk-mode-ask'].click();

  assert.strictEqual(
    app.elements['talk-mode-keep'].attributes['aria-pressed'],
    'false'
  );

  assert.strictEqual(
    app.elements['talk-mode-ask'].attributes['aria-pressed'],
    'true'
  );

  assert.strictEqual(
    app.elements['talk-input'].placeholder,
    'Ask about something you have saved…'
  );

  app.elements['talk-mode-keep'].click();

  assert.strictEqual(
    app.elements['talk-mode-keep'].attributes['aria-pressed'],
    'true'
  );

  assert.strictEqual(
    app.elements['talk-mode-ask'].attributes['aria-pressed'],
    'false'
  );
});

test('Keep mode saves question-shaped text without asking', function () {
  const app = bootTalk();
  const text = 'Where did I put the spare key?';

  app.elements['talk-input'].value = text;

  app.elements['talk-form'].dispatch('submit', {
    preventDefault: function () {}
  });

  const saved = app.calls.find(function (call) {
    return call.type === 'save';
  });

  assert.ok(saved);
  assert.strictEqual(saved.entry.text, text);

  assert.strictEqual(
    app.calls.some(function (call) {
      return call.type === 'answer';
    }),
    false
  );
});

test('Keep mode files a tax deadline without sending it to Ask', function () {
  const app = bootTalk();
  const text = 'Do my taxes by Friday';

  app.elements['talk-input'].value = text;

  app.elements['talk-form'].dispatch('submit', {
    preventDefault: function () {}
  });

  assert.ok(app.calls.some(function (call) {
    return call.type === 'save' && call.entry.text === text;
  }));

  assert.strictEqual(
    app.calls.some(function (call) {
      return call.type === 'answer';
    }),
    false
  );
});

test('Ask mode searches a boiler-service question without filing it', function () {
  const app = bootTalk();
  const text = 'Is boiler service due in March?';

  app.elements['talk-mode-ask'].click();
  app.elements['talk-input'].value = text;

  app.elements['talk-form'].dispatch('submit', {
    preventDefault: function () {}
  });

  assert.ok(app.calls.some(function (call) {
    return call.type === 'answer' && call.question === text;
  }));

  assert.strictEqual(
    app.calls.some(function (call) {
      return call.type === 'save';
    }),
    false
  );
});

test('Ask mode searches statement-shaped text without filing it', function () {
  const app = bootTalk();
  const text = 'The spare key is in the kitchen drawer';

  app.elements['talk-mode-ask'].click();
  app.elements['talk-input'].value = text;

  app.elements['talk-form'].dispatch('submit', {
    preventDefault: function () {}
  });

  assert.ok(app.calls.some(function (call) {
    return call.type === 'answer' && call.question === text;
  }));

  assert.strictEqual(
    app.calls.some(function (call) {
      return call.type === 'save';
    }),
    false
  );
});

test('missed questions show Keep this instead and Not now choices', function () {
  const app = bootTalk();
  const input = app.elements['talk-input'];
  const confirm = app.elements.confirm;

  app.elements['talk-mode-ask'].click();
  input.value = 'Where did I put the spare key?';

  app.elements['talk-form'].dispatch('submit', {
    preventDefault: function () {}
  });

  assert.strictEqual(input.disabled, true);
  assert.strictEqual(confirm.hidden, false);
  assert.strictEqual(confirm.children.length, 2);
  assert.strictEqual(confirm.children[0].textContent, 'Keep this instead');
  assert.strictEqual(confirm.children[1].textContent, 'Not now');

  assert.ok(app.calls.some(function (call) {
    return call.type === 'logUnanswered';
  }));
});


test('Keep this instead files the original missed question', function () {
  const app = bootTalk();
  const input = app.elements['talk-input'];
  const confirm = app.elements.confirm;
  const original = 'Where did I put the spare key?';

  app.elements['talk-mode-ask'].click();
  input.value = original;

  app.elements['talk-form'].dispatch('submit', {
    preventDefault: function () {}
  });

  confirm.children[0].click();

  const saved = app.calls.find(function (call) {
    return call.type === 'save';
  });

  assert.ok(saved);
  assert.strictEqual(saved.entry.text, original);
  assert.strictEqual(saved.entry.room, 'notes');
  assert.strictEqual(input.value, '');
  assert.strictEqual(input.disabled, false);
  assert.strictEqual(confirm.hidden, true);

  assert.ok(app.calls.some(function (call) {
    return call.type === 'renderRooms';
  }));

  assert.ok(app.calls.some(function (call) {
    return call.type === 'refreshPanels';
  }));
});


test('Not now cancels a missed question without saving it', function () {
  const app = bootTalk();
  const input = app.elements['talk-input'];
  const confirm = app.elements.confirm;
  const original = 'Where did I put the spare key?';

  app.elements['talk-mode-ask'].click();
  input.value = original;

  app.elements['talk-form'].dispatch('submit', {
    preventDefault: function () {}
  });

  confirm.children[1].click();

  assert.strictEqual(
    app.calls.some(function (call) {
      return call.type === 'save';
    }),
    false
  );

  assert.strictEqual(input.value, original);
  assert.strictEqual(input.disabled, false);
  assert.strictEqual(confirm.hidden, true);
});


test('Keep this instead preserves text when storage fails', function () {
  const app = bootTalk();
  const input = app.elements['talk-input'];
  const original = 'Where did I put the spare key?';

  app.saveResult = false;
  app.elements['talk-mode-ask'].click();
  input.value = original;

  app.elements['talk-form'].dispatch('submit', {
    preventDefault: function () {}
  });

  app.elements.confirm.children[0].click();

  assert.strictEqual(input.value, original);
  assert.strictEqual(input.disabled, false);
  assert.strictEqual(app.elements.confirm.hidden, true);

  assert.ok(app.calls.some(function (call) {
    return call.type === 'say' &&
      call.message.indexOf("couldn't save") !== -1;
  }));
});


test('answered questions without a miss do not show filing choices', function () {
  const app = bootTalk();

  app.answerResult = {
    answer: 'Your spare key is in the kitchen drawer.',
    missed: false,
    sources: []
  };

  app.elements['talk-mode-ask'].click();
  app.elements['talk-input'].value = 'Where is my spare key?';

  app.elements['talk-form'].dispatch('submit', {
    preventDefault: function () {}
  });

  assert.strictEqual(app.elements.confirm.hidden, true);
  assert.strictEqual(app.elements.confirm.children.length, 0);
  assert.strictEqual(app.elements['talk-input'].disabled, false);
});


test('source selection confirms the chosen saved entry', function () {
  const app = bootTalk();
  const question = 'Where is my spare key?';

  app.elements['talk-mode-ask'].click();
  app.answerResult = {
    answer: 'I found a possible match.',
    missed: false,
    sources: [{
      id: 'spare-key',
      text: 'My spare key is in the kitchen drawer.',
      room: 'notes',
      created: '2026-10-01T10:00:00.000Z'
    }]
  };

  app.elements['talk-input'].value = question;

  app.elements['talk-form'].dispatch('submit', {
    preventDefault: function () {}
  });

  const source = app.elements['answer-sources'].children[2].children[0];

  assert.ok(source);
  source.dispatch('keydown', {
    key: 'Enter',
    preventDefault: function () {}
  });

  const confirmation = app.calls.find(function (call) {
    return call.type === 'confirmSource';
  });

  assert.ok(confirmation);
  assert.strictEqual(confirmation.question, question);
  assert.strictEqual(confirmation.id, 'spare-key');
  assert.strictEqual(source.classList.contains('chosen'), true);
});


test('source selection supports Space as a keyboard action', function () {
  const app = bootTalk();

  app.elements['talk-mode-ask'].click();
  app.answerResult = {
    answer: 'I found a possible match.',
    missed: false,
    sources: [{
      id: 'passport',
      text: 'My passport is in the safe.',
      room: 'notes',
      created: '2026-10-01T10:00:00.000Z'
    }]
  };

  app.elements['talk-input'].value = 'Where is my passport?';

  app.elements['talk-form'].dispatch('submit', {
    preventDefault: function () {}
  });

  const source = app.elements['answer-sources'].children[2].children[0];

  source.dispatch('keydown', {
    key: ' ',
    preventDefault: function () {}
  });

  assert.ok(app.calls.some(function (call) {
    return call.type === 'confirmSource' &&
      call.id === 'passport';
  }));
});

test('opening Ask evidence navigates to the saved entry without confirming it', function () {
  const app = bootTalk();

  app.elements['talk-mode-ask'].click();
  app.answerResult = {
    answer: 'Your passport is in the safe.',
    missed: false,
    sources: [{
      id: 'passport',
      text: 'My passport is in the safe.',
      room: 'notes',
      created: '2026-10-01T10:00:00.000Z'
    }]
  };

  app.elements['talk-input'].value = 'Where is my passport?';

  app.elements['talk-form'].dispatch('submit', {
    preventDefault: function () {}
  });

  const item = app.elements['answer-sources'].children[2];
  const openButton = item.children[1];

  assert.strictEqual(openButton.textContent, 'Open memory');

  openButton.click();

  assert.ok(app.calls.some(function (call) {
    return call.type === 'openEntry' &&
      call.room === 'notes' &&
      call.id === 'passport';
  }));

  assert.strictEqual(
    app.calls.some(function (call) {
      return call.type === 'confirmSource';
    }),
    false
  );
});

test('Enter submits a question from the talk input', function () {
  const app = bootTalk();
  const input = app.elements['talk-input'];

  app.elements['talk-mode-ask'].click();
  input.value = 'Where is my passport?';

  let prevented = false;

  input.dispatch('keydown', {
    key: 'Enter',
    shiftKey: false,
    isComposing: false,
    keyCode: 13,
    preventDefault: function () {
      prevented = true;
    }
  });

  assert.strictEqual(prevented, true);

  assert.ok(app.calls.some(function (call) {
    return call.type === 'answer' &&
      call.question === 'Where is my passport?';
  }));
});


test('Enter does not submit while text composition is active', function () {
  const app = bootTalk();
  const input = app.elements['talk-input'];

  app.elements['talk-mode-ask'].click();
  input.value = 'Where is my passport?';
  input.dispatch('compositionstart');

  let prevented = false;

  input.dispatch('keydown', {
    key: 'Enter',
    shiftKey: false,
    isComposing: true,
    keyCode: 229,
    preventDefault: function () {
      prevented = true;
    }
  });

  assert.strictEqual(prevented, false);

  assert.strictEqual(
    app.calls.some(function (call) {
      return call.type === 'answer';
    }),
    false
  );
});


test('Shift Enter keeps its normal multiline behaviour', function () {
  const app = bootTalk();
  const input = app.elements['talk-input'];

  input.value = 'A note that continues';

  let prevented = false;

  input.dispatch('keydown', {
    key: 'Enter',
    shiftKey: true,
    isComposing: false,
    keyCode: 13,
    preventDefault: function () {
      prevented = true;
    }
  });

  assert.strictEqual(prevented, false);

  assert.strictEqual(
    app.calls.some(function (call) {
      return call.type === 'answer' || call.type === 'save';
    }),
    false
  );
});

test('ask modules are loaded once and before ask.js', function () {
  const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');

  const modules = [
    'js/ask/ask-text.js',
    'js/ask/ask-people.js',
    'js/ask/ask-person-answer.js',
    'js/ask/ask-results.js',
    'js/ask/ask-match.js',
    'js/ask/ask-match-resolution.js',
    'js/ask/ask-ranking.js',
    'js/ask/ask-match-context.js',
    'js/ask/ask-facts.js',
    'js/ask/ask-fact-answer.js',
    'js/ask/ask-date-text.js',
    'js/ask/ask-date-filter.js',
    'js/ask/ask-date-intent.js',
    'js/ask/ask-date-overview.js',
    'js/ask/ask-date-answer.js',
    'js/ask/ask-location-answer.js',
    'js/ask/ask-money-intent.js',
    'js/ask/ask-money-answer.js',
    'js/ask/ask-money-format.js',
    'js/ask/ask-question-intent.js',
    'js/ask/ask-room-intent.js',
    'js/ask/ask-query.js',
    'js/ask/ask-aliases.js',
    'js/ask/ask-learning.js',
    'js/ask/ask-answer-flow.js'
  ];

  const askTag = '<script src="js/ask/ask.js"></script>';
  const askPosition = html.indexOf(askTag);

  assert.ok(askPosition !== -1, 'ask.js must be loaded');
  assert.strictEqual(
    html.indexOf(askTag, askPosition + askTag.length),
    -1,
    'ask.js must not be loaded more than once'
  );

  let previousPosition = -1;

  modules.forEach(function (src) {
    const tag = '<script src="' + src + '"></script>';
    const first = html.indexOf(tag);

    assert.ok(first !== -1, src + ' must be loaded');
    assert.strictEqual(
      html.indexOf(tag, first + tag.length),
      -1,
      src + ' must not be loaded more than once'
    );
    assert.ok(
      first < askPosition,
      src + ' must load before ask.js'
    );
    assert.ok(
      first > previousPosition,
      src + ' must load after the preceding module'
    );

    previousPosition = first;
  });
});

test('schema-v3 migration preflight accepts clean schema-v2 data without writing', function () {
  const initial = stored([
    {
      id: 'preflight-memory',
      text: 'Original memory remains unchanged',
      room: 'notes',
      created: ago(1)
    }
  ]);

  const originalRaw = initial['gregoir.v1'];
  const w = boot(initial);

  w.Gregoir.store.load();

  const result = w.Gregoir.store.schemaV3MigrationPreflight();

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.sourceVersion, 2);
  assert.strictEqual(result.targetVersion, 3);
  assert.strictEqual(result.emptyStore, false);

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    originalRaw
  );

  assert.strictEqual(
    w.Gregoir.store.data().schemaVersion,
    2
  );

  assert.strictEqual(
    w.Gregoir.store.recoveryCopies().length,
    0
  );
});

test('schema-v3 migration preflight accepts a fresh empty installation without writing', function () {
  const w = boot({});

  w.Gregoir.store.load();

  const result = w.Gregoir.store.schemaV3MigrationPreflight();

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.sourceVersion, 2);
  assert.strictEqual(result.targetVersion, 3);
  assert.strictEqual(result.emptyStore, true);

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    null
  );

  assert.strictEqual(
    w.Gregoir.store.data().schemaVersion,
    3
  );
});

test('schema-v3 migration preflight rejects unsafe data without replacing the original', function () {
  const initial = stored([]);
  const parsed = JSON.parse(initial['gregoir.v1']);

  parsed.conversations = [
    { id: 'unsupported-existing-record' }
  ];

  initial['gregoir.v1'] = JSON.stringify(parsed);

  const originalRaw = initial['gregoir.v1'];
  const w = boot(initial);

  w.Gregoir.store.load();

  const result = w.Gregoir.store.schemaV3MigrationPreflight();

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'unsafe-state');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    originalRaw
  );

  assert.strictEqual(
    w.Gregoir.store.data().corrupt,
    true
  );

  const copies = w.Gregoir.store.recoveryCopies();

  assert.strictEqual(copies.length, 1);
  assert.strictEqual(
    w.localStorage.getItem(copies[0].key),
    originalRaw
  );
});

test('schema-v3 migration preflight rejects storage changed by another tab', function () {
  const w = boot(stored([
    {
      id: 'conflict-memory',
      text: 'Original memory',
      room: 'notes',
      created: ago(1)
    }
  ]));

  w.Gregoir.store.load();

  const newerRaw = JSON.stringify({
    schemaVersion: 2,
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
  });

  w.localStorage.setItem('gregoir.v1', newerRaw);

  const result = w.Gregoir.store.schemaV3MigrationPreflight();

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'conflict');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    newerRaw
  );
});

test('schema-v3 migration preflight rejects read-only tabs', function () {
  const w = boot(stored([]));

  w.Gregoir.store.load();
  w.Gregoir.store.setWriteMode('readonly');

  const result = w.Gregoir.store.schemaV3MigrationPreflight();

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'readonly');

  assert.strictEqual(
    w.Gregoir.store.data().schemaVersion,
    2
  );
});

test('schema-v3 migration commits a clean v2 record and preserves its exact original', function () {
  const initial = stored([
    {
      id: 'migration-memory',
      text: 'Preserve this original text exactly',
      room: 'notes',
      created: ago(1)
    }
  ]);

  const originalRaw = initial['gregoir.v1'];
  const w = boot(initial);

  w.Gregoir.store.load();

  const result = w.Gregoir.store.migrateSchemaV3();

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.sourceVersion, 2);
  assert.strictEqual(result.targetVersion, 3);
  assert.strictEqual(result.recoveryCopyPreserved, true);

  const migratedRaw = w.localStorage.getItem('gregoir.v1');
  const migrated = JSON.parse(migratedRaw);

  assert.strictEqual(migrated.schemaVersion, 3);
  assert.strictEqual(
    migrated.entries[0].text,
    'Preserve this original text exactly'
  );

  assert.deepStrictEqual(
    migrated.conversations,
    []
  );

  assert.deepStrictEqual(
    migrated.messages,
    []
  );

  assert.deepStrictEqual(
    migrated.memories,
    []
  );

  assert.deepStrictEqual(
    migrated.memorySources,
    []
  );

  assert.deepStrictEqual(
    migrated.memoryRelations,
    []
  );

  assert.strictEqual(
    w.Gregoir.store.data().schemaVersion,
    3
  );

  const copies = w.Gregoir.store.recoveryCopies();

  assert.strictEqual(copies.length, 1);
  assert.strictEqual(
    w.localStorage.getItem(copies[0].key),
    originalRaw
  );
});

test('schema-v3 migration creates a fresh schema-v3 store without a recovery copy', function () {
  const w = boot({});

  w.Gregoir.store.load();

  const result = w.Gregoir.store.migrateSchemaV3();

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.recoveryCopyPreserved, false);

  const saved = JSON.parse(
    w.localStorage.getItem('gregoir.v1')
  );

  assert.strictEqual(saved.schemaVersion, 3);
  assert.deepStrictEqual(saved.conversations, []);
  assert.deepStrictEqual(saved.messages, []);
  assert.deepStrictEqual(saved.memories, []);
  assert.deepStrictEqual(saved.memorySources, []);
  assert.deepStrictEqual(saved.memoryRelations, []);
});

test('schema-v3 migration refuses unsafe data without changing the original or legacy migration state', function () {
  const initial = stored([
    {
      id: 'unsafe-migration',
      text: 'Original record',
      room: 'notes',
      created: ago(1)
    }
  ]);

  const parsed = JSON.parse(initial['gregoir.v1']);
  parsed.entries.push(null);
  initial['gregoir.v1'] = JSON.stringify(parsed);

  const originalRaw = initial['gregoir.v1'];
  const w = boot(initial);

  w.Gregoir.store.load();

  const result = w.Gregoir.store.migrateSchemaV3();

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'unsafe-state');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    originalRaw
  );

  assert.strictEqual(
    w.Gregoir.store.migrationBlocked(),
    false
  );
});

test('schema-v3 migration refuses a changed primary record without overwriting it', function () {
  const w = boot(stored([
    {
      id: 'migration-conflict',
      text: 'Original record',
      room: 'notes',
      created: ago(1)
    }
  ]));

  w.Gregoir.store.load();

  const changedRaw = JSON.stringify({
    schemaVersion: 2,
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
  });

  w.localStorage.setItem('gregoir.v1', changedRaw);

  const result = w.Gregoir.store.migrateSchemaV3();

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'conflict');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    changedRaw
  );
});

test('schema-v3 migration refuses read-only mode without writing', function () {
  const initial = stored([]);
  const originalRaw = initial['gregoir.v1'];
  const w = boot(initial);

  w.Gregoir.store.load();
  w.Gregoir.store.setWriteMode('readonly');

  const result = w.Gregoir.store.migrateSchemaV3();

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'readonly');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    originalRaw
  );

  assert.strictEqual(
    w.Gregoir.store.migrationBlocked(),
    false
  );
});

function stored(entries, learned, ask) {
  return {
    'gregoir.v1': JSON.stringify({
      schemaVersion: 2,
      entries: entries || [],
      learned: learned || {},
      customRooms: [],
      ask: ask || { aliases: [], boosts: {}, unanswered: [] },
      conversations: [],
      messages: [],
      memories: [],
      memorySources: [],
      memoryRelations: []
    })
  };
}

function installSuccessfulFileReader(w) {
  w.FileReader = function () {
    this.readAsText = function (file) {
      this.result = file.content;
      this.onload();
    };
  };
}

test('loading migrates legacy pound-string amounts without changing entry text', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [
        {
          id: 'legacy-pound',
          text: 'Car repair £2,500.50',
          room: 'notes',
          amount: '£2,500.50',
          amounts: [2500.5],
          created: ago(1)
        },
        {
          id: 'invalid-amount',
          text: 'Malformed amount entry',
          room: 'notes',
          amount: '12.50',
          created: ago(2)
        },
        {
          id: 'legacy-without-price',
          text: 'Old entry without a price',
          room: 'notes',
          amount: '£99',
          created: ago(3)
        },
        {
          id: 'malformed-decimal',
          text: 'Malformed price £12.345',
          room: 'notes',
          amount: '£12.345',
          created: ago(4)
        }
      ],
      learned: {},
      customRooms: [],
      ask: { aliases: [], boosts: {}, unanswered: [] }
    })
  });

  w.Gregoir.store.load();

  const entries = w.Gregoir.store.data().entries;

  assert.strictEqual(entries.length, 3);

  const legacy = entries.find(function (entry) {
    return entry.id === 'legacy-pound';
  });

  assert.ok(legacy);
  assert.strictEqual(legacy.amount, 2500.5);
  assert.strictEqual(legacy.text, 'Car repair £2,500.50');

  const withoutPrice = entries.find(function (entry) {
    return entry.id === 'legacy-without-price';
  });

  assert.ok(withoutPrice);
  assert.strictEqual(withoutPrice.amount, null);
  assert.strictEqual(withoutPrice.text, 'Old entry without a price');

  const malformed = entries.find(function (entry) {
    return entry.id === 'malformed-decimal';
  });

  assert.ok(malformed);
  assert.strictEqual(malformed.amount, null);
  assert.strictEqual(malformed.text, 'Malformed price £12.345');
});

test('loading malformed entries does not discard valid neighbours', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [
        { id: 'first', text: 'First valid memory', room: 'notes' },
        null,
        [],
        { text: 'Missing ID', room: 'notes' },
        { id: 'blank-text', text: '   ', room: 'notes' },
        { id: 'missing-room', text: 'Missing room' },
        { id: 'second', text: 'Second valid memory', room: 'ideas' }
      ],
      learned: {},
      customRooms: [],
      ask: { aliases: [], boosts: {}, unanswered: [] }
    })
  });

  w.Gregoir.store.load();

  const entries = w.Gregoir.store.data().entries;

  assert.strictEqual(entries.length, 2);
  assert.strictEqual(entries[0].id, 'first');
  assert.strictEqual(entries[1].id, 'second');

  assert.strictEqual(w.Gregoir.store.data().rejectedEntries, 5);
  assert.strictEqual(w.Gregoir.store.data().recoveryCopySaved, true);

  const recoveryKeys = Object.keys(w.localStorage._).filter(function (key) {
    return key.indexOf('gregoir.v1.recovery.') === 0;
  });

  assert.strictEqual(recoveryKeys.length, 1);
  assert.strictEqual(
    w.localStorage._[recoveryKeys[0]],
    w.localStorage._['gregoir.v1']
  );
});

test('reloading unchanged corrupt data reuses its existing recovery copy', function () {
  const raw = '{broken json';
  const w = boot({
    'gregoir.v1': raw
  });

  vm.runInContext(
    'Date.now = function () { return 123456; };',
    w
  );

  w.Gregoir.store.load();
  w.Gregoir.store.load();

  const copies = w.Gregoir.store.recoveryCopies();

  assert.strictEqual(copies.length, 1);
  assert.strictEqual(copies[0].kind, 'corrupt');
  assert.strictEqual(
    w.localStorage._[copies[0].key],
    raw
  );

  assert.strictEqual(
    w.Gregoir.store.data().corruptCopySaved,
    true
  );
});


test('different corrupt data still receives a separate recovery copy', function () {
  const firstRaw = '{broken json A';
  const secondRaw = '{broken json B';

  assert.strictEqual(firstRaw.length, secondRaw.length);

  const w = boot({
    'gregoir.v1': firstRaw
  });

  vm.runInContext(
    'Date.now = function () { return 123456; };',
    w
  );

  w.Gregoir.store.load();

  w.localStorage.setItem('gregoir.v1', secondRaw);

  w.Gregoir.store.load();

  const copies = w.Gregoir.store.recoveryCopies();

  assert.strictEqual(copies.length, 2);

  assert.strictEqual(
    JSON.stringify(copies.map(function (copy) {
      return w.localStorage._[copy.key];
    }).sort()),
    JSON.stringify([firstRaw, secondRaw].sort())
  );
});

test('protected recovery creation stops at the copy-count limit without deleting existing copies', function () {
  const originalRaw = '{new corrupt data}';

  const storage = {
    'gregoir.v1': originalRaw,
    'gregoir.v1.recovery.legacy': 'legacy-protected-copy'
  };

  for (let i = 1; i <= 9; i++) {
    storage['gregoir.v1.corrupt.' + (1000 + i)] =
      'existing-corrupt-' + i;
  }

  const w = boot(storage);

  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.store.data().corrupt, true);
  assert.strictEqual(
    w.Gregoir.store.data().corruptCopySaved,
    false
  );
  assert.strictEqual(
    w.Gregoir.store.data().corruptCopyLimitReached,
    true
  );

  assert.strictEqual(
    w.Gregoir.store.recoveryCopies().length,
    10
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    originalRaw
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1.recovery.legacy'),
    'legacy-protected-copy'
  );

  for (let i = 1; i <= 9; i++) {
    assert.strictEqual(
      w.localStorage.getItem(
        'gregoir.v1.corrupt.' + (1000 + i)
      ),
      'existing-corrupt-' + i
    );
  }
});


test('protected recovery creation stops before exceeding the estimated byte limit', function () {
  const originalRaw = '{new corrupt data}';
  const existingLargeCopy =
    'x'.repeat(5 * 1024 * 1024);

  const w = boot({
    'gregoir.v1': originalRaw,
    'gregoir.v1.corrupt.1000': existingLargeCopy
  });

  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.data().corruptCopySaved,
    false
  );
  assert.strictEqual(
    w.Gregoir.store.data().corruptCopyLimitReached,
    true
  );

  assert.strictEqual(
    w.Gregoir.store.recoveryCopies().length,
    1
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    originalRaw
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1.corrupt.1000'),
    existingLargeCopy
  );
});


test('an existing identical corrupt copy is reused even at the protected-copy limit', function () {
  const originalRaw = '{same corrupt data}';

  const storage = {
    'gregoir.v1': originalRaw,
    'gregoir.v1.corrupt.1000': originalRaw
  };

  for (let i = 1; i <= 9; i++) {
    storage['gregoir.v1.corrupt.' + (2000 + i)] =
      'existing-' + i;
  }

  const w = boot(storage);

  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.data().corruptCopySaved,
    true
  );

  assert.strictEqual(
    w.Gregoir.store.data().corruptCopyLimitReached,
    undefined
  );

  assert.strictEqual(
    w.Gregoir.store.recoveryCopies().length,
    10
  );
});

test('reloading unchanged partially rejected data reuses its recovery copy', function () {
  const raw = JSON.stringify({
    entries: [
      { id: 'valid', text: 'Keep this memory', room: 'notes' },
      null
    ],
    learned: {},
    customRooms: [],
    ask: { aliases: [], boosts: {}, unanswered: [] }
  });

  const w = boot({
    'gregoir.v1': raw
  });

  vm.runInContext(
    'Date.now = function () { return 123456; };',
    w
  );

  w.Gregoir.store.load();
  w.Gregoir.store.load();

  const copies = w.Gregoir.store.recoveryCopies();

  assert.strictEqual(copies.length, 1);
  assert.strictEqual(copies[0].kind, 'recovery');
  assert.strictEqual(
    w.localStorage._[copies[0].key],
    raw
  );

  assert.strictEqual(
    w.Gregoir.store.data().recoveryCopySaved,
    true
  );
});

test('partially rejected data is preserved when recovery inventory inspection fails', function () {
  const raw = JSON.stringify({
    entries: [
      { id: 'valid', text: 'Keep this memory', room: 'notes' },
      null
    ],
    learned: {},
    customRooms: [],
    ask: { aliases: [], boosts: {}, unanswered: [] }
  });

  const w = boot({
    'gregoir.v1': raw,
    'gregoir.v1.recovery.100': raw
  });

  vm.runInContext(
    'Date.now = function () { return 123456; };',
    w
  );

  Object.defineProperty(w.localStorage, 'length', {
    get: function () {
      throw new Error('simulated storage enumeration failure');
    }
  });

  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.data().recoveryCopySaved,
    true
  );

  assert.strictEqual(
    w.Gregoir.store.data().recoveryBlocked,
    false
  );

  assert.strictEqual(
    w.localStorage._['gregoir.v1.recovery.100'],
    raw
  );

  assert.strictEqual(
    w.localStorage._['gregoir.v1.recovery.123456'],
    raw
  );
});


test('corrupt-copy creation fails closed when inventory inspection fails', function () {
  const raw = '{broken json';

  const w = boot({
    'gregoir.v1': raw,
    'gregoir.v1.corrupt.100': raw
  });

  vm.runInContext(
    'Date.now = function () { return 123456; };',
    w
  );

  Object.defineProperty(w.localStorage, 'length', {
    get: function () {
      throw new Error('simulated storage enumeration failure');
    }
  });

  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.data().corrupt,
    true
  );

  assert.strictEqual(
    w.Gregoir.store.data().corruptCopySaved,
    false
  );

  assert.strictEqual(
    w.localStorage._['gregoir.v1'],
    raw
  );

  assert.strictEqual(
    w.localStorage._['gregoir.v1.corrupt.100'],
    raw
  );

  assert.strictEqual(
    w.localStorage._['gregoir.v1.corrupt.123456'],
    undefined
  );
});

test('different partially rejected data retains separate recovery copies', function () {
  const firstRaw = JSON.stringify({
    entries: [null],
    marker: 'first'
  });

  const secondRaw = JSON.stringify({
    entries: [null],
    marker: 'second'
  });

  const w = boot({
    'gregoir.v1': firstRaw
  });

  vm.runInContext(
    'Date.now = function () { return 123456; };',
    w
  );

  w.Gregoir.store.load();

  w.localStorage.setItem('gregoir.v1', secondRaw);

  w.Gregoir.store.load();

  const copies = w.Gregoir.store.recoveryCopies();

  assert.strictEqual(copies.length, 2);

  assert.strictEqual(
    JSON.stringify(copies.map(function (copy) {
      return w.localStorage._[copy.key];
    }).sort()),
    JSON.stringify([firstRaw, secondRaw].sort())
  );
});

test('recovery copies can be discovered after reloading storage', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [
        { id: 'valid', text: 'Keep this memory', room: 'notes' }
      ]
    }),
    'gregoir.v1.recovery.100': '{"entries":[null]}',
    'gregoir.v1.corrupt.200': '{broken json'
  });

  w.Gregoir.store.load();

  const copies = w.Gregoir.store.recoveryCopies();

  assert.strictEqual(copies.length, 2);

  assert.strictEqual(copies[0].key, 'gregoir.v1.corrupt.200');
  assert.strictEqual(copies[0].kind, 'corrupt');
  assert.strictEqual(copies[1].key, 'gregoir.v1.recovery.100');
  assert.strictEqual(copies[1].kind, 'recovery');

  assert.strictEqual(w.Gregoir.store.exportRecoveryCopy('gregoir.v1'), false);
  assert.strictEqual(w.Gregoir.store.exportRecoveryCopy('gregoir.v1.recovery.missing'), false);
  assert.strictEqual(w.Gregoir.store.exportRecoveryCopy(123), false);
  assert.strictEqual(w.Gregoir.store.exportRecoveryCopy({}), false);
});

test('recovery copies are ordered by numeric timestamp and collision suffix', function () {
  const w = boot({
    'gregoir.v1.recovery.1000': 'older',
    'gregoir.v1.recovery.2000': 'newer',
    'gregoir.v1.corrupt.2000.9': 'ninth',
    'gregoir.v1.corrupt.2000.10': 'tenth'
  });

  const copies = w.Gregoir.store.recoveryCopies();

  assert.strictEqual(
    JSON.stringify(copies.map(function (copy) {
      return copy.key;
    })),
    JSON.stringify([
      'gregoir.v1.corrupt.2000.10',
      'gregoir.v1.corrupt.2000.9',
      'gregoir.v1.recovery.2000',
      'gregoir.v1.recovery.1000'
    ])
  );

  assert.strictEqual(copies[0].timestamp, 2000);
  assert.strictEqual(copies[0].sequence, 10);
  assert.strictEqual(copies[0].kind, 'corrupt');
  assert.strictEqual(copies[2].sequence, 0);
});

test('recovery deletion requires external verification and a listed copy', function () {
  const w = boot({
    'gregoir.v1': 'primary-data',
    'gregoir.v1.recovery.1000': 'recovery-data',
    'gregoir.v1.corrupt.2000': 'corrupt-data'
  });

  const key = 'gregoir.v1.recovery.1000';

  assert.strictEqual(
    w.Gregoir.store.deleteRecoveryCopy(key, ''),
    false
  );

  assert.strictEqual(
    w.Gregoir.store.deleteRecoveryCopy(key, 'wrong phrase'),
    false
  );

  assert.strictEqual(
    w.Gregoir.store.deleteRecoveryCopy('gregoir.v1', 'VERIFIED EXTERNAL COPY'),
    false
  );

  assert.strictEqual(
    w.localStorage.getItem(key),
    'recovery-data'
  );

  assert.strictEqual(
    w.Gregoir.store.deleteRecoveryCopy(key, 'VERIFIED EXTERNAL COPY'),
    true
  );

  assert.strictEqual(
    w.localStorage.getItem(key),
    null
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    'primary-data'
  );
});

test('recovery deletion fails closed when inventory cannot be inspected', function () {
  const w = boot({
    'gregoir.v1.recovery.1000': 'preserved-data'
  });

  Object.defineProperty(w.localStorage, 'length', {
    get: function () {
      throw new Error('simulated inventory failure');
    }
  });

  assert.strictEqual(
    w.Gregoir.store.deleteRecoveryCopy(
      'gregoir.v1.recovery.1000',
      'VERIFIED EXTERNAL COPY'
    ),
    false
  );

  assert.strictEqual(
    w.localStorage._['gregoir.v1.recovery.1000'],
    'preserved-data'
  );
});

test('recovery deletion reports failure when browser refuses removal', function () {
  const w = boot({
    'gregoir.v1.recovery.1000': 'preserved-data'
  });

  const originalRemove = w.localStorage.removeItem;

  w.localStorage.removeItem = function (key) {
    if (key === 'gregoir.v1.recovery.1000') {
      throw new Error('simulated removal failure');
    }

    return originalRemove.call(this, key);
  };

  assert.strictEqual(
    w.Gregoir.store.deleteRecoveryCopy(
      'gregoir.v1.recovery.1000',
      'VERIFIED EXTERNAL COPY'
    ),
    false
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1.recovery.1000'),
    'preserved-data'
  );
});

test('recovery retention keeps the 20 newest ordinary copies', function () {
  const storage = {
    'gregoir.v1': JSON.stringify({
      entries: [],
      learned: {},
      customRooms: [],
      ask: { aliases: [], boosts: {}, unanswered: [] }
    })
  };

  for (let i = 1; i <= 25; i++) {
    storage['gregoir.v1.recovery.' + (1000 + i)] = 'copy-' + i;
  }

  const w = boot(storage);

  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.preserveCurrentRecoveryCopy(),
    true
  );

  const copies = w.Gregoir.store.recoveryCopies();

  assert.strictEqual(copies.length, 20);

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1.recovery.1001'),
    null
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1.recovery.1005'),
    null
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1.recovery.1006'),
    null
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1.recovery.1007'),
    'copy-7'
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1.recovery.1025'),
    'copy-25'
  );

  assert.ok(
    copies.some(function (copy) {
      return w.localStorage.getItem(copy.key) ===
        w.localStorage.getItem('gregoir.v1');
    })
  );
});

test('recovery retention never deletes corrupt-data copies', function () {
  const storage = {
    'gregoir.v1': JSON.stringify({
      entries: [],
      learned: {},
      customRooms: [],
      ask: { aliases: [], boosts: {}, unanswered: [] }
    }),
    'gregoir.v1.corrupt.100': '{original corrupt data}'
  };

  for (let i = 1; i <= 22; i++) {
    storage['gregoir.v1.recovery.' + (2000 + i)] = 'copy-' + i;
  }

  const w = boot(storage);

  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.preserveCurrentRecoveryCopy(),
    true
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1.corrupt.100'),
    '{original corrupt data}'
  );

  assert.strictEqual(
    w.Gregoir.store.recoveryCopies().filter(function (copy) {
      return copy.kind === 'corrupt';
    }).length,
    1
  );

  assert.strictEqual(
    w.Gregoir.store.recoveryCopies().filter(function (copy) {
      return copy.kind === 'recovery';
    }).length,
    20
  );
});

test('recovery retention protects the copy matching current saved data', function () {
  const currentRaw = JSON.stringify({
    entries: [],
    learned: {},
    customRooms: [],
    ask: { aliases: [], boosts: {}, unanswered: [] }
  });

  const storage = {
    'gregoir.v1': currentRaw,
    'gregoir.v1.recovery.100': currentRaw
  };

  for (let i = 1; i <= 21; i++) {
    storage['gregoir.v1.recovery.' + (3000 + i)] = 'copy-' + i;
  }

  const w = boot(storage);

  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.preserveCurrentRecoveryCopy(),
    true
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1.recovery.100'),
    currentRaw
  );

  assert.strictEqual(
    w.Gregoir.store.recoveryCopies().length,
    21
  );
});

test('failed recovery creation never prunes existing copies', function () {
  const storage = {
    'gregoir.v1': JSON.stringify({
      entries: [],
      learned: {},
      customRooms: [],
      ask: { aliases: [], boosts: {}, unanswered: [] }
    })
  };

  for (let i = 1; i <= 22; i++) {
    storage['gregoir.v1.recovery.' + (4000 + i)] = 'copy-' + i;
  }

  const w = boot(storage);

  w.Gregoir.store.load();

  w.localStorage.failWrites = true;

  assert.strictEqual(
    w.Gregoir.store.preserveCurrentRecoveryCopy(),
    false
  );

  assert.strictEqual(
    w.Gregoir.store.recoveryCopies().length,
    22
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1.recovery.4001'),
    'copy-1'
  );
});

test('recovery creation uses the next collision suffix without overwriting copies', function () {
  const currentRaw = JSON.stringify({
    entries: [],
    learned: {},
    customRooms: [],
    ask: { aliases: [], boosts: {}, unanswered: [] }
  });

  const w = boot({
    'gregoir.v1': currentRaw,
    'gregoir.v1.recovery.5000': 'first existing copy',
    'gregoir.v1.recovery.5000.1': 'second existing copy'
  });

  w.Date = class extends Date {
    static now() {
      return 5000;
    }
  };

  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.preserveCurrentRecoveryCopy(),
    true
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1.recovery.5000'),
    'first existing copy'
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1.recovery.5000.1'),
    'second existing copy'
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1.recovery.5000.2'),
    currentRaw
  );
});

test('recovery preservation succeeds when automatic cleanup fails', function () {
  const currentRaw = JSON.stringify({
    entries: [],
    learned: {},
    customRooms: [],
    ask: { aliases: [], boosts: {}, unanswered: [] }
  });

  const storage = {
    'gregoir.v1': currentRaw
  };

  for (let i = 1; i <= 21; i++) {
    storage['gregoir.v1.recovery.' + (6000 + i)] = 'copy-' + i;
  }

  const w = boot(storage);

  w.Date = class extends Date {
    static now() {
      return 5000;
    }
  };

  w.Gregoir.store.load();

  w.localStorage.failRemovals = true;

  assert.strictEqual(
    w.Gregoir.store.preserveCurrentRecoveryCopy(),
    true
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1.recovery.5000'),
    currentRaw
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1.recovery.6001'),
    'copy-1'
  );

  assert.strictEqual(
    w.Gregoir.store.recoveryCopies().length,
    22
  );
});

test('recovery inventory retains malformed legacy keys without misdating them', function () {
  const w = boot({
    'gregoir.v1.recovery.not-a-date': 'legacy',
    'gregoir.v1.corrupt.2000': 'valid'
  });

  const copies = w.Gregoir.store.recoveryCopies();

  assert.strictEqual(copies.length, 2);
  assert.strictEqual(copies[0].timestamp, 2000);
  assert.strictEqual(copies[1].timestamp, null);
  assert.strictEqual(copies[1].key, 'gregoir.v1.recovery.not-a-date');
});


test('recovery inventory estimates protected copy storage without counting ordinary copies', function () {
  const w = boot({
    'gregoir.v1.corrupt.2000': 'bad',
    'gregoir.v1.recovery.not-a-date': 'legacy-data',
    'gregoir.v1.recovery.1000': 'ordinary'
  });

  const copies = w.Gregoir.store.recoveryCopies();

  assert.strictEqual(copies.length, 3);

  const protectedCopies = copies.filter(function (copy) {
    return copy.protected;
  });

  assert.strictEqual(protectedCopies.length, 2);

  assert.strictEqual(
    protectedCopies.reduce(function (total, copy) {
      return total + copy.estimatedBytes;
    }, 0),
    28
  );

  assert.strictEqual(copies[0].protected, true);
  assert.strictEqual(copies[0].estimatedBytes, 6);
  assert.strictEqual(copies[1].protected, false);
  assert.strictEqual(copies[1].estimatedBytes, 16);
  assert.strictEqual(copies[2].protected, true);
  assert.strictEqual(copies[2].estimatedBytes, 22);
});

test('recovery inventory fails closed when a copy cannot be read', function () {
  const w = boot({
    'gregoir.v1.corrupt.2000': 'preserved data'
  });

  w.localStorage.getItem = function () {
    throw new Error('simulated recovery-copy read failure');
  };

  assert.strictEqual(
    w.Gregoir.store.recoveryCopies(),
    null
  );
});


test('recovery discovery reports an unavailable inventory when storage enumeration fails', function () {
  const w = boot({
    'gregoir.v1.recovery.100': 'preserved data'
  });

  Object.defineProperty(w.localStorage, 'length', {
    get: function () {
      throw new Error('simulated storage enumeration failure');
    }
  });

  assert.strictEqual(
    w.Gregoir.store.recoveryCopies(),
    null
  );

  assert.strictEqual(
    w.Gregoir.store.exportRecoveryCopy(),
    false
  );

  assert.strictEqual(
    w.localStorage._['gregoir.v1.recovery.100'],
    'preserved data'
  );
});

test('loading rejected entries reports when recovery backup fails', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [
        { id: 'valid', text: 'Keep this memory', room: 'notes' },
        null
      ]
    })
  });

  w.localStorage.failWrites = true;
  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.store.data().entries.length, 1);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'valid');
  assert.strictEqual(w.Gregoir.store.data().rejectedEntries, 1);
  assert.strictEqual(w.Gregoir.store.data().recoveryCopySaved, false);

  const recoveryKeys = Object.keys(w.localStorage._).filter(function (key) {
    return key.indexOf('gregoir.v1.recovery.') === 0;
  });

  assert.strictEqual(recoveryKeys.length, 0);
  assert.strictEqual(w.Gregoir.store.data().recoveryBlocked, true);

  const originalRaw = w.localStorage._['gregoir.v1'];

  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'recovery');

  assert.strictEqual(
    w.localStorage._['gregoir.v1'],
    originalRaw
  );  
});

test('loading accepts and normalises valid saved custom rooms', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [],
      customRooms: [
        {
          id: 'custom_garden',
          name: 'Garden',
          icon: '🌱'
        }
      ]
    })
  });

  w.Gregoir.store.load();

  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(w.Gregoir.store.data().customRooms)),
    [
      {
        id: 'custom_garden',
        name: 'Garden',
        icon: 'sprout'
      }
    ]
  );

  assert.strictEqual(
    w.Gregoir.store.data().rejectedCustomRooms,
    undefined
  );

  assert.strictEqual(
    w.Gregoir.store.data().recoveryCopySaved,
    undefined
  );
});


test('loading rejects malformed custom rooms and preserves the original record', function () {
  const originalRaw = JSON.stringify({
    entries: [
      {
        id: 'valid-entry',
        text: 'Keep this memory',
        room: 'notes'
      }
    ],
    customRooms: [
      {
        id: 'custom_garden',
        name: 'Garden',
        icon: 'sprout'
      },
      {
        id: 'custom_garden',
        name: 'Duplicate garden',
        icon: 'star'
      }
    ]
  });

  const w = boot({
    'gregoir.v1': originalRaw
  });

  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.data().customRooms.length,
    1
  );

  assert.strictEqual(
    w.Gregoir.store.data().customRooms[0].id,
    'custom_garden'
  );

  assert.strictEqual(
    w.Gregoir.store.data().rejectedCustomRooms,
    true
  );

  assert.strictEqual(
    w.Gregoir.store.data().recoveryCopySaved,
    true
  );

  assert.strictEqual(
    w.Gregoir.store.data().recoveryBlocked,
    false
  );

  const copies = w.Gregoir.store.recoveryCopies();

  assert.strictEqual(copies.length, 1);
  assert.strictEqual(copies[0].kind, 'recovery');
  assert.strictEqual(
    w.localStorage._[copies[0].key],
    originalRaw
  );

  assert.strictEqual(
    w.Gregoir.store.data().entries[0].id,
    'valid-entry'
  );
});


test('loading locks changes when invalid custom rooms cannot be preserved', function () {
  const originalRaw = JSON.stringify({
    entries: [],
    customRooms: [
      {
        id: 'invalid room id',
        name: 'Garden',
        icon: 'sprout'
      }
    ]
  });

  const w = boot({
    'gregoir.v1': originalRaw
  });

  w.localStorage.failWrites = true;
  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.data().rejectedCustomRooms,
    true
  );

  assert.strictEqual(
    w.Gregoir.store.data().customRooms.length,
    0
  );

  assert.strictEqual(
    w.Gregoir.store.data().recoveryCopySaved,
    false
  );

  assert.strictEqual(
    w.Gregoir.store.data().recoveryBlocked,
    true
  );

  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'recovery');

  assert.strictEqual(
    w.localStorage._['gregoir.v1'],
    originalRaw
  );
});

test('search requires every meaningful query word to match', function () {
  const w = boot(stored([
    {
      id: 'garden',
      text: 'Garden maintenance notes',
      room: 'notes',
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('garden insurance');

  assert.strictEqual(result.total, 0);
  assert.deepStrictEqual(Array.from(result.results), []);
});

test('search combines saved text and tags to match a complete query', function () {
  const w = boot(stored([
    {
      id: 'boiler-service',
      text: 'Service is due in March',
      room: 'notes',
      tags: ['boiler', 'annual'],
      created: ago(1)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('boiler service');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results[0].entry.id, 'boiler-service');
});


test('search combines room IDs and saved text to match a complete query', function () {
  const w = boot(stored([
    {
      id: 'insurance-task',
      text: 'Renew insurance before Friday',
      room: 'todo',
      created: ago(1)
    },
    {
      id: 'insurance-note',
      text: 'Insurance documents are in the folder',
      room: 'notes',
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('todo insurance');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results[0].entry.id, 'insurance-task');
});


test('search does not return an entry when one meaningful term is missing across all fields', function () {
  const w = boot(stored([
    {
      id: 'insurance-task',
      text: 'Renew insurance before Friday',
      room: 'todo',
      tags: ['boiler', 'annual'],
      created: ago(1)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('todo insurance boiler service');

  assert.strictEqual(result.total, 0);
  assert.deepStrictEqual(Array.from(result.results), []);
});

test('search includes saved tags when matching entries', function () {
  const w = boot(stored([
    {
      id: 'holiday',
      text: 'Prepare the suitcase',
      room: 'notes',
      tags: ['holiday', 'packing'],
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('holiday');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results[0].entry.id, 'holiday');
});

test('search includes room names and IDs when matching entries', function () {
  const w = boot(stored([
    {
      id: 'task-room',
      text: 'Renew insurance',
      room: 'todo',
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('todo');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results[0].entry.id, 'task-room');
});

test('search does not reuse one saved word to satisfy multiple terms', function () {
  const w = boot(stored([
    {
      id: 'boiler',
      text: 'Boiler maintenance is due',
      room: 'notes',
      created: ago(1)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('boil boiler');

  assert.strictEqual(result.total, 0);
  assert.deepStrictEqual(Array.from(result.results), []);
});


test('search matches overlapping prefixes to separate words regardless of query order', function () {
  const w = boot(stored([
    {
      id: 'keys',
      text: 'Keyboard and key are in the drawer',
      room: 'notes',
      created: ago(1)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('key keyboard');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results[0].entry.id, 'keys');
});


test('search ignores repeated copies of the same query word', function () {
  const w = boot(stored([
    {
      id: 'boiler',
      text: 'Boiler maintenance is due',
      room: 'notes',
      created: ago(1)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('boiler boiler');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results[0].entry.id, 'boiler');
});


test('search matches common irregular plurals', function () {
  const w = boot(stored([
    {
      id: 'buses',
      text: 'The buses stop outside',
      room: 'notes',
      created: ago(1)
    },
    {
      id: 'leaves',
      text: 'The leaves are in the garden',
      room: 'notes',
      created: ago(2)
    },
    {
      id: 'knives',
      text: 'The knives are in the kitchen drawer',
      room: 'notes',
      created: ago(3)
    }
  ]));

  w.Gregoir.store.load();

  const cases = [
    { query: 'bus', id: 'buses' },
    { query: 'leaf', id: 'leaves' },
    { query: 'knife', id: 'knives' }
  ];

  cases.forEach(function (item) {
    const result = w.Gregoir.search.find(item.query);

    assert.strictEqual(
      result.total,
      1,
      'Expected "' + item.query + '" to find its plural form'
    );

    assert.strictEqual(result.results[0].entry.id, item.id);
  });
});


test('search supports incomplete final words', function () {
  const w = boot(stored([
    {
      id: 'passport',
      text: 'Passport is in the top drawer',
      room: 'notes',
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('passpor');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results[0].entry.id, 'passport');
});

test('search rejects queries containing no meaningful words', function () {
  const w = boot(stored([
    {
      id: 'kitchen',
      text: 'Kitchen supplies are in the cupboard',
      room: 'notes',
      created: ago(1)
    }
  ]));

  w.Gregoir.store.load();

  const cases = ['a', 'i', 'in', 'to', 'of'];

  cases.forEach(function (query) {
    const result = w.Gregoir.search.find(query);

    assert.strictEqual(
      result.tooShort,
      true,
      'Expected "' + query + '" to be rejected as a non-meaningful query'
    );

    assert.strictEqual(result.total, 0);
    assert.strictEqual(result.results.length, 0);
  });
});


test('search supports useful two-character prefixes', function () {
  const w = boot(stored([
    {
      id: 'boiler',
      text: 'Boiler service is due in March',
      room: 'notes',
      created: ago(2)
    },
    {
      id: 'box',
      text: 'Storage box is in the spare room',
      room: 'notes',
      created: ago(1)
    },
    {
      id: 'garden',
      text: 'Garden maintenance is due in April',
      room: 'notes',
      created: ago(3)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('bo');

  assert.strictEqual(result.tooShort, false);
  assert.strictEqual(result.total, 2);

  const ids = result.results.map(function (item) {
    return item.entry.id;
  });

  assert.ok(ids.includes('boiler'));
  assert.ok(ids.includes('box'));
  assert.ok(!ids.includes('garden'));
});


test('search ranks exact words above longer words sharing the prefix', function () {
  const w = boot(stored([
    {
      id: 'keyboard',
      text: 'Spare keyboard is in the desk drawer',
      room: 'notes',
      created: ago(1)
    },
    {
      id: 'key',
      text: 'Spare key is in the blue tin',
      room: 'notes',
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('spare key');

  assert.strictEqual(result.total, 2);

  assert.strictEqual(
    result.results[0].entry.id,
    'key',
    'The exact word match should rank above the longer prefix match'
  );
});

test('search matches common plural queries to singular saved words', function () {
  const w = boot(stored([
    {
      id: 'spare-key',
      text: 'Spare key is in the blue tin',
      room: 'notes',
      created: ago(3)
    },
    {
      id: 'battery',
      text: 'Rechargeable battery is in the kitchen drawer',
      room: 'notes',
      created: ago(2)
    },
    {
      id: 'storage-box',
      text: 'Important papers are in the storage box',
      room: 'notes',
      created: ago(1)
    }
  ]));

  w.Gregoir.store.load();

  const keys = w.Gregoir.search.find('spare keys');
  const batteries = w.Gregoir.search.find('batteries');
  const boxes = w.Gregoir.search.find('boxes');

  assert.strictEqual(keys.total, 1);
  assert.strictEqual(keys.results[0].entry.id, 'spare-key');

  assert.strictEqual(batteries.total, 1);
  assert.strictEqual(batteries.results[0].entry.id, 'battery');

  assert.strictEqual(boxes.total, 1);
  assert.strictEqual(boxes.results[0].entry.id, 'storage-box');
});

test('search matches singular queries to common plural saved words', function () {
  const w = boot(stored([
    {
      id: 'keys',
      text: 'Spare keys are in the blue tin',
      room: 'notes',
      created: ago(8)
    },
    {
      id: 'batteries',
      text: 'Rechargeable batteries are in the kitchen drawer',
      room: 'notes',
      created: ago(7)
    },
    {
      id: 'boxes',
      text: 'Storage boxes are in the cupboard',
      room: 'notes',
      created: ago(6)
    },
    {
      id: 'stories',
      text: 'Favourite stories for bedtime',
      room: 'notes',
      created: ago(5)
    },
    {
      id: 'watches',
      text: 'Old watches are in the jewellery cabinet',
      room: 'notes',
      created: ago(4)
    },
    {
      id: 'brushes',
      text: 'Paint brushes are in the garage',
      room: 'notes',
      created: ago(3)
    },
    {
      id: 'classes',
      text: 'Swimming classes are on Tuesdays',
      room: 'notes',
      created: ago(2)
    },
    {
      id: 'buzzes',
      text: 'The doorbell buzzes twice',
      room: 'notes',
      created: ago(1)
    }
  ]));

  w.Gregoir.store.load();

  const cases = [
    ['key', 'keys'],
    ['battery', 'batteries'],
    ['box', 'boxes'],
    ['story', 'stories'],
    ['watch', 'watches'],
    ['brush', 'brushes'],
    ['class', 'classes'],
    ['buzz', 'buzzes']
  ];

  cases.forEach(function (item) {
    const result = w.Gregoir.search.find(item[0]);

    assert.strictEqual(
      result.total,
      1,
      'Expected "' + item[0] + '" to find its plural entry'
    );

    assert.strictEqual(
      result.results[0].entry.id,
      item[1]
    );
  });
});

test('search matches common irregular plurals in both directions', function () {
  const cases = [
    ['people', 'person'],
    ['person', 'people'],
    ['children', 'child'],
    ['child', 'children'],
    ['men', 'man'],
    ['man', 'men'],
    ['women', 'woman'],
    ['woman', 'women'],
    ['feet', 'foot'],
    ['foot', 'feet'],
    ['teeth', 'tooth'],
    ['tooth', 'teeth'],
    ['mice', 'mouse'],
    ['mouse', 'mice'],
    ['buses', 'bus'],
    ['bus', 'buses'],
    ['leaves', 'leaf'],
    ['leaf', 'leaves'],
    ['wives', 'wife'],
    ['wife', 'wives'],
    ['knives', 'knife'],
    ['knife', 'knives'],
    ['wolves', 'wolf'],
    ['wolf', 'wolves'],
    ['loaves', 'loaf'],
    ['loaf', 'loaves'],
    ['halves', 'half'],
    ['half', 'halves'],
    ['geese', 'goose'],
    ['goose', 'geese'],
    ['oxen', 'ox'],
    ['ox', 'oxen'],
    ['dice', 'die'],
    ['die', 'dice'],
    ['indices', 'index'],
    ['index', 'indices'],
    ['criteria', 'criterion'],
    ['criterion', 'criteria'],
    ['phenomena', 'phenomenon'],
    ['phenomenon', 'phenomena'],
    ['cacti', 'cactus'],
    ['cactus', 'cacti'],
    ['fungi', 'fungus'],
    ['fungus', 'fungi'],
    ['analyses', 'analysis'],
    ['analysis', 'analyses'],
    ['diagnoses', 'diagnosis'],
    ['diagnosis', 'diagnoses']
  ];

  cases.forEach(function (item) {
    const w = boot(stored([
      {
        id: 'irregular-plural',
        text: 'Remember the ' + item[1] + ' detail',
        room: 'notes',
        created: ago(1)
      }
    ]));

    w.Gregoir.store.load();

    const result = w.Gregoir.search.find(item[0]);

    assert.strictEqual(
      result.total,
      1,
      'Expected "' + item[0] + '" to find "' + item[1] + '"'
    );

    assert.strictEqual(
      result.results[0].entry.id,
      'irregular-plural'
    );
  });
});

test('search does not apply plural stemming to common non-plural words', function () {
  const w = boot(stored([
    {
      id: 'new-lamp',
      text: 'A new lamp is on the desk',
      room: 'notes',
      created: ago(1)
    },
    {
      id: 'series',
      text: 'The television series starts on Friday',
      room: 'notes',
      created: ago(2)
    },
    {
      id: 'thimble',
      text: 'A thimble sits beside the path',
      room: 'notes',
      created: ago(3)
    },
    {
      id: 'thunder',
      text: 'Thunder was heard overnight',
      room: 'notes',
      created: ago(4)
    },
    {
      id: 'length',
      text: 'The length of the shelf is one metre',
      room: 'notes',
      created: ago(5)
    },
    {
      id: 'chaotic',
      text: 'The room became chaotic',
      room: 'notes',
      created: ago(6)
    },
    {
      id: 'ethology',
      text: 'Read about animal ethology',
      room: 'notes',
      created: ago(7)
    },
    {
      id: 'biannual',
      text: 'The biannual review is in June',
      room: 'notes',
      created: ago(8)
    }
  ]));

  w.Gregoir.store.load();

  const cases = [
    ['news', 0],
    ['series', 1],
    ['this', 0],
    ['thus', 0],
    ['lens', 0],
    ['chaos', 0],
    ['ethos', 0],
    ['bias', 0]
  ];

  cases.forEach(function (item) {
    const result = w.Gregoir.search.find(item[0]);

    assert.strictEqual(
      result.total,
      item[1],
      'Unexpected plural stemming result for "' + item[0] + '"'
    );
  });
});

test('search ignores stop words and duplicate query words', function () {
  const w = boot(stored([
    {
      id: 'garden',
      text: 'Garden maintenance notes',
      room: 'notes',
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('the garden garden');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results[0].entry.id, 'garden');

  const empty = w.Gregoir.search.find('the and to');

  assert.strictEqual(empty.tooShort, true);
  assert.strictEqual(empty.total, 0);
});

test('search prioritises an exact phrase over separate word matches', function () {
  const w = boot(stored([
    {
      id: 'separate',
      text: 'Passport information and a drawer inventory',
      room: 'notes',
      created: ago(1)
    },
    {
      id: 'phrase',
      text: 'Passport drawer',
      room: 'notes',
      created: ago(10)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('passport drawer');

  assert.strictEqual(result.total, 2);
  assert.strictEqual(result.results[0].entry.id, 'phrase');
});

test('search uses newest entries to break equal relevance scores', function () {
  const w = boot(stored([
    {
      id: 'older',
      text: 'Passport information',
      room: 'notes',
      created: ago(10)
    },
    {
      id: 'newer',
      text: 'Passport details',
      room: 'notes',
      created: ago(1)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('passport');

  assert.strictEqual(result.total, 2);
  assert.strictEqual(result.results[0].entry.id, 'newer');
  assert.strictEqual(result.results[1].entry.id, 'older');
});

test('search is case-insensitive and normalises punctuation', function () {
  const w = boot(stored([
    {
      id: 'punctuation',
      text: 'The PASSPORT, drawer and spare-key details.',
      room: 'notes',
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('PASSPORT, SPARE-KEY');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results[0].entry.id, 'punctuation');
});

test('search normalises apostrophes without losing the matching word', function () {
  const w = boot(stored([
    {
      id: 'apostrophe',
      text: "Charles' mother's spare key",
      room: 'notes',
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('mothers key');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results[0].entry.id, 'apostrophe');
});

test('search supports pound amounts and numeric terms', function () {
  const w = boot(stored([
    {
      id: 'payment',
      text: 'Paid £125 for the replacement passport',
      room: 'notes',
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const amount = w.Gregoir.search.find('£125');
  const number = w.Gregoir.search.find('125');

  assert.strictEqual(amount.total, 1);
  assert.strictEqual(amount.results[0].entry.id, 'payment');

  assert.strictEqual(number.total, 1);
  assert.strictEqual(number.results[0].entry.id, 'payment');
});

test('search matches prefixes only at the beginning of a word', function () {
  const w = boot(stored([
    {
      id: 'carpet',
      text: 'Buy a new carpet',
      room: 'notes',
      created: ago(2)
    },
    {
      id: 'scarlet',
      text: 'Scarlet paint colour',
      room: 'notes',
      created: ago(1)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('car');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results[0].entry.id, 'carpet');
});

test('search ignores single-character words when meaningful words exist', function () {
  const w = boot(stored([
    {
      id: 'key',
      text: 'I need a spare key',
      room: 'notes',
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('a key');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results[0].entry.id, 'key');
});

test('search can match words across text tags and room fields', function () {
  const w = boot(stored([
    {
      id: 'cross-field',
      text: 'Keep the important document safe',
      room: 'todo',
      tags: ['passport'],
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('document passport todo');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results[0].entry.id, 'cross-field');
});

test('search ranks exact word matches above prefix-only matches', function () {
  const w = boot(stored([
    {
      id: 'prefix',
      text: 'Keyboard replacement',
      room: 'notes',
      created: ago(2)
    },
    {
      id: 'exact',
      text: 'Replacement key',
      room: 'notes',
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('key');

  assert.strictEqual(result.total, 2);
  assert.strictEqual(result.results[0].entry.id, 'exact');
});

test('search returns every match rather than applying the display limit', function () {
  const entries = [];

  for (let i = 0; i < 15; i++) {
    entries.push({
      id: 'search-result-' + i,
      text: 'Passport information record ' + i,
      room: 'notes',
      created: ago(i + 1)
    });
  }

  const w = boot(stored(entries));
  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('passport');

  assert.strictEqual(result.total, 15);
  assert.strictEqual(result.results.length, 15);
});

test('search reports punctuation-only queries as too short', function () {
  const w = boot(stored([
    {
      id: 'entry',
      text: 'A saved memory',
      room: 'notes',
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('!?.,');

  assert.strictEqual(result.tooShort, true);
  assert.strictEqual(result.total, 0);
  assert.deepStrictEqual(Array.from(result.results), []);
});

test('search reports a single-character-only query as too short', function () {
  const w = boot(stored([
    {
      id: 'entry',
      text: 'A saved memory',
      room: 'notes',
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('x');

  assert.strictEqual(result.tooShort, true);
  assert.strictEqual(result.total, 0);
  assert.deepStrictEqual(Array.from(result.results), []);
});

test('search normalises repeated whitespace in queries', function () {
  const w = boot(stored([
    {
      id: 'whitespace',
      text: 'Passport drawer information',
      room: 'notes',
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('  passport    drawer  ');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results[0].entry.id, 'whitespace');
});

test('search treats repeated punctuation as word separators', function () {
  const w = boot(stored([
    {
      id: 'punctuation',
      text: 'Passport...drawer!!! information',
      room: 'notes',
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('passport!!!drawer...');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results[0].entry.id, 'punctuation');
});

test('search matches decimal currency amounts', function () {
  const w = boot(stored([
    {
      id: 'decimal-payment',
      text: 'Paid £12.50 for parking',
      room: 'notes',
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('12.50');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results[0].entry.id, 'decimal-payment');
});

test('search matches partial numeric prefixes in currency amounts', function () {
  const w = boot(stored([
    {
      id: 'large-payment',
      text: 'The repair cost £1250',
      room: 'notes',
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('125');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results[0].entry.id, 'large-payment');
});

test('search does not match numeric suffixes inside larger amounts', function () {
  const w = boot(stored([
    {
      id: 'payment',
      text: 'The repair cost £1250',
      room: 'notes',
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('250');

  assert.strictEqual(result.total, 0);
});

test('search matches multiple tags without duplicating an entry', function () {
  const w = boot(stored([
    {
      id: 'tagged',
      text: 'Important household information',
      room: 'notes',
      tags: ['passport', 'passport', 'travel'],
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('passport travel');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results.length, 1);
  assert.strictEqual(result.results[0].entry.id, 'tagged');
});

test('search does not duplicate an entry matching in several fields', function () {
  const w = boot(stored([
    {
      id: 'multi-field',
      text: 'Passport information',
      room: 'notes',
      tags: ['passport'],
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.search.find('passport');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results.length, 1);
});

test('search safely handles entries with no matching room definition', function () {
  const w = boot(stored([
    {
      id: 'unknown-room',
      text: 'Passport information',
      room: 'removed-room',
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();
  w.Gregoir.roomById = function () { return null; };

  const result = w.Gregoir.search.find('passport');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results[0].entry.id, 'unknown-room');
  assert.strictEqual(result.results[0].room, null);
});

test('search safely skips malformed live entries', function () {
  const w = boot(stored([
    {
      id: 'valid',
      text: 'Passport information',
      room: 'notes',
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();
  w.Gregoir.store.data().entries.unshift(
    null,
    'not an entry',
    { id: 'missing-text', room: 'notes' },
    { id: 'array-text', text: ['not', 'text'], room: 'notes' }
  );

  const result = w.Gregoir.search.find('passport');

  assert.strictEqual(result.total, 1);
  assert.strictEqual(result.results[0].entry.id, 'valid');
});

test('search does not modify saved entry data', function () {
  const w = boot(stored([
    {
      id: 'unchanged',
      text: 'Passport information',
      room: 'notes',
      tags: ['travel'],
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  const before = JSON.stringify(w.Gregoir.store.data().entries);

  w.Gregoir.search.find('passport travel');
  w.Gregoir.search.find('PASS');
  w.Gregoir.search.find('!?.');

  const after = JSON.stringify(w.Gregoir.store.data().entries);

  assert.strictEqual(after, before);
});

test('search finds entries containing prototype-like words', function () {
  const w = boot(stored([
    {
      id: 'constructor-entry',
      text: 'constructor reference',
      room: 'notes',
      created: new Date().toISOString()
    },
    {
      id: 'tostring-entry',
      text: 'toString reference',
      room: 'notes',
      created: new Date().toISOString()
    }
  ]));

  w.Gregoir.store.load();
  w.Gregoir.roomById = function () { return null; };

  const constructorResult = w.Gregoir.search.find('constructor');
  const toStringResult = w.Gregoir.search.find('toString');

  assert.strictEqual(constructorResult.total, 1);
  assert.strictEqual(constructorResult.results[0].entry.id, 'constructor-entry');

  assert.strictEqual(toStringResult.total, 1);
  assert.strictEqual(toStringResult.results[0].entry.id, 'tostring-entry');
});


test('load drops null and array entries instead of crashing later', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [
        null,
        ['not', 'an', 'entry'],
        { id: 'a', text: 'valid entry', room: 'todo' }
      ]
    })
  });

  w.Gregoir.store.load();

  const entries = w.Gregoir.store.data().entries;

  assert.strictEqual(entries.length, 1);
  assert.strictEqual(entries[0].id, 'a');
  assert.strictEqual(entries[0].text, 'valid entry');
});

test('loading saved entries rejects malformed optional fields but keeps valid neighbours', function () {
  const malformedEntries = [
    { id: 'bad-when', text: 'Bad date', room: 'notes', when: 'not-a-date' },
    {
      id: 'bad-iso-timestamp',
      text: 'Impossible timestamp date',
      room: 'notes',
      when: '2026-02-30T10:00:00.000Z',
      hasTime: true
    },
    { id: 'bad-has-time', text: 'Bad time flag', room: 'notes', hasTime: 'yes' },
    {
      id: 'time-without-date',
      text: 'Time flag without a date',
      room: 'notes',
      hasTime: true
    },
    {
      id: 'time-with-date-only',
      text: 'Time flag with date only',
      room: 'notes',
      when: '2026-11-20',
      hasTime: true
    },    
    { id: 'bad-done', text: 'Bad completion flag', room: 'notes', done: 1 },
    { id: 'bad-pinned', text: 'Bad pin flag', room: 'notes', pinned: 'true' },
    { id: 'bad-created', text: 'Bad creation date', room: 'notes', created: 'yesterday-ish' },
    { id: 'bad-tags', text: 'Bad tags', room: 'notes', tags: ['valid', 42] },
    { id: 'bad-long-tag', text: 'Overlong tag', room: 'notes', tags: ['x'.repeat(25)] },
    { id: 'bad-amounts', text: 'Bad amounts', room: 'notes', amounts: ['not-a-number'] },
    { id: 'bad-amount', text: 'Bad amount', room: 'notes', amount: '12.50' },
    {
      id: 'bad-fact',
      text: 'Bad location fact',
      room: 'notes',
      fact: { attr: 'location', items: [], prep: 'in', where: 'kitchen', value: 'kitchen', plural: false }
    },
    {
      id: 'bad-fact-preposition',
      text: 'Unsupported location relationship',
      room: 'notes',
      fact: { attr: 'location', items: ['keys'], prep: 'through', where: 'kitchen', value: 'through kitchen', plural: false }
    },
    {
      id: 'inconsistent-fact-value',
      text: 'Inconsistent location relationship',
      room: 'notes',
      fact: { attr: 'location', items: ['keys'], prep: 'in', where: 'kitchen', value: 'in bedroom', plural: false }
    }    
  ];

  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [
        { id: 'valid-before', text: 'Valid memory before', room: 'notes' },
        ...malformedEntries,
        { id: 'valid-after', text: 'Valid memory after', room: 'notes' }
      ]
    })
  });

  w.Gregoir.store.load();

  const entries = w.Gregoir.store.data().entries;

  assert.strictEqual(entries.length, 2);
  assert.strictEqual(entries[0].id, 'valid-before');
  assert.strictEqual(entries[1].id, 'valid-after');

  assert.strictEqual(w.Gregoir.store.data().rejectedEntries, 15);
  assert.strictEqual(w.Gregoir.store.data().recoveryCopySaved, true);

  const recoveryKeys = Object.keys(w.localStorage._).filter(function (key) {
    return key.indexOf('gregoir.v1.recovery.') === 0;
  });

  assert.strictEqual(recoveryKeys.length, 1);
});

test('reloading storage preserves valid saved entries', function () {
  const w = boot(stored([
    {
      id: 'keep-entry',
      text: 'Keep this memory',
      room: 'notes',
      created: new Date().toISOString()
    }
  ]));

  w.Gregoir.store.load();
  w.Gregoir.store.data().entries.push({
    id: 'temporary-entry',
    text: 'Not saved',
    room: 'notes'
  });

  w.Gregoir.store.load();

  const entries = w.Gregoir.store.data().entries;

  assert.strictEqual(entries.length, 1);
  assert.strictEqual(entries[0].id, 'keep-entry');
  assert.strictEqual(entries[0].text, 'Keep this memory');
});

test('loading after storage is cleared removes stale in-memory entries', function () {
  const w = boot(stored([
    {
      id: 'old-entry',
      text: 'Old memory',
      room: 'notes',
      created: new Date().toISOString()
    }
  ]));

  w.Gregoir.store.load();
  assert.strictEqual(w.Gregoir.store.data().entries.length, 1);

  delete w.localStorage._['gregoir.v1'];

  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.store.data().entries.length, 0);
  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(w.Gregoir.store.data().ask.aliases)),
    []
  );
});

test('corrupt storage does not preserve stale in-memory entries', function () {
  const w = boot(stored([
    {
      id: 'old-entry',
      text: 'Old memory',
      room: 'notes',
      created: new Date().toISOString()
    }
  ]));

  w.Gregoir.store.load();
  w.localStorage._['gregoir.v1'] = '{invalid json';

  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.store.data().entries.length, 0);
  assert.strictEqual(w.Gregoir.store.data().corrupt, true);

  assert.ok(
    Object.keys(w.localStorage._).some(function (key) {
      return key.indexOf('gregoir.v1.corrupt.') === 0;
    })
  );
});

test('corrupt storage is not marked recovered when corrupt-copy write cannot be verified', function () {
  const originalRaw = '{invalid json';
  const w = boot({
    'gregoir.v1': originalRaw
  });

  const originalSetItem = w.localStorage.setItem;

  w.localStorage.setItem = function (key, value) {
    if (key.indexOf('gregoir.v1.corrupt.') === 0) {
      return;
    }

    return originalSetItem.call(this, key, value);
  };

  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.store.data().corrupt, true);
  assert.strictEqual(
    w.Gregoir.store.data().corruptCopySaved,
    false
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    originalRaw
  );

  assert.strictEqual(
    w.Gregoir.store.recoveryCopies().filter(function (copy) {
      return copy.kind === 'corrupt';
    }).length,
    0
  );
});

test('loading duplicate saved IDs keeps only the first valid record', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [
        { id: 'duplicate', text: 'Original memory', room: 'notes' },
        { id: 'duplicate', text: 'Conflicting memory', room: 'ideas' },
        { id: 'unique', text: 'Another memory', room: 'notes' }
      ]
    })
  });

  w.Gregoir.store.load();

  const entries = w.Gregoir.store.data().entries;

  assert.strictEqual(entries.length, 2);
  assert.strictEqual(entries[0].text, 'Original memory');
  assert.strictEqual(entries[1].id, 'unique');
});

test('loading saved entries rejects text exceeding the 1000-character limit', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [
        { id: 'too-long', text: 'x'.repeat(1001), room: 'notes' },
        { id: 'valid', text: 'Valid memory', room: 'notes' }
      ]
    })
  });

  w.Gregoir.store.load();

  const entries = w.Gregoir.store.data().entries;

  assert.strictEqual(entries.length, 1);
  assert.strictEqual(entries[0].id, 'valid');
});

test('loading saved entries rejects padded IDs and room names', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [
        { id: ' padded ', text: 'Padded ID', room: 'notes' },
        { id: 'padded-room', text: 'Padded room', room: ' notes ' },
        { id: 'valid', text: 'Valid memory', room: 'notes' }
      ]
    })
  });

  w.Gregoir.store.load();

  const entries = w.Gregoir.store.data().entries;

  assert.strictEqual(entries.length, 1);
  assert.strictEqual(entries[0].id, 'valid');
});

test('loading saved entries handles prototype-like IDs safely', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [
        { id: '__proto__', text: 'Prototype memory', room: 'notes' },
        { id: 'constructor', text: 'Constructor memory', room: 'notes' },
        { id: 'toString', text: 'String memory', room: 'notes' }
      ]
    })
  });

  w.Gregoir.store.load();

  const entries = w.Gregoir.store.data().entries;

  assert.strictEqual(entries.length, 3);
  assert.strictEqual(entries[0].id, '__proto__');
  assert.strictEqual(entries[1].id, 'constructor');
  assert.strictEqual(entries[2].id, 'toString');
});

test('loading saved entries rejects IDs and room names over their limits', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [
        { id: 'i'.repeat(101), text: 'Long ID', room: 'notes' },
        { id: 'long-room', text: 'Long room', room: 'r'.repeat(51) },
        { id: 'valid', text: 'Valid memory', room: 'notes' }
      ]
    })
  });

  w.Gregoir.store.load();

  const entries = w.Gregoir.store.data().entries;

  assert.strictEqual(entries.length, 1);
  assert.strictEqual(entries[0].id, 'valid');
});

test('corrupt storage is backed up, not lost', function () {
  const w = boot({ 'gregoir.v1': '{"entries":[{"id":"a","text":"keep me"' });

  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.store.data().corrupt, true);
  assert.strictEqual(w.Gregoir.store.data().corruptCopySaved, true);

  assert.ok(Object.keys(w.localStorage._).some(function (k) {
    return k.indexOf('gregoir.v1.corrupt.') === 0;
  }));
});

test('repeated corrupt loads never overwrite an existing recovery copy', function () {
  const firstRaw = '{first broken backup';
  const secondRaw = '{second broken backup';

  const w = boot({
    'gregoir.v1': firstRaw
  });

  vm.runInContext(
    'Date.now = function () { return 123456; };',
    w
  );

  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.store.data().corruptCopySaved, true);

  w.localStorage.setItem('gregoir.v1', secondRaw);

  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.store.data().corruptCopySaved, true);

  const keys = Object.keys(w.localStorage._).filter(function (key) {
    return key.indexOf('gregoir.v1.corrupt.') === 0;
  });

  assert.strictEqual(keys.length, 2);

  assert.strictEqual(
    w.localStorage._['gregoir.v1.corrupt.123456'],
    firstRaw
  );

  assert.strictEqual(
    w.localStorage._['gregoir.v1.corrupt.123456.1'],
    secondRaw
  );

  assert.strictEqual(w.Gregoir.store.recoveryCopies().length, 2);
});

test('corrupt storage reports when its recovery copy cannot be saved', function () {
  const w = boot({ 'gregoir.v1': '{broken json' });

  w.localStorage.failWrites = true;
  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.store.data().corrupt, true);
  assert.strictEqual(w.Gregoir.store.data().corruptCopySaved, false);

  assert.strictEqual(
    w.Gregoir.store.recoveryCopies().length,
    0
  );
});

test('date-only entry strings are parsed as local calendar dates', function () {
  const w = boot({});
  const date = w.Gregoir.rules.dateForEntry('2026-11-03', false);

  assert.strictEqual(date.getFullYear(), 2026);
  assert.strictEqual(date.getMonth(), 10);
  assert.strictEqual(date.getDate(), 3);
  assert.strictEqual(date.getHours(), 0);
});

test('date-only entry parsing rejects impossible calendar dates', function () {
  const w = boot({});
  const date = w.Gregoir.rules.dateForEntry('2026-02-30', false);

  assert.strictEqual(Number.isNaN(date.getTime()), true);
});

test('date-only agenda entries retain their intended calendar day', function () {
  const w = boot({});
  const now = new Date(2026, 10, 2, 12, 0, 0, 0);

  w.localStorage.setItem('gregoir.v1', JSON.stringify({
    entries: [{
      id: 'calendar-day',
      text: 'Task due tomorrow',
      room: 'todo',
      when: '2026-11-03',
      hasTime: false,
      done: false
    }],
    learned: {},
    customRooms: [],
    ask: { aliases: [], boosts: {}, unanswered: [] }
  }));

  w.Gregoir.store.load();

  const items = Array.from(w.Gregoir.agenda.getItems(now));

  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].date.getFullYear(), 2026);
  assert.strictEqual(items[0].date.getMonth(), 10);
  assert.strictEqual(items[0].date.getDate(), 3);
  assert.strictEqual(items[0].label, 'Tomorrow');
});

test('room ordering interprets date-only values in the local calendar timezone', function () {
  const w = boot(stored([
    {
      id: 'date-only-entry',
      text: 'Date-only appointment',
      room: 'appointments',
      when: '2026-11-03',
      hasTime: false,
      done: false
    },
    {
      id: 'timed-entry',
      text: 'Previous evening appointment',
      room: 'appointments',
      when: '2026-11-03T04:00:00.000Z',
      hasTime: true,
      done: false
    }
  ]));

  w.Gregoir.store.load();

  const originalDateForEntry = w.Gregoir.rules.dateForEntry;

  w.Gregoir.rules.dateForEntry = function (value, hasTime) {
    if (value === '2026-11-03' && hasTime === false) {
      return new Date('2026-11-03T08:00:00.000Z');
    }

    return originalDateForEntry(value, hasTime);
  };

  const entries = w.Gregoir.entries.byRoom('appointments');

  w.Gregoir.rules.dateForEntry = originalDateForEntry;

  assert.strictEqual(entries.length, 2);
  assert.strictEqual(entries[0].id, 'timed-entry');
  assert.strictEqual(entries[1].id, 'date-only-entry');
});

test('resurfacing returns no memories when storage is empty', function () {
  const w = boot({});
  const now = new Date(2026, 10, 4, 12, 0);

  assert.deepStrictEqual(
    Array.from(w.Gregoir.resurface.getToday(now)),
    []
  );
});

test('resurfacing includes only its selected memory rooms', function () {
  const w = boot({});
  const now = new Date(2026, 10, 4, 12, 0);
  const created = new Date(2026, 9, 1, 12, 0).toISOString();

  const rooms = [
    'wishlist',
    'ideas',
    'notes',
    'feelings',
    'todo',
    'appointments',
    'custom_test'
  ];

  w.Gregoir.store.data().entries = rooms.map(function (room) {
    return {
      id: room,
      text: 'Memory in ' + room,
      room: room,
      created: created,
      done: false
    };
  });

  const ids = Array.from(
    w.Gregoir.resurface.getToday(now)
  ).map(function (item) {
    return item.entry.id;
  });

  assert.deepStrictEqual(
    ids.slice().sort(),
    ['ideas', 'notes', 'wishlist']
  );
});

test('resurfacing excludes memories younger than seven calendar days', function () {
  const w = boot({});
  const now = new Date(2026, 10, 4, 12, 0);

  function daysAgo(days) {
    const date = new Date(now);
    date.setDate(date.getDate() - days);
    return date.toISOString();
  }

  w.Gregoir.store.data().entries = [
    {
      id: 'six-days',
      text: 'Too recent',
      room: 'notes',
      created: daysAgo(6),
      done: false
    },
    {
      id: 'seven-days',
      text: 'Old enough',
      room: 'notes',
      created: daysAgo(7),
      done: false
    }
  ];

  const ids = Array.from(
    w.Gregoir.resurface.getToday(now)
  ).map(function (item) {
    return item.entry.id;
  });

  assert.deepStrictEqual(ids, ['seven-days']);
});

test('resurfacing excludes completed memories', function () {
  const w = boot({});
  const now = new Date(2026, 10, 4, 12, 0);

  w.Gregoir.store.data().entries = [
    {
      id: 'completed',
      text: 'Already completed',
      room: 'notes',
      created: '2026-10-01T12:00:00.000Z',
      done: true
    },
    {
      id: 'unfinished',
      text: 'Still relevant',
      room: 'notes',
      created: '2026-10-01T12:00:00.000Z',
      done: false
    }
  ];

  const ids = Array.from(
    w.Gregoir.resurface.getToday(now)
  ).map(function (item) {
    return item.entry.id;
  });

  assert.deepStrictEqual(ids, ['unfinished']);
});

test('resurfacing safely ignores invalid creation dates', function () {
  const w = boot({});
  const now = new Date(2026, 10, 4, 12, 0);

  w.Gregoir.store.data().entries = [
    {
      id: 'invalid-date',
      text: 'Invalid date',
      room: 'notes',
      created: 'not-a-date',
      done: false
    },
    {
      id: 'valid-date',
      text: 'Valid date',
      room: 'notes',
      created: '2026-10-01T12:00:00.000Z',
      done: false
    }
  ];

  const ids = Array.from(
    w.Gregoir.resurface.getToday(now)
  ).map(function (item) {
    return item.entry.id;
  });

  assert.deepStrictEqual(ids, ['valid-date']);
});

test('anniversary memories appear before ordinary resurfaced memories', function () {
  const w = boot({});
  const now = new Date(2026, 10, 4, 12, 0);

  w.Gregoir.store.data().entries = [
    {
      id: 'ordinary',
      text: 'An older idea',
      room: 'ideas',
      created: '2026-10-01T12:00:00.000Z',
      done: false
    },
    {
      id: 'anniversary',
      text: 'A memory from this date',
      room: 'notes',
      created: '2024-11-04T12:00:00.000Z',
      done: false
    }
  ];

  const items = Array.from(
    w.Gregoir.resurface.getToday(now)
  );

  assert.strictEqual(items[0].entry.id, 'anniversary');
  assert.strictEqual(items[0].kind, 'anniversary');
  assert.strictEqual(items[1].entry.id, 'ordinary');
});

test('anniversary resurfacing identifies the original year', function () {
  const w = boot({});
  const now = new Date(2026, 10, 4, 12, 0);

  w.Gregoir.store.data().entries = [{
    id: 'anniversary',
    text: 'A memory from two years ago',
    room: 'notes',
    created: '2024-11-04T12:00:00.000Z',
    done: false
  }];

  const items = Array.from(
    w.Gregoir.resurface.getToday(now)
  );

  assert.strictEqual(
    items[0].label,
    'On this day in 2024'
  );
});

test('ordinary resurfaced memories use the memory shelf label', function () {
  const w = boot({});
  const now = new Date(2026, 10, 4, 12, 0);

  w.Gregoir.store.data().entries = [{
    id: 'ordinary',
    text: 'An older note',
    room: 'notes',
    created: '2026-10-01T12:00:00.000Z',
    done: false
  }];

  const items = Array.from(
    w.Gregoir.resurface.getToday(now)
  );

  assert.strictEqual(
    items[0].label,
    'From your memory shelf'
  );
});

test('resurfacing order is stable for repeated calls on the same day', function () {
  const w = boot({});
  const now = new Date(2026, 10, 4, 12, 0);

  w.Gregoir.store.data().entries = [
    {
      id: 'one',
      text: 'First memory',
      room: 'notes',
      created: '2026-10-01T12:00:00.000Z',
      done: false
    },
    {
      id: 'two',
      text: 'Second memory',
      room: 'ideas',
      created: '2026-10-02T12:00:00.000Z',
      done: false
    },
    {
      id: 'three',
      text: 'Third memory',
      room: 'wishlist',
      created: '2026-10-03T12:00:00.000Z',
      done: false
    }
  ];

  function order() {
    return Array.from(
      w.Gregoir.resurface.getToday(now)
    ).map(function (item) {
      return item.entry.id;
    });
  }

  assert.deepStrictEqual(order(), order());
});

test('resurfacing does not modify saved memory records', function () {
  const w = boot({});
  const now = new Date(2026, 10, 4, 12, 0);

  const entry = {
    id: 'unchanged',
    text: 'Keep this original memory',
    room: 'notes',
    created: '2026-10-01T12:00:00.000Z',
    done: false
  };

  w.Gregoir.store.data().entries = [entry];

  const before = JSON.stringify(entry);

  w.Gregoir.resurface.getToday(now);

  assert.strictEqual(
    JSON.stringify(entry),
    before
  );
});

test('resurfacing returns the original saved entry reference', function () {
  const w = boot({});
  const now = new Date(2026, 10, 4, 12, 0);

  const entry = {
    id: 'original-reference',
    text: 'Original saved memory',
    room: 'notes',
    created: '2026-10-01T12:00:00.000Z',
    done: false
  };

  w.Gregoir.store.data().entries = [entry];

  const items = Array.from(
    w.Gregoir.resurface.getToday(now)
  );

  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].entry, entry);
});

test('seven calendar days qualifies even when less than 168 hours have elapsed', function () {
  const w = boot({});
  const now = new Date(2026, 10, 4, 0, 1);
  const created = new Date(2026, 9, 28, 23, 59);

  w.Gregoir.store.data().entries = [{
    id: 'calendar-seven',
    text: 'Seven calendar days old',
    room: 'notes',
    created: created.toISOString(),
    done: false
  }];

  const items = Array.from(w.Gregoir.resurface.getToday(now));

  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].entry.id, 'calendar-seven');
});

test('six calendar days does not qualify even when nearly 168 hours have elapsed', function () {
  const w = boot({});
  const now = new Date(2026, 10, 4, 23, 59);
  const created = new Date(2026, 9, 29, 0, 1);

  w.Gregoir.store.data().entries = [{
    id: 'calendar-six',
    text: 'Six calendar days old',
    room: 'notes',
    created: created.toISOString(),
    done: false
  }];

  assert.strictEqual(
    Array.from(w.Gregoir.resurface.getToday(now)).length,
    0
  );
});

test('future-dated memories are excluded', function () {
  const w = boot({});
  const now = new Date(2026, 10, 4, 12, 0);

  w.Gregoir.store.data().entries = [{
    id: 'future',
    text: 'A future memory',
    room: 'notes',
    created: '2026-11-12T12:00:00.000Z',
    done: false
  }];

  assert.strictEqual(
    Array.from(w.Gregoir.resurface.getToday(now)).length,
    0
  );
});

test('anniversary does not activate one day before the original date', function () {
  const w = boot({});
  const now = new Date(2026, 10, 3, 12, 0);

  w.Gregoir.store.data().entries = [{
    id: 'anniversary-before',
    text: 'Original date is November fourth',
    room: 'notes',
    created: '2024-11-04T12:00:00.000Z',
    done: false
  }];

  const items = Array.from(w.Gregoir.resurface.getToday(now));

  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].kind, 'shelf');
});

test('anniversary does not activate one day after the original date', function () {
  const w = boot({});
  const now = new Date(2026, 10, 5, 12, 0);

  w.Gregoir.store.data().entries = [{
    id: 'anniversary-after',
    text: 'Original date was November fourth',
    room: 'notes',
    created: '2024-11-04T12:00:00.000Z',
    done: false
  }];

  const items = Array.from(w.Gregoir.resurface.getToday(now));

  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].kind, 'shelf');
});

test('February twenty ninth anniversary is recognised on a leap day', function () {
  const w = boot({});
  const now = new Date(2024, 1, 29, 12, 0);

  w.Gregoir.store.data().entries = [{
    id: 'leap-anniversary',
    text: 'A leap day memory',
    room: 'notes',
    created: '2020-02-29T12:00:00.000Z',
    done: false
  }];

  const items = Array.from(w.Gregoir.resurface.getToday(now));

  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].kind, 'anniversary');
  assert.strictEqual(items[0].label, 'On this day in 2020');
});

test('February twenty ninth anniversary is not shifted to February twenty eighth', function () {
  const w = boot({});
  const now = new Date(2025, 1, 28, 12, 0);

  w.Gregoir.store.data().entries = [{
    id: 'leap-anniversary',
    text: 'A leap day memory',
    room: 'notes',
    created: '2020-02-29T12:00:00.000Z',
    done: false
  }];

  const items = Array.from(w.Gregoir.resurface.getToday(now));

  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].kind, 'shelf');
});

test('February twenty ninth anniversary is not shifted to March first', function () {
  const w = boot({});
  const now = new Date(2025, 2, 1, 12, 0);

  w.Gregoir.store.data().entries = [{
    id: 'leap-anniversary',
    text: 'A leap day memory',
    room: 'notes',
    created: '2020-02-29T12:00:00.000Z',
    done: false
  }];

  const items = Array.from(w.Gregoir.resurface.getToday(now));

  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].kind, 'shelf');
});

test('resurfacing order does not depend on storage entry order', function () {
  const w = boot({});
  const now = new Date(2026, 10, 4, 12, 0);

  const entries = [
    {
      id: 'order-one',
      text: 'First',
      room: 'notes',
      created: '2026-10-01T12:00:00.000Z',
      done: false
    },
    {
      id: 'order-two',
      text: 'Second',
      room: 'ideas',
      created: '2026-10-02T12:00:00.000Z',
      done: false
    },
    {
      id: 'order-three',
      text: 'Third',
      room: 'wishlist',
      created: '2026-10-03T12:00:00.000Z',
      done: false
    }
  ];

  w.Gregoir.store.data().entries = entries.slice();

  const firstOrder = Array.from(
    w.Gregoir.resurface.getToday(now)
  ).map(function (item) {
    return item.entry.id;
  });

  w.Gregoir.store.data().entries = entries.slice().reverse();

  const secondOrder = Array.from(
    w.Gregoir.resurface.getToday(now)
  ).map(function (item) {
    return item.entry.id;
  });

  assert.deepStrictEqual(firstOrder, secondOrder);
});

test('an eligible memory can resurface again on the following day', function () {
  const w = boot({});

  w.Gregoir.store.data().entries = [{
    id: 'repeat-memory',
    text: 'A memory that remains eligible',
    room: 'notes',
    created: '2026-10-01T12:00:00.000Z',
    done: false
  }];

  const firstDay = Array.from(
    w.Gregoir.resurface.getToday(new Date(2026, 10, 4, 12, 0))
  );

  const followingDay = Array.from(
    w.Gregoir.resurface.getToday(new Date(2026, 10, 5, 12, 0))
  );

  assert.strictEqual(firstDay.length, 1);
  assert.strictEqual(followingDay.length, 1);
  assert.strictEqual(followingDay[0].entry.id, 'repeat-memory');
});

test('legacy memories without a creation date are not resurfaced', function () {
  const w = boot({});

  w.Gregoir.store.data().entries = [{
    id: 'legacy-no-date',
    text: 'An older memory without a timestamp',
    room: 'notes',
    done: false
  }];

  const items = Array.from(
    w.Gregoir.resurface.getToday(new Date(2026, 10, 4, 12, 0))
  );

  assert.strictEqual(items.length, 0);
});

test('memories with null or empty creation dates are not resurfaced', function () {
  const w = boot({});

  w.Gregoir.store.data().entries = [
    {
      id: 'null-date',
      text: 'A memory with a null date',
      room: 'notes',
      created: null,
      done: false
    },
    {
      id: 'empty-date',
      text: 'A memory with an empty date',
      room: 'notes',
      created: '',
      done: false
    }
  ];

  const items = Array.from(
    w.Gregoir.resurface.getToday(new Date(2026, 10, 4, 12, 0))
  );

  assert.strictEqual(items.length, 0);
});

test('date-only ISO dates use their written local calendar date', function () {
  const w = boot({});

  w.Gregoir.store.data().entries = [{
    id: 'local-date-only',
    text: 'A date-only memory',
    room: 'notes',
    created: '2024-10-01',
    done: false
  }];

  const items = Array.from(
    w.Gregoir.resurface.getToday(new Date(2026, 9, 1, 12, 0))
  );

  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].kind, 'anniversary');
  assert.strictEqual(items[0].label, 'On this day in 2024');
});

test('invalid date-only calendar dates are not resurfaced', function () {
  const w = boot({});

  w.Gregoir.store.data().entries = [{
    id: 'invalid-date-only',
    text: 'An impossible calendar date',
    room: 'notes',
    created: '2026-02-31',
    done: false
  }];

  const items = Array.from(
    w.Gregoir.resurface.getToday(new Date(2026, 10, 4, 12, 0))
  );

  assert.strictEqual(items.length, 0);
});

test('date-only ISO creation dates remain eligible when old enough', function () {
  const w = boot({});

  w.Gregoir.store.data().entries = [{
    id: 'date-only',
    text: 'A memory with a date-only timestamp',
    room: 'notes',
    created: '2026-10-01',
    done: false
  }];

  const items = Array.from(
    w.Gregoir.resurface.getToday(new Date(2026, 10, 4, 12, 0))
  );

  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].entry.id, 'date-only');
});

test('creation timestamps with timezone offsets use their local calendar date', function () {
  const w = boot({});
  const created = new Date('2024-11-04T23:30:00-02:00');
  const now = new Date(
    2026,
    created.getMonth(),
    created.getDate(),
    12,
    0
  );

  w.Gregoir.store.data().entries = [{
    id: 'offset-anniversary',
    text: 'A memory with a timezone offset',
    room: 'notes',
    created: '2024-11-04T23:30:00-02:00',
    done: false
  }];

  const items = Array.from(
    w.Gregoir.resurface.getToday(now)
  );

  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].kind, 'anniversary');
  assert.strictEqual(items[0].label, 'On this day in 2024');
});

test('multiple anniversaries all appear before ordinary memories', function () {
  const w = boot({});

  w.Gregoir.store.data().entries = [
    {
      id: 'ordinary',
      text: 'An ordinary old memory',
      room: 'notes',
      created: '2026-10-01T12:00:00.000Z',
      done: false
    },
    {
      id: 'anniversary-2022',
      text: 'A memory from 2022',
      room: 'ideas',
      created: '2022-11-04T12:00:00.000Z',
      done: false
    },
    {
      id: 'anniversary-2020',
      text: 'A memory from 2020',
      room: 'wishlist',
      created: '2020-11-04T12:00:00.000Z',
      done: false
    }
  ];

  const items = Array.from(
    w.Gregoir.resurface.getToday(new Date(2026, 10, 4, 12, 0))
  );

  assert.strictEqual(items.length, 3);
  assert.deepStrictEqual(
    items.slice(0, 2).map(function (item) {
      return item.kind;
    }),
    ['anniversary', 'anniversary']
  );
  assert.strictEqual(items[2].kind, 'shelf');
});

test('multiple anniversaries retain their individual original years', function () {
  const w = boot({});

  w.Gregoir.store.data().entries = [
    {
      id: 'anniversary-2021',
      text: 'Memory from 2021',
      room: 'notes',
      created: '2021-11-04T12:00:00.000Z',
      done: false
    },
    {
      id: 'anniversary-2019',
      text: 'Memory from 2019',
      room: 'notes',
      created: '2019-11-04T12:00:00.000Z',
      done: false
    }
  ];

  const items = Array.from(
    w.Gregoir.resurface.getToday(new Date(2026, 10, 4, 12, 0))
  );

  const years = items.map(function (item) {
    return item.label;
  });

  assert.strictEqual(items.length, 2);
  assert.ok(years.includes('On this day in 2021'));
  assert.ok(years.includes('On this day in 2019'));
});

test('anniversary matching uses the calendar date rather than time of day', function () {
  const w = boot({});

  w.Gregoir.store.data().entries = [{
    id: 'late-anniversary',
    text: 'A memory saved late in the day',
    room: 'notes',
    created: '2024-11-04T23:59:59.000Z',
    done: false
  }];

  const items = Array.from(
    w.Gregoir.resurface.getToday(new Date(2026, 10, 4, 8, 0))
  );

  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].kind, 'anniversary');
});

test('anniversary ordering is independent of storage order', function () {
  const w = boot({});
  const now = new Date(2026, 10, 4, 12, 0);

  const entries = [
    {
      id: 'ordinary-a',
      text: 'Ordinary memory A',
      room: 'notes',
      created: '2026-10-01T12:00:00.000Z',
      done: false
    },
    {
      id: 'anniversary-a',
      text: 'Anniversary A',
      room: 'notes',
      created: '2022-11-04T12:00:00.000Z',
      done: false
    },
    {
      id: 'ordinary-b',
      text: 'Ordinary memory B',
      room: 'ideas',
      created: '2026-09-01T12:00:00.000Z',
      done: false
    },
    {
      id: 'anniversary-b',
      text: 'Anniversary B',
      room: 'wishlist',
      created: '2020-11-04T12:00:00.000Z',
      done: false
    }
  ];

  function order() {
    return Array.from(
      w.Gregoir.resurface.getToday(now)
    ).map(function (item) {
      return item.entry.id;
    });
  }

  w.Gregoir.store.data().entries = entries.slice();
  const firstOrder = order();

  w.Gregoir.store.data().entries = entries.slice().reverse();
  const secondOrder = order();

  assert.deepStrictEqual(firstOrder, secondOrder);
});

test('tax-related direct instructions are confidently classified as to-dos', function () {
  const w = boot({});

  const examples = [
    'Do my taxes by Friday',
    'Do my tax return by Friday',
    'Please file my taxes by Friday',
    'Submit my tax return next week'
  ];

  examples.forEach(function (text) {
    const result = w.Gregoir.sorter.classify(
      text,
      w.Gregoir.rules.parse(text, new Date(2026, 9, 21, 10, 0))
    );

    assert.strictEqual(
      result.room,
      'todo',
      'Tax instruction should be a To-do: ' + text
    );

    assert.strictEqual(result.confident, true);
  });
});

test('dated boiler-service task intentions are classified as to-dos', function () {
  const w = boot({});

  const examples = [
    'I need to book boiler service in March',
    'I should arrange boiler service next month',
    'I must renew the boiler cover by Friday'
  ];

  examples.forEach(function (text) {
    const result = w.Gregoir.sorter.classify(
      text,
      w.Gregoir.rules.parse(text, new Date(2026, 9, 21, 10, 0))
    );

    assert.strictEqual(
      result.room,
      'todo',
      'Boiler-service task should be a To-do: ' + text
    );

    assert.strictEqual(result.confident, true);
  });
});

test('boiler-service questions are not confidently classified as tasks', function () {
  const w = boot({});

  const examples = [
    'Is boiler service due in March?',
    'Should I book boiler service in March?',
    'Does the boiler need servicing next month?',
    'When is the boiler service due?'
  ];

  examples.forEach(function (text) {
    const result = w.Gregoir.sorter.classify(
      text,
      w.Gregoir.rules.parse(text, new Date(2026, 9, 21, 10, 0))
    );

    assert.notStrictEqual(
      result.confident && result.room === 'todo',
      true,
      'Question was incorrectly classified as a To-do: ' + text
    );
  });
});

test('negative tax and maintenance instructions are not classified as tasks', function () {
  const w = boot({});

  const examples = [
    'Do not do my taxes by Friday',
    "Don't file my tax return yet",
    'Never book boiler service without checking',
    'I should not arrange boiler service in March'
  ];

  examples.forEach(function (text) {
    const result = w.Gregoir.sorter.classify(text, null);

    assert.notStrictEqual(
      result.confident && result.room === 'todo',
      true,
      'Negative instruction was incorrectly classified as a To-do: ' + text
    );
  });
});

test('boiler-service questions with question marks are recognised as questions', function () {
  const w = boot({});

  const examples = [
    'Is boiler service due in March?',
    'Should I book boiler service?',
    'When is the boiler service due?'
  ];

  examples.forEach(function (text) {
    assert.strictEqual(
      w.Gregoir.rules.questionLevel(text),
      'sure',
      'Question should be recognised: ' + text
    );
  });
});

test('direct task instructions are classified as to-dos', function () {
  const w = boot({});
  const now = new Date(2026, 9, 21, 10, 0);
  const text = 'Do my tax return by Friday';
  const parsed = w.Gregoir.rules.parse(text, now);
  const result = w.Gregoir.sorter.classify(text, parsed);

  assert.ok(parsed);
  assert.strictEqual(result.room, 'todo');
  assert.strictEqual(result.confident, true);
});

test('ordinary questions are not classified as direct task instructions', function () {
  const w = boot({});
  const text = 'What do you recommend about my tax return?';
  const result = w.Gregoir.sorter.classify(text, null);

  assert.notStrictEqual(result.room, 'todo');
});

test('first-person task intentions are classified as to-dos', function () {
  const w = boot({});

  const examples = [
    'I need to renew my passport next month',
    'I have to pay council tax',
    'I should call the dentist',
    'I must email the council',
    'I plan to submit the application',
    'I intend to book the appointment',
    'We need to arrange the collection',
    'I really need to finish the form',
    'I definitely plan to contact the solicitor',
    'I need to review the tenancy agreement',
    'I have to update my address',
    'We plan to repair the garden gate',
    'I intend to install the printer',
    'I must replace the broken tap',
    'I should fill out the application',
    'I need to back up my phone',
    'We have to set up online banking',
    'I plan to download the documents'
  ];

  examples.forEach(function (text) {
    const result = w.Gregoir.sorter.classify(text, null);

    assert.strictEqual(
      result.room,
      'todo',
      'Expected a To-do classification for: ' + text
    );

    assert.strictEqual(
      result.confident,
      true,
      'Task intention was not recognised confidently: ' + text
    );
  });
});

test('direct action commands are classified as to-dos', function () {
  const w = boot({});

  const examples = [
    'Call the dentist tomorrow',
    'Pay the electricity bill',
    'Email the council',
    'Renew my passport',
    'Please send the application',
    'Review the tenancy agreement',
    'Update my address',
    'Fix the leaking tap',
    'Install the printer',
    'Download the council form',
    'Print the application',
    'Sign the consent form',
    'Set up online banking',
    'Back up my phone',
    'Fill out the application',
    'Buy a new laptop',
    'Delete the duplicate files',
    'Water the plants'
  ];

  examples.forEach(function (text) {
    const result = w.Gregoir.sorter.classify(text, null);

    assert.strictEqual(
      result.room,
      'todo',
      'Expected a To-do classification for: ' + text
    );

    assert.strictEqual(
      result.confident,
      true,
      'Action was not recognised confidently: ' + text
    );
  });
});

test('multi-word task actions are recognised correctly', function () {
  const w = boot({});

  const examples = [
    'Fill in the registration form',
    'Fill out the council application',
    'Set up the new router',
    'Log in to the account',
    'Back up my photographs',
    'Hand in the completed form',
    'Sort out the paperwork',
    'Look into the repair costs',
    'Write down the reference number',
    'Get in touch with the solicitor'
  ];

  examples.forEach(function (text) {
    const result = w.Gregoir.sorter.classify(text, null);

    assert.strictEqual(
      result.room,
      'todo',
      'Multi-word action was not classified as a To-do: ' + text
    );

    assert.strictEqual(result.confident, true);
  });
});

test('remember and do not forget instructions are classified as to-dos', function () {
  const w = boot({});

  const examples = [
    'Remember to book the vet',
    'Please remember to renew the passport',
    'Do not forget to pay the bill',
    "Don't forget to call the dentist",
    'Never forget to renew my passport'
  ];

  examples.forEach(function (text) {
    const result = w.Gregoir.sorter.classify(text, null);

    assert.strictEqual(result.room, 'todo');
    assert.strictEqual(result.confident, true);
  });
});

test('negative instructions are not confidently classified as tasks', function () {
  const w = boot({});

  const examples = [
    'Do not renew my passport',
    'Please do not call the dentist',
    "Don't pay the electricity bill",
    'Never contact the council',
    'Do not delete the duplicate files',
    'Never install that application',
    "Don't update my address yet",
    'I do not need to renew my passport',
    'I should not call the dentist',
    'I must not submit the application'
  ];

  examples.forEach(function (text) {
    const result = w.Gregoir.sorter.classify(text, null);

    assert.notStrictEqual(
      result.confident && result.room === 'todo',
      true,
      'Negative instruction was incorrectly classified as a task: ' + text
    );
  });
});

test('need to know is not automatically classified as a task', function () {
  const w = boot({});

  const result = w.Gregoir.sorter.classify(
    'I need to know how passport renewal works',
    null
  );

  assert.notStrictEqual(
    result.confident && result.room === 'todo',
    true
  );
});

test('should understand is not automatically classified as a task', function () {
  const w = boot({});

  const result = w.Gregoir.sorter.classify(
    'I should understand how the boiler works',
    null
  );

  assert.notStrictEqual(
    result.confident && result.room === 'todo',
    true
  );
});

test('questions beginning do I or do you are not direct tasks', function () {
  const w = boot({});

  const examples = [
    'Do I need to pay council tax?',
    'Do you think I should call the dentist?',
    'Does my passport need renewing?',
    'Did I need to submit that form?',
    'Do I need to review the tenancy agreement?',
    'Do you want me to update the address?'
  ];

  examples.forEach(function (text) {
    const result = w.Gregoir.sorter.classify(text, null);

    assert.notStrictEqual(
      result.confident && result.room === 'todo',
      true,
      'Question was incorrectly classified as a task: ' + text
    );
  });
});

test('hypothetical intentions are not confidently classified as tasks', function () {
  const w = boot({});

  const examples = [
    'If I need to renew my passport',
    'I might need to call the dentist',
    'Maybe I should pay council tax',
    'I could submit the application'
  ];

  examples.forEach(function (text) {
    const result = w.Gregoir.sorter.classify(text, null);

    assert.notStrictEqual(
      result.confident && result.room === 'todo',
      true,
      'Hypothetical statement was classified as a task: ' + text
    );
  });
});

test('quoted task instructions are not confidently classified as tasks', function () {
  const w = boot({});

  const examples = [
    '"Call the dentist tomorrow"',
    "'Please complete the application by Friday'",
    'The phrase "renew my passport" appears in this note'
  ];

  examples.forEach(function (text) {
    const result = w.Gregoir.sorter.classify(text, null);

    assert.notStrictEqual(
      result.confident && result.room === 'todo',
      true,
      'Quoted instruction was classified as a task: ' + text
    );
  });
});

test('reported instructions are not automatically classified as tasks', function () {
  const w = boot({});

  const examples = [
    'The email says to call the dentist tomorrow',
    'My partner asked me to renew the passport',
    'The note says I should pay council tax'
  ];

  examples.forEach(function (text) {
    const result = w.Gregoir.sorter.classify(text, null);

    assert.notStrictEqual(
      result.confident && result.room === 'todo',
      true,
      'Reported instruction was classified as a task: ' + text
    );
  });
});

test('indirect questions are not confidently classified as tasks', function () {
  const w = boot({});

  const examples = [
    'Should I call the dentist?',
    'Could I renew my passport?',
    'Would it be sensible to pay council tax?',
    'Might I need to submit the application?'
  ];

  examples.forEach(function (text) {
    const result = w.Gregoir.sorter.classify(text, null);

    assert.notStrictEqual(
      result.confident && result.room === 'todo',
      true,
      'Indirect question was classified as a task: ' + text
    );
  });
});

test('completed actions are not automatically classified as new tasks', function () {
  const w = boot({});

  const examples = [
    'I called the dentist yesterday',
    'I already paid the electricity bill',
    'We submitted the application last week'
  ];

  examples.forEach(function (text) {
    const result = w.Gregoir.sorter.classify(text, null);

    assert.notStrictEqual(
      result.confident && result.room === 'todo',
      true,
      'Completed action was classified as a new task: ' + text
    );
  });
});

test('how do I questions are not direct task instructions', function () {
  const w = boot({});

  const result = w.Gregoir.sorter.classify(
    'How do I renew my passport?',
    null
  );

  assert.notStrictEqual(
    result.confident && result.room === 'todo',
    true
  );
});

test('wishlist buying intentions remain in the wish list', function () {
  const w = boot({});

  const result = w.Gregoir.sorter.classify(
    'I want to buy a new laptop',
    null
  );

  assert.strictEqual(result.room, 'wishlist');
  assert.strictEqual(result.confident, true);
});

test('polite direct task instructions are classified as to-dos', function () {
  const w = boot({});
  const text = 'Please complete the application by Friday';
  const parsed = w.Gregoir.rules.parse(
    text,
    new Date(2026, 9, 21, 10, 0)
  );
  const result = w.Gregoir.sorter.classify(text, parsed);

  assert.ok(parsed);
  assert.strictEqual(result.room, 'todo');
  assert.strictEqual(result.confident, true);
});

test('date-only saved entries use the calendar-date parser in Ask', function () {
  const w = boot({});
  const date = w.Gregoir.rules.dateForEntry('2026-11-03', false);

  assert.strictEqual(
    w.Gregoir.rules.describe(date, false),
    'Tuesday 3 November'
  );
});

test('date parser: tomorrow at 5pm', function () {
  const w = boot({});
  const r = w.Gregoir.rules.parse('call mum tomorrow at 5pm', new Date(2026, 9, 21, 10, 0));
  assert.ok(r && r.hasTime);
  assert.strictEqual(r.date.getDate(), 22);
  assert.strictEqual(r.date.getHours(), 17);
});

test('date parser does not guess AM or PM for a bare hour', function () {
  const w = boot({});
  const now = new Date(2026, 9, 21, 10, 0);

  const r = w.Gregoir.rules.parse('call mum tomorrow at 5', now);

  assert.ok(r);
  assert.strictEqual(r.hasTime, false);
  assert.strictEqual(r.date.getDate(), 22);
  assert.strictEqual(r.date.getHours(), 0);
});

test('date parser accepts an explicit 24-hour time', function () {
  const w = boot({});
  const r = w.Gregoir.rules.parse('call mum tomorrow at 17:00', new Date(2026, 9, 21, 10, 0));

  assert.ok(r && r.hasTime);
  assert.strictEqual(r.date.getDate(), 22);
  assert.strictEqual(r.date.getHours(), 17);
});


test('date parser interprets two-digit year 00 as 2000', function () {
  const w = boot({});
  const result = w.Gregoir.rules.parse(
    'task on 1/2/00',
    new Date(2026, 9, 21, 10, 0)
  );

  assert.ok(result);
  assert.strictEqual(result.date.getFullYear(), 2000);
  assert.strictEqual(result.date.getMonth(), 1);
  assert.strictEqual(result.date.getDate(), 1);
});

test('date parser interprets two-digit year 49 as 2049', function () {
  const w = boot({});
  const result = w.Gregoir.rules.parse(
    'task on 1/2/49',
    new Date(2026, 9, 21, 10, 0)
  );

  assert.ok(result);
  assert.strictEqual(result.date.getFullYear(), 2049);
  assert.strictEqual(result.date.getMonth(), 1);
  assert.strictEqual(result.date.getDate(), 1);
});

test('ask date-intent module distinguishes logged questions from scheduled questions', function () {
  const w = boot({});
  const intent = w.Gregoir.askParts.dateIntent;

  assert.strictEqual(intent.isLoggedQuestion('What did I save?'), true);
  assert.strictEqual(intent.isLoggedQuestion('What have I logged?'), true);
  assert.strictEqual(intent.isLoggedQuestion('What did I log on Monday?'), true);
  assert.strictEqual(intent.isLoggedQuestion('When is the dentist?'), false);

  assert.strictEqual(intent.isWhenQuestion('When is the dentist?'), true);
  assert.strictEqual(intent.isWhenQuestion('What time is the appointment?'), true);
  assert.strictEqual(intent.isWhenQuestion("When's my dentist appointment?"), true);
  assert.strictEqual(intent.isWhenQuestion("What's the date of my dentist appointment?"), true);
  assert.strictEqual(
    intent.isWhenQuestion(
      'Did I change the dentist appointment? What is the latest date and time?'
    ),
    true
  );  
  assert.strictEqual(intent.isWhenQuestion("What's the time of my dentist appointment?"), true);  
  assert.strictEqual(intent.isWhenQuestion('What did I save yesterday?'), false);
  assert.strictEqual(intent.isWhenQuestion('What is next on my wishlist?'), false);
  assert.strictEqual(intent.isWhenQuestion('What is my next appointment?'), true);

  assert.strictEqual(intent.isScheduledDateQuestion('When is the dentist?'), true);
  assert.strictEqual(intent.isScheduledDateQuestion('What is due tomorrow?'), true);
  assert.strictEqual(intent.isScheduledDateQuestion('What did I log yesterday?'), false);
  assert.strictEqual(intent.isScheduledDateQuestion('Show me my saved notes'), false);
  assert.strictEqual(
    intent.isGeneralNextAppointmentQuestion('What is my next appointment?'),
    true
  );
  assert.strictEqual(
    intent.isGeneralNextAppointmentQuestion('When is my next dentist appointment?'),
    false
  );

  assert.strictEqual(
    intent.isOverdueTaskQuestion('Show me my overdue tasks'),
    true
  );
  assert.strictEqual(
    intent.isOverdueTaskQuestion('What are my tasks?'),
    false
  );
});

test('date filter resolves next weekday in the following calendar week', function () {
  const w = boot({});
  const dateFilter = w.Gregoir.askParts.dateFilter.dateFilter;
  const norm = w.Gregoir.askParts.text.norm;
  const isScheduled = w.Gregoir.askParts.dateIntent.isScheduledDateQuestion;

  const result = dateFilter(
    'Do I have anything planned or todo next Wednesday?',
    new Date(2026, 10, 17, 12, 0),
    norm,
    isScheduled
  );

  assert.ok(result);
  assert.strictEqual(result.due, true);
  assert.strictEqual(
    result.start.getTime(),
    new Date(2026, 10, 25).getTime()
  );
  assert.strictEqual(
    result.end.getTime(),
    new Date(2026, 10, 26).getTime()
  );

  const onWednesday = dateFilter(
    'What is happening next Wednesday?',
    new Date(2026, 10, 18, 12, 0),
    norm,
    isScheduled
  );

  assert.strictEqual(
    onWednesday.start.getTime(),
    new Date(2026, 10, 25).getTime()
  );
});

test('Ask does not treat a doctors appointment as a general appointment query', function () {
  const w = boot();

  assert.strictEqual(
    w.Gregoir.askParts.dateIntent.isGeneralNextAppointmentQuestion(
      "When is my next doctor's appointment?"
    ),
    false
  );
});

test('ask: historical event questions are treated as logged questions', function () {
  const w = boot({});

  const intent = w.Gregoir.askParts.dateIntent;

  assert.strictEqual(
    intent.isLoggedQuestion('What happened on 5 November?'),
    true
  );

  assert.strictEqual(
    intent.isLoggedQuestion('What took place on 5 November?'),
    true
  );

  assert.strictEqual(
    intent.isLoggedQuestion('What did I do on 5 November?'),
    true
  );
});

test('date-overview next appointment handler selects the earliest upcoming appointment', function () {
  const w = boot({});
  const dateOverview = w.Gregoir.askParts.dateOverview;

  const soon = new Date(Date.now() + 2 * 86400000).toISOString();
  const later = new Date(Date.now() + 5 * 86400000).toISOString();

  const entries = [
    {
      id: 'later',
      text: 'Hospital appointment',
      room: 'appointments',
      when: later,
      hasTime: false,
      done: false
    },
    {
      id: 'sooner',
      text: 'Dentist check-up',
      room: 'appointments',
      when: soon,
      hasTime: false,
      done: false
    }
  ];

  const result = dateOverview.answerNextAppointment(
    'What is my next appointment?',
    entries,
    function (a, b) {
      return new Date(a.when) - new Date(b.when);
    }
  );

  assert.strictEqual(result.sources.length, 1);
  assert.strictEqual(result.sources[0].id, 'sooner');
  assert.ok(/Dentist check-up/.test(result.answer), result.answer);

  assert.strictEqual(
    dateOverview.answerNextAppointment(
      'What is my next dentist appointment?',
      entries,
      function (a, b) {
        return new Date(a.when) - new Date(b.when);
      }
    ),
    null
  );
});

test('date-overview overdue handler excludes completed and non-task entries', function () {
  const w = boot({});
  const dateOverview = w.Gregoir.askParts.dateOverview;
  const past = new Date(Date.now() - 4 * 86400000).toISOString();

  const entries = [
    {
      id: 'overdue',
      text: 'Renew insurance',
      room: 'todo',
      when: past,
      hasTime: false,
      done: false
    },
    {
      id: 'completed',
      text: 'Pay completed bill',
      room: 'todo',
      when: past,
      hasTime: false,
      done: true
    },

    {
      id: 'appointment',
      text: 'Old dentist appointment',
      room: 'appointments',
      when: past,
      hasTime: false,
      done: false
    },
    {
      id: 'invalid',
      text: 'Task with invalid date',
      room: 'todo',
      when: 'not-a-valid-date',
      hasTime: false,
      done: false
    }

  ];

  const result = dateOverview.answerOverdueTasks(
    'Show me my overdue tasks',
    entries,
    function (a, b) {
      return new Date(a.when) - new Date(b.when);
    }
  );

  assert.strictEqual(result.sources.length, 1);
  assert.strictEqual(result.sources[0].id, 'overdue');
  assert.ok(/1 overdue task/.test(result.answer), result.answer);

  assert.strictEqual(
    dateOverview.answerOverdueTasks(
      'What are my tasks?',
      entries,
      function (a, b) {
        return new Date(a.when) - new Date(b.when);
      }
    ),
    null
  );
});

test('ask money-intent module distinguishes cost questions from date questions', function () {
  const w = boot({});
  const isCostQuestion = w.Gregoir.askParts.moneyIntent.isCostQuestion;

  assert.strictEqual(isCostQuestion('How much did the car cost?'), true);
  assert.strictEqual(isCostQuestion('What was the price?'), true);
  assert.strictEqual(isCostQuestion('How much did I spend in total?'), true);
  assert.strictEqual(isCostQuestion('When is the dentist?'), false);
  assert.strictEqual(isCostQuestion('What is my next appointment?'), false);
  assert.strictEqual(isCostQuestion('Did I pay the bill?'), false);
});

test('ask money format module formats pounds correctly', function () {
  const w = boot({});
  const formatMoney = w.Gregoir.askParts.moneyFormat.formatMoney;

  assert.strictEqual(typeof formatMoney, 'function');
  assert.strictEqual(formatMoney(0), '£0');
  assert.strictEqual(formatMoney(12), '£12');
  assert.strictEqual(formatMoney(12.5), '£12.50');
  assert.strictEqual(formatMoney(12.99), '£12.99');
  assert.strictEqual(formatMoney(1234.56), '£1,234.56');
});

test('ask money-answer module exposes its cost-answer function', function () {
  const w = boot({});

  assert.strictEqual(
    typeof w.Gregoir.askParts.moneyAnswer.answerCost,
    'function'
  );
});

test('ask date-filter module filters entries by logged and due dates', function () {
  const w = boot({});
  const loggedOn = w.Gregoir.askParts.dateFilter.loggedOn;

  const start = new Date(2026, 9, 21);
  const end = new Date(2026, 9, 22);

  const filter = {
    start: start,
    end: end,
    due: false
  };

  assert.strictEqual(
    loggedOn({ created: new Date(2026, 9, 21, 12).toISOString() }, filter),
    true
  );

  assert.strictEqual(
    loggedOn({ created: new Date(2026, 9, 22, 0).toISOString() }, filter),
    false
  );

  assert.strictEqual(
    loggedOn({ created: 'invalid date' }, filter),
    false
  );

  assert.strictEqual(loggedOn({}, null), true);

  const dueFilter = {
    start: start,
    end: end,
    due: true
  };

  assert.strictEqual(
    loggedOn({
      created: new Date(2026, 9, 21, 12).toISOString(),
      when: new Date(2026, 9, 21, 15).toISOString()
    }, dueFilter),
    true
  );

  assert.strictEqual(
    loggedOn({
      created: new Date(2026, 9, 21, 12).toISOString()
    }, dueFilter),
    false
  );
});

test('Ask date filters interpret date-only values using local calendar dates', function () {
  const w = boot({});
  const loggedOn = w.Gregoir.askParts.dateFilter.loggedOn;
  const originalDateForEntry = w.Gregoir.rules.dateForEntry;

  const start = new Date('2026-11-03T08:00:00.000Z');
  const end = new Date('2026-11-04T08:00:00.000Z');

  w.Gregoir.rules.dateForEntry = function (value, hasTime) {
    if (value === '2026-11-03' && hasTime === false) {
      return new Date('2026-11-03T08:00:00.000Z');
    }

    return originalDateForEntry(value, hasTime);
  };

  const loggedFilter = {
    start: start,
    end: end,
    due: false
  };

  assert.strictEqual(
    loggedOn({ created: '2026-11-03' }, loggedFilter),
    true
  );

  const dueFilter = {
    start: start,
    end: end,
    due: true
  };

  assert.strictEqual(
    loggedOn({
      when: '2026-11-03',
      hasTime: false
    }, dueFilter),
    true
  );

  w.Gregoir.rules.dateForEntry = originalDateForEntry;
});

test('date parser accepts leap day in year 2000', function () {
  const w = boot({});
  const result = w.Gregoir.rules.parse(
    'task on 29/2/00',
    new Date(2026, 9, 21, 10, 0)
  );

  assert.ok(result);
  assert.strictEqual(result.date.getFullYear(), 2000);
  assert.strictEqual(result.date.getMonth(), 1);
  assert.strictEqual(result.date.getDate(), 29);
});

test('date parser preserves four-digit years', function () {
  const w = boot({});
  const result = w.Gregoir.rules.parse(
    'task on 1/2/2049',
    new Date(2026, 9, 21, 10, 0)
  );

  assert.ok(result);
  assert.strictEqual(result.date.getFullYear(), 2049);
  assert.strictEqual(result.date.getMonth(), 1);
  assert.strictEqual(result.date.getDate(), 1);
});

test('ask date-filter module handles explicit dates', function () {
  const w = boot({});
  const dateParts = w.Gregoir.askParts.dateFilter;
  const norm = w.Gregoir.askParts.text.norm;
  const extractTextDate = w.Gregoir.askParts.dateText.extractTextDate;
  const MONTH_NAMES = w.Gregoir.askParts.dateText.MONTH_NAMES;

  const isLoggedQuestion = function (q) {
    return /\bwhat did i save\b/.test(q);
  };

  const isScheduledDateQuestion = function (q) {
    return /\b(when|due|scheduled|appointment|reminder)\b/.test(q);
  };

  const now = new Date(2026, 9, 21, 12, 0, 0, 0);

  const result = dateParts.explicitDateFilter(
    'When is my dentist appointment on 5 November?',
    now,
    norm,
    extractTextDate,
    isLoggedQuestion,
    isScheduledDateQuestion,
    MONTH_NAMES
  );

  assert.ok(result);
  assert.strictEqual(result.label, '5 November 2026');
  assert.strictEqual(result.start.getFullYear(), 2026);
  assert.strictEqual(result.start.getMonth(), 10);
  assert.strictEqual(result.start.getDate(), 5);
  assert.strictEqual(result.due, true);
  assert.strictEqual(result.explicit, true);

  assert.strictEqual(
    dateParts.explicitDateFilter(
      'When is my dentist appointment?',
      now,
      norm,
      extractTextDate,
      isLoggedQuestion,
      isScheduledDateQuestion,
      MONTH_NAMES
    ),
    null
  );

  const historical = dateParts.explicitDateFilter(
    'What happened on 5 November?',
    now,
    norm,
    w.Gregoir.askParts.dateText.extractTextDate,
    w.Gregoir.askParts.dateIntent.isLoggedQuestion,
    w.Gregoir.askParts.dateIntent.isScheduledDateQuestion,
    MONTH_NAMES
  );

  assert.ok(historical);
  assert.strictEqual(historical.label, '5 November 2025');
  assert.strictEqual(historical.logged, true);
  assert.strictEqual(historical.due, false);

  const upcoming = dateParts.explicitDateFilter(
    'When is my dentist appointment on 5 November?',
    new Date(2026, 11, 1, 12, 0, 0, 0),
    norm,
    extractTextDate,
    w.Gregoir.askParts.dateIntent.isLoggedQuestion,
    w.Gregoir.askParts.dateIntent.isScheduledDateQuestion,
    MONTH_NAMES
  );

  assert.ok(upcoming);
  assert.strictEqual(upcoming.label, '5 November 2027');
  assert.strictEqual(upcoming.due, true);
});

test('ask date-filter module calculates date ranges', function () {
  const w = boot({});
  const filter = w.Gregoir.askParts.dateFilter.dateFilter;
  const norm = w.Gregoir.askParts.text.norm;
  const isScheduledDateQuestion = function (q) {
    return /\b(when|due|scheduled|appointment|reminder)\b/.test(q);
  };
  const now = new Date(2026, 9, 21, 12, 0, 0, 0);

  const tomorrow = filter(
    'What is due tomorrow?',
    now,
    norm,
    isScheduledDateQuestion
  );

  assert.ok(tomorrow);
  assert.strictEqual(tomorrow.label, 'tomorrow');
  assert.strictEqual(tomorrow.due, true);
  assert.strictEqual(tomorrow.start.getDate(), 22);
  assert.strictEqual(tomorrow.start.getMonth(), 9);

  const lastWeek = filter(
    'What did I save last week?',
    now,
    norm,
    isScheduledDateQuestion
  );

  assert.ok(lastWeek);
  assert.strictEqual(lastWeek.label, 'last week');
  assert.strictEqual(lastWeek.start.getDay(), 1);
  assert.strictEqual(lastWeek.end - lastWeek.start, 7 * 24 * 60 * 60 * 1000);

  assert.strictEqual(
    filter('Tell me about my car', now, norm, isScheduledDateQuestion),
    null
  );
});

test('ask date ranges: last week filters logged entries to the previous Monday-Sunday', function () {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const mondayOffset = (today.getDay() + 6) % 7;
  const thisMonday = new Date(today);
  thisMonday.setDate(thisMonday.getDate() - mondayOffset);

  const previousMonday = new Date(thisMonday);
  previousMonday.setDate(previousMonday.getDate() - 7);

  const previousSunday = new Date(previousMonday);
  previousSunday.setDate(previousSunday.getDate() + 6);

  const beforePreviousWeek = new Date(previousMonday);
  beforePreviousWeek.setDate(beforePreviousWeek.getDate() - 1);

  const w = boot(stored([
    {
      id: 'previous-monday',
      text: 'Saved entry from previous Monday',
      room: 'notes',
      created: previousMonday.toISOString()
    },
    {
      id: 'previous-sunday',
      text: 'Saved entry from previous Sunday',
      room: 'notes',
      created: previousSunday.toISOString()
    },
    {
      id: 'older',
      text: 'Saved entry from before previous week',
      room: 'notes',
      created: beforePreviousWeek.toISOString()
    },
    {
      id: 'today',
      text: 'Saved entry from today',
      room: 'notes',
      created: today.toISOString()
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.ask.answer('What did I save last week?');
  const ids = result.sources.map(function (entry) { return entry.id; });

  assert.ok(ids.includes('previous-monday'), result.answer);
  assert.ok(ids.includes('previous-sunday'), result.answer);
  assert.ok(!ids.includes('older'), result.answer);
  assert.ok(!ids.includes('today'), result.answer);
});

test('ask date ranges: this month excludes entries from the previous month', function () {
  const now = new Date();
  const firstThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonth = new Date(now.getFullYear(), now.getMonth(), 0);
  const firstLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);

  const w = boot(stored([
    {
      id: 'this-month',
      text: 'Saved entry from this month',
      room: 'notes',
      created: firstThisMonth.toISOString()
    },
    {
      id: 'last-month',
      text: 'Saved entry from last month',
      room: 'notes',
      created: firstLastMonth.toISOString()
    },
    {
      id: 'last-day-last-month',
      text: 'Saved entry on the last day of last month',
      room: 'notes',
      created: lastMonth.toISOString()
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.ask.answer('What did I save this month?');
  const ids = result.sources.map(function (entry) { return entry.id; });

  assert.ok(ids.includes('this-month'), result.answer);
  assert.ok(!ids.includes('last-month'), result.answer);
  assert.ok(!ids.includes('last-day-last-month'), result.answer);
});

test('ask date ranges: last month includes entries from that month only', function () {
  const now = new Date();
  const firstLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
  const firstThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const w = boot(stored([
    {
      id: 'last-month-start',
      text: 'Saved entry at start of last month',
      room: 'notes',
      created: firstLastMonth.toISOString()
    },
    {
      id: 'last-month-end',
      text: 'Saved entry at end of last month',
      room: 'notes',
      created: lastMonthEnd.toISOString()
    },
    {
      id: 'this-month',
      text: 'Saved entry from this month',
      room: 'notes',
      created: firstThisMonth.toISOString()
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.ask.answer('What did I save last month?');
  const ids = result.sources.map(function (entry) { return entry.id; });

  assert.ok(ids.includes('last-month-start'), result.answer);
  assert.ok(ids.includes('last-month-end'), result.answer);
  assert.ok(!ids.includes('this-month'), result.answer);
});

test('date parser interprets two-digit year 01 as 2001', function () {
  const w = boot({});
  const result = w.Gregoir.rules.parse(
    'task on 1/2/01',
    new Date(2026, 9, 21, 10, 0)
  );

  assert.ok(result);
  assert.strictEqual(result.date.getFullYear(), 2001);
  assert.strictEqual(result.date.getMonth(), 1);
  assert.strictEqual(result.date.getDate(), 1);
});

test('date parser interprets two-digit year 50 as 1950', function () {
  const w = boot({});
  const result = w.Gregoir.rules.parse(
    'task on 1/2/50',
    new Date(2026, 9, 21, 10, 0)
  );

  assert.ok(result);
  assert.strictEqual(result.date.getFullYear(), 1950);
  assert.strictEqual(result.date.getMonth(), 1);
  assert.strictEqual(result.date.getDate(), 1);
});

test('date parser rejects leap day in year 2001', function () {
  const w = boot({});
  const result = w.Gregoir.rules.parse(
    'task on 29/2/01',
    new Date(2026, 9, 21, 10, 0)
  );

  assert.strictEqual(result, null);
});

test('ask date-text module parses valid dates and rejects invalid dates', function () {
  const w = boot({});
  const dates = w.Gregoir.askParts.dateText;

  const dayFirst = dates.extractTextDate('Dentist appointment on 5 November');
  assert.ok(dayFirst);
  assert.strictEqual(dayFirst.day, 5);
  assert.strictEqual(dayFirst.month, 10);

  const monthFirst = dates.extractTextDate('Appointment on May 5, 2027');
  assert.ok(monthFirst);
  assert.strictEqual(monthFirst.day, 5);
  assert.strictEqual(monthFirst.month, 4);
  assert.strictEqual(monthFirst.year, 2027);

  const numeric = dates.extractTextDate('Appointment on 05/11/2026');
  assert.ok(numeric);
  assert.strictEqual(numeric.day, 5);
  assert.strictEqual(numeric.month, 10);
  assert.strictEqual(numeric.year, 2026);

  assert.strictEqual(dates.extractTextDate('Appointment on 31 February'), null);
  assert.strictEqual(dates.extractTextDate('No date mentioned'), null);

  const filter = {
    start: new Date(2026, 10, 1),
    end: new Date(2026, 11, 1),
    due: true
  };

  assert.strictEqual(
    dates.textDateMatchesFilter({ text: 'Dentist on 5 November' }, filter),
    true
  );

  assert.strictEqual(
    dates.textDateMatchesFilter({ text: 'Dentist on 5 May' }, filter),
    false
  );
});

test('date parser interprets two-digit year 99 as 1999', function () {
  const w = boot({});
  const result = w.Gregoir.rules.parse(
    'task on 1/2/99',
    new Date(2026, 9, 21, 10, 0)
  );

  assert.ok(result);
  assert.strictEqual(result.date.getFullYear(), 1999);
  assert.strictEqual(result.date.getMonth(), 1);
  assert.strictEqual(result.date.getDate(), 1);
});

test('ask recognises abbreviated, month-first and numeric dates in saved text', function () {
  const cases = [
    'Dentist appointment on Nov 5 2026',
    'Dentist appointment on November 5th 2026',
    'Dentist appointment on 5/11/2026'
  ];

  cases.forEach(function (text) {
    const w = boot(stored([{
      id: 'dentist',
      text: text,
      room: 'appointments',
      created: new Date(2026, 9, 23, 10, 0).toISOString()
    }]));

    w.Gregoir.store.load();

    const result = w.Gregoir.ask.answer(
      'When is the dentist appointment on 5 November 2026?'
    );

    assert.strictEqual(
      result.sources.length,
      1,
      'Expected Ask to recognise the date in: ' + text
    );
    assert.strictEqual(result.sources[0].id, 'dentist');
  });
});

test('question-shaped text is not a dead end', function () {
  const w = boot({});
  assert.notStrictEqual(w.Gregoir.rules.questionLevel('What if I built a cat cafe?'), 'sure');
});

test('question detection recognises doctor-related sentence fragments', function () {
  const w = boot({});

  const statements = [
    'What the doctor said about surgery',
    'What our GP recommended yesterday',
    'When my appointment is',
    'When the doctor called',
    'Where the spare key belongs',
    'Where our passports are',
    'How the boiler works',
    'How my mum felt after surgery',
    'Who the parcel is for',
    'Why the medication changed',
    'What your doctor recommended',
    'What your mum said about the appointment',
    'When your next appointment is',
    'When its warranty expires',
    'Where your passport is kept',
    'Where your spare keys belong',
    'Who your doctor is',
    'Who its previous owner was',
    'How your boiler works',
    'Why your car insurance changed'
  ];

  statements.forEach(function (text) {
    assert.notStrictEqual(
      w.Gregoir.rules.questionLevel(text),
      'sure',
      'Should be filed as a statement: ' + text
    );
  });
});

test('question detection distinguishes possessive fragments from direct questions', function () {
  const w = boot({});

  const cases = [
    { text: 'What your doctor recommended', expected: null },
    { text: 'Where your passport is kept', expected: null },
    { text: 'Who your doctor is', expected: null },
    { text: 'How its engine works', expected: null },
    { text: 'What is your doctor recommending', expected: 'sure' },
    { text: 'Where is your passport', expected: 'sure' },
    { text: 'Who is your doctor', expected: 'sure' },
    { text: 'How does its engine work', expected: 'sure' }
  ];

  cases.forEach(function (item) {
    assert.strictEqual(
      w.Gregoir.rules.questionLevel(item.text),
      item.expected,
      'Unexpected question classification: ' + item.text
    );
  });
});

test('boiler and appointment sentence fragments are not treated as direct questions', function () {
  const w = boot({});

  const fragments = [
    'When my boiler service is due',
    'When the boiler service needs doing',
    'What the engineer said about the boiler',
    'Where the boiler service paperwork is'
  ];

  fragments.forEach(function (text) {
    assert.notStrictEqual(
      w.Gregoir.rules.questionLevel(text),
      'sure',
      'Sentence fragment should not be treated as a direct question: ' + text
    );
  });
});

test('question detection recognises is and are questions with bare noun subjects', function () {
  const w = boot({});

  const questions = [
    'Is boiler service due in March',
    'Are annual checks required for landlords',
    'Is replacement cover included',
    'Are spare keys in the kitchen drawer'
  ];

  questions.forEach(function (text) {
    assert.strictEqual(
      w.Gregoir.rules.questionLevel(text),
      'sure',
      'Bare noun question should be recognised: ' + text
    );
  });
});

test('question detection recognises be-verb questions with longer subjects', function () {
  const w = boot({});

  const questions = [
    'Is the boiler service due in March',
    'Are the replacement filters available',
    'Is my new insurance policy active',
    'Are the annual maintenance checks included'
  ];

  questions.forEach(function (text) {
    assert.strictEqual(
      w.Gregoir.rules.questionLevel(text),
      'sure',
      'Be-verb question should be recognised: ' + text
    );
  });
});

test('question detection does not treat passive fragments as direct questions', function () {
  const w = boot({});

  const fragments = [
    'Is required to renew boiler cover',
    'Are expected to attend the appointment',
    'Is being repaired by the engineer',
    'Are told to wait outside'
  ];

  fragments.forEach(function (text) {
    assert.notStrictEqual(
      w.Gregoir.rules.questionLevel(text),
      'sure',
      'Passive fragment should not be treated as a direct question: ' + text
    );
  });
});

test('question detection leaves subject-first boiler statements unchanged', function () {
  const w = boot({});

  const statements = [
    'The boiler service is due in March',
    'Our annual check is due next month',
    'Boiler cover includes the annual service',
    'The replacement filters are available'
  ];

  statements.forEach(function (text) {
    assert.notStrictEqual(
      w.Gregoir.rules.questionLevel(text),
      'sure',
      'Statement should not be treated as a direct question: ' + text
    );
  });
});

test('question detection recognises auxiliary questions with bare noun subjects', function () {
  const w = boot({});

  const questions = [
    'Do my keys fit',    
    'Does boiler service need doing',
    'Do annual checks require a certificate',
    'Did the engineer include the replacement parts',
    'Can boiler service be booked online',
    'Should annual checks be recorded',
    'Will replacement cover include the service',
    'Have annual checks been completed',
    'Has the engineer sent the report'
  ];

  questions.forEach(function (text) {
    assert.strictEqual(
      w.Gregoir.rules.questionLevel(text),
      'sure',
      'Auxiliary question should be recognised: ' + text
    );
  });
});

test('question detection recognises a wider range of auxiliary question verbs', function () {
  const w = boot({});

  const questions = [
    'Do annual gas safety checks apply to landlords',
    'Do spare keys belong in the kitchen drawer',
    'Can the engineer come tomorrow',
    'Does the engineer know the appointment date',
    'Can annual checks happen remotely',
    'Will the engineer provide a certificate',
    'Does the appointment start at 10',
    'Does the boiler repair affect the warranty',
    'Can the engineer attend on Friday',
    'Will the replacement cover remain active',
    'Does the repair matter',
    'Can the replacement parts arrive tomorrow'
  ];

  questions.forEach(function (text) {
    assert.strictEqual(
      w.Gregoir.rules.questionLevel(text),
      'sure',
      'Auxiliary question should be recognised: ' + text
    );
  });
});

test('expanded auxiliary question detection does not misclassify task instructions', function () {
  const w = boot({});

  const statements = [
    'Do my taxes by Friday',
    'Do the washing before lunch',
    'Have my passport renewed by June',
    'Do not forget to renew boiler cover',
    'Should be completed before the appointment',
    'Can be booked through the engineer',
    'Will be repaired by the end of the week'
  ];

  statements.forEach(function (text) {
    assert.notStrictEqual(
      w.Gregoir.rules.questionLevel(text),
      'sure',
      'Instruction or fragment should not be treated as a question: ' + text
    );
  });
});

test('question detection does not treat auxiliary-led fragments as direct questions', function () {
  const w = boot({});

  const fragments = [
    'Do not forget to renew boiler cover',
    'Should be completed before the appointment',
    'Can be booked through the engineer',
    'Have been waiting for the replacement parts',
    'Will be repaired by the end of the week'
  ];

  fragments.forEach(function (text) {
    assert.notStrictEqual(
      w.Gregoir.rules.questionLevel(text),
      'sure',
      'Auxiliary-led fragment should not be treated as a direct question: ' + text
    );
  });
});

test('question detection preserves ordinary statements after auxiliary words', function () {
  const w = boot({});

  const statements = [
    'The engineer can book the service online',
    'Annual checks should be recorded',
    'The replacement parts will arrive tomorrow',
    'We have completed the annual check'
  ];

  statements.forEach(function (text) {
    assert.notStrictEqual(
      w.Gregoir.rules.questionLevel(text),
      'sure',
      'Subject-first statement should not be treated as a direct question: ' + text
    );
  });
});

test('question detection still recognises direct questions without question marks', function () {
  const w = boot({});

  const questions = [
    'What is the dentist number',
    'When is the appointment',
    'Where are my keys',
    'Who is the parcel for',
    'How do I reset the boiler',
    'Which one should I choose',
    'Why did the boiler stop',
    'Whose keys are these'
  ];

  questions.forEach(function (text) {
    assert.strictEqual(
      w.Gregoir.rules.questionLevel(text),
      'sure',
      'Should be recognised as a question: ' + text
    );
  });
});


test('question detection preserves explicit question marks', function () {
  const w = boot({});

  const questions = [
    'What the doctor said about surgery?',
    'When my appointment is?',
    'Where the spare key belongs?'
  ];

  questions.forEach(function (text) {
    assert.strictEqual(
      w.Gregoir.rules.questionLevel(text),
      'sure'
    );
  });
});

test('question detection does not misroute statements into Ask', function () {
  const w = boot({});
  const statements = [
    'Do my taxes by Friday',
    'Have my passport renewed by June',
    'When I feel anxious I walk by the river',
    'How to bleed a radiator',
    'Where we stayed in Lisbon'
  ];

  statements.forEach(function (text) {
    assert.notStrictEqual(
      w.Gregoir.rules.questionLevel(text),
      'sure',
      'Should not force Ask for: ' + text
    );
  });

  assert.strictEqual(
    w.Gregoir.rules.questionLevel('Is the boiler service due in March'),
    'sure'
  );

  assert.strictEqual(
    w.Gregoir.rules.questionLevel('Where are my keys'),
    'sure'
  );
});

test('ask: paid matches pay', function () {
  const w = boot(stored([{ id: 'a', text: 'Paid electric bill £84', room: 'notes', created: new Date().toISOString() }]));
  w.Gregoir.store.load();
  assert.strictEqual(w.Gregoir.ask.answer('Did I pay the electric bill?').sources.length, 1);
});

test('ask: direct what-did-I-spend-on questions retrieve the saved cost', function () {
  const w = boot(stored([
    {
      id: 'car-service-cost',
      text: 'Car service £150',
      room: 'notes',
      created: new Date().toISOString()
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.ask.answer(
    'What did I spend on the car?'
  );

  assert.ok(/£150/.test(result.answer), result.answer);
  assert.strictEqual(result.sources.length, 1);
  assert.strictEqual(result.sources[0].id, 'car-service-cost');
});

test('ask: like and love aliases retrieve saved food preferences', function () {
  const w = boot(stored([
    {
      id: 'mum-cake-preference',
      text: 'Mum said she loves the lemon drizzle cake from the Italian bakery',
      room: 'notes',
      created: new Date().toISOString()
    }
  ]));

  w.Gregoir.store.load();

  const questions = [
    'What does Mum like?',
    'What cake does Mum like?',
    'What does Mum love?'
  ];

  questions.forEach(function (question) {
    const result = w.Gregoir.ask.answer(question);

    assert.strictEqual(
      result.sources.length,
      1,
      question + ' should retrieve the saved preference'
    );

    assert.strictEqual(
      result.sources[0].id,
      'mum-cake-preference'
    );
  });
});

test('ask: person possession questions preserve lending direction and return status', function () {
  const lent = boot(stored([
    {
      id: 'lent-drill-to-dave',
      text: 'Lent my drill to Dave',
      room: 'notes',
      created: new Date().toISOString()
    }
  ]));

  lent.Gregoir.store.load();

  const outstanding = lent.Gregoir.ask.answer(
    'What does Dave have of mine?'
  );

  assert.ok(/lent your drill to Dave/i.test(outstanding.answer));
  assert.ok(/cannot confirm whether Dave still has it/i.test(outstanding.answer));
  assert.strictEqual(outstanding.sources.length, 1);
  assert.strictEqual(outstanding.sources[0].id, 'lent-drill-to-dave');

  const returned = boot(stored([
    {
      id: 'lent-drill-to-dave',
      text: 'Lent my drill to Dave',
      room: 'notes',
      created: new Date().toISOString()
    },
    {
      id: 'dave-returned-drill',
      text: 'Dave returned my drill',
      room: 'notes',
      created: new Date().toISOString()
    }
  ]));

  returned.Gregoir.store.load();

  const returnedResult = returned.Gregoir.ask.answer(
    'What does Dave have of mine?'
  );

  assert.ok(/saved entry records it as returned/i.test(returnedResult.answer));
  assert.ok(!/cannot confirm whether Dave still has it/i.test(returnedResult.answer));
  assert.strictEqual(returnedResult.sources.length, 2);
  assert.strictEqual(
    returnedResult.sources.map(function (entry) { return entry.id; }).sort().join(','),
    'dave-returned-drill,lent-drill-to-dave'
  );

  const wordingCases = [
    {
      id: 'lent-dave-my-drill',
      text: 'I lent Dave my drill'
    },
    {
      id: 'loaned-dave-my-drill',
      text: 'I loaned Dave my drill'
    },
    {
      id: 'dave-borrowed-my-drill',
      text: 'Dave borrowed my drill'
    },
    {
      id: 'drill-with-dave',
      text: 'My drill is with Dave'
    }
  ];

  wordingCases.forEach(function (fixture) {
    const w = boot(stored([
      {
        id: fixture.id,
        text: fixture.text,
        room: 'notes',
        created: new Date().toISOString()
      }
    ]));

    w.Gregoir.store.load();

    const result = w.Gregoir.ask.answer(
      'What does Dave have of mine?'
    );

    assert.ok(
      /cannot confirm whether Dave still has it/i.test(result.answer),
      fixture.text + ' should preserve uncertainty about return status'
    );

    assert.strictEqual(result.sources.length, 1);
    assert.strictEqual(result.sources[0].id, fixture.id);
  });

  const unrelatedReturn = boot(stored([
    {
      id: 'lent-drill-to-dave',
      text: 'Lent my drill to Dave',
      room: 'notes',
      created: new Date().toISOString()
    },
    {
      id: 'mum-returned-drill',
      text: 'Mum returned my drill',
      room: 'notes',
      created: new Date().toISOString()
    }
  ]));

  unrelatedReturn.Gregoir.store.load();

  const unrelatedResult = unrelatedReturn.Gregoir.ask.answer(
    'What does Dave have of mine?'
  );

  assert.ok(
    /cannot confirm whether Dave still has it/i.test(unrelatedResult.answer)
  );

  assert.strictEqual(unrelatedResult.sources.length, 1);
  assert.strictEqual(
    unrelatedResult.sources[0].id,
    'lent-drill-to-dave'
  );
});

test('ask: person possession questions separate multiple items and people', function () {
  const multipleItems = boot(stored([
    {
      id: 'dave-drill-and-ladder',
      text: 'I lent my drill and ladder to Dave',
      room: 'notes',
      created: new Date().toISOString()
    }
  ]));

  multipleItems.Gregoir.store.load();

  const multipleResult = multipleItems.Gregoir.ask.answer(
    'What does Dave have of mine?'
  );

  assert.ok(
    /lent your drill to Dave/i.test(multipleResult.answer),
    'the drill should be retrieved as an individual item'
  );

  assert.ok(
    /lent your ladder to Dave/i.test(multipleResult.answer),
    'the ladder should be retrieved as an individual item'
  );

  assert.strictEqual(
    (multipleResult.answer.match(/cannot confirm whether Dave still has it/gi) || []).length,
    2,
    'each item should have its own outstanding status'
  );

  assert.strictEqual(multipleResult.sources.length, 1);
  assert.strictEqual(
    multipleResult.sources[0].id,
    'dave-drill-and-ladder'
  );

  const partialReturn = boot(stored([
    {
      id: 'dave-drill-and-ladder',
      text: 'I lent my drill and ladder to Dave',
      room: 'notes',
      created: new Date().toISOString()
    },
    {
      id: 'dave-returned-drill',
      text: 'Dave returned my drill',
      room: 'notes',
      created: new Date().toISOString()
    }
  ]));

  partialReturn.Gregoir.store.load();

  const partialResult = partialReturn.Gregoir.ask.answer(
    'What does Dave have of mine?'
  );

  assert.ok(
    /lent your drill to Dave\. A saved entry records it as returned/i.test(
      partialResult.answer
    ),
    'the drill should be marked returned'
  );

  assert.ok(
    /lent your ladder to Dave\. I could not find a saved return record/i.test(
      partialResult.answer
    ),
    'the ladder should remain outstanding when only the drill was returned'
  );

  assert.strictEqual(partialResult.sources.length, 2);

  assert.strictEqual(
    partialResult.sources.map(function (entry) {
      return entry.id;
    }).sort().join(','),
    'dave-drill-and-ladder,dave-returned-drill'
  );

  const multipleReturns = boot(stored([
    {
      id: 'dave-drill-and-ladder',
      text: 'I lent my drill and ladder to Dave',
      room: 'notes',
      created: new Date().toISOString()
    },
    {
      id: 'dave-returned-both',
      text: 'Dave returned my drill and ladder',
      room: 'notes',
      created: new Date().toISOString()
    }
  ]));

  multipleReturns.Gregoir.store.load();

  const multipleReturnedResult = multipleReturns.Gregoir.ask.answer(
    'What does Dave have of mine?'
  );

  assert.strictEqual(
    (multipleReturnedResult.answer.match(/saved entry records it as returned/gi) || []).length,
    2,
    'a return list should close each explicitly named item'
  );

  assert.ok(
    !/cannot confirm whether Dave still has it/i.test(
      multipleReturnedResult.answer
    )
  );

  assert.strictEqual(multipleReturnedResult.sources.length, 2);

  const multiplePeople = boot(stored([
    {
      id: 'loans-to-two-people',
      text: 'I lent Dave my drill and I lent Mum my ladder',
      room: 'notes',
      created: new Date().toISOString()
    }
  ]));

  multiplePeople.Gregoir.store.load();

  const daveResult = multiplePeople.Gregoir.ask.answer(
    'What does Dave have of mine?'
  );

  assert.ok(/your drill to Dave/i.test(daveResult.answer));
  assert.ok(!/ladder/i.test(daveResult.answer));
  assert.strictEqual(daveResult.sources.length, 1);
  assert.strictEqual(daveResult.sources[0].id, 'loans-to-two-people');

  const mumResult = multiplePeople.Gregoir.ask.answer(
    'What does Mum have of mine?'
  );

  assert.ok(/your ladder to Mum/i.test(mumResult.answer));
  assert.ok(!/drill/i.test(mumResult.answer));
  assert.strictEqual(mumResult.sources.length, 1);
  assert.strictEqual(mumResult.sources[0].id, 'loans-to-two-people');

  const borrowedList = boot(stored([
    {
      id: 'dave-borrowed-tools',
      text: 'Dave borrowed my drill and my ladder',
      room: 'notes',
      created: new Date().toISOString()
    }
  ]));

  borrowedList.Gregoir.store.load();

  const borrowedResult = borrowedList.Gregoir.ask.answer(
    'What does Dave have of mine?'
  );

  assert.ok(/borrowed your drill/i.test(borrowedResult.answer));
  assert.ok(/borrowed your ladder/i.test(borrowedResult.answer));
  assert.strictEqual(
    (borrowedResult.answer.match(/cannot confirm whether Dave still has it/gi) || []).length,
    2
  );
  assert.strictEqual(borrowedResult.sources.length, 1);
});

test('ask: no search words does not dump entries', function () {
  const w = boot(stored([{ id: 'a', text: 'Call mum', room: 'todo', created: new Date().toISOString() }]));
  w.Gregoir.store.load();
  assert.strictEqual(w.Gregoir.ask.answer('What do I have?').sources.length, 0);
});

test('learned room scores stay dormant and unchanged', function () {
  const learned = { grocery: { wishlist: 99 } };
  const w = boot(stored([], learned));
  w.Gregoir.store.load();
  const before = JSON.stringify(w.Gregoir.store.data().learned);
  const result = w.Gregoir.sorter.classify('grocery');
  assert.strictEqual(result.confident, false);
  assert.strictEqual(result.room, null);
  assert.strictEqual(w.Gregoir.sorter.learn('grocery', 'wishlist'), false);
  assert.strictEqual(JSON.stringify(w.Gregoir.store.data().learned), before);
});

test('learning: damaged legacy room scores are cleaned and preserved on load', function () {
  const raw = JSON.stringify({
    entries: [],
    learned: {
      grocery: {
        wishlist: 99,
        broken: 'invalid'
      },
      invalid: 0
    },
    customRooms: []
  });

  const w = boot({ 'gregoir.v1': raw });

  w.Gregoir.store.load();

  const learned = w.Gregoir.store.data().learned;

  assert.strictEqual(learned.grocery.wishlist, 99);
  assert.strictEqual(learned.invalid, undefined);
  assert.strictEqual(learned.grocery.broken, undefined);

  assert.strictEqual(w.Gregoir.store.data().rejectedLearned, true);
  assert.strictEqual(w.Gregoir.store.data().recoveryCopySaved, true);
  assert.strictEqual(w.Gregoir.store.data().recoveryBlocked, false);

  const copies = w.Gregoir.store.recoveryCopies();

  assert.strictEqual(copies.length, 1);
  assert.strictEqual(
    w.localStorage.getItem(copies[0].key),
    raw
  );
});

test('entry deletion preserves the exact original saved record', function () {
  const initial = stored([
    {
      id: 'recovery-delete',
      text: 'Passport is in the desk drawer',
      room: 'notes',
      created: ago(1)
    }
  ]);

  const originalRaw = initial['gregoir.v1'];
  const w = boot(initial);

  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.entries.remove('recovery-delete'),
    true
  );

  const copies = w.Gregoir.store.recoveryCopies();

  assert.strictEqual(copies.length, 1);
  assert.strictEqual(
    w.localStorage.getItem(copies[0].key),
    originalRaw
  );

  assert.strictEqual(
    w.Gregoir.store.data().entries.length,
    0
  );

  assert.strictEqual(
    JSON.parse(w.localStorage.getItem('gregoir.v1')).entries.length,
    0
  );
});

test('entry deletion is cancelled when its recovery copy cannot be created', function () {
  const initial = stored([
    {
      id: 'recovery-failure',
      text: 'Keep this memory',
      room: 'notes',
      created: ago(1)
    }
  ]);

  const w = boot(initial);
  w.Gregoir.store.load();

  const originalSetItem = w.localStorage.setItem;

  w.localStorage.setItem = function (key, value) {
    if (key.indexOf('gregoir.v1.recovery.') === 0) {
      throw new Error('simulated recovery-copy failure');
    }

    return originalSetItem.call(this, key, value);
  };

  assert.strictEqual(
    w.Gregoir.entries.remove('recovery-failure'),
    false
  );

  assert.strictEqual(w.Gregoir.store.saveError(), 'recovery');

  assert.strictEqual(
    w.Gregoir.store.data().entries[0].text,
    'Keep this memory'
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    initial['gregoir.v1']
  );

  assert.strictEqual(w.Gregoir.store.recoveryCopies().length, 0);
});

test('entry deletion is cancelled in read-only mode without creating a recovery copy', function () {
  const w = boot(stored([
    {
      id: 'readonly-delete',
      text: 'Keep this memory',
      room: 'notes',
      created: ago(1)
    }
  ]));

  w.Gregoir.store.load();
  w.Gregoir.store.setWriteMode('readonly');

  assert.strictEqual(
    w.Gregoir.entries.remove('readonly-delete'),
    false
  );

  assert.strictEqual(w.Gregoir.store.saveError(), 'readonly');

  assert.strictEqual(
    w.Gregoir.store.data().entries[0].text,
    'Keep this memory'
  );

  assert.strictEqual(w.Gregoir.store.recoveryCopies().length, 0);
});

test('entry deletion is cancelled when another tab changes saved data', function () {
  const w = boot(stored([
    {
      id: 'concurrent-delete',
      text: 'Original memory',
      room: 'notes',
      created: ago(1)
    }
  ]));

  w.Gregoir.store.load();

  const newerRaw = JSON.stringify({
    entries: [
      {
        id: 'newer-memory',
        text: 'Newer saved memory',
        room: 'notes',
        created: new Date().toISOString()
      }
    ],
    learned: {},
    customRooms: [],
    ask: {
      aliases: [],
      boosts: {},
      unanswered: []
    }
  });

  w.localStorage.setItem('gregoir.v1', newerRaw);

  assert.strictEqual(
    w.Gregoir.entries.remove('concurrent-delete'),
    false
  );

  assert.strictEqual(w.Gregoir.store.saveError(), 'conflict');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    newerRaw
  );

  assert.strictEqual(
    w.Gregoir.store.data().entries[0].text,
    'Original memory'
  );

  assert.strictEqual(w.Gregoir.store.recoveryCopies().length, 0);
});

test('entry deletion rolls back if saving fails after recovery preservation', function () {
  const w = boot(stored([
    {
      id: 'rollback-delete',
      text: 'Keep this original memory',
      room: 'notes',
      created: ago(1)
    }
  ]));

  w.Gregoir.store.load();

  const originalRaw = w.localStorage.getItem('gregoir.v1');
  const originalSetItem = w.localStorage.setItem;

  w.localStorage.setItem = function (key, value) {
    if (key === 'gregoir.v1') {
      throw new Error('simulated main storage failure');
    }

    return originalSetItem.call(this, key, value);
  };

  assert.strictEqual(
    w.Gregoir.entries.remove('rollback-delete'),
    false
  );

  assert.strictEqual(w.Gregoir.store.saveError(), 'storage');

  assert.strictEqual(
    w.Gregoir.store.data().entries[0].text,
    'Keep this original memory'
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    originalRaw
  );

  const copies = w.Gregoir.store.recoveryCopies();

  assert.strictEqual(copies.length, 1);
  assert.strictEqual(
    w.localStorage.getItem(copies[0].key),
    originalRaw
  );
});

test('saving unchanged entry text preserves its source choices', function () {
  const ask = {
    aliases: [],
    boosts: {
      cost: { unchanged: 2 },
      date: { unchanged: 1 }
    },
    unanswered: []
  };

  const w = boot(stored([
    {
      id: 'unchanged',
      text: 'Car service £100',
      room: 'notes',
      created: ago(1)
    }
  ], {}, ask));

  w.Gregoir.store.load();

  const before = JSON.stringify(
    w.Gregoir.store.data().ask.boosts
  );

  assert.strictEqual(
    w.Gregoir.entries.updateText(
      'unchanged',
      'Car service £100'
    ),
    true
  );

  assert.strictEqual(
    JSON.stringify(w.Gregoir.store.data().ask.boosts),
    before
  );
});


test('failed add removes unsaved entry from list and leaves persisted data intact', function () {
  const w = boot(stored());
  w.Gregoir.store.load();
  w.localStorage.failWrites = true;
  const result = w.Gregoir.entries.add({ text: 'Keep this text', room: 'notes' });
  assert.strictEqual(result.saved, false);
  assert.strictEqual(result.entry.text, 'Keep this text');
  assert.strictEqual(w.Gregoir.entries.byRoom('notes').length, 0);
  assert.strictEqual(JSON.parse(w.localStorage._['gregoir.v1']).entries.length, 0);
});

test('failed delete leaves entry visible and stored', function () {
  const w = boot(stored([{ id: 'a', text: 'Keep me', room: 'notes', tags: ['old'], created: new Date().toISOString() }]));
  w.Gregoir.store.load();
  w.localStorage.failWrites = true;
  assert.strictEqual(w.Gregoir.entries.remove('a'), false);
  assert.strictEqual(w.Gregoir.entries.byRoom('notes').length, 1);
  assert.strictEqual(JSON.parse(w.localStorage._['gregoir.v1']).entries[0].text, 'Keep me');
});


test('editing an entry clears only its saved source choices', function () {
  const ask = {
    aliases: [],
    boosts: {
      cost: { a: 2, b: 1 },
      date: { a: 1 },
      other: { c: 3 }
    },
    unanswered: []
  };
  const w = boot(stored([
    { id: 'a', text: 'Car service £100', room: 'notes', created: ago(2) },
    { id: 'b', text: 'Boiler service £120', room: 'notes', created: ago(1) }
  ], {}, ask));

  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.entries.updateText('a', 'Car service £150'), true);

  const boosts = w.Gregoir.store.data().ask.boosts;
  assert.deepStrictEqual(Object.keys(boosts), ['cost', 'other']);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(boosts.cost)), { b: 1 });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(boosts.other)), { c: 3 });
});

test('deleting an entry clears only its saved source choices', function () {
  const ask = {
    aliases: [],
    boosts: {
      cost: { a: 2, b: 1 },
      date: { a: 1 },
      other: { c: 3 }
    },
    unanswered: []
  };
  const w = boot(stored([
    { id: 'a', text: 'Car service £100', room: 'notes', created: ago(2) },
    { id: 'b', text: 'Boiler service £120', room: 'notes', created: ago(1) }
  ], {}, ask));

  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.entries.remove('a'), true);

  const boosts = w.Gregoir.store.data().ask.boosts;
  assert.deepStrictEqual(Object.keys(boosts), ['cost', 'other']);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(boosts.cost)), { b: 1 });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(boosts.other)), { c: 3 });
});

test('failed edit restores the original source choices', function () {
  const ask = {
    aliases: [],
    boosts: { cost: { a: 2, b: 1 }, other: { c: 3 } },
    unanswered: []
  };
  const w = boot(stored([
    { id: 'a', text: 'Car service £100', room: 'notes', created: ago(2) }
  ], {}, ask));

  w.Gregoir.store.load();
  const before = JSON.stringify(w.Gregoir.store.data().ask.boosts);
  w.localStorage.failWrites = true;

  assert.strictEqual(w.Gregoir.entries.updateText('a', 'Car service £150'), false);
  assert.strictEqual(w.Gregoir.store.data().entries[0].text, 'Car service £100');
  assert.strictEqual(JSON.stringify(w.Gregoir.store.data().ask.boosts), before);
});

test('failed delete restores the original source choices', function () {
  const ask = {
    aliases: [],
    boosts: { cost: { a: 2, b: 1 }, other: { c: 3 } },
    unanswered: []
  };
  const w = boot(stored([
    { id: 'a', text: 'Car service £100', room: 'notes', created: ago(2) }
  ], {}, ask));

  w.Gregoir.store.load();
  const before = JSON.stringify(w.Gregoir.store.data().ask.boosts);
  w.localStorage.failWrites = true;

  assert.strictEqual(w.Gregoir.entries.remove('a'), false);
  assert.strictEqual(w.Gregoir.store.data().entries[0].text, 'Car service £100');
  assert.strictEqual(JSON.stringify(w.Gregoir.store.data().ask.boosts), before);
});

test('moving an entry to its existing room preserves its date and completion state', function () {
  const future = new Date(Date.now() + 2 * 86400000).toISOString();

  const w = boot(stored([
    {
      id: 'same-room',
      text: 'Existing appointment',
      room: 'appointments',
      when: future,
      hasTime: true,
      done: true,
      created: ago(1)
    }
  ]));

  w.Gregoir.store.load();

  let writes = 0;
  const originalSetItem = w.localStorage.setItem;

  w.localStorage.setItem = function (key, value) {
    if (key === 'gregoir.v1') writes++;
    return originalSetItem.call(this, key, value);
  };

  assert.strictEqual(
    w.Gregoir.entries.move('same-room', 'appointments'),
    true
  );

  const entry = w.Gregoir.entries.byRoom('appointments')[0];

  assert.strictEqual(entry.room, 'appointments');
  assert.strictEqual(entry.when, future);
  assert.strictEqual(entry.hasTime, true);
  assert.strictEqual(entry.done, true);
  assert.strictEqual(writes, 0);
});

test('moving a dated entry to a non-dated room removes it from the agenda', function () {
  const future = new Date(Date.now() + 2 * 86400000).toISOString();

  const w = boot(stored([
    {
      id: 'a',
      text: 'Dentist appointment',
      room: 'appointments',
      when: future,
      hasTime: true,
      done: false,
      created: ago(1)
    }
  ]));

  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.agenda.getItems().length, 1);
  assert.strictEqual(w.Gregoir.entries.move('a', 'notes'), true);

  const entry = w.Gregoir.entries.byRoom('notes')[0];

  assert.strictEqual(entry.room, 'notes');
  assert.strictEqual(entry.when, null);
  assert.strictEqual(entry.hasTime, false);
  assert.strictEqual(w.Gregoir.agenda.getItems().length, 0);
});


test('moving an entry to an unknown room is rejected without changing it', function () {
  const w = boot(stored([
    {
      id: 'a',
      text: 'Dentist appointment',
      room: 'appointments',
      when: new Date(Date.now() + 2 * 86400000).toISOString(),
      hasTime: true,
      done: false,
      created: ago(1)
    }
  ]));

  w.Gregoir.store.load();

  const before = Object.assign({}, w.Gregoir.entries.byRoom('appointments')[0]);

  assert.strictEqual(w.Gregoir.entries.move('a', 'missing-room'), false);

  const after = w.Gregoir.entries.byRoom('appointments')[0];

  assert.strictEqual(after.room, before.room);
  assert.strictEqual(after.when, before.when);
  assert.strictEqual(after.hasTime, before.hasTime);
});


test('failed move restores the original date and time settings', function () {
  const future = new Date(Date.now() + 2 * 86400000).toISOString();

  const w = boot(stored([
    {
      id: 'a',
      text: 'Dentist appointment',
      room: 'appointments',
      when: future,
      hasTime: true,
      done: false,
      created: ago(1)
    }
  ]));

  w.Gregoir.store.load();
  w.localStorage.failWrites = true;

  assert.strictEqual(w.Gregoir.entries.move('a', 'notes'), false);

  const entry = w.Gregoir.entries.byRoom('appointments')[0];

  assert.strictEqual(entry.room, 'appointments');
  assert.strictEqual(entry.when, future);
  assert.strictEqual(entry.hasTime, true);
  assert.strictEqual(w.Gregoir.agenda.getItems().length, 1);
});

test('saving unchanged tags does not write to storage', function () {
  const w = boot(stored([
    {
      id: 'same-tags',
      text: 'A tagged memory',
      room: 'notes',
      tags: ['Home', 'Important'],
      created: new Date().toISOString()
    }
  ]));

  w.Gregoir.store.load();

  let writes = 0;
  const originalSetItem = w.localStorage.setItem;

  w.localStorage.setItem = function (key, value) {
    if (key === 'gregoir.v1') writes++;
    return originalSetItem.call(this, key, value);
  };

  assert.strictEqual(
    w.Gregoir.entries.setTags('same-tags', ['Home', 'Important']),
    true
  );

  assert.strictEqual(writes, 0);
});

test('tag cleaning handles prototype-like names and case-insensitive duplicates', function () {
  const w = boot(stored([
    {
      id: 'a',
      text: 'Tag test',
      room: 'notes',
      tags: [],
      created: new Date().toISOString()
    }
  ]));

  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.entries.setTags('a', [
      'constructor',
      'toString',
      '__proto__',
      'CONSTRUCTOR',
      'TOSTRING',
      '__PROTO__'
    ]),
    true
  );

  assert.strictEqual(
    JSON.stringify(w.Gregoir.store.data().entries[0].tags),
    JSON.stringify(['constructor', 'toString', '__proto__'])
  );
});

test('failed edits, tags, done, pin and move all revert in memory', function () {
  const w = boot(stored([{ id: 'a', text: 'Original', room: 'notes', tags: ['old'], done: false, pinned: false, created: new Date().toISOString() }]));
  w.Gregoir.store.load();
  w.localStorage.failWrites = true;
  assert.strictEqual(w.Gregoir.entries.updateText('a', 'Changed'), false);
  assert.strictEqual(w.Gregoir.store.data().entries[0].text, 'Original');
  assert.strictEqual(w.Gregoir.entries.setTags('a', ['new']), false);
  assert.strictEqual(w.Gregoir.store.data().entries[0].tags[0], 'old');
  assert.strictEqual(w.Gregoir.entries.toggleDone('a'), false);
  assert.strictEqual(w.Gregoir.store.data().entries[0].done, false);
  assert.strictEqual(w.Gregoir.entries.togglePinned('a'), null);
  assert.strictEqual(w.Gregoir.store.data().entries[0].pinned, false);
  assert.strictEqual(w.Gregoir.entries.move('a', 'todo'), false);
  assert.strictEqual(w.Gregoir.store.data().entries[0].room, 'notes');
});

test('custom room reload does not repair entries when storage is unavailable', function () {
  const w = boot(stored());
  w.Gregoir.store.load();

  w.Gregoir.store.data().storageUnavailable = true;
  w.Gregoir.store.data().entries.push({
    id: 'orphan',
    text: 'An entry with an unknown room',
    room: 'custom_missing'
  });

  const before = JSON.stringify(w.Gregoir.store.data().entries);

  w.Gregoir.customRooms.init();

  assert.strictEqual(
    JSON.stringify(w.Gregoir.store.data().entries),
    before
  );

  assert.strictEqual(
    w.Gregoir.store.data().roomRepairSaveFailed,
    undefined
  );

  assert.strictEqual(w.Gregoir.store.saveError(), null);
});

test('custom room operations revert when storage is unavailable', function () {
  const w = boot(stored());
  w.Gregoir.store.load();

  w.Gregoir.store.data().storageUnavailable = true;

  const room = {
    id: 'custom_books',
    name: 'Books',
    icon: 'book'
  };

  w.Gregoir.store.data().customRooms.push(room);
  w.Gregoir.rooms.push({
    id: room.id,
    name: room.name,
    icon: room.icon,
    dated: false,
    words: ['Books']
  });

  const added = w.Gregoir.customRooms.add('Travel', 'plane');
  const renamed = w.Gregoir.customRooms.rename('custom_books', 'Reading');
  const removed = w.Gregoir.customRooms.remove('custom_books');

  assert.strictEqual(added.ok, false);
  assert.strictEqual(renamed.ok, false);
  assert.strictEqual(removed.ok, false);

  assert.strictEqual(
    w.Gregoir.store.data().customRooms.length,
    1
  );

  assert.strictEqual(
    w.Gregoir.store.data().customRooms[0].name,
    'Books'
  );

  assert.strictEqual(
    w.Gregoir.rooms.some(function (item) {
      return item.id === 'custom_books' && item.name === 'Books';
    }),
    true
  );
});

test('custom room creation rejects non-string names', function () {
  const w = boot(stored());
  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  [null, 123, {}, ['Books']].forEach(function (name) {
    const result = w.Gregoir.customRooms.add(name, 'book');
    assert.strictEqual(result.ok, false);
  });

  assert.strictEqual(w.Gregoir.store.data().customRooms.length, 0);
});

test('custom room creation enforces the minimum after whitespace cleaning', function () {
  const w = boot(stored());
  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  assert.strictEqual(w.Gregoir.customRooms.add(' A ', 'book').ok, false);
  assert.strictEqual(w.Gregoir.customRooms.add('   ', 'book').ok, false);

  const valid = w.Gregoir.customRooms.add('AB', 'book');

  assert.strictEqual(valid.ok, true);
  assert.strictEqual(valid.room.name, 'AB');
});

test('custom room creation accepts 20 characters but rejects 21', function () {
  const w = boot(stored());
  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  const valid = w.Gregoir.customRooms.add('A'.repeat(20), 'book');
  const invalid = w.Gregoir.customRooms.add('B'.repeat(21), 'book');

  assert.strictEqual(valid.ok, true);
  assert.strictEqual(valid.room.name.length, 20);
  assert.strictEqual(invalid.ok, false);
  assert.strictEqual(w.Gregoir.store.data().customRooms.length, 1);
});

test('custom room creation rejects case-insensitive built-in room duplicates', function () {
  const w = boot(stored());
  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  const result = w.Gregoir.customRooms.add('  NOTES  ', 'book');

  assert.strictEqual(result.ok, false);
  assert.strictEqual(w.Gregoir.store.data().customRooms.length, 0);
});

test('custom room creation rejects duplicate names after case and whitespace normalisation', function () {
  const w = boot(stored());
  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  const first = w.Gregoir.customRooms.add('Reading List', 'book');
  const second = w.Gregoir.customRooms.add('  reading   list  ', 'star');

  assert.strictEqual(first.ok, true);
  assert.strictEqual(second.ok, false);
  assert.strictEqual(w.Gregoir.store.data().customRooms.length, 1);
  assert.strictEqual(w.Gregoir.store.data().customRooms[0].name, 'Reading List');
});

test('custom room creation falls back to a supported icon', function () {
  const w = boot(stored());
  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  const result = w.Gregoir.customRooms.add('Bookshelf', 'unknown-icon');

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.room.icon, 'book');
  assert.strictEqual(w.Gregoir.store.data().customRooms[0].icon, 'book');
});

test('custom room creation persists the normalised name', function () {
  const w = boot(stored());
  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  const result = w.Gregoir.customRooms.add('  Reading   Room  ', 'book');
  const saved = w.Gregoir.store.data().customRooms[0];

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.room.name, 'Reading Room');
  assert.strictEqual(saved.name, 'Reading Room');
});

test('custom room reload is idempotent after successful creation', function () {
  const w = boot(stored());
  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  const result = w.Gregoir.customRooms.add('Reading Room', 'book');

  assert.strictEqual(result.ok, true);

  w.Gregoir.customRooms.reload();
  w.Gregoir.customRooms.reload();

  const matches = w.Gregoir.rooms.filter(function (room) {
    return room.id === result.room.id;
  });

  assert.strictEqual(matches.length, 1);
});

test('custom room creation survives a fresh storage load', function () {
  const w = boot(stored());
  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  const result = w.Gregoir.customRooms.add('Travel Plans', 'plane');

  assert.strictEqual(result.ok, true);

  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  const room = w.Gregoir.rooms.filter(function (item) {
    return item.id === result.room.id;
  })[0];

  assert.ok(room);
  assert.strictEqual(room.name, 'Travel Plans');
  assert.strictEqual(room.icon, 'plane');
});

test('custom room deletion preserves the exact original data before moving entries', function () {
  const original = {
    entries: [
      {
        id: 'book-entry',
        text: 'The important book is on the shelf',
        room: 'custom_books'
      }
    ],
    learned: {},
    customRooms: [
      { id: 'custom_books', name: 'Books', icon: 'book' }
    ],
    ask: {
      aliases: [],
      boosts: {},
      unanswered: []
    }
  };

  const w = boot({
    'gregoir.v1': JSON.stringify(original)
  });

  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  const result = w.Gregoir.customRooms.remove('custom_books');

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.moved, 1);

  const copies = w.Gregoir.store.recoveryCopies();

  assert.strictEqual(copies.length, 1);
  assert.strictEqual(copies[0].kind, 'recovery');

  const preserved = JSON.parse(
    w.localStorage._[copies[0].key]
  );

  assert.strictEqual(
    preserved.entries[0].room,
    'custom_books'
  );

  assert.strictEqual(
    preserved.customRooms[0].name,
    'Books'
  );

  const saved = JSON.parse(
    w.localStorage.getItem('gregoir.v1')
  );

  assert.strictEqual(saved.entries[0].room, 'notes');
  assert.strictEqual(saved.customRooms.length, 0);
});

test('custom room deletion is cancelled when its recovery copy cannot be preserved', function () {
  const original = {
    entries: [
      {
        id: 'book-entry',
        text: 'The important book is on the shelf',
        room: 'custom_books'
      }
    ],
    learned: {},
    customRooms: [
      { id: 'custom_books', name: 'Books', icon: 'book' }
    ],
    ask: {
      aliases: [],
      boosts: {},
      unanswered: []
    }
  };

  const w = boot({
    'gregoir.v1': JSON.stringify(original)
  });

  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  const originalSetItem = w.localStorage.setItem;

  w.localStorage.setItem = function (key, value) {
    if (key.indexOf('gregoir.v1.recovery.') === 0) {
      throw new Error('simulated recovery-copy failure');
    }

    return originalSetItem.call(this, key, value);
  };

  const result = w.Gregoir.customRooms.remove('custom_books');

  assert.strictEqual(result.ok, false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'recovery');

  assert.strictEqual(
    w.Gregoir.store.data().entries[0].room,
    'custom_books'
  );

  assert.strictEqual(
    w.Gregoir.store.data().customRooms[0].name,
    'Books'
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    JSON.stringify(original)
  );

  assert.strictEqual(w.Gregoir.store.recoveryCopies().length, 0);
});

test('custom room deletion is cancelled when saved data changes in another tab', function () {
  const original = {
    entries: [
      {
        id: 'book-entry',
        text: 'The important book is on the shelf',
        room: 'custom_books'
      }
    ],
    learned: {},
    customRooms: [
      { id: 'custom_books', name: 'Books', icon: 'book' }
    ],
    ask: {
      aliases: [],
      boosts: {},
      unanswered: []
    }
  };

  const w = boot({
    'gregoir.v1': JSON.stringify(original)
  });

  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  const newerRaw = JSON.stringify({
    entries: [
      {
        id: 'newer-entry',
        text: 'A newer saved memory',
        room: 'notes'
      }
    ],
    learned: {},
    customRooms: [],
    ask: {
      aliases: [],
      boosts: {},
      unanswered: []
    }
  });

  w.localStorage.setItem('gregoir.v1', newerRaw);

  const result = w.Gregoir.customRooms.remove('custom_books');

  assert.strictEqual(result.ok, false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'conflict');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    newerRaw
  );

  assert.strictEqual(
    w.Gregoir.store.data().entries[0].room,
    'custom_books'
  );

  assert.strictEqual(
    w.Gregoir.store.data().customRooms[0].name,
    'Books'
  );

  assert.strictEqual(w.Gregoir.store.recoveryCopies().length, 0);
});

test('custom room deletion does not create recovery copies in read-only mode', function () {
  const original = {
    entries: [
      {
        id: 'book-entry',
        text: 'The important book is on the shelf',
        room: 'custom_books'
      }
    ],
    learned: {},
    customRooms: [
      { id: 'custom_books', name: 'Books', icon: 'book' }
    ],
    ask: {
      aliases: [],
      boosts: {},
      unanswered: []
    }
  };

  const w = boot({
    'gregoir.v1': JSON.stringify(original)
  });

  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();
  w.Gregoir.store.setWriteMode('readonly');

  const result = w.Gregoir.customRooms.remove('custom_books');

  assert.strictEqual(result.ok, false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'readonly');

  assert.strictEqual(
    w.Gregoir.store.data().entries[0].room,
    'custom_books'
  );

  assert.strictEqual(
    w.Gregoir.store.data().customRooms[0].name,
    'Books'
  );

  assert.strictEqual(w.Gregoir.store.recoveryCopies().length, 0);
});

test('custom room rename is cancelled when saved data changes in another tab', function() {
  const original = {
    entries: [],
    learned: {},
    customRooms: [
      { id: 'custom_books', name: 'Books', icon: 'book' }
    ],
    ask: {
      aliases: [],
      boosts: {},
      unanswered: []
    }
  };
  
  const w = boot({
    'gregoir.v1': JSON.stringify(original)
  });
  
  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();
  
  const newerRaw = JSON.stringify({
    entries: [],
    learned: {},
    customRooms: [
      { id: 'custom_books', name: 'Reading', icon: 'book' }
    ],
    ask: {
      aliases: [],
      boosts: {},
      unanswered: []
    }
  });
  
  w.localStorage.setItem('gregoir.v1', newerRaw);
  
  const result = w.Gregoir.customRooms.rename(
    'custom_books',
    'Library'
  );
  
  assert.strictEqual(result.ok, false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'conflict');
  
  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    newerRaw
  );
  
  assert.strictEqual(
    w.Gregoir.store.data().customRooms[0].name,
    'Books'
  );
  
  assert.strictEqual(
    w.Gregoir.rooms.filter(function(room) {
      return room.id === 'custom_books';
    })[0].name,
    'Books'
  );
});

test('failed custom-room creation leaves no in-memory or stored room', function () {
  const w = boot(stored());
  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();
  w.localStorage.failWrites = true;
  const result = w.Gregoir.customRooms.add('Bookshelf', 'book');
  assert.strictEqual(result.ok, false);
  assert.strictEqual(w.Gregoir.store.data().customRooms.length, 0);
  assert.strictEqual(w.Gregoir.rooms.some(function (room) { return room.name === 'Bookshelf'; }), false);
  assert.strictEqual(JSON.parse(w.localStorage._['gregoir.v1']).customRooms.length, 0);
});

test('backup interface supports export and restore without claiming a backup timestamp', function () {
  const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
  const main = fs.readFileSync(__dirname + '/../js/main.js', 'utf8');

  assert.ok(html.includes('id="btn-export"'));
  assert.ok(html.includes('id="btn-import"'));
  assert.ok(html.includes('id="file-import"'));
  assert.ok(html.includes('accept=".json,application/json"'));

  assert.ok(main.includes('M.store.exportJSON()'));
  assert.ok(main.includes('M.store.importJSON(file'));
  assert.ok(main.includes('Restoring this backup will replace all Gregoir data'));
  assert.ok(main.includes('The existing saved data has been kept.'));
  assert.ok(main.includes('Backup restored successfully.'));
  assert.ok(main.includes('file.size > 5 * 1024 * 1024'));
  assert.ok(!main.includes('gregoir.lastBackup'));
  assert.ok(main.includes("Download started. I can't confirm the file was saved."));
});

test('restore imports entries, room-learning data and Ask learning data', function () {
  const w = boot(stored([
    { id: 'old', text: 'Existing entry', room: 'notes' }
  ]));

  w.Gregoir.store.load();

  const backup = {
    entries: [
      { id: 'restored', text: 'Restored entry', room: 'notes' }
    ],
    learned: { example: 2 },
    customRooms: [{ id: 'custom_books', name: 'Books', icon: 'book' }],
    ask: {
      aliases: [['gp', 'doctor']],
      boosts: {
        'gp doctor': {
          restored: 2
        }
      },
      unanswered: [{ q: 'Who was that?', at: '2026-01-01' }]
    }
  };

  installSuccessfulFileReader(w);

  let result = null;

  w.Gregoir.store.importJSON(
    { size: 100, content: JSON.stringify(backup) },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, true);
  assert.strictEqual(w.Gregoir.store.data().entries.length, 1);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'restored');
  assert.strictEqual(w.Gregoir.store.data().learned.example, 2);
  assert.strictEqual(w.Gregoir.store.data().customRooms.length, 1);
  assert.strictEqual(w.Gregoir.store.data().ask.aliases[0][0], 'gp');
  assert.strictEqual(
    w.Gregoir.store.data().ask.boosts['gp doctor'].restored,
    2
  );
  assert.strictEqual(w.Gregoir.store.data().ask.unanswered.length, 1);

  const saved = JSON.parse(w.localStorage._['gregoir.v1']);
  assert.strictEqual(saved.entries[0].id, 'restored');
});

test('restore preserves the exact existing record before replacing it', function () {
  const w = boot(stored([
    { id: 'existing', text: 'Existing memory', room: 'notes' }
  ]));

  w.Gregoir.store.load();

  const before = w.localStorage.getItem('gregoir.v1');

  installSuccessfulFileReader(w);

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 100,
      content: JSON.stringify({
        entries: [
          { id: 'restored', text: 'Restored memory', room: 'notes' }
        ]
      })
    },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, true);

  const copies = w.Gregoir.store.recoveryCopies();

  assert.strictEqual(copies.length, 1);
  assert.strictEqual(
    w.localStorage.getItem(copies[0].key),
    before
  );
  assert.strictEqual(
    w.Gregoir.store.data().entries[0].id,
    'restored'
  );
});

test('restore is cancelled when the current record changes during file reading', function () {
  const w = boot(stored([
    { id: 'existing', text: 'Existing memory', room: 'notes' }
  ]));

  w.Gregoir.store.load();

  const before = w.localStorage.getItem('gregoir.v1');
  const externalChange = JSON.stringify({
    entries: [
      { id: 'external', text: 'Newer external memory', room: 'notes' }
    ]
  });

  w.FileReader = function () {
    this.readAsText = function (file) {
      w.localStorage._['gregoir.v1'] = externalChange;
      this.result = file.content;
      this.onload();
    };
  };

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 100,
      content: JSON.stringify({
        entries: [
          { id: 'restored', text: 'Restored memory', room: 'notes' }
        ]
      })
    },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'conflict');
  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    externalChange
  );
  assert.strictEqual(
    w.Gregoir.store.data().entries[0].id,
    'existing'
  );
  assert.strictEqual(w.Gregoir.store.recoveryCopies().length, 0);
  assert.notStrictEqual(before, externalChange);
});

test('restore is cancelled when the existing record cannot be preserved', function () {
  const w = boot(stored([
    { id: 'existing', text: 'Existing memory', room: 'notes' }
  ]));

  w.Gregoir.store.load();

  const before = w.localStorage.getItem('gregoir.v1');

  installSuccessfulFileReader(w);

  w.localStorage.failWrites = true;

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 100,
      content: JSON.stringify({
        entries: [
          { id: 'restored', text: 'Restored memory', room: 'notes' }
        ]
      })
    },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'recovery');
  assert.strictEqual(w.localStorage._['gregoir.v1'], before);
  assert.strictEqual(
    w.Gregoir.store.data().entries[0].id,
    'existing'
  );  
  assert.strictEqual(w.Gregoir.store.recoveryCopies().length, 0);
});

test('restore is rejected when existing storage cannot be read', function () {
  const w = boot(stored([
    { id: 'existing', text: 'Existing memory', room: 'notes' }
  ]));

  w.Gregoir.store.load();

  const before = w.localStorage._['gregoir.v1'];
  const originalGetItem = w.localStorage.getItem;

  w.localStorage.getItem = function (key) {
    if (key === 'gregoir.v1') {
      throw new Error('simulated storage read failure');
    }

    return originalGetItem.call(this, key);
  };

  installSuccessfulFileReader(w);

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 100,
      content: JSON.stringify({
        entries: [
          { id: 'replacement', text: 'Replacement memory', room: 'notes' }
        ]
      })
    },
    function (ok) {
      result = ok;
    }
  );

  assert.strictEqual(result, false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'storage');
  assert.strictEqual(w.localStorage._['gregoir.v1'], before);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'existing');
});

test('restore succeeds when no existing primary record is present', function () {
  const w = boot({});

  w.Gregoir.store.load();

  installSuccessfulFileReader(w);

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 100,
      content: JSON.stringify({
        entries: [
          { id: 'first-entry', text: 'First saved memory', room: 'notes' }
        ]
      })
    },
    function (ok) {
      result = ok;
    }
  );

  assert.strictEqual(result, true);
  assert.strictEqual(w.Gregoir.store.data().entries.length, 1);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'first-entry');

  const saved = JSON.parse(w.localStorage._['gregoir.v1']);

  assert.strictEqual(saved.entries[0].id, 'first-entry');
  assert.strictEqual(w.Gregoir.store.recoveryCopies().length, 0);
});

test('read-only restore is rejected before creating a recovery copy', function () {
  const w = boot(stored([
    { id: 'keep', text: 'Keep this entry', room: 'notes' }
  ]));

  w.Gregoir.store.setWriteMode('readonly');
  w.Gregoir.store.load();

  const before = w.localStorage._['gregoir.v1'];

  let result = null;

  w.Gregoir.store.importJSON(
    { size: 20 },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'readonly');
  assert.strictEqual(w.localStorage._['gregoir.v1'], before);
  assert.strictEqual(w.Gregoir.store.recoveryCopies().length, 0);
});

test('restore is cancelled if tab becomes read-only while file is being read', function () {
  const w = boot(stored([
    { id: 'keep', text: 'Keep this entry', room: 'notes' }
  ]));

  w.Gregoir.store.load();

  const before = w.localStorage._['gregoir.v1'];

  let reader = null;
  let result = null;

  w.FileReader = function () {
    reader = this;

    this.readAsText = function () {};
  };

  w.Gregoir.store.importJSON(
    { size: 20 },
    function (ok) { result = ok; }
  );

  assert.ok(reader);

  w.Gregoir.store.setWriteMode('readonly');

  reader.result = JSON.stringify({
    entries: [
      { id: 'replacement', text: 'Replacement entry', room: 'notes' }
    ]
  });

  reader.onload();

  assert.strictEqual(result, false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'readonly');
  assert.strictEqual(w.localStorage._['gregoir.v1'], before);
  assert.strictEqual(w.Gregoir.store.recoveryCopies().length, 0);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'keep');
});

test('restore rejects malformed JSON without changing existing data', function () {
  const w = boot(stored([
    { id: 'keep', text: 'Keep this entry', room: 'notes' }
  ]));

  w.Gregoir.store.load();

  const before = w.localStorage._['gregoir.v1'];

  w.FileReader = function () {
    this.readAsText = function () {
      this.result = '{"entries":';
      this.onload();
    };
  };

  let result = null;

  w.Gregoir.store.importJSON(
    { size: 20 },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, false);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'keep');
  assert.strictEqual(w.localStorage._['gregoir.v1'], before);
});

test('new restore attempts clear stale storage errors before reading', function () {
  const w = boot(stored([
    { id: 'keep', text: 'Keep this entry', room: 'notes' }
  ]));

  w.Gregoir.store.load();

  w.localStorage.failWrites = true;
  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'storage');

  w.localStorage.failWrites = false;

  w.FileReader = function () {
    this.readAsText = function () {
      this.result = '{"entries":';
      this.onload();
    };
  };

  let result = null;

  w.Gregoir.store.importJSON(
    { size: 20 },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, false);
  assert.strictEqual(w.Gregoir.store.saveError(), null);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'keep');
});

test('new restore attempts clear stale errors when file reading fails', function () {
  const w = boot(stored());

  w.Gregoir.store.load();

  w.localStorage.failWrites = true;
  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'storage');

  w.localStorage.failWrites = false;

  w.FileReader = function () {
    this.readAsText = function () {
      this.onerror();
    };
  };

  let result = null;

  w.Gregoir.store.importJSON(
    { size: 20 },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, false);
  assert.strictEqual(w.Gregoir.store.saveError(), null);
});

test('restore rejects malformed optional entry fields without changing existing data', function () {
  const invalidEntries = [
    { id: 'bad-date', text: 'Bad date', room: 'notes', when: 'not-a-date' },
    { id: 'bad-time-flag', text: 'Bad time flag', room: 'notes', hasTime: 'yes' },
    { id: 'bad-done-flag', text: 'Bad done flag', room: 'notes', done: 1 },
    { id: 'bad-pinned-flag', text: 'Bad pinned flag', room: 'notes', pinned: 'true' },
    { id: 'bad-created', text: 'Bad created date', room: 'notes', created: 'not-a-date' },
    { id: 'bad-tags', text: 'Bad tags', room: 'notes', tags: 'home, work' },
    { id: 'too-many-tags', text: 'Too many tags', room: 'notes', tags: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] },
    { id: 'bad-amounts', text: 'Bad amounts', room: 'notes', amounts: ['not-money'] },
    { id: 'bad-amount', text: 'Bad amount', room: 'notes', amount: '12.50' },
    { id: 'bad-fact', text: 'Bad fact', room: 'notes', fact: { attr: 'location', items: ['keys'] } },
    { id: 'numeric-date', text: 'Numeric date', room: 'notes', when: 123 },
    { id: 'null-created', text: 'Null creation date', room: 'notes', created: null },
    { id: 'non-string-tag', text: 'Non-string tag', room: 'notes', tags: ['home', 7] },
    { id: 'blank-tag', text: 'Blank tag', room: 'notes', tags: ['   '] },
    { id: 'null-amount', text: 'Null structured amount', room: 'notes', amounts: [null] },
    { id: 'object-amount', text: 'Object structured amount', room: 'notes', amount: { value: 12 } },
    { id: 'wrong-fact-attribute', text: 'Wrong fact attribute', room: 'notes', fact: { attr: 'person', items: ['keys'], prep: 'in', where: 'drawer', value: 'in drawer', plural: false } },
    { id: 'empty-fact-items', text: 'Empty fact items', room: 'notes', fact: { attr: 'location', items: [], prep: 'in', where: 'drawer', value: 'in drawer', plural: false } },
    { id: 'blank-fact-item', text: 'Blank fact item', room: 'notes', fact: { attr: 'location', items: [' '], prep: 'in', where: 'drawer', value: 'in drawer', plural: false } },
    { id: 'blank-fact-prep', text: 'Blank fact preposition', room: 'notes', fact: { attr: 'location', items: ['keys'], prep: ' ', where: 'drawer', value: 'in drawer', plural: false } },
    { id: 'blank-fact-where', text: 'Blank fact location', room: 'notes', fact: { attr: 'location', items: ['keys'], prep: 'in', where: ' ', value: 'in drawer', plural: false } },
    { id: 'blank-fact-value', text: 'Blank fact value', room: 'notes', fact: { attr: 'location', items: ['keys'], prep: 'in', where: 'drawer', value: ' ', plural: false } },
    { id: 'invalid-fact-plural', text: 'Invalid fact plural flag', room: 'notes', fact: { attr: 'location', items: ['keys'], prep: 'in', where: 'drawer', value: 'in drawer', plural: 'no' } }
  ];

  invalidEntries.forEach(function (entry) {
    const w = boot(stored([
      { id: 'keep', text: 'Keep this entry', room: 'notes' }
    ]));

    w.Gregoir.store.load();
    const before = w.localStorage._['gregoir.v1'];

    installSuccessfulFileReader(w);

    let result = null;

    w.Gregoir.store.importJSON(
      {
        size: 100,
        content: JSON.stringify({ entries: [entry] })
      },
      function (ok) {
        result = ok;
      }
    );

    assert.strictEqual(result, false, entry.id);
    assert.strictEqual(
      w.Gregoir.store.data().entries[0].id,
      'keep',
      entry.id
    );
    assert.strictEqual(
      w.localStorage._['gregoir.v1'],
      before,
      entry.id
    );
  });
});

test('restore continues to accept older entries without optional fields', function () {
  const w = boot(stored());

  w.Gregoir.store.load();

  installSuccessfulFileReader(w);

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 100,
      content: JSON.stringify({
        entries: [
          {
            id: 'legacy-entry',
            text: 'A note from an older backup',
            room: 'notes'
          }
        ]
      })
    },
    function (ok) {
      result = ok;
    }
  );

  assert.strictEqual(result, true);
  assert.strictEqual(
    w.Gregoir.store.data().entries[0].id,
    'legacy-entry'
  );
});

test('restore migrates legacy pound-string amounts before validation', function () {
  const w = boot(stored());

  w.Gregoir.store.load();

  installSuccessfulFileReader(w);

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 300,
      content: JSON.stringify({
        entries: [
          {
            id: 'legacy-import',
            text: 'Boiler repair £1,200.50',
            room: 'notes',
            amount: '£1,200.50',
            amounts: [1200.5],
            created: ago(1)
          }
        ],
        learned: {},
        customRooms: [],
        ask: { aliases: [], boosts: {}, unanswered: [] }
      })
    },
    function (ok) {
      result = ok;
    }
  );

  assert.strictEqual(result, true);

  const entry = w.Gregoir.store.data().entries[0];

  assert.strictEqual(entry.id, 'legacy-import');
  assert.strictEqual(entry.amount, 1200.5);
  assert.strictEqual(entry.text, 'Boiler repair £1,200.50');

  const saved = JSON.parse(w.localStorage._['gregoir.v1']);

  assert.strictEqual(saved.entries[0].amount, 1200.5);
});


test('restore accepts every supported entry field with valid values', function () {
  const w = boot(stored());

  w.Gregoir.store.load();

  installSuccessfulFileReader(w);

  let result = null;

  const entry = {
    id: 'complete-entry',
    text: 'Keys are in the kitchen drawer and cost £12.50',
    room: 'notes',
    when: '2026-11-20T14:30:00.000Z',
    hasTime: true,
    done: true,
    pinned: true,
    created: '2026-11-13T09:15:00.000Z',
    tags: ['home', 'important'],
    amount: 12.5,
    amounts: [12.5, 30],
    fact: {
      attr: 'location',
      items: ['keys'],
      prep: 'in',
      where: 'the kitchen drawer',
      value: 'in the kitchen drawer',
      plural: false
    }
  };

  w.Gregoir.store.importJSON(
    {
      size: 500,
      content: JSON.stringify({
        entries: [entry]
      })
    },
    function (ok) {
      result = ok;
    }
  );

  assert.strictEqual(result, true);

  const restored = w.Gregoir.store.data().entries[0];

  assert.strictEqual(restored.id, entry.id);
  assert.strictEqual(restored.text, entry.text);
  assert.strictEqual(restored.room, entry.room);
  assert.strictEqual(restored.when, entry.when);
  assert.strictEqual(restored.hasTime, true);
  assert.strictEqual(restored.done, true);
  assert.strictEqual(restored.pinned, true);
  assert.strictEqual(restored.created, entry.created);

  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(restored.tags)),
    ['home', 'important']
  );

  assert.strictEqual(restored.amount, 12.5);

  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(restored.amounts)),
    [12.5, 30]
  );

  assert.strictEqual(restored.fact.attr, 'location');
  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(restored.fact.items)),
    ['keys']
  );
  assert.strictEqual(restored.fact.prep, 'in');
  assert.strictEqual(restored.fact.where, 'the kitchen drawer');
  assert.strictEqual(restored.fact.value, 'in the kitchen drawer');
  assert.strictEqual(restored.fact.plural, false);

  const saved = JSON.parse(w.localStorage._['gregoir.v1']);

  assert.strictEqual(saved.entries.length, 1);
  assert.strictEqual(saved.entries[0].when, entry.when);
  assert.strictEqual(saved.entries[0].hasTime, true);
  assert.strictEqual(saved.entries[0].done, true);
  assert.strictEqual(saved.entries[0].pinned, true);
  assert.deepStrictEqual(saved.entries[0].tags, entry.tags);
});

test('restore rejects malformed custom rooms without changing existing data', function () {
  const invalidRooms = [
    [null],
    [['not-a-room']],
    [{ id: 'wrong_prefix', name: 'Books', icon: 'book' }],
    [{ id: 'custom_books', name: 'A', icon: 'book' }],
    [{ id: 'custom_books', name: 'Books', icon: 'unknown' }],
    [{ id: 'custom_books', name: 'Books' }],
    [
      { id: 'custom_books', name: 'Books', icon: 'book' },
      { id: 'custom_books', name: 'Travel', icon: 'plane' }
    ],
    [
      { id: 'custom_books', name: 'Books', icon: 'book' },
      { id: 'custom_travel', name: 'books', icon: 'plane' }
    ],
    [{ id: 'custom_notes', name: 'Notes', icon: 'book' }],
    [{ id: 'custom_books', name: 'B'.repeat(21), icon: 'book' }]
  ];

  invalidRooms.forEach(function (rooms, index) {
    const w = boot(stored([
      {
        id: 'keep',
        text: 'Keep this entry',
        room: 'notes'
      }
    ]));

    w.Gregoir.store.load();

    const before = w.localStorage.getItem('gregoir.v1');

    installSuccessfulFileReader(w);

    let result = null;

    w.Gregoir.store.importJSON(
      {
        size: 300,
        content: JSON.stringify({
          entries: [
            {
              id: 'replacement',
              text: 'Replacement entry',
              room: 'notes'
            }
          ],
          customRooms: rooms
        })
      },
      function (ok) {
        result = ok;
      }
    );

    assert.strictEqual(result, false, 'Invalid case ' + index);

    assert.strictEqual(
      w.Gregoir.store.data().entries[0].id,
      'keep'
    );

    assert.strictEqual(
      w.localStorage.getItem('gregoir.v1'),
      before
    );
  });
});

test('restore rejects more than ten custom rooms without changing existing data', function () {
  const rooms = [];

  for (let i = 0; i < 11; i++) {
    rooms.push({
      id: 'custom_room' + i,
      name: 'Room ' + i,
      icon: 'book'
    });
  }

  const w = boot(stored([
    {
      id: 'keep',
      text: 'Keep this entry',
      room: 'notes'
    }
  ]));

  w.Gregoir.store.load();

  const before = w.localStorage.getItem('gregoir.v1');

  installSuccessfulFileReader(w);

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 300,
      content: JSON.stringify({
        entries: [],
        customRooms: rooms
      })
    },
    function (ok) {
      result = ok;
    }
  );

  assert.strictEqual(result, false);

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    before
  );

  assert.strictEqual(
    w.Gregoir.store.data().entries[0].id,
    'keep'
  );
});

test('restore normalises legacy custom-room icons', function () {
  const w = boot(stored());

  w.Gregoir.store.load();

  installSuccessfulFileReader(w);

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 300,
      content: JSON.stringify({
        entries: [],
        customRooms: [
          {
            id: 'custom_books',
            name: '  Reading   Room  ',
            icon: '\ud83d\udcda'
          }
        ]
      })
    },
    function (ok) {
      result = ok;
    }
  );

  assert.strictEqual(result, true);

  const room = w.Gregoir.store.data().customRooms[0];

  assert.strictEqual(room.name, 'Reading Room');
  assert.strictEqual(room.icon, 'book');
  assert.strictEqual(room.id, 'custom_books');
});

test('restore accepts older backups without a customRooms field', function () {
  const w = boot(stored());

  w.Gregoir.store.load();

  installSuccessfulFileReader(w);

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 100,
      content: JSON.stringify({
        entries: [
          {
            id: 'older-backup',
            text: 'Older saved memory',
            room: 'notes'
          }
        ]
      })
    },
    function (ok) {
      result = ok;
    }
  );

  assert.strictEqual(result, true);

  assert.strictEqual(
    w.Gregoir.store.data().entries[0].id,
    'older-backup'
  );

  assert.deepStrictEqual(
    Array.from(w.Gregoir.store.data().customRooms),
    []
  );
});

test('restore rejects custom rooms that duplicate after whitespace normalisation', function () {
  const w = boot(stored());

  w.Gregoir.store.load();

  installSuccessfulFileReader(w);

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 300,
      content: JSON.stringify({
        entries: [],
        customRooms: [
          {
            id: 'custom_one',
            name: 'Reading Room',
            icon: 'book'
          },
          {
            id: 'custom_two',
            name: ' Reading   Room ',
            icon: 'star'
          }
        ]
      })
    },
    function (ok) {
      result = ok;
    }
  );

  assert.strictEqual(result, false);
  assert.strictEqual(
    w.Gregoir.store.data().customRooms.length,
    0
  );
});

test('failed custom-room restore preserves existing custom rooms', function () {
  const existingRoom = {
    id: 'custom_existing',
    name: 'Existing Room',
    icon: 'book'
  };

  const w = boot(stored());

  w.Gregoir.store.load();

  w.Gregoir.store.data().customRooms = [existingRoom];

  assert.strictEqual(w.Gregoir.store.save(), true);

  const before = w.localStorage.getItem('gregoir.v1');

  w.FileReader = function () {
    this.readAsText = function (file) {
      this.result = file.content;
      this.onload();
    };
  };

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 300,
      content: JSON.stringify({
        entries: [],
        customRooms: [
          {
            id: 'custom_invalid',
            name: 'Invalid Room',
            icon: 'not-supported'
          }
        ]
      })
    },
    function (ok) {
      result = ok;
    }
  );

  assert.strictEqual(result, false);

  assert.strictEqual(
    w.Gregoir.store.data().customRooms[0].id,
    'custom_existing'
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    before
  );
});

test('restore rejects malformed top-level data without changing existing data', function () {
  const invalidBackups = [
    { entries: [], learned: [] },
    { entries: [], learned: null },
    { entries: [], customRooms: 'not-an-array' },
    []
  ];

  invalidBackups.forEach(function (backup) {
    const initial = stored([
      {
        id: 'keep-me',
        text: 'Existing entry',
        room: 'notes'
      }
    ]);

    const w = boot(initial);
    w.Gregoir.store.load();

    installSuccessfulFileReader(w);

    const before = w.localStorage.getItem('gregoir.v1');
    let result = null;

    w.Gregoir.store.importJSON(
      {
        size: 300,
        content: JSON.stringify(backup)
      },
      function (ok) {
        result = ok;
      }
    );

    assert.strictEqual(result, false);
    assert.strictEqual(
      w.localStorage.getItem('gregoir.v1'),
      before
    );
    assert.strictEqual(
      w.Gregoir.store.data().entries[0].id,
      'keep-me'
    );
  });
});

test('restore rejects malformed entry records without changing existing data', function () {
  const invalidEntries = [
    [{ text: 'Missing ID', room: 'notes' }],
    [{ id: '', text: 'Missing ID', room: 'notes' }],
    [{ id: 'blank', text: '   ', room: 'notes' }],
    [{ id: ' padded ', text: 'Padded ID', room: 'notes' }],
    [{ id: 'missing-room', text: 'Entry without a room' }],
    [{ id: 'blank-room', text: 'Blank room', room: '   ' }],
    [{ id: 'padded-room', text: 'Padded room', room: ' notes ' }],
    [{ id: 'long-id-' + 'x'.repeat(100), text: 'Long ID', room: 'notes' }],
    [{ id: 'long-room', text: 'Long room', room: 'r'.repeat(51) }],
    [null],
    [['not-an-entry']]
  ];

  invalidEntries.forEach(function (entries) {
    const w = boot(stored([
      { id: 'keep', text: 'Keep this entry', room: 'notes' }
    ]));

    w.Gregoir.store.load();
    const before = w.localStorage._['gregoir.v1'];

    installSuccessfulFileReader(w);

    let result = null;

    w.Gregoir.store.importJSON(
      { size: 100, content: JSON.stringify({ entries: entries }) },
      function (ok) { result = ok; }
    );

    assert.strictEqual(result, false);
    assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'keep');
    assert.strictEqual(w.localStorage._['gregoir.v1'], before);
  });
});

test('restore handles prototype-like entry IDs safely', function () {
  const w = boot(stored());

  w.Gregoir.store.load();

  installSuccessfulFileReader(w);

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 100,
      content: JSON.stringify({
        entries: [
          { id: '__proto__', text: 'First entry', room: 'notes' },
          { id: 'constructor', text: 'Second entry', room: 'notes' }
        ]
      })
    },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, true);
  assert.strictEqual(w.Gregoir.store.data().entries.length, 2);
});

test('restore rejects entries exceeding the 1000-character text limit', function () {
  const w = boot(stored([
    { id: 'keep', text: 'Keep this entry', room: 'notes' }
  ]));

  w.Gregoir.store.load();
  const before = w.localStorage._['gregoir.v1'];

  installSuccessfulFileReader(w);

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 1200,
      content: JSON.stringify({
        entries: [
          { id: 'too-long', text: 'x'.repeat(1001), room: 'notes' }
        ]
      })
    },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, false);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'keep');
  assert.strictEqual(w.localStorage._['gregoir.v1'], before);
});

test('restore accepts an entry containing exactly 1000 characters', function () {
  const w = boot(stored());

  w.Gregoir.store.load();

  installSuccessfulFileReader(w);

  const text = 'x'.repeat(1000);
  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 1200,
      content: JSON.stringify({
        entries: [
          { id: 'boundary', text: text, room: 'notes' }
        ]
      })
    },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, true);
  assert.strictEqual(w.Gregoir.store.data().entries[0].text.length, 1000);
});

test('restore handles file-reading errors without changing existing data', function () {
  const w = boot(stored([
    { id: 'keep', text: 'Keep this entry', room: 'notes' }
  ]));

  w.Gregoir.store.load();
  const before = w.localStorage._['gregoir.v1'];

  w.FileReader = function () {
    this.readAsText = function () {
      this.onerror();
    };
  };

  let result = null;

  w.Gregoir.store.importJSON(
    { size: 50 },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, false);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'keep');
  assert.strictEqual(w.localStorage._['gregoir.v1'], before);
});

test('restore handles FileReader construction failures', function () {
  const w = boot(stored([
    { id: 'keep', text: 'Keep this entry', room: 'notes' }
  ]));

  w.Gregoir.store.load();
  const before = w.localStorage._['gregoir.v1'];

  w.FileReader = function () {
    throw new Error('simulated FileReader construction failure');
  };

  let result = null;

  w.Gregoir.store.importJSON(
    { size: 50 },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, false);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'keep');
  assert.strictEqual(w.localStorage._['gregoir.v1'], before);
});

test('restore handles synchronous readAsText failures', function () {
  const w = boot(stored([
    { id: 'keep', text: 'Keep this entry', room: 'notes' }
  ]));

  w.Gregoir.store.load();
  const before = w.localStorage._['gregoir.v1'];

  w.FileReader = function () {
    this.readAsText = function () {
      throw new Error('simulated read failure');
    };
  };

  let result = null;

  w.Gregoir.store.importJSON(
    { size: 50 },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, false);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'keep');
  assert.strictEqual(w.localStorage._['gregoir.v1'], before);
});

test('restore calls its callback only once when reading fails then succeeds', function () {
  const w = boot(stored());

  w.Gregoir.store.load();

  w.FileReader = function () {
    this.readAsText = function (file) {
      this.onerror();
      this.result = file.content;
      this.onload();
    };
  };

  const results = [];

  w.Gregoir.store.importJSON(
    {
      size: 50,
      content: JSON.stringify({
        entries: [
          { id: 'after-error', text: 'Entry after error', room: 'notes' }
        ]
      })
    },
    function (ok) { results.push(ok); }
  );

  assert.deepStrictEqual(results, [false]);
  assert.strictEqual(w.Gregoir.store.data().entries.length, 0);
});

test('restore calls its callback only once when reading succeeds then throws', function () {
  const w = boot(stored());

  w.Gregoir.store.load();

  w.FileReader = function () {
    this.readAsText = function (file) {
      this.result = file.content;
      this.onload();
      throw new Error('simulated error after load');
    };
  };

  const results = [];

  w.Gregoir.store.importJSON(
    {
      size: 50,
      content: JSON.stringify({
        entries: [
          { id: 'loaded', text: 'Loaded entry', room: 'notes' }
        ]
      })
    },
    function (ok) { results.push(ok); }
  );

  assert.deepStrictEqual(results, [true]);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'loaded');
});

test('restore ignores repeated load events after the first successful import', function () {
  const w = boot(stored());

  w.Gregoir.store.load();

  w.FileReader = function () {
    this.readAsText = function (file) {
      this.result = file.content;
      this.onload();
      this.result = JSON.stringify({
        entries: [
          { id: 'second', text: 'Second entry', room: 'notes' }
        ]
      });
      this.onload();
    };
  };

  const results = [];

  w.Gregoir.store.importJSON(
    {
      size: 50,
      content: JSON.stringify({
        entries: [
          { id: 'first', text: 'First entry', room: 'notes' }
        ]
      })
    },
    function (ok) { results.push(ok); }
  );

  assert.deepStrictEqual(results, [true]);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'first');
});

test('restore accepts a valid empty backup', function () {
  const w = boot(stored([
    { id: 'old', text: 'Old entry', room: 'notes' }
  ]));

  w.Gregoir.store.load();

  installSuccessfulFileReader(w);

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 20,
      content: JSON.stringify({
        entries: [],
        learned: {},
        customRooms: [],
        ask: { aliases: [], boosts: {}, unanswered: [] }
      })
    },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, true);
  assert.strictEqual(w.Gregoir.store.data().entries.length, 0);

  const saved = JSON.parse(w.localStorage._['gregoir.v1']);
  assert.deepStrictEqual(saved.entries, []);
});

test('restore reloads valid custom rooms into the active room list', function () {
  const w = boot(stored());

  w.Gregoir.store.load();

  installSuccessfulFileReader(w);

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 100,
      content: JSON.stringify({
        entries: [],
        learned: {},
        customRooms: [
          { id: 'custom_books', name: 'Books', icon: 'book' }
        ],
        ask: { aliases: [], boosts: {}, unanswered: [] }
      })
    },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, true);

  w.Gregoir.customRooms.reload();

  const room = w.Gregoir.rooms.find(function (item) {
    return item.id === 'custom_books';
  });

  assert.ok(room);
  assert.strictEqual(room.name, 'Books');
  assert.strictEqual(room.icon, 'book');
});

test('custom room reload ignores malformed saved room records', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [],
      learned: {},
      customRooms: [
        null,
        'not-a-room',
        { id: 'wrong-prefix', name: 'Invalid', icon: 'book' },
        { id: 'custom_badicon', name: 'Bad Icon', icon: 'unknown' },
        { id: 'custom_valid', name: 'Valid Room', icon: 'book' }
      ],
      ask: { aliases: [], boosts: {}, unanswered: [] }
    })
  });

  w.Gregoir.store.load();
  w.Gregoir.customRooms.reload();

  assert.strictEqual(
    w.Gregoir.rooms.some(function (room) {
      return room.id === 'custom_valid';
    }),
    true
  );

  assert.strictEqual(
    w.Gregoir.rooms.some(function (room) {
      return room.id === 'custom_badicon' || room.id === 'wrong-prefix';
    }),
    false
  );
});

test('entries referencing missing custom rooms are recovered into notes', function () {
  const w = boot(stored([{
    id: 'orphaned-entry',
    text: 'The spare key is in the kitchen drawer',
    room: 'custom_missing',
    created: new Date().toISOString()
  }]));

  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  const entry = w.Gregoir.store.data().entries[0];

  assert.strictEqual(entry.room, 'notes');
  assert.strictEqual(w.Gregoir.entries.byRoom('notes').length, 1);

  const copies = w.Gregoir.store.recoveryCopies();

  assert.strictEqual(copies.length, 1);
  assert.strictEqual(copies[0].kind, 'recovery');

  const originalCopy = JSON.parse(
    w.localStorage._[copies[0].key]
  );

  assert.strictEqual(
    originalCopy.entries[0].room,
    'custom_missing'
  );

  const saved = JSON.parse(
    w.localStorage.getItem('gregoir.v1')
  );

  assert.strictEqual(saved.entries[0].room, 'notes');
});

test('orphan-room repair is cancelled when saved data changes before preservation', function () {
  const w = boot(stored([{
    id: 'orphaned-entry',
    text: 'The spare key is in the kitchen drawer',
    room: 'custom_missing'
  }]));

  w.Gregoir.store.load();

  const changedRaw = JSON.stringify({
    entries: [{
      id: 'newer-entry',
      text: 'A newer saved memory',
      room: 'notes'
    }],
    learned: {},
    customRooms: [],
    ask: {
      aliases: [],
      boosts: {},
      unanswered: []
    }
  });

  w.localStorage.setItem('gregoir.v1', changedRaw);

  w.Gregoir.customRooms.init();

  assert.strictEqual(
    w.Gregoir.store.data().entries[0].room,
    'custom_missing'
  );

  assert.strictEqual(
    w.Gregoir.store.data().roomRepairSaveFailed,
    true
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    changedRaw
  );

  assert.strictEqual(
    w.Gregoir.store.recoveryCopies().length,
    0
  );

  assert.strictEqual(
    w.Gregoir.store.saveError(),
    'conflict'
  );
});

test('loading unversioned data upgrades it to schema version 2', function () {
  const w = boot(stored([
    { id: 'legacy', text: 'Older saved memory', room: 'notes' }
  ]));

  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.store.data().schemaVersion, 2);
  assert.strictEqual(w.Gregoir.store.data().entries.length, 1);

  assert.strictEqual(w.Gregoir.store.save(), true);

  const saved = JSON.parse(w.localStorage.getItem('gregoir.v1'));

  assert.strictEqual(saved.schemaVersion, 2);
  assert.strictEqual(saved.entries[0].id, 'legacy');
});

test('loading a future schema version preserves it as corrupt recovery data', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      schemaVersion: 3,
      entries: []
    })
  });

  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.store.data().corrupt, true);
  assert.strictEqual(w.Gregoir.store.data().corruptCopySaved, true);
  assert.strictEqual(w.Gregoir.store.data().entries.length, 0);

  assert.strictEqual(w.Gregoir.store.recoveryCopies().length, 1);
});

test('loading an existing empty storage value treats it as corrupt', function () {
  const w = boot({
    'gregoir.v1': ''
  });

  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.store.data().corrupt, true);
  assert.strictEqual(w.Gregoir.store.data().corruptCopySaved, true);
  assert.strictEqual(w.Gregoir.store.data().entries.length, 0);
  assert.strictEqual(w.Gregoir.store.recoveryCopies().length, 1);

  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'corrupt');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    ''
  );
});

test('corrupt data without a preserved copy can still be exported as original data', function () {
  const originalRaw = '{"entries":';

  const w = boot({
    'gregoir.v1': originalRaw
  });

  const originalSetItem = w.localStorage.setItem;

  w.localStorage.setItem = function (key, value) {
    if (key.indexOf('gregoir.v1.corrupt.') === 0) {
      throw new Error('simulated recovery-copy failure');
    }

    return originalSetItem.call(this, key, value);
  };

  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.store.data().corrupt, true);
  assert.strictEqual(w.Gregoir.store.data().corruptCopySaved, false);

  let downloaded = null;

  w.Blob = function (parts) {
    downloaded = parts.join('');
  };

  w.URL = {
    createObjectURL: function () {
      return 'blob:original-data';
    },
    revokeObjectURL: function () {}
  };

  w.document = {
    body: {
      appendChild: function () {}
    },
    createElement: function () {
      return {
        click: function () {},
        remove: function () {},
        set href(value) {},
        set download(value) {}
      };
    }
  };

  w.setTimeout = function () {};

  assert.strictEqual(
    w.Gregoir.store.exportOriginalRecoveryCopy(),
    true
  );

  assert.strictEqual(downloaded, originalRaw);
  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    originalRaw
  );
});

test('normal backup refuses to export when existing storage is empty and corrupt', function () {
  const w = boot({
    'gregoir.v1': ''
  });

  w.Gregoir.store.load();

  assert.throws(function () {
    w.Gregoir.store.exportJSON();
  }, /Saved data is unreadable/);

  assert.strictEqual(w.Gregoir.store.saveError(), 'corrupt');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    ''
  );
});

test('store refuses to overwrite data loaded from an unsupported schema', function () {
  const originalRaw = JSON.stringify({
    schemaVersion: 3,
    entries: [{ id: 'future', text: 'Future data', room: 'notes' }]
  });

  const w = boot({
    'gregoir.v1': originalRaw
  });

  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.store.data().corrupt, true);
  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'corrupt');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    originalRaw
  );
});

test('store protects corrupt data even when recovery-copy creation fails', function () {
  const originalRaw = JSON.stringify({
    schemaVersion: 3,
    entries: [{ id: 'future', text: 'Future data', room: 'notes' }]
  });

  const w = boot({
    'gregoir.v1': originalRaw
  });

  const originalSetItem = w.localStorage.setItem;

  w.localStorage.setItem = function (key, value) {
    if (key.indexOf('gregoir.v1.corrupt.') === 0) {
      throw new Error('simulated recovery-copy failure');
    }

    return originalSetItem.call(this, key, value);
  };

  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.store.data().corrupt, true);
  assert.strictEqual(w.Gregoir.store.data().corruptCopySaved, false);
  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'corrupt');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    originalRaw
  );
});

test('normal backup export refuses to export an empty replacement for corrupt data', function () {
  const originalRaw = JSON.stringify({
    schemaVersion: 3,
    entries: [{ id: 'future', text: 'Future data', room: 'notes' }]
  });

  const w = boot({
    'gregoir.v1': originalRaw
  });

  w.Gregoir.store.load();

  assert.throws(function () {
    w.Gregoir.store.exportJSON();
  }, /Saved data is unreadable/);

  assert.strictEqual(w.Gregoir.store.saveError(), 'corrupt');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    originalRaw
  );
});

test('valid backup restore can replace corrupt saved data', function () {
  const originalRaw = JSON.stringify({
    schemaVersion: 3,
    entries: [{ id: 'future', text: 'Future data', room: 'notes' }]
  });

  const w = boot({
    'gregoir.v1': originalRaw
  });

  w.Gregoir.store.load();

  installSuccessfulFileReader(w);

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 100,
      content: JSON.stringify({
        entries: [
          { id: 'restored', text: 'Recovered memory', room: 'notes' }
        ],
        learned: {},
        customRooms: [],
        ask: { aliases: [], boosts: {}, unanswered: [] }
      })
    },
    function (ok) {
      result = ok;
    }
  );

  assert.strictEqual(result, true);
  assert.strictEqual(w.Gregoir.store.data().corrupt, undefined);
  assert.strictEqual(w.Gregoir.store.data().entries.length, 1);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'restored');

  const saved = JSON.parse(w.localStorage.getItem('gregoir.v1'));

  assert.strictEqual(saved.entries[0].id, 'restored');
  assert.strictEqual(saved.schemaVersion, 3);
});

test('loading rejects a non-numeric schema version', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      schemaVersion: '1',
      entries: []
    })
  });

  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.store.data().corrupt, true);
  assert.strictEqual(w.Gregoir.store.data().corruptCopySaved, true);
});

test('failed orphan-room repair is reported without changing persisted data', function () {
  const w = boot(stored([{
    id: 'orphaned-entry',
    text: 'The spare key is in the kitchen drawer',
    room: 'custom_missing'
  }]));

  w.Gregoir.store.load();

  const before = w.localStorage.getItem('gregoir.v1');

  w.localStorage.failWrites = true;
  w.Gregoir.customRooms.init();

  assert.strictEqual(
    w.Gregoir.store.data().entries[0].room,
    'custom_missing'
  );

  assert.strictEqual(
    w.Gregoir.store.data().roomRepairSaveFailed,
    true
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    before
  );

  assert.strictEqual(
    w.Gregoir.store.recoveryCopies().length,
    0
  );  
});

test('failed orphan-room repair can be retried without losing the original assignment', function () {
  const w = boot(stored([{
    id: 'orphaned-entry',
    text: 'The spare key is in the kitchen drawer',
    room: 'custom_missing'
  }]));

  w.Gregoir.store.load();

  w.localStorage.failWrites = true;
  w.Gregoir.customRooms.init();

  assert.strictEqual(
    w.Gregoir.store.data().entries[0].room,
    'custom_missing'
  );

  assert.strictEqual(
    w.Gregoir.store.data().roomRepairSaveFailed,
    true
  );

  w.localStorage.failWrites = false;
  w.Gregoir.customRooms.reload();

  assert.strictEqual(
    w.Gregoir.store.data().entries[0].room,
    'notes'
  );

  assert.strictEqual(
    w.Gregoir.store.data().roomRepairSaveFailed,
    false
  );

  const saved = JSON.parse(
    w.localStorage.getItem('gregoir.v1')
  );

  assert.strictEqual(
    saved.entries[0].room,
    'notes'
  );
});

test('store identifies unavailable storage during startup', function () {
  const w = boot(stored([{
    id: 'original',
    text: 'Original memory',
    room: 'notes'
  }]));

  const originalGetItem = w.localStorage.getItem;

  w.localStorage.getItem = function () {
    throw new Error('simulated storage access failure');
  };

  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.data().storageUnavailable,
    true
  );

  assert.strictEqual(w.Gregoir.store.data().entries.length, 0);
  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'storage');

  w.localStorage.getItem = originalGetItem;
});

test('store refuses to overwrite unread data after storage becomes available again', function () {
  const w = boot(stored([{
    id: 'original',
    text: 'Original memory',
    room: 'notes'
  }]));

  const originalRaw = w.localStorage.getItem('gregoir.v1');
  const originalGetItem = w.localStorage.getItem;

  w.localStorage.getItem = function () {
    throw new Error('simulated temporary storage failure');
  };

  w.Gregoir.store.load();

  w.localStorage.getItem = originalGetItem;

  w.Gregoir.store.data().entries.push({
    id: 'accidental',
    text: 'Must not overwrite original data',
    room: 'notes'
  });

  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'storage');
  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    originalRaw
  );
});

test('store refuses to export a backup when startup storage access failed', function () {
  const w = boot(stored([{
    id: 'original',
    text: 'Original memory',
    room: 'notes'
  }]));

  w.localStorage.getItem = function () {
    throw new Error('simulated storage access failure');
  };

  w.Gregoir.store.load();

  assert.throws(function () {
    w.Gregoir.store.exportJSON();
  }, /Storage is unavailable/);
});

test('store saves successfully when storage has not changed', function () {
  const w = boot(stored([{
    id: 'original',
    text: 'Original memory',
    room: 'notes'
  }]));

  w.Gregoir.store.load();

  w.Gregoir.store.data().entries[0].text = 'Updated memory';

  assert.strictEqual(w.Gregoir.store.save(), true);
  assert.strictEqual(w.Gregoir.store.saveError(), null);

  const saved = JSON.parse(w.localStorage.getItem('gregoir.v1'));

  assert.strictEqual(saved.entries[0].text, 'Updated memory');
});

test('read-only tab cannot save or overwrite existing data', function () {
  const original = stored([{
    id: 'original',
    text: 'Original memory',
    room: 'notes'
  }]);

  const w = boot(original);

  w.Gregoir.store.setWriteMode('readonly');
  w.Gregoir.store.load();

  const originalRaw = w.localStorage.getItem('gregoir.v1');

  w.Gregoir.store.data().entries[0].text = 'Read-only attempted edit';

  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'readonly');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    originalRaw
  );

  const saved = JSON.parse(originalRaw);

  assert.strictEqual(
    saved.entries[0].text,
    'Original memory'
  );
});

test('store refuses to overwrite data changed by another tab', function () {
  const w = boot(stored([{
    id: 'original',
    text: 'Original memory',
    room: 'notes'
  }]));

  w.Gregoir.store.load();

  const newerData = JSON.stringify({
    entries: [{
      id: 'newer',
      text: 'Saved by another tab',
      room: 'notes'
    }],
    learned: {},
    customRooms: [],
    ask: { aliases: [], boosts: {}, unanswered: [] }
  });

  w.localStorage.setItem('gregoir.v1', newerData);

  w.Gregoir.store.data().entries[0].text = 'Stale tab edit';

  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'conflict');
  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    newerData
  );

  const saved = JSON.parse(w.localStorage.getItem('gregoir.v1'));

  assert.strictEqual(saved.entries[0].id, 'newer');
  assert.strictEqual(saved.entries[0].text, 'Saved by another tab');
});

test('backup export refuses to create a stale copy after another tab changes saved data', function () {
  const w = boot(stored([{
    id: 'original',
    text: 'Original memory',
    room: 'notes'
  }]));

  w.Gregoir.store.load();

  const newerData = JSON.stringify({
    entries: [{
      id: 'newer',
      text: 'Saved by another tab',
      room: 'notes'
    }],
    learned: {},
    customRooms: [],
    ask: { aliases: [], boosts: {}, unanswered: [] }
  });

  w.localStorage.setItem('gregoir.v1', newerData);

  assert.throws(function () {
    w.Gregoir.store.exportJSON();
  }, /Saved data changed in another tab/);

  assert.strictEqual(
    w.Gregoir.store.saveError(),
    'conflict'
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    newerData
  );
});

test('store refuses to save when the original storage key disappears', function () {
  const w = boot(stored([{
    id: 'original',
    text: 'Original memory',
    room: 'notes'
  }]));

  w.Gregoir.store.load();

  w.localStorage.removeItem = function (key) {
    delete this._[key];
  };

  w.localStorage.removeItem('gregoir.v1');

  w.Gregoir.store.data().entries[0].text = 'Local edit';

  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'conflict');
  assert.strictEqual(w.localStorage.getItem('gregoir.v1'), null);
});

test('backup export refuses to proceed when saved data cannot be checked', function () {
  const w = boot(stored([{
    id: 'original',
    text: 'Original memory',
    room: 'notes'
  }]));

  w.Gregoir.store.load();

  w.localStorage.getItem = function () {
    throw new Error('simulated storage access failure');
  };

  assert.throws(function () {
    w.Gregoir.store.exportJSON();
  }, /could not check the saved data/);

  assert.strictEqual(
    w.Gregoir.store.saveError(),
    'storage'
  );
});

test('store distinguishes storage failures from save conflicts', function () {
  const w = boot(stored([{
    id: 'original',
    text: 'Original memory',
    room: 'notes'
  }]));

  w.Gregoir.store.load();

  // Test storage failure
  w.localStorage.failWrites = true;
  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'storage');

  // Test successful save after resolving storage issue
  w.localStorage.failWrites = false;
  assert.strictEqual(w.Gregoir.store.save(), true);
  assert.strictEqual(w.Gregoir.store.saveError(), null);

  const recovered = JSON.parse(
    w.localStorage.getItem('gregoir.v1')
  );

  assert.strictEqual(recovered.schemaVersion, 2);
  assert.strictEqual(recovered.entries.length, 1);
  assert.strictEqual(recovered.entries[0].id, 'original');
  assert.strictEqual(
    recovered.entries[0].text,
    'Original memory'
  );
});

test('silent storage write failure is detected and original data is restored', function () {
  const w = boot(stored([{
    id: 'original',
    text: 'Original memory',
    room: 'notes'
  }]));

  w.Gregoir.store.load();

  const originalRaw = w.localStorage.getItem('gregoir.v1');
  const originalSetItem = w.localStorage.setItem;

  w.Gregoir.store.data().entries[0].text = 'Updated memory';

  w.localStorage.setItem = function (key, value) {
    if (key === 'gregoir.v1' && value !== originalRaw) {
      return;
    }

    return originalSetItem.call(this, key, value);
  };

  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'storage');
  assert.strictEqual(w.localStorage.getItem('gregoir.v1'), originalRaw);
});

test('storage read-back mismatch does not overwrite a changed record', function () {
  const w = boot(stored([{
    id: 'original',
    text: 'Original memory',
    room: 'notes'
  }]));

  w.Gregoir.store.load();

  const originalRaw = w.localStorage.getItem('gregoir.v1');
  const originalSetItem = w.localStorage.setItem;

  w.Gregoir.store.data().entries[0].text = 'Updated memory';

  const changedRaw = originalRaw + ' ';

  w.localStorage.setItem = function (key, value) {
    if (key === 'gregoir.v1' && value !== originalRaw) {
      return originalSetItem.call(this, key, changedRaw);
    }

    return originalSetItem.call(this, key, value);
  };

  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'recovery');
  assert.strictEqual(w.Gregoir.store.data().recoveryBlocked, true);
  assert.strictEqual(w.Gregoir.store.data().recoveryCopySaved, true);

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    changedRaw
  );
});

test('failed storage writes preserve the exact saved record and can be retried', function () {
  const w = boot(stored([{
    id: 'original',
    text: 'Original memory',
    room: 'notes'
  }]));

  w.Gregoir.store.load();

  const originalRaw = w.localStorage.getItem('gregoir.v1');

  w.Gregoir.store.data().entries[0].text = 'Updated memory';

  w.localStorage.failWrites = true;

  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'storage');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    originalRaw
  );

  assert.strictEqual(
    w.Gregoir.store.data().entries[0].text,
    'Updated memory'
  );

  w.localStorage.failWrites = false;

  assert.strictEqual(w.Gregoir.store.save(), true);
  assert.strictEqual(w.Gregoir.store.saveError(), null);

  const saved = JSON.parse(
    w.localStorage.getItem('gregoir.v1')
  );

  assert.strictEqual(saved.entries[0].text, 'Updated memory');
});

test('failed storage writes retain conflict protection after another tab saves', function () {
  const w = boot(stored([{
    id: 'original',
    text: 'Original memory',
    room: 'notes'
  }]));

  w.Gregoir.store.load();

  w.Gregoir.store.data().entries[0].text = 'Local attempted edit';

  w.localStorage.failWrites = true;

  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'storage');

  w.localStorage.failWrites = false;

  const externalRaw = JSON.stringify({
    schemaVersion: 1,
    entries: [{
      id: 'external',
      text: 'Saved by another tab',
      room: 'notes'
    }],
    learned: {},
    customRooms: [],
    ask: { aliases: [], boosts: {}, unanswered: [] }
  });

  w.localStorage.setItem('gregoir.v1', externalRaw);

  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'conflict');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    externalRaw
  );

  assert.strictEqual(
    w.Gregoir.store.data().entries[0].text,
    'Local attempted edit'
  );
});

test('failed writes never roll back over a newer external storage value', function () {
  const w = boot(stored([{
    id: 'original',
    text: 'Original memory',
    room: 'notes'
  }]));

  w.Gregoir.store.load();

  const originalSetItem = w.localStorage.setItem;

  const externalRaw = JSON.stringify({
    schemaVersion: 1,
    entries: [{
      id: 'external',
      text: 'Newer memory from another tab',
      room: 'notes'
    }],
    learned: {},
    customRooms: [],
    ask: { aliases: [], boosts: {}, unanswered: [] }
  });

  w.Gregoir.store.data().entries[0].text = 'Local attempted edit';

  w.localStorage.setItem = function (key, value) {
    if (key === 'gregoir.v1' && value !== externalRaw) {
      originalSetItem.call(this, key, externalRaw);
      throw new Error('simulated concurrent external write');
    }

    return originalSetItem.call(this, key, value);
  };

  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'recovery');
  assert.strictEqual(w.Gregoir.store.data().recoveryBlocked, true);
  assert.strictEqual(w.Gregoir.store.data().recoveryCopySaved, true);
  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    externalRaw
  );

  assert.strictEqual(
    JSON.parse(w.localStorage.getItem('gregoir.v1'))
      .entries[0].text,
    'Newer memory from another tab'
  );

  assert.strictEqual(
    w.Gregoir.store.data().entries[0].text,
    'Local attempted edit'
  );
});

test('failed JSON serialisation preserves the saved record and can be retried', function () {
  const w = boot(stored([{
    id: 'original',
    text: 'Original memory',
    room: 'notes'
  }]));

  w.Gregoir.store.load();

  const originalRaw = w.localStorage.getItem('gregoir.v1');

  const temporary = {};
  temporary.self = temporary;

  w.Gregoir.store.data().temporary = temporary;

  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'storage');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    originalRaw
  );

  assert.strictEqual(
    w.Gregoir.store.data().entries[0].text,
    'Original memory'
  );

  delete w.Gregoir.store.data().temporary;

  assert.strictEqual(w.Gregoir.store.save(), true);
  assert.strictEqual(w.Gregoir.store.saveError(), null);

  const recovered = JSON.parse(
    w.localStorage.getItem('gregoir.v1')
  );

  assert.strictEqual(recovered.schemaVersion, 2);
  assert.strictEqual(recovered.entries.length, 1);
  assert.strictEqual(recovered.entries[0].id, 'original');
  assert.strictEqual(
    recovered.entries[0].text,
    'Original memory'
  );
});

test('failed JSON serialisation retains conflict protection after another tab saves', function () {
  const w = boot(stored([{
    id: 'original',
    text: 'Original memory',
    room: 'notes'
  }]));

  w.Gregoir.store.load();

  const temporary = {};
  temporary.self = temporary;

  w.Gregoir.store.data().temporary = temporary;

  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'storage');

  delete w.Gregoir.store.data().temporary;

  const externalRaw = JSON.stringify({
    schemaVersion: 1,
    entries: [{
      id: 'external',
      text: 'Newer external memory',
      room: 'notes'
    }],
    learned: {},
    customRooms: [],
    ask: { aliases: [], boosts: {}, unanswered: [] }
  });

  w.localStorage.setItem('gregoir.v1', externalRaw);

  assert.strictEqual(w.Gregoir.store.save(), false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'conflict');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    externalRaw
  );
});

test('malformed saved rooms do not consume the custom-room limit', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [],
      learned: {},
      customRooms: Array(10).fill(null),
      ask: { aliases: [], boosts: {}, unanswered: [] }
    })
  });

  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  const result = w.Gregoir.customRooms.add('Bookshelf', 'book');

  assert.strictEqual(result.ok, true);
  assert.ok(w.Gregoir.rooms.some(function (room) {
    return room.name === 'Bookshelf';
  }));
});

test('custom room reload rejects duplicate saved room IDs', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [],
      learned: {},
      customRooms: [
        { id: 'custom_same', name: 'Books', icon: 'book' },
        { id: 'custom_same', name: 'Music', icon: 'music' }
      ],
      ask: { aliases: [], boosts: {}, unanswered: [] }
    })
  });

  w.Gregoir.store.load();
  w.Gregoir.customRooms.reload();

  const matches = w.Gregoir.rooms.filter(function (room) {
    return room.id === 'custom_same';
  });

  assert.strictEqual(matches.length, 1);
  assert.strictEqual(matches[0].name, 'Books');
});

test('duplicate saved room records do not consume the custom-room limit', function () {
  const duplicate = {
    id: 'custom_books',
    name: 'Books',
    icon: 'book'
  };

  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [],
      learned: {},
      customRooms: Array(10).fill(duplicate),
      ask: { aliases: [], boosts: {}, unanswered: [] }
    })
  });

  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  const result = w.Gregoir.customRooms.add('Another room', 'music');

  assert.strictEqual(result.ok, true);
});

test('custom room reload enforces the maximum of ten valid rooms', function () {
  const rooms = [];

  for (let i = 1; i <= 11; i++) {
    rooms.push({
      id: 'custom_room' + i,
      name: 'Room ' + i,
      icon: 'book'
    });
  }

  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [
        {
          id: 'eleventh-room-entry',
          text: 'Memory in room eleven',
          room: 'custom_room11'
        }
      ],
      learned: {},
      customRooms: rooms,
      ask: { aliases: [], boosts: {}, unanswered: [] }
    })
  });

  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  const customRooms = w.Gregoir.rooms.filter(function (room) {
    return room.id.indexOf('custom_') === 0;
  });

  assert.strictEqual(customRooms.length, 10);

  assert.strictEqual(
    customRooms.some(function (room) {
      return room.id === 'custom_room11';
    }),
    false
  );

  assert.strictEqual(
    w.Gregoir.store.data().entries[0].room,
    'notes'
  );

  const result = w.Gregoir.customRooms.add('Another room', 'music');

  assert.strictEqual(result.ok, false);
});

test('custom room reload rejects duplicate names without regard to case', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [],
      learned: {},
      customRooms: [
        { id: 'custom_books', name: 'Books', icon: 'book' },
        { id: 'custom_books2', name: 'BOOKS', icon: 'music' }
      ],
      ask: { aliases: [], boosts: {}, unanswered: [] }
    })
  });

  w.Gregoir.store.load();
  w.Gregoir.customRooms.reload();

  const matches = w.Gregoir.rooms.filter(function (room) {
    return room.id.indexOf('custom_') === 0;
  });

  assert.strictEqual(matches.length, 1);
  assert.strictEqual(matches[0].id, 'custom_books');
});

test('nine valid rooms plus an invalid record still allow one more room', function () {
  const rooms = [];

  for (let i = 1; i <= 9; i++) {
    rooms.push({
      id: 'custom_room' + i,
      name: 'Room ' + i,
      icon: 'book'
    });
  }

  rooms.push(null);

  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [],
      learned: {},
      customRooms: rooms,
      ask: { aliases: [], boosts: {}, unanswered: [] }
    })
  });

  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  const result = w.Gregoir.customRooms.add('Room 10', 'music');

  assert.strictEqual(result.ok, true);
  assert.strictEqual(
    w.Gregoir.rooms.filter(function (room) {
      return room.id.indexOf('custom_') === 0;
    }).length,
    10
  );
});

test('custom room reload normalises surrounding and repeated name whitespace', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [],
      learned: {},
      customRooms: [
        { id: 'custom_reading', name: '  Reading   Room  ', icon: 'book' }
      ],
      ask: { aliases: [], boosts: {}, unanswered: [] }
    })
  });

  w.Gregoir.store.load();
  w.Gregoir.customRooms.reload();

  const room = w.Gregoir.rooms.find(function (item) {
    return item.id === 'custom_reading';
  });

  assert.ok(room);
  assert.strictEqual(room.name, 'Reading Room');
});

test('custom-room limit still blocks an eleventh valid room', function () {
  const rooms = [];

  for (let i = 1; i <= 10; i++) {
    rooms.push({
      id: 'custom_room' + i,
      name: 'Room ' + i,
      icon: 'book'
    });
  }

  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [],
      learned: {},
      customRooms: rooms,
      ask: { aliases: [], boosts: {}, unanswered: [] }
    })
  });

  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  const result = w.Gregoir.customRooms.add('Room 11', 'music');

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    w.Gregoir.rooms.filter(function (room) {
      return room.id.indexOf('custom_') === 0;
    }).length,
    10
  );
});

test('custom room reload rejects names shorter than two characters after normalisation', function () {
  const w = boot(stored());
  w.Gregoir.store.load();

  w.Gregoir.store.data().customRooms = [
    { id: 'custom_single', name: ' A ', icon: 'book' },
    { id: 'custom_spaces', name: '   ', icon: 'book' },
    { id: 'custom_valid', name: 'AB', icon: 'book' }
  ];

  w.Gregoir.customRooms.reload();

  const customRooms = w.Gregoir.rooms.filter(function (room) {
    return room.id.indexOf('custom_') === 0;
  });

  assert.strictEqual(customRooms.length, 1);
  assert.strictEqual(customRooms[0].id, 'custom_valid');
  assert.strictEqual(customRooms[0].name, 'AB');
});

test('custom room reload rejects names duplicated after whitespace normalisation', function () {
  const w = boot(stored());
  w.Gregoir.store.load();

  w.Gregoir.store.data().customRooms = [
    { id: 'custom_first', name: 'Reading List', icon: 'book' },
    { id: 'custom_second', name: '  Reading   List  ', icon: 'star' }
  ];

  w.Gregoir.customRooms.reload();

  const customRooms = w.Gregoir.rooms.filter(function (room) {
    return room.id.indexOf('custom_') === 0;
  });

  assert.strictEqual(customRooms.length, 1);
  assert.strictEqual(customRooms[0].id, 'custom_first');
});

test('custom room reload accepts a normalised name of exactly 20 characters', function () {
  const w = boot(stored());
  w.Gregoir.store.load();

  const name = 'A'.repeat(20);

  w.Gregoir.store.data().customRooms = [
    { id: 'custom_boundary', name: name, icon: 'book' }
  ];

  w.Gregoir.customRooms.reload();

  const room = w.Gregoir.rooms.filter(function (item) {
    return item.id === 'custom_boundary';
  })[0];

  assert.ok(room);
  assert.strictEqual(room.name, name);
});

test('custom room reload converts supported legacy emoji icons', function () {
  const w = boot(stored());
  w.Gregoir.store.load();

  w.Gregoir.store.data().customRooms = [
    { id: 'custom_legacy', name: 'Reading', icon: '📚' }
  ];

  w.Gregoir.customRooms.reload();

  const room = w.Gregoir.rooms.filter(function (item) {
    return item.id === 'custom_legacy';
  })[0];

  assert.ok(room);
  assert.strictEqual(room.icon, 'book');
});

test('custom room reload rejects names outside the permitted length', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [],
      learned: {},
      customRooms: [
        { id: 'custom_short', name: 'A', icon: 'book' },
        { id: 'custom_long', name: 'R'.repeat(21), icon: 'music' }
      ],
      ask: { aliases: [], boosts: {}, unanswered: [] }
    })
  });

  w.Gregoir.store.load();
  w.Gregoir.customRooms.reload();

  assert.strictEqual(
    w.Gregoir.rooms.some(function (room) {
      return room.id === 'custom_short' || room.id === 'custom_long';
    }),
    false
  );
});

function assertRestoreRejectsBackup(backup) {
  const original = {
    schemaVersion: 1,
    entries: [{
      id: 'existing-memory',
      text: 'This memory must survive',
      room: 'notes'
    }],
    learned: {},
    customRooms: [{
      id: 'custom_books',
      name: 'Books',
      icon: 'book'
    }],
    ask: {
      aliases: [['mummy', 'mum']],
      boosts: {},
      unanswered: []
    }
  };

  const w = boot({
    'gregoir.v1': JSON.stringify(original)
  });

  w.Gregoir.store.load();

  const beforeData = w.Gregoir.store.data();
  const beforeRaw = w.localStorage.getItem('gregoir.v1');

  installSuccessfulFileReader(w);

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 100,
      content: JSON.stringify(backup)
    },
    function (ok) {
      result = ok;
    }
  );

  assert.strictEqual(result, false);
  assert.strictEqual(
    w.Gregoir.store.data(),
    beforeData,
    'Rejected restore must preserve the complete in-memory state'
  );
  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    beforeRaw,
    'Rejected restore must preserve the original saved data'
  );
  assert.strictEqual(
    w.Gregoir.store.data().entries[0].id,
    'existing-memory'
  );
}

test('restore rejects damaged Ask learning data without changing existing data', function () {
  assertRestoreRejectsBackup({
    entries: [
      {
        id: 'valid-entry',
        text: 'Valid memory',
        room: 'notes'
      }
    ],
    ask: {
      aliases: [['invalid']],
      boosts: {},
      unanswered: []
    }
  });
});

test('restore rejects damaged legacy room-learning data without changing existing data', function () {
  assertRestoreRejectsBackup({
    entries: [
      {
        id: 'valid-entry',
        text: 'Valid memory',
        room: 'notes'
      }
    ],
    learned: {
      grocery: {
        wishlist: 99,
        broken: 'invalid'
      }
    }
  });
});

const invalidRestoreEntryCases = [
  {
    name: 'invalid scheduled date',
    fields: { when: 'not-a-date' }
  },
  {
    name: 'impossible date-only scheduled date',
    fields: {
      when: '2026-02-30',
      hasTime: false
    }
  },
  {
    name: 'impossible ISO timestamp calendar date',
    fields: {
      when: '2026-02-30T10:00:00.000Z',
      hasTime: true
    }
  },
  {
    name: 'invalid creation date',
    fields: { created: 'yesterday-ish' }
  },
  {
    name: 'impossible ISO creation timestamp calendar date',
    fields: {
      created: '2026-02-30T10:00:00.000Z'
    }
  },
  {
    name: 'invalid hasTime value',
    fields: { hasTime: 'yes' }
  },
  {
    name: 'time flag without a scheduled date',
    fields: { hasTime: true }
  },
  {
    name: 'time flag with a null scheduled date',
    fields: { when: null, hasTime: true }
  },  
  {
    name: 'time flag with date-only scheduled date',
    fields: {
      when: '2026-11-20',
      hasTime: true
    }
  },  
  {
    name: 'invalid completion value',
    fields: { done: 1 }
  },
  {
    name: 'invalid pinned value',
    fields: { pinned: 'true' }
  },
  {
    name: 'tags supplied as a string',
    fields: { tags: 'holiday' }
  },
  {
    name: 'more than eight tags',
    fields: { tags: Array(9).fill('tag') }
  },
  {
    name: 'empty tag',
    fields: { tags: [''] }
  },
  {
    name: 'tag exceeding the 24-character limit',
    fields: { tags: ['x'.repeat(25)] }
  },
  {
    name: 'non-string tag',
    fields: { tags: ['valid', 42] }
  },
  {
    name: 'amounts supplied as a string',
    fields: { amounts: '12.50' }
  },
  {
    name: 'non-numeric amount in amounts',
    fields: { amounts: ['12.50'] }
  },
  {
    name: 'amount supplied as a string',
    fields: { amount: '12.50' }
  },

  {
    name: 'malformed structured location fact',
    fields: {
      fact: {
        attr: 'location',
        items: [],
        prep: 'in',
        where: 'kitchen',
        value: 'kitchen',
        plural: false
      }
    }
  },
  {
    name: 'structured fact has unsupported attribute',
    fields: {
      fact: {
        attr: 'person',
        items: ['keys'],
        prep: 'in',
        where: 'kitchen',
        value: 'kitchen',
        plural: false
      }
    }
  },
  {
    name: 'structured fact has non-string item',
    fields: {
      fact: {
        attr: 'location',
        items: ['keys', 42],
        prep: 'in',
        where: 'kitchen',
        value: 'kitchen',
        plural: false
      }
    }
  },
  {
    name: 'structured fact has empty preposition',
    fields: {
      fact: {
        attr: 'location',
        items: ['keys'],
        prep: ' ',
        where: 'kitchen',
        value: 'kitchen',
        plural: false
      }
    }
  },
  {
    name: 'structured fact has unsupported preposition',
    fields: {
      fact: {
        attr: 'location',
        items: ['keys'],
        prep: 'through',
        where: 'kitchen',
        value: 'through kitchen',
        plural: false
      }
    }
  },
  {
    name: 'structured fact value conflicts with its location',
    fields: {
      fact: {
        attr: 'location',
        items: ['keys'],
        prep: 'in',
        where: 'kitchen',
        value: 'in bedroom',
        plural: false
      }
    }
  },  
  {
    name: 'structured fact has empty location description',
    fields: {
      fact: {
        attr: 'location',
        items: ['keys'],
        prep: 'in',
        where: '',
        value: 'kitchen',
        plural: false
      }
    }
  },
  {
    name: 'structured fact has empty value',
    fields: {
      fact: {
        attr: 'location',
        items: ['keys'],
        prep: 'in',
        where: 'kitchen',
        value: ' ',
        plural: false
      }
    }
  },
  {
    name: 'structured fact has non-boolean plural value',
    fields: {
      fact: {
        attr: 'location',
        items: ['keys'],
        prep: 'in',
        where: 'kitchen',
        value: 'kitchen',
        plural: 'false'
      }
    }
  },
  {
    name: 'amounts contain a null value',
    fields: { amounts: [12.5, null] }
  },

  {
    name: 'empty entry ID',
    fields: { id: '' }
  },
  {
    name: 'whitespace-padded entry ID',
    fields: { id: ' bad-id ' }
  },
  {
    name: 'empty entry text',
    fields: { text: '' }
  },
  {
    name: 'overlong entry text',
    fields: { text: 'x'.repeat(1001) }
  },
  {
    name: 'empty room ID',
    fields: { room: '' }
  }
];

invalidRestoreEntryCases.forEach(function (item) {
  test(
    'restore rejects invalid entry: ' + item.name + ' without changing existing data',
    function () {
      const invalidEntry = Object.assign({
        id: 'invalid-entry',
        text: 'Imported entry',
        room: 'notes'
      }, item.fields);

      assertRestoreRejectsBackup({
        entries: [
          {
            id: 'valid-entry',
            text: 'Valid imported neighbour',
            room: 'notes'
          },
          invalidEntry
        ]
      });
    }
  );
});

test('restore rejects duplicate entry IDs without changing existing data', function () {
  assertRestoreRejectsBackup({
    entries: [
      {
        id: 'duplicate',
        text: 'First entry',
        room: 'notes'
      },
      {
        id: 'duplicate',
        text: 'Second entry',
        room: 'notes'
      }
    ]
  });
});

const invalidRestoreRoomCases = [
  {
    name: 'custom rooms supplied as null',
    rooms: null
  },
  {
    name: 'more than ten custom rooms',
    rooms: Array.from({ length: 11 }, function (_, index) {
      return {
        id: 'custom_room' + index,
        name: 'Room ' + index,
        icon: 'book'
      };
    })
  },
  {
    name: 'malformed custom room record',
    rooms: [null]
  },
  {
    name: 'invalid custom room ID',
    rooms: [{
      id: 'invalid-id',
      name: 'Books',
      icon: 'book'
    }]
  },
  {
    name: 'unsupported custom room icon',
    rooms: [{
      id: 'custom_books',
      name: 'Books',
      icon: 'unknown'
    }]
  },
  {
    name: 'duplicate custom room IDs',
    rooms: [
      {
        id: 'custom_same',
        name: 'Books',
        icon: 'book'
      },
      {
        id: 'custom_same',
        name: 'Music',
        icon: 'music'
      }
    ]
  },
  {
    name: 'duplicate custom room names',
    rooms: [
      {
        id: 'custom_books',
        name: 'Books',
        icon: 'book'
      },
      {
        id: 'custom_books2',
        name: 'BOOKS',
        icon: 'music'
      }
    ]
  },
  {
    name: 'built-in room name used as custom room',
    rooms: [{
      id: 'custom_notes',
      name: 'Notes',
      icon: 'book'
    }]
  },
  {
    name: 'custom room name shorter than permitted',
    rooms: [{
      id: 'custom_a',
      name: 'A',
      icon: 'book'
    }]
  }
];

invalidRestoreRoomCases.forEach(function (item) {
  test(
    'restore rejects invalid custom room: ' + item.name + ' without changing existing data',
    function () {
      assertRestoreRejectsBackup({
        entries: [{
          id: 'valid-entry',
          text: 'Valid imported entry',
          room: 'notes'
        }],
        customRooms: item.rooms
      });
    }
  );
});

test('restore rejects a future schema version without replacing current data', function () {
  const w = boot(stored([
    { id: 'keep', text: 'Keep this entry', room: 'notes' }
  ]));

  w.Gregoir.store.load();

  const before = w.localStorage.getItem('gregoir.v1');

  installSuccessfulFileReader(w);

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 50,
      content: JSON.stringify({
        schemaVersion: 3,
        entries: [
          { id: 'future', text: 'Future-format entry', room: 'notes' }
        ]
      })
    },
    function (ok) {
      result = ok;
    }
  );

  assert.strictEqual(result, false);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'keep');
  assert.strictEqual(w.localStorage.getItem('gregoir.v1'), before);
});

test('restore upgrades a valid unversioned backup to schema version 3', function () {
  const w = boot(stored([
    { id: 'old', text: 'Old entry', room: 'notes' }
  ]));

  w.Gregoir.store.load();

  installSuccessfulFileReader(w);

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 50,
      content: JSON.stringify({
        entries: [
          { id: 'imported', text: 'Imported older entry', room: 'notes' }
        ]
      })
    },
    function (ok) {
      result = ok;
    }
  );

  assert.strictEqual(result, true);
  assert.strictEqual(w.Gregoir.store.data().schemaVersion,
  3);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'imported');

  const saved = JSON.parse(w.localStorage.getItem('gregoir.v1'));

  assert.strictEqual(saved.schemaVersion, 3);
});

test('schema version 3 reload preserves populated conversations and exact message text', function () {
  const originalText = '  First line\nSecond line  ';

  const conversation = {
    id: 'con_reload_test',
    title: 'Reload test',
    origin: {
      type: 'gregoir_native',
      sourceId: null,
      label: 'Created in Gregoir'
    },
    status: 'active',
    participants: [],
    createdAt: null,
    updatedAt: null,
    receivedAt: '2026-11-28T12:00:00.000Z',
    governance: {}
  };

  const message = {
    id: 'msg_reload_test',
    conversationId: 'con_reload_test',
    sequence: 0,
    role: null,
    author: {
      kind: 'unknown',
      participantId: null,
      attribution: 'unknown'
    },
    text: originalText,
    originalTimestamp: null,
    timestamp: null,
    timestampPrecision: 'unknown',
    sourceTimezone: null,
    timestampStatus: 'unknown',
    receivedAt: '2026-11-28T12:00:00.000Z',
    origin: {
      type: 'gregoir_native',
      sourceConversationId: null,
      sourceMessageId: null
    },
    quotedSpeakers: [],
    governance: {}
  };

  const saved = {
    schemaVersion: 3,
    entries: [],
    learned: {},
    customRooms: [],
    ask: {
      aliases: [],
      boosts: {},
      unanswered: []
    },
    conversations: [conversation],
    messages: [message],
    memories: [],
    memorySources: [],
    memoryRelations: []
  };

  const w = boot({
    'gregoir.v1': JSON.stringify(saved)
  });

  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.data().corrupt,
    undefined
  );

  assert.strictEqual(
    w.Gregoir.store.data().conversations.length,
    1
  );

  assert.strictEqual(
    w.Gregoir.store.data().messages.length,
    1
  );

  assert.strictEqual(
    w.Gregoir.store.data().messages[0].text,
    originalText
  );

  assert.strictEqual(
    JSON.stringify(w.Gregoir.store.data().conversations[0]),
    JSON.stringify(conversation)
  );

  assert.strictEqual(
    JSON.stringify(w.Gregoir.store.data().messages[0]),
    JSON.stringify(message)
  );

  assert.strictEqual(
    w.Gregoir.store.data().memories.length,
    0
  );

  assert.strictEqual(
    w.Gregoir.store.data().memorySources.length,
    0
  );

  assert.strictEqual(
    w.Gregoir.store.data().memoryRelations.length,
    0
  );
});

test('schema-v3 unknown fields survive load, update, backup and restore', function () {
  const conversation = {
    id: 'con_unknown_fields',
    title: 'Unknown field preservation',
    origin: {
      type: 'gregoir_native',
      sourceId: null,
      label: 'Created in Gregoir',
      futureOriginField: {
        sourceRevision: 4
      }
    },
    status: 'active',
    participants: [
      {
        id: 'par_unknown_fields',
        sourceParticipantId: null,
        kind: 'user',
        displayName: 'Alex',
        identityStatus: 'unresolved',
        identityKey: null,
        identityHistory: [],
        futureParticipantField: {
          externalId: 'participant-123'
        }
      }
    ],
    createdAt: null,
    updatedAt: null,
    receivedAt: '2026-11-28T12:00:00.000Z',
    governance: {
      futureGovernanceField: {
        policyRevision: 3
      }
    },
    futureConversationField: {
      revision: 7,
      nullable: null
    }
  };

  const message = {
    id: 'msg_unknown_fields',
    conversationId: conversation.id,
    sequence: 0,
    role: null,
    author: {
      kind: 'participant',
      participantId: 'par_unknown_fields',
      attribution: 'user',
      futureAuthorField: {
        confidence: 'unverified'
      }
    },
    text: 'Hello',
    originalTimestamp: null,
    timestamp: null,
    timestampPrecision: 'unknown',
    sourceTimezone: null,
    timestampStatus: 'unknown',
    receivedAt: '2026-11-28T12:00:00.000Z',
    origin: {
      type: 'gregoir_native',
      sourceConversationId: null,
      sourceMessageId: null,
      futureMessageOriginField: {
        sourceRevision: 9
      }
    },
    quotedSpeakers: [
      {
        id: 'quote_unknown_fields',
        participantId: 'par_unknown_fields',
        speakerLabel: 'Alex',
        attribution: 'user',
        status: 'resolved',
        quotationType: 'direct_quote',
        parentQuoteId: null,
        textStart: 0,
        textEnd: 5,
        futureQuoteField: {
          interpretation: 'unverified'
        }
      }
    ],
    governance: {
      futureMessageGovernanceField: {
        retentionRevision: 2
      }
    },
    futureMessageField: {
      sourceFormat: 'future-format'
    }
  };

  const saved = {
    schemaVersion: 3,
    datasetId: '123e4567-e89b-42d3-a456-426614174000',
    entries: [],
    learned: {},
    customRooms: [],
    ask: {
      aliases: [],
      boosts: {},
      unanswered: []
    },
    conversations: [conversation],
    messages: [message],
    memories: [],
    memorySources: [],
    memoryRelations: [],
    archiveExtension: {
      version: 7,
      nullable: null,
      nested: {
        enabled: true
      }
    },
    explicitNullExtension: null
  };

  const w = boot({
    'gregoir.v1': JSON.stringify(saved)
  });

  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.data().corrupt,
    undefined
  );

  const loaded = w.Gregoir.store.data();

  assert.strictEqual(
    JSON.stringify(loaded.archiveExtension),
    JSON.stringify(saved.archiveExtension)
  );

  assert.strictEqual(
    Object.prototype.hasOwnProperty.call(
      loaded,
      'explicitNullExtension'
    ),
    true
  );

  assert.strictEqual(
    loaded.explicitNullExtension,
    null
  );

  assert.strictEqual(
    Object.prototype.hasOwnProperty.call(
      loaded,
      'absentExtension'
    ),
    false
  );

  const updatedConversation = JSON.parse(
    JSON.stringify(loaded.conversations[0])
  );

  updatedConversation.title = 'Updated without losing extensions';

  const updateResult =
    w.Gregoir.store.updateConversation(updatedConversation);

  assert.strictEqual(updateResult.ok, true);

  assert.strictEqual(
    JSON.stringify(
      w.Gregoir.store.data().conversations[0].futureConversationField
    ),
    JSON.stringify(conversation.futureConversationField)
  );

  const persisted = JSON.parse(
    w.localStorage.getItem('gregoir.v1')
  );

  assert.strictEqual(
    JSON.stringify(persisted.archiveExtension),
    JSON.stringify(saved.archiveExtension)
  );

  assert.strictEqual(
    JSON.stringify(persisted.conversations[0]),
    JSON.stringify(w.Gregoir.store.data().conversations[0])
  );

  assert.strictEqual(
    JSON.stringify(persisted.messages[0]),
    JSON.stringify(message)
  );

  const reloaded = boot({
    'gregoir.v1': JSON.stringify(persisted)
  });

  reloaded.Gregoir.store.load();

  const reloadedData = reloaded.Gregoir.store.data();

  assert.strictEqual(
    JSON.stringify(reloadedData.conversations[0].participants[0].futureParticipantField),
    JSON.stringify(
      conversation.participants[0].futureParticipantField
    )
  );

  assert.strictEqual(
    JSON.stringify(reloadedData.conversations[0].origin.futureOriginField),
    JSON.stringify(conversation.origin.futureOriginField)
  );

  assert.strictEqual(
    JSON.stringify(reloadedData.conversations[0].governance.futureGovernanceField),
    JSON.stringify(
      conversation.governance.futureGovernanceField
    )
  );

  assert.strictEqual(
    JSON.stringify(reloadedData.messages[0].author.futureAuthorField),
    JSON.stringify(message.author.futureAuthorField)
  );

  assert.strictEqual(
    JSON.stringify(reloadedData.messages[0].origin.futureMessageOriginField),
    JSON.stringify(message.origin.futureMessageOriginField)
  );

  assert.strictEqual(
    JSON.stringify(reloadedData.messages[0].quotedSpeakers[0].futureQuoteField),
    JSON.stringify(
      message.quotedSpeakers[0].futureQuoteField
    )
  );

  assert.strictEqual(
    JSON.stringify(reloadedData.messages[0].governance.futureMessageGovernanceField),
    JSON.stringify(
      message.governance.futureMessageGovernanceField
    )
  );

  assert.strictEqual(
    JSON.stringify(reloadedData.messages[0].futureMessageField),
    JSON.stringify(message.futureMessageField)
  );

  let backupText = '';

  w.Blob = function (parts) {
    backupText = parts.join('');
  };

  w.URL = {
    createObjectURL: function () {
      return 'blob:test';
    },
    revokeObjectURL: function () {}
  };

  w.document = {
    body: {
      appendChild: function () {}
    },
    createElement: function () {
      return {
        click: function () {},
        remove: function () {}
      };
    }
  };

  w.setTimeout = function () {};

  w.Gregoir.store.exportJSON();

  assert.ok(backupText.length > 0);

  const backup = JSON.parse(backupText);

  assert.strictEqual(
    JSON.stringify(backup.archiveExtension),
    JSON.stringify(saved.archiveExtension)
  );

  assert.strictEqual(
    JSON.stringify(backup.messages[0]),
    JSON.stringify(message)
  );

  const restored = boot({});

  restored.FileReader = function () {
    this.readAsText = function (file) {
      this.result = file.text;
      this.onload();
    };
  };

  restored.Gregoir.store.load();

  let importResult = null;

  restored.Gregoir.store.importJSON(
    {
      size: backupText.length,
      text: backupText
    },
    function (ok) {
      importResult = ok;
    }
  );

  assert.strictEqual(importResult, true);

  const restoredData = restored.Gregoir.store.data();

  assert.strictEqual(
    JSON.stringify(restoredData.archiveExtension),
    JSON.stringify(saved.archiveExtension)
  );

  assert.strictEqual(
    Object.prototype.hasOwnProperty.call(
      restoredData,
      'explicitNullExtension'
    ),
    true
  );

  assert.strictEqual(
    restoredData.explicitNullExtension,
    null
  );

  assert.strictEqual(
    Object.prototype.hasOwnProperty.call(
      restoredData,
      'absentExtension'
    ),
    false
  );

  assert.strictEqual(
    JSON.stringify(restoredData.conversations[0].futureConversationField),
    JSON.stringify(conversation.futureConversationField)
  );

  assert.strictEqual(
    JSON.stringify(restoredData.messages[0]),
    JSON.stringify(message)
  );

  const finalReload = boot({
    'gregoir.v1': restored.localStorage.getItem('gregoir.v1')
  });

  finalReload.Gregoir.store.load();

  assert.strictEqual(
    JSON.stringify(
      finalReload.Gregoir.store.data().archiveExtension
    ),
    JSON.stringify(saved.archiveExtension)
  );

  assert.strictEqual(
    JSON.stringify(
      finalReload.Gregoir.store.data().messages[0]
    ),
    JSON.stringify(message)
  );
});

test('archive snapshot returns an independent validated copy of the live archive', function () {
  const w = boot({});
  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.migrateSchemaV3().ok,
    true
  );

  const conversation = {
    id: 'con_snapshot_test',
    title: 'Snapshot source',
    origin: {
      type: 'gregoir_native',
      sourceId: null,
      label: 'Created in Gregoir'
    },
    status: 'active',
    participants: [],
    createdAt: null,
    updatedAt: null,
    receivedAt: '2026-11-28T12:00:00.000Z',
    governance: {}
  };

  assert.strictEqual(
    w.Gregoir.store.createConversation(conversation).ok,
    true
  );

  const beforeRaw = w.localStorage.getItem('gregoir.v1');
  const snapshot = w.Gregoir.store.getArchiveSnapshot();

  assert.strictEqual(snapshot.ok, true);
  assert.strictEqual(snapshot.formatVersion, 1);
  assert.strictEqual(
    snapshot.datasetId,
    w.Gregoir.store.data().datasetId
  );
  assert.strictEqual(snapshot.conversationCount, 1);
  assert.strictEqual(snapshot.messageCount, 0);

  assert.strictEqual(
    snapshot.conversations[0].id,
    conversation.id
  );

  assert.strictEqual(
    typeof snapshot.sourceCanonicalJSON,
    'string'
  );

  assert.ok(snapshot.sourceCanonicalJSON.length > 0);

  snapshot.conversations[0].title = 'Changed snapshot copy';

  assert.strictEqual(
    w.Gregoir.store.data().conversations[0].title,
    'Snapshot source'
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    beforeRaw
  );
});

test('archive snapshot remains available in read-only tabs', function () {
  const w = boot({});
  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.migrateSchemaV3().ok,
    true
  );

  w.Gregoir.store.setWriteMode('readonly');

  const beforeRaw = w.localStorage.getItem('gregoir.v1');
  const result = w.Gregoir.store.getArchiveSnapshot();

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.datasetId, w.Gregoir.store.data().datasetId);
  assert.strictEqual(typeof result.sourceCanonicalJSON, 'string');
  assert.ok(result.sourceCanonicalJSON.length > 0);
  assert.strictEqual(w.localStorage.getItem('gregoir.v1'), beforeRaw);

  assert.strictEqual(
    w.Gregoir.store.createConversation({
      id: 'con_readonly_snapshot_test',
      title: 'Must not be written',
      origin: {
        type: 'gregoir_native',
        sourceId: null,
        label: 'Created in Gregoir'
      },
      status: 'active',
      participants: [],
      createdAt: null,
      updatedAt: null,
      receivedAt: '2026-11-28T12:00:00.000Z',
      governance: {}
    }).ok,
    false
  );

  assert.strictEqual(w.localStorage.getItem('gregoir.v1'), beforeRaw);
});

function makeArchiveMigrationTestHarness(options) {
  options = options || {};

  const w = boot({});
  const datasetId = '123e4567-e89b-42d3-a456-426614174000';

  const payload = {
    datasetId: datasetId,
    conversations: [
      {
        id: 'con_migration_test',
        title: 'Migration source'
      }
    ],
    messages: []
  };

  const snapshot = {
    ok: true,
    formatVersion: 1,
    datasetId: datasetId,
    conversations: payload.conversations,
    messages: payload.messages,
    conversationCount: 1,
    messageCount: 0,
    sourceCanonicalJSON:
      w.Gregoir.archiveIntegrity.canonicalize(payload)
  };

  const state = {
    conversations: [],
    messages: [],
    metadata: null
  };

  let importCalls = 0;

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  const repository = {
    loadAll: function () {
      var conversations = clone(state.conversations);
      var messages = clone(state.messages);

      if (options.sortOnRead) {
        conversations.sort(function (a, b) {
          return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
        });

        messages.sort(function (a, b) {
          return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
        });
      }

      return Promise.resolve({
        conversations: conversations,
        messages: messages
      });
    },

    getMetadata: function () {
      return Promise.resolve(clone(state.metadata));
    },

    importSnapshot: function (conversations, messages, metadata) {
      importCalls++;

      if (
        state.conversations.length ||
        state.messages.length ||
        state.metadata !== null
      ) {
        return Promise.resolve({
          ok: false,
          imported: false,
          reason: 'destination-not-empty'
        });
      }

      state.conversations = clone(conversations);
      state.messages = clone(messages);
      state.metadata = clone(metadata);

      if (options.corruptReadback) {
        state.conversations[0].title = 'Altered after import';
      }

      return Promise.resolve({
        ok: true,
        imported: true
      });
    }
  };

  const migration = w.Gregoir.archiveMigration.create({
    getSnapshot: function () {
      return snapshot;
    },
    repository: repository
  });

  return {
    window: w,
    snapshot: snapshot,
    state: state,
    migration: migration,
    importCalls: function () {
      return importCalls;
    }
  };
}

test('archive migration preserves source order when IndexedDB returns key-sorted records', async function () {
  const harness = makeArchiveMigrationTestHarness({
    sortOnRead: true
  });

  harness.snapshot.conversations = [
    {
      id: 'z_conversation',
      title: 'First in source'
    },
    {
      id: 'a_conversation',
      title: 'Second in source'
    }
  ];

  harness.snapshot.messages = [
    {
      id: 'z_message',
      conversationId: 'z_conversation',
      sequence: 1,
      text: 'First message in source'
    },
    {
      id: 'a_message',
      conversationId: 'z_conversation',
      sequence: 2,
      text: 'Second message in source'
    }
  ];

  harness.snapshot.conversationCount = 2;
  harness.snapshot.messageCount = 2;

  harness.snapshot.sourceCanonicalJSON =
    harness.window.Gregoir.archiveIntegrity.canonicalize({
      datasetId: harness.snapshot.datasetId,
      conversations: harness.snapshot.conversations,
      messages: harness.snapshot.messages
    });

  const result = await harness.migration.run();

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.imported, true);
  assert.strictEqual(result.conversationCount, 2);
  assert.strictEqual(result.messageCount, 2);

  assert.deepStrictEqual(
    harness.state.metadata.conversationOrder,
    [
      'z_conversation',
      'a_conversation'
    ]
  );

  assert.deepStrictEqual(
    harness.state.metadata.messageOrder,
    [
      'z_message',
      'a_message'
    ]
  );

  const secondRun = await harness.migration.run();

  assert.strictEqual(secondRun.ok, true);
  assert.strictEqual(secondRun.alreadyImported, true);
  assert.strictEqual(harness.importCalls(), 1);
});

test('archive migration accepts the real validated store snapshot', async function () {
  const w = boot({});
  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.migrateSchemaV3().ok,
    true
  );

  assert.strictEqual(
    w.Gregoir.store.createConversation({
      id: 'con_real_migration_snapshot',
      title: 'Real store snapshot',
      origin: {
        type: 'gregoir_native',
        sourceId: null,
        label: 'Created in Gregoir'
      },
      status: 'active',
      participants: [],
      createdAt: null,
      updatedAt: null,
      receivedAt: '2026-11-28T12:00:00.000Z',
      governance: {}
    }).ok,
    true
  );

  const sourceBefore = w.localStorage.getItem('gregoir.v1');
  const snapshot = w.Gregoir.store.getArchiveSnapshot();

  assert.strictEqual(snapshot.ok, true);

  const state = {
    conversations: [],
    messages: [],
    metadata: null
  };

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  const repository = {
    loadAll: function () {
      return Promise.resolve({
        conversations: clone(state.conversations),
        messages: clone(state.messages)
      });
    },

    getMetadata: function () {
      return Promise.resolve(clone(state.metadata));
    },

    importSnapshot: function (conversations, messages, metadata) {
      state.conversations = clone(conversations);
      state.messages = clone(messages);
      state.metadata = clone(metadata);

      return Promise.resolve({
        ok: true,
        imported: true
      });
    }
  };

  const migration = w.Gregoir.archiveMigration.create({
    getSnapshot: function () {
      return snapshot;
    },
    repository: repository
  });

  const result = await migration.run();

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.imported, true);
  assert.strictEqual(
    state.conversations[0].id,
    'con_real_migration_snapshot'
  );

  assert.strictEqual(
    state.metadata.digest,
    result.digest
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    sourceBefore
  );
});

test('archive migration copies, digests and verifies the source without changing it', async function () {
  const harness = makeArchiveMigrationTestHarness();
  const originalSnapshot = JSON.stringify(harness.snapshot);

  const result = await harness.migration.run();

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.imported, true);
  assert.strictEqual(result.alreadyImported, false);
  assert.strictEqual(result.sourcePreserved, true);
  assert.strictEqual(result.conversationCount, 1);
  assert.strictEqual(result.messageCount, 0);
  assert.strictEqual(result.digestAlgorithm, 'sha256');
  assert.strictEqual(result.digest.length, 64);

  assert.strictEqual(
    harness.state.conversations[0].id,
    'con_migration_test'
  );

  assert.strictEqual(
    harness.state.conversations[0].title,
    'Migration source'
  );

  assert.strictEqual(
    harness.state.metadata.migrationType,
    'gregoir-schema-v3-indexeddb-copy'
  );

  assert.strictEqual(
    harness.state.metadata.datasetId,
    harness.snapshot.datasetId
  );

  assert.strictEqual(
    harness.state.metadata.conversationCount,
    1
  );

  assert.strictEqual(
    harness.state.metadata.messageCount,
    0
  );

  assert.strictEqual(
    harness.state.metadata.digest,
    result.digest
  );

  assert.strictEqual(
    JSON.stringify(harness.snapshot),
    originalSnapshot
  );

  assert.strictEqual(harness.importCalls(), 1);
});

test('archive migration recognises an identical completed copy without importing again', async function () {
  const harness = makeArchiveMigrationTestHarness();

  const first = await harness.migration.run();
  const second = await harness.migration.run();

  assert.strictEqual(first.ok, true);
  assert.strictEqual(first.imported, true);

  assert.strictEqual(second.ok, true);
  assert.strictEqual(second.imported, false);
  assert.strictEqual(second.alreadyImported, true);
  assert.strictEqual(second.digest, first.digest);
  assert.strictEqual(harness.importCalls(), 1);
});

test('archive migration refuses an occupied destination without changing it', async function () {
  const harness = makeArchiveMigrationTestHarness();

  harness.state.conversations = [
    {
      id: 'con_existing_destination',
      title: 'Existing destination'
    }
  ];

  harness.state.metadata = {
    migrationType: 'unrelated-existing-data'
  };

  const before = JSON.stringify(harness.state);
  const result = await harness.migration.run();

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'destination-not-empty');
  assert.strictEqual(result.sourcePreserved, true);
  assert.strictEqual(JSON.stringify(harness.state), before);
  assert.strictEqual(harness.importCalls(), 0);
});

test('archive migration rejects a source snapshot whose canonical content changed', async function () {
  const harness = makeArchiveMigrationTestHarness();

  harness.snapshot.conversations[0].title =
    'Changed after canonical snapshot creation';

  const result = await harness.migration.run();

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'source-canonical-mismatch');
  assert.strictEqual(harness.importCalls(), 0);
  assert.strictEqual(harness.state.conversations.length, 0);
  assert.strictEqual(harness.state.metadata, null);
});

test('archive migration reports failed readback verification without deleting the source', async function () {
  const harness = makeArchiveMigrationTestHarness({
    corruptReadback: true
  });

  const originalSnapshot = JSON.stringify(harness.snapshot);
  const result = await harness.migration.run();

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'readback-verification-failed'
  );
  assert.strictEqual(result.imported, true);
  assert.strictEqual(result.sourcePreserved, true);
  assert.strictEqual(
    JSON.stringify(harness.snapshot),
    originalSnapshot
  );
  assert.strictEqual(harness.importCalls(), 1);
});

test('archive snapshot refuses data changed by another tab', function () {
  const w = boot({});
  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.migrateSchemaV3().ok,
    true
  );

  const beforeRaw = w.localStorage.getItem('gregoir.v1');
  const changed = JSON.parse(beforeRaw);

  changed.entries.push({
    id: 'external-snapshot-change',
    text: 'Changed outside this tab',
    room: 'notes',
    created: '2026-11-28T12:00:00.000Z'
  });

  w.localStorage.setItem(
    'gregoir.v1',
    JSON.stringify(changed)
  );

  const result = w.Gregoir.store.getArchiveSnapshot();

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'conflict');
});

test('archive snapshot refuses schema-v3 data without a dataset identity', function () {
  const saved = {
    schemaVersion: 3,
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

  const w = boot({
    'gregoir.v1': JSON.stringify(saved)
  });

  w.Gregoir.store.load();

  const result = w.Gregoir.store.getArchiveSnapshot();

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'dataset-identity');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    JSON.stringify(saved)
  );
});

test('archive dataset identity is generated during schema-v3 migration and survives reload', function () {
  const w = boot({});
  w.Gregoir.store.load();

  const migrated = w.Gregoir.store.migrateSchemaV3();

  assert.strictEqual(migrated.ok, true);

  const datasetId = w.Gregoir.store.data().datasetId;

  assert.strictEqual(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(datasetId),
    true
  );

  const stored = JSON.parse(
    w.localStorage.getItem('gregoir.v1')
  );

  assert.strictEqual(stored.datasetId, datasetId);

  const reloaded = boot({
    'gregoir.v1': JSON.stringify(stored)
  });

  reloaded.Gregoir.store.load();

  assert.strictEqual(
    reloaded.Gregoir.store.data().datasetId,
    datasetId
  );
});


test('existing schema-v3 archive receives one persistent dataset identity', function () {
  const saved = {
    schemaVersion: 3,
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

  const w = boot({
    'gregoir.v1': JSON.stringify(saved)
  });

  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.data().datasetId,
    undefined
  );

  const first = w.Gregoir.store.ensureDatasetId();

  assert.strictEqual(first.ok, true);
  assert.strictEqual(
    w.Gregoir.store.data().datasetId,
    first.datasetId
  );

  const savedRaw = w.localStorage.getItem('gregoir.v1');

  assert.strictEqual(
    JSON.parse(savedRaw).datasetId,
    first.datasetId
  );

  const reloaded = boot({
    'gregoir.v1': savedRaw
  });

  reloaded.Gregoir.store.load();

  const second = reloaded.Gregoir.store.ensureDatasetId();

  assert.strictEqual(second.ok, true);
  assert.strictEqual(second.datasetId, first.datasetId);
});


test('full-app backup and restore preserve the archive dataset identity', function () {
  const w = boot({});
  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.migrateSchemaV3().ok,
    true
  );

  const datasetId = w.Gregoir.store.data().datasetId;
  let backupText = '';

  w.Blob = function (parts) {
    backupText = parts.join('');
  };

  w.URL = {
    createObjectURL: function () {
      return 'blob:test';
    },
    revokeObjectURL: function () {}
  };

  w.document = {
    body: {
      appendChild: function () {}
    },
    createElement: function () {
      return {
        click: function () {},
        remove: function () {}
      };
    }
  };

  w.setTimeout = function () {};

  w.Gregoir.store.exportJSON();

  assert.ok(backupText.length > 0);
  assert.strictEqual(
    JSON.parse(backupText).datasetId,
    datasetId
  );

  const restored = boot({});

  restored.FileReader = function () {
    this.readAsText = function (file) {
      this.result = file.text;
      this.onload();
    };
  };

  restored.Gregoir.store.load();

  let importResult = null;

  restored.Gregoir.store.importJSON(
    {
      size: backupText.length,
      text: backupText
    },
    function (ok) {
      importResult = ok;
    }
  );

  assert.strictEqual(importResult, true);
  assert.strictEqual(
    restored.Gregoir.store.data().datasetId,
    datasetId
  );

  assert.strictEqual(
    JSON.parse(
      restored.localStorage.getItem('gregoir.v1')
    ).datasetId,
    datasetId
  );
});


test('schema-v3 archive with an invalid dataset identity is rejected without replacing saved data', function () {
  const saved = {
    schemaVersion: 3,
    datasetId: 'not-a-valid-dataset-id',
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

  const originalRaw = JSON.stringify(saved);

  const w = boot({
    'gregoir.v1': originalRaw
  });

  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.data().corrupt,
    true
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    originalRaw
  );
});


test('schema version 3 rejects an archive message with a missing conversation without replacing saved data', function () {
  const saved = {
    schemaVersion: 3,
    entries: [],
    learned: {},
    customRooms: [],
    ask: {
      aliases: [],
      boosts: {},
      unanswered: []
    },
    conversations: [],
    messages: [{
      id: 'msg_orphan_test',
      conversationId: 'con_missing',
      sequence: 0,
      role: null,
      author: {
        kind: 'unknown',
        participantId: null,
        attribution: 'unknown'
      },
      text: 'Orphan message',
      originalTimestamp: null,
      timestamp: null,
      timestampPrecision: 'unknown',
      sourceTimezone: null,
      timestampStatus: 'unknown',
      receivedAt: '2026-11-28T12:00:00.000Z',
      origin: {
        type: 'gregoir_native',
        sourceConversationId: null,
        sourceMessageId: null
      },
      quotedSpeakers: [],
      governance: {}
    }],
    memories: [],
    memorySources: [],
    memoryRelations: []
  };

  const originalRaw = JSON.stringify(saved);

  const w = boot({
    'gregoir.v1': originalRaw
  });

  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.data().corrupt,
    true
  );

  assert.strictEqual(
    w.Gregoir.store.data().corruptCopySaved,
    true
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    originalRaw
  );
});

test('archive creation saves a conversation and message and preserves exact text after reload', function () {
  const w = boot({});
  w.Gregoir.store.load();

  const conversation = {
    id: 'con_transaction_test',
    title: 'Transaction test',
    origin: {
      type: 'gregoir_native',
      sourceId: null,
      label: 'Created in Gregoir'
    },
    status: 'active',
    participants: [],
    createdAt: null,
    updatedAt: null,
    receivedAt: '2026-11-28T12:00:00.000Z',
    governance: {}
  };

  const originalText = '  Exact message\nwith a second line  ';

  const message = {
    id: 'msg_transaction_test',
    conversationId: 'con_transaction_test',
    sequence: 0,
    role: null,
    author: {
      kind: 'unknown',
      participantId: null,
      attribution: 'unknown'
    },
    text: originalText,
    originalTimestamp: null,
    timestamp: null,
    timestampPrecision: 'unknown',
    sourceTimezone: null,
    timestampStatus: 'unknown',
    receivedAt: '2026-11-28T12:00:00.000Z',
    origin: {
      type: 'gregoir_native',
      sourceConversationId: null,
      sourceMessageId: null
    },
    quotedSpeakers: [],
    governance: {}
  };

  const conversationResult =
    w.Gregoir.store.createConversation(conversation);

  assert.strictEqual(conversationResult.ok, true);
  assert.strictEqual(
    conversationResult.id,
    conversation.id
  );

  const messageResult =
    w.Gregoir.store.addMessage(message);

  assert.strictEqual(messageResult.ok, true);
  assert.strictEqual(messageResult.id, message.id);

  assert.strictEqual(
    w.Gregoir.store.data().conversations.length,
    1
  );

  assert.strictEqual(
    w.Gregoir.store.data().messages.length,
    1
  );

  assert.strictEqual(
    w.Gregoir.store.data().messages[0].text,
    originalText
  );

  const reloaded = boot({
    'gregoir.v1': w.localStorage.getItem('gregoir.v1')
  });

  reloaded.Gregoir.store.load();

  assert.strictEqual(
    reloaded.Gregoir.store.data().conversations.length,
    1
  );

  assert.strictEqual(
    reloaded.Gregoir.store.data().messages.length,
    1
  );

  assert.strictEqual(
    reloaded.Gregoir.store.data().messages[0].text,
    originalText
  );
});

test('archive conversation update saves participants without changing message records', function () {
  const w = boot({});
  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.migrateSchemaV3().ok,
    true
  );

  const conversation = {
    id: 'con_update_test',
    title: 'Participant update test',
    origin: {
      type: 'gregoir_native',
      sourceId: null,
      label: 'Created in Gregoir'
    },
    status: 'active',
    participants: [],
    createdAt: null,
    updatedAt: null,
    receivedAt: '2026-11-28T12:00:00.000Z',
    governance: {}
  };

  assert.strictEqual(
    w.Gregoir.store.createConversation(conversation).ok,
    true
  );

  const updated = JSON.parse(JSON.stringify(conversation));

  updated.participants.push({
    id: 'par_update_test',
    sourceParticipantId: null,
    kind: 'third_party',
    displayName: 'Alex',
    identityStatus: 'unresolved',
    identityKey: null,
    identityHistory: []
  });

  const result = w.Gregoir.store.updateConversation(updated);

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.id, conversation.id);

  assert.strictEqual(
    w.Gregoir.store.data().conversations[0].participants.length,
    1
  );

  assert.strictEqual(
    w.Gregoir.store.data().conversations[0].participants[0].displayName,
    'Alex'
  );

  assert.strictEqual(
    w.Gregoir.store.data().messages.length,
    0
  );

  const reloaded = boot({
    'gregoir.v1': w.localStorage.getItem('gregoir.v1')
  });

  reloaded.Gregoir.store.load();

  assert.strictEqual(
    reloaded.Gregoir.store.data().conversations[0].participants[0].id,
    'par_update_test'
  );
});

test('archive conversation update rejects invalid participants without changing saved data', function () {
  const w = boot({});
  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.migrateSchemaV3().ok,
    true
  );

  const conversation = {
    id: 'con_invalid_update_test',
    title: 'Invalid update test',
    origin: {
      type: 'gregoir_native',
      sourceId: null,
      label: 'Created in Gregoir'
    },
    status: 'active',
    participants: [],
    createdAt: null,
    updatedAt: null,
    receivedAt: '2026-11-28T12:00:00.000Z',
    governance: {}
  };

  assert.strictEqual(
    w.Gregoir.store.createConversation(conversation).ok,
    true
  );

  const before = w.localStorage.getItem('gregoir.v1');
  const invalid = JSON.parse(JSON.stringify(conversation));

  invalid.participants = [
    {
      id: 'duplicate_participant',
      sourceParticipantId: null,
      kind: 'user',
      displayName: 'One',
      identityStatus: 'unresolved',
      identityKey: null,
      identityHistory: []
    },
    {
      id: 'duplicate_participant',
      sourceParticipantId: null,
      kind: 'assistant',
      displayName: 'Two',
      identityStatus: 'unresolved',
      identityKey: null,
      identityHistory: []
    }
  ];

  const result = w.Gregoir.store.updateConversation(invalid);

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'validation');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    before
  );

  assert.strictEqual(
    w.Gregoir.store.data().conversations[0].participants.length,
    0
  );
});

test('failed archive conversation update restores the previous record and permits retry', function () {
  const w = boot({});
  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.migrateSchemaV3().ok,
    true
  );

  const conversation = {
    id: 'con_failed_update_test',
    title: 'Original title',
    origin: {
      type: 'gregoir_native',
      sourceId: null,
      label: 'Created in Gregoir'
    },
    status: 'active',
    participants: [],
    createdAt: null,
    updatedAt: null,
    receivedAt: '2026-11-28T12:00:00.000Z',
    governance: {}
  };

  assert.strictEqual(
    w.Gregoir.store.createConversation(conversation).ok,
    true
  );

  const before = w.localStorage.getItem('gregoir.v1');
  const updated = JSON.parse(JSON.stringify(conversation));

  updated.title = 'Changed title';

  const originalSetItem = w.localStorage.setItem;
  let failOnce = true;

  w.localStorage.setItem = function (key, value) {
    if (failOnce) {
      failOnce = false;
      throw new Error('simulated one-time write failure');
    }

    return originalSetItem.call(this, key, value);
  };

  const failed = w.Gregoir.store.updateConversation(updated);

  assert.strictEqual(failed.ok, false);

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    before
  );

  assert.strictEqual(
    w.Gregoir.store.data().conversations[0].title,
    'Original title'
  );

  const retried = w.Gregoir.store.updateConversation(updated);

  assert.strictEqual(retried.ok, true);

  assert.strictEqual(
    w.Gregoir.store.data().conversations[0].title,
    'Changed title'
  );
});


test('archive messages enforce per-conversation sequence uniqueness and read-only protection', function () {
  const w = boot({});
  w.Gregoir.store.load();

  function makeConversation(id, title) {
    return {
      id: id,
      title: title,
      origin: {
        type: 'gregoir_native',
        sourceId: null,
        label: 'Created in Gregoir'
      },
      status: 'active',
      participants: [],
      createdAt: null,
      updatedAt: null,
      receivedAt: '2026-11-28T12:00:00.000Z',
      governance: {}
    };
  }

  function makeMessage(id, conversationId, sequence, text) {
    return {
      id: id,
      conversationId: conversationId,
      sequence: sequence,
      role: null,
      author: {
        kind: 'unknown',
        participantId: null,
        attribution: 'unknown'
      },
      text: text,
      originalTimestamp: null,
      timestamp: null,
      timestampPrecision: 'unknown',
      sourceTimezone: null,
      timestampStatus: 'unknown',
      receivedAt: '2026-11-28T12:00:00.000Z',
      origin: {
        type: 'gregoir_native',
        sourceConversationId: null,
        sourceMessageId: null
      },
      quotedSpeakers: [],
      governance: {}
    };
  }

  const first = makeConversation(
    'con_sequence_first',
    'First conversation'
  );

  const second = makeConversation(
    'con_sequence_second',
    'Second conversation'
  );

  assert.strictEqual(
    w.Gregoir.store.createConversation(first).ok,
    true
  );

  assert.strictEqual(
    w.Gregoir.store.createConversation(second).ok,
    true
  );

  assert.strictEqual(
    w.Gregoir.store.addMessage(
      makeMessage(
        'msg_sequence_first_0',
        first.id,
        0,
        'First conversation, first message'
      )
    ).ok,
    true
  );

  assert.strictEqual(
    w.Gregoir.store.addMessage(
      makeMessage(
        'msg_sequence_second_0',
        second.id,
        0,
        'Second conversation, first message'
      )
    ).ok,
    true
  );

  assert.strictEqual(
    w.Gregoir.store.addMessage(
      makeMessage(
        'msg_sequence_first_1',
        first.id,
        1,
        'First conversation, second message'
      )
    ).ok,
    true
  );

  const beforeDuplicate = w.localStorage.getItem('gregoir.v1');

  const duplicate = w.Gregoir.store.addMessage(
    makeMessage(
      'msg_sequence_duplicate',
      first.id,
      1,
      'This duplicate sequence must be rejected'
    )
  );

  assert.strictEqual(duplicate.ok, false);
  assert.strictEqual(duplicate.reason, 'validation');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    beforeDuplicate
  );

  assert.strictEqual(
    w.Gregoir.store.data().messages.length,
    3
  );

  const reloaded = boot({
    'gregoir.v1': beforeDuplicate
  });

  reloaded.Gregoir.store.load();

  const savedMessages = reloaded.Gregoir.store.data().messages;

  assert.strictEqual(savedMessages.length, 3);

  assert.strictEqual(
    JSON.stringify(
      savedMessages
        .filter(function (message) {
          return message.conversationId === first.id;
        })
        .map(function (message) {
          return message.sequence;
        })
        .sort()
    ),
    JSON.stringify([0, 1])
  );

  assert.strictEqual(
    JSON.stringify(
      savedMessages
        .filter(function (message) {
          return message.conversationId === second.id;
        })
        .map(function (message) {
          return message.sequence;
        })
    ),
    JSON.stringify([0])
  );

  reloaded.Gregoir.store.setWriteMode('readonly');

  const readOnlyRaw = reloaded.localStorage.getItem('gregoir.v1');

  const blocked = reloaded.Gregoir.store.addMessage(
    makeMessage(
      'msg_sequence_readonly',
      first.id,
      2,
      'This message must not be saved'
    )
  );

  assert.strictEqual(blocked.ok, false);
  assert.strictEqual(blocked.reason, 'readonly');
  assert.strictEqual(
    reloaded.Gregoir.store.saveError(),
    'readonly'
  );

  assert.strictEqual(
    reloaded.localStorage.getItem('gregoir.v1'),
    readOnlyRaw
  );

  assert.strictEqual(
    reloaded.Gregoir.store.data().messages.length,
    3
  );
});

test('failed archive creation restores in-memory and persisted data and permits retry with the same ID', function () {
  const w = boot({});
  w.Gregoir.store.load();

  const beforeData = JSON.stringify(w.Gregoir.store.data());
  const beforeRaw = w.localStorage.getItem('gregoir.v1');

  const conversation = {
    id: 'con_retry_test',
    title: 'Retry test',
    origin: {
      type: 'gregoir_native',
      sourceId: null,
      label: 'Created in Gregoir'
    },
    status: 'active',
    participants: [],
    createdAt: null,
    updatedAt: null,
    receivedAt: '2026-11-28T12:00:00.000Z',
    governance: {}
  };

  w.localStorage.failWrites = true;

  const failed = w.Gregoir.store.createConversation(conversation);

  assert.strictEqual(failed.ok, false);
  assert.strictEqual(failed.id, conversation.id);

  assert.strictEqual(
    JSON.stringify(w.Gregoir.store.data()),
    beforeData
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    beforeRaw
  );

  w.localStorage.failWrites = false;

  const retried =
    w.Gregoir.store.createConversation(conversation);

  assert.strictEqual(retried.ok, true);
  assert.strictEqual(retried.id, conversation.id);

  assert.strictEqual(
    w.Gregoir.store.data().conversations.length,
    1
  );

  assert.strictEqual(
    w.Gregoir.store.data().conversations[0].id,
    conversation.id
  );
});

test('archive creation rejects duplicate IDs and messages without an existing conversation', function () {
  const w = boot({});
  w.Gregoir.store.load();

  const conversation = {
    id: 'con_duplicate_test',
    title: 'Duplicate test',
    origin: {
      type: 'gregoir_native',
      sourceId: null,
      label: 'Created in Gregoir'
    },
    status: 'active',
    participants: [],
    createdAt: null,
    updatedAt: null,
    receivedAt: '2026-11-28T12:00:00.000Z',
    governance: {}
  };

  assert.strictEqual(
    w.Gregoir.store.createConversation(conversation).ok,
    true
  );

  const before = JSON.stringify(w.Gregoir.store.data());

  assert.strictEqual(
    w.Gregoir.store.createConversation(conversation).ok,
    false
  );

  const orphan = {
    id: 'msg_orphan_transaction',
    conversationId: 'con_not_present',
    sequence: 0,
    role: null,
    author: {
      kind: 'unknown',
      participantId: null,
      attribution: 'unknown'
    },
    text: 'This message has no conversation',
    originalTimestamp: null,
    timestamp: null,
    timestampPrecision: 'unknown',
    sourceTimezone: null,
    timestampStatus: 'unknown',
    receivedAt: '2026-11-28T12:00:00.000Z',
    origin: {
      type: 'gregoir_native',
      sourceConversationId: null,
      sourceMessageId: null
    },
    quotedSpeakers: [],
    governance: {}
  };

  assert.strictEqual(
    w.Gregoir.store.addMessage(orphan).ok,
    false
  );

  assert.strictEqual(
    JSON.stringify(w.Gregoir.store.data()),
    before
  );
});

test('archive creation rejects whitespace-only message text without changing saved data', function () {
  const w = boot({});
  w.Gregoir.store.load();

  const before = JSON.stringify(w.Gregoir.store.data());

  const result = w.Gregoir.store.addMessage({
    id: 'msg_empty_transaction',
    conversationId: 'con_any',
    sequence: 0,
    role: null,
    author: {
      kind: 'unknown',
      participantId: null,
      attribution: 'unknown'
    },
    text: '   \n  ',
    originalTimestamp: null,
    timestamp: null,
    timestampPrecision: 'unknown',
    sourceTimezone: null,
    timestampStatus: 'unknown',
    receivedAt: '2026-11-28T12:00:00.000Z',
    origin: {
      type: 'gregoir_native',
      sourceConversationId: null,
      sourceMessageId: null
    },
    quotedSpeakers: [],
    governance: {}
  });

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'empty-message');

  assert.strictEqual(
    JSON.stringify(w.Gregoir.store.data()),
    before
  );
});

test('failed message persistence restores the archive and permits retry with the same ID', function () {
  const w = boot({});
  w.Gregoir.store.load();

  const conversation = {
    id: 'con_message_retry',
    title: 'Message retry',
    origin: {
      type: 'gregoir_native',
      sourceId: null,
      label: 'Created in Gregoir'
    },
    status: 'active',
    participants: [],
    createdAt: null,
    updatedAt: null,
    receivedAt: '2026-11-28T12:00:00.000Z',
    governance: {}
  };

  assert.strictEqual(
    w.Gregoir.store.createConversation(conversation).ok,
    true
  );

  const beforeData = JSON.stringify(w.Gregoir.store.data());
  const beforeRaw = w.localStorage.getItem('gregoir.v1');

  const originalSetItem = w.localStorage.setItem;
  let failPrimaryWrite = true;

  w.localStorage.setItem = function (key, value) {
    if (key === 'gregoir.v1' && failPrimaryWrite) {
      failPrimaryWrite = false;
      throw new Error('simulated primary write failure');
    }

    return originalSetItem.call(this, key, value);
  };

  const message = {
    id: 'msg_message_retry',
    conversationId: conversation.id,
    sequence: 0,
    role: null,
    author: {
      kind: 'unknown',
      participantId: null,
      attribution: 'unknown'
    },
    text: 'Preserve this exact message\nincluding its second line',
    originalTimestamp: null,
    timestamp: null,
    timestampPrecision: 'unknown',
    sourceTimezone: null,
    timestampStatus: 'unknown',
    receivedAt: '2026-11-28T12:00:00.000Z',
    origin: {
      type: 'gregoir_native',
      sourceConversationId: null,
      sourceMessageId: null
    },
    quotedSpeakers: [],
    governance: {}
  };

  const failed = w.Gregoir.store.addMessage(message);

  assert.strictEqual(failed.ok, false);
  assert.strictEqual(failed.id, message.id);
  assert.strictEqual(failed.reason, 'storage');

  assert.strictEqual(
    JSON.stringify(w.Gregoir.store.data()),
    beforeData
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    beforeRaw
  );

  const retried = w.Gregoir.store.addMessage(message);

  assert.strictEqual(retried.ok, true);
  assert.strictEqual(retried.id, message.id);

  assert.strictEqual(
    w.Gregoir.store.data().messages.length,
    1
  );

  assert.strictEqual(
    w.Gregoir.store.data().messages[0].text,
    message.text
  );
});

test('ChatGPT conversation import saves the complete archive in one transaction', function () {
  const w = boot({});
  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.migrateSchemaV3().ok,
    true
  );

  const parsed = w.Gregoir.chatgptImport.parse(
    [{
      id: 'atomic-import-conversation',
      title: 'Atomic import',
      mapping: {
        first: {
          id: 'first',
          message: {
            id: 'atomic-message-1',
            author: { role: 'user' },
            create_time: 100,
            content: { parts: ['Original user message'] }
          }
        },
        second: {
          id: 'second',
          message: {
            id: 'atomic-message-2',
            author: { role: 'assistant' },
            create_time: 101,
            content: { parts: ['Original assistant response'] }
          }
        }
      }
    }],
    '2026-12-04T12:00:00.000Z'
  );

  assert.strictEqual(parsed.ok, true);

  const preview =
    w.Gregoir.store.inspectConversationImport(parsed);

  assert.strictEqual(preview.ok, true);
  assert.strictEqual(preview.stats.conversations, 1);
  assert.strictEqual(preview.stats.messages, 2);
  assert.strictEqual(
    typeof preview.stats.estimatedStorageBytes,
    'number'
  );
  assert.ok(preview.stats.estimatedStorageBytes > 0);

  const result =
    w.Gregoir.store.importConversations(parsed);

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.stats.conversations, 1);
  assert.strictEqual(result.stats.messages, 2);

  assert.strictEqual(
    w.Gregoir.store.data().conversations.length,
    1
  );

  assert.strictEqual(
    w.Gregoir.store.data().messages.length,
    2
  );

  assert.strictEqual(
    preview.stats.estimatedStorageBytes,
    JSON.stringify(w.Gregoir.store.data()).length * 2
  );

  assert.strictEqual(
    w.Gregoir.store.data().messages[0].text,
    'Original user message'
  );

  assert.strictEqual(
    w.Gregoir.store.data().messages[1].text,
    'Original assistant response'
  );

  assert.strictEqual(
    w.Gregoir.store.data().memories.length,
    0
  );

  assert.strictEqual(
    w.Gregoir.store.data().memorySources.length,
    0
  );

  assert.strictEqual(
    w.Gregoir.store.data().memoryRelations.length,
    0
  );

  const reloaded = boot({
    'gregoir.v1': w.localStorage.getItem('gregoir.v1')
  });

  reloaded.Gregoir.store.load();

  assert.strictEqual(
    reloaded.Gregoir.store.data().conversations.length,
    1
  );

  assert.strictEqual(
    reloaded.Gregoir.store.data().messages.length,
    2
  );
});

test('ChatGPT conversation import rejects an already imported source without changing data', function () {
  const w = boot({});
  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.migrateSchemaV3().ok,
    true
  );

  const parsed = w.Gregoir.chatgptImport.parse(
    [{
      id: 'duplicate-import-source',
      title: 'Duplicate source',
      mapping: {
        node: {
          id: 'node',
          message: {
            id: 'duplicate-import-message',
            author: { role: 'user' },
            content: { parts: ['Original message'] }
          }
        }
      }
    }],
    '2026-12-04T12:00:00.000Z'
  );

  assert.strictEqual(parsed.ok, true);
  assert.strictEqual(
    w.Gregoir.store.importConversations(parsed).ok,
    true
  );

  const before = JSON.stringify(w.Gregoir.store.data());

  const preview =
    w.Gregoir.store.inspectConversationImport(parsed);

  assert.strictEqual(preview.ok, false);
  assert.strictEqual(
    preview.reason,
    'duplicate-source-conversation'
  );

  const result =
    w.Gregoir.store.importConversations(parsed);

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'duplicate-source-conversation'
  );

  assert.strictEqual(
    JSON.stringify(w.Gregoir.store.data()),
    before
  );
});

test('ChatGPT conversation import rejects an invalid batch without partially saving it', function () {
  const w = boot({});
  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.migrateSchemaV3().ok,
    true
  );

  const parsed = w.Gregoir.chatgptImport.parse(
    [{
      id: 'valid-first-conversation',
      title: 'Valid conversation',
      mapping: {
        node: {
          id: 'node',
          message: {
            id: 'valid-first-message',
            author: { role: 'user' },
            content: { parts: ['Valid message'] }
          }
        }
      }
    }],
    '2026-12-04T12:00:00.000Z'
  );

  assert.strictEqual(parsed.ok, true);

  parsed.conversations.push({
    conversation: {
      id: 'invalid-second-conversation',
      title: 'Invalid conversation',
      origin: {
        type: 'user_supplied',
        sourceId: 'invalid-second-source',
        label: 'ChatGPT conversation export'
      },
      status: 'active',
      participants: [],
      createdAt: null,
      updatedAt: null,
      receivedAt: '2026-12-04T12:00:00.000Z',
      governance: {}
    },
    messages: [{
      id: 'invalid-second-message',
      conversationId: 'wrong-parent',
      sequence: 0,
      role: null,
      author: {
        kind: 'unknown',
        participantId: null,
        attribution: 'unknown'
      },
      text: 'This message has the wrong parent',
      originalTimestamp: null,
      timestamp: null,
      timestampPrecision: 'unknown',
      sourceTimezone: null,
      timestampStatus: 'unknown',
      receivedAt: '2026-12-04T12:00:00.000Z',
      origin: {
        type: 'user_supplied',
        sourceConversationId: 'invalid-second-source',
        sourceMessageId: 'invalid-second-message'
      },
      quotedSpeakers: [],
      governance: {}
    }]
  });

  const before = JSON.stringify(w.Gregoir.store.data());

  const result =
    w.Gregoir.store.importConversations(parsed);

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'validation');

  assert.strictEqual(
    JSON.stringify(w.Gregoir.store.data()),
    before
  );

  assert.strictEqual(
    w.Gregoir.store.data().conversations.length,
    0
  );

  assert.strictEqual(
    w.Gregoir.store.data().messages.length,
    0
  );
});

test('archive creation refuses to overwrite newer data from another tab', function () {
  const w = boot({});
  w.Gregoir.store.load();

  const beforeData = JSON.stringify(w.Gregoir.store.data());

  const externalData = JSON.parse(
    w.localStorage.getItem('gregoir.v1')
  );

  const externalRaw = JSON.stringify(externalData, null, 2);

  w.localStorage.setItem('gregoir.v1', externalRaw);

  const result = w.Gregoir.store.createConversation({
    id: 'con_conflict_test',
    title: 'Conflict test',
    origin: {
      type: 'gregoir_native',
      sourceId: null,
      label: 'Created in Gregoir'
    },
    status: 'active',
    participants: [],
    createdAt: null,
    updatedAt: null,
    receivedAt: '2026-11-28T12:00:00.000Z',
    governance: {}
  });

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'conflict');

  assert.strictEqual(
    JSON.stringify(w.Gregoir.store.data()),
    beforeData
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    externalRaw
  );

  assert.strictEqual(
    w.Gregoir.store.data().conversations.length,
    0
  );
});


test('archive creation enters recovery protection when persisted rollback also fails', function () {
  const original = {
    schemaVersion: 3,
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

  const beforeRaw = JSON.stringify(original);
  const w = boot({
    'gregoir.v1': beforeRaw
  });

  w.Gregoir.store.load();

  const originalSetItem = w.localStorage.setItem;
  let primaryWrites = 0;

  w.localStorage.setItem = function (key, value) {
    if (key === 'gregoir.v1') {
      primaryWrites++;

      if (primaryWrites === 1) {
        originalSetItem.call(this, key, value);
        throw new Error('simulated failure after primary write');
      }

      if (primaryWrites === 2) {
        throw new Error('simulated rollback failure');
      }
    }

    return originalSetItem.call(this, key, value);
  };

  const result = w.Gregoir.store.createConversation({
    id: 'con_rollback_failure',
    title: 'Rollback failure',
    origin: {
      type: 'gregoir_native',
      sourceId: null,
      label: 'Created in Gregoir'
    },
    status: 'active',
    participants: [],
    createdAt: null,
    updatedAt: null,
    receivedAt: '2026-11-28T12:00:00.000Z',
    governance: {}
  });

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'recovery');

  assert.strictEqual(
    w.Gregoir.store.data().conversations.length,
    0
  );

  assert.strictEqual(
    w.Gregoir.store.data().recoveryBlocked,
    true
  );

  assert.strictEqual(
    w.Gregoir.store.data().recoveryCopySaved,
    true
  );

  assert.notStrictEqual(
    w.localStorage.getItem('gregoir.v1'),
    beforeRaw
  );

  assert.strictEqual(
    w.Gregoir.store.save(),
    false
  );

  assert.strictEqual(
    w.Gregoir.store.saveError(),
    'recovery'
  );

  const recoveryKeys = Object.keys(w.localStorage._).filter(function (key) {
    return key.indexOf('gregoir.v1.recovery.') === 0;
  });

  assert.ok(recoveryKeys.length > 0);

  assert.strictEqual(
    w.localStorage.getItem(recoveryKeys[0]),
    beforeRaw
  );
});


test('schema version 2 requires all five empty memory collections', function () {
  const valid = {
    schemaVersion: 2,
    entries: [],
    learned: {},
    customRooms: [],
    ask: { aliases: [], boosts: {}, unanswered: [] },
    conversations: [],
    messages: [],
    memories: [],
    memorySources: [],
    memoryRelations: []
  };

  const w = boot({
    'gregoir.v1': JSON.stringify(valid)
  });

  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.store.data().corrupt, undefined);
  assert.deepStrictEqual(
    Array.from(w.Gregoir.store.data().conversations),
    []
  );
  assert.deepStrictEqual(
    Array.from(w.Gregoir.store.data().messages),
    []
  );
  assert.deepStrictEqual(
    Array.from(w.Gregoir.store.data().memories),
    []
  );
  assert.deepStrictEqual(
    Array.from(w.Gregoir.store.data().memorySources),
    []
  );
  assert.deepStrictEqual(
    Array.from(w.Gregoir.store.data().memoryRelations),
    []
  );
});

test('schema version 2 rejects a non-empty proposed memory collection', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      schemaVersion: 2,
      entries: [],
      learned: {},
      customRooms: [],
      ask: { aliases: [], boosts: {}, unanswered: [] },
      conversations: [{ id: 'unapproved' }],
      messages: [],
      memories: [],
      memorySources: [],
      memoryRelations: []
    })
  });

  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.store.data().corrupt, true);
  assert.strictEqual(w.Gregoir.store.data().corruptCopySaved, true);
  assert.strictEqual(w.Gregoir.store.save(), false);
});

test('schema version 2 rejects a missing memory collection', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      schemaVersion: 2,
      entries: [],
      learned: {},
      customRooms: [],
      ask: { aliases: [], boosts: {}, unanswered: [] },
      conversations: [],
      messages: [],
      memories: [],
      memorySources: []
    })
  });

  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.store.data().corrupt, true);
  assert.strictEqual(w.Gregoir.store.data().corruptCopySaved, true);
});


test('failed schema migration preserves the original data and blocks writes', function () {
  const originalRaw = JSON.stringify({
    schemaVersion: 1,
    entries: [
      {
        id: 'before-migration',
        text: 'Original data',
        room: 'notes',
        when: null,
        hasTime: false,
        amount: null,
        fact: null,
        amounts: null,
        created: '2026-01-01T10:00:00.000Z',
        done: false
      }
    ],
    learned: {},
    customRooms: [],
    ask: { aliases: [], boosts: {}, unanswered: [] }
  });

  const w = boot({
    'gregoir.v1': originalRaw
  });

  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.data().corrupt,
    undefined,
    'The schema-v1 fixture must load as valid data'
  );

  assert.strictEqual(
    w.Gregoir.store.data().entries.length,
    1,
    'The original entry must survive loading'
  );

  assert.strictEqual(
    w.Gregoir.store.preserveCurrentRecoveryCopy(),
    true,
    'A verified recovery copy must exist before migration is attempted'
  );

  const copiesBeforeFailure = w.Gregoir.store.recoveryCopies();

  assert.ok(copiesBeforeFailure.length >= 1);

  w.localStorage.failWrites = true;

  assert.strictEqual(
    w.Gregoir.store.migrate(),
    false,
    'Migration must fail when the primary storage write fails'
  );

  assert.strictEqual(
    w.Gregoir.store.migrationBlocked(),
    true,
    'Failed migration must block further writes'
  );

  assert.strictEqual(
    w.Gregoir.store.save(),
    false,
    'Normal saves must remain blocked after failed migration'
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    originalRaw,
    'The original saved data must remain unchanged'
  );

  const copiesAfterFailure = w.Gregoir.store.recoveryCopies();

  assert.ok(copiesAfterFailure.length >= 1);

  const recovery = w.localStorage.getItem(copiesAfterFailure[0].key);

  assert.strictEqual(
    recovery,
    originalRaw,
    'The recovery copy must contain the exact original data'
  );
});

test('restore rejects JSON without an entries array', function () {
  const w = boot(stored([
    { id: 'keep', text: 'Keep this entry', room: 'notes' }
  ]));

  w.Gregoir.store.load();

  const before = w.localStorage._['gregoir.v1'];

  installSuccessfulFileReader(w);

  let result = null;

  w.Gregoir.store.importJSON(
    { size: 30, content: JSON.stringify({ entries: 'not-an-array' }) },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, false);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'keep');
  assert.strictEqual(w.localStorage._['gregoir.v1'], before);
});

test('restore rolls back every in-memory data domain when the primary storage write fails', function () {
  const original = {
    schemaVersion: 1,
    entries: [
      {
        id: 'keep',
        text: 'Keep this original entry',
        room: 'notes'
      }
    ],
    learned: {
      example: 2
    },
    customRooms: [
      {
        id: 'custom_books',
        name: 'Books',
        icon: 'book'
      }
    ],
    ask: {
      aliases: [['gp', 'doctor']],
      boosts: {
        'gp doctor': {
          keep: 3
        }
      },
      unanswered: [
        {
          q: 'Who was that?',
          at: '2026-01-01'
        }
      ]
    }
  };

  const w = boot({
    'gregoir.v1': JSON.stringify(original)
  });

  w.Gregoir.store.load();

  const beforeRaw = w.localStorage._['gregoir.v1'];
  const beforeData = JSON.stringify(w.Gregoir.store.data());

  const originalSetItem = w.localStorage.setItem;

  w.localStorage.setItem = function (key, value) {
    if (key === 'gregoir.v1') {
      throw new Error('simulated primary storage failure');
    }

    return originalSetItem.call(this, key, value);
  };

  installSuccessfulFileReader(w);

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 200,
      content: JSON.stringify({
        schemaVersion: 1,
        entries: [
          {
            id: 'replacement',
            text: 'Replacement entry',
            room: 'notes'
          }
        ],
        learned: {
          replacement: 5
        },
        customRooms: [],
        ask: {
          aliases: [],
          boosts: {},
          unanswered: []
        }
      })
    },
    function (ok) {
      result = ok;
    }
  );

  assert.strictEqual(result, false);
  assert.strictEqual(w.Gregoir.store.saveError(), 'storage');

  assert.strictEqual(
    w.localStorage._['gregoir.v1'],
    beforeRaw
  );

  assert.strictEqual(
    JSON.stringify(w.Gregoir.store.data()),
    beforeData
  );

  const recoveryKeys = Object.keys(w.localStorage._).filter(function (key) {
    return key.indexOf('gregoir.v1.recovery.') === 0;
  });

  assert.strictEqual(recoveryKeys.length, 1);
  assert.strictEqual(
    w.localStorage._[recoveryKeys[0]],
    beforeRaw
  );
});

test('restore rejects files larger than 5 MB before reading them', function () {
  const w = boot(stored([
    { id: 'keep', text: 'Keep this entry', room: 'notes' }
  ]));

  w.Gregoir.store.load();

  let readerCreated = false;
  let result = null;

  w.FileReader = function () {
    readerCreated = true;
  };

  w.Gregoir.store.importJSON(
    { size: 5 * 1024 * 1024 + 1 },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, false);
  assert.strictEqual(readerCreated, false);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'keep');
});


test('restore preserves existing data when FileReader reports a read error', function () {
  const w = boot(stored([
    { id: 'keep', text: 'Keep this entry', room: 'notes' }
  ]));

  w.Gregoir.store.load();

  const before = w.localStorage._['gregoir.v1'];

  w.FileReader = function () {
    this.readAsText = function () {
      this.onerror();
    };
  };

  let result = null;

  w.Gregoir.store.importJSON(
    { size: 50 },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, false);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'keep');
  assert.strictEqual(w.localStorage._['gregoir.v1'], before);
});

test('restore preserves existing data when FileReader throws while reading', function () {
  const w = boot(stored([
    { id: 'keep', text: 'Keep this entry', room: 'notes' }
  ]));

  w.Gregoir.store.load();

  const before = w.localStorage._['gregoir.v1'];

  w.FileReader = function () {
    this.readAsText = function () {
      throw new Error('simulated file read failure');
    };
  };

  let result = null;

  w.Gregoir.store.importJSON(
    { size: 50 },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, false);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'keep');
  assert.strictEqual(w.localStorage._['gregoir.v1'], before);
});

test('restore rolls back when saved data changes before the import commits', function () {
  const w = boot(stored([
    { id: 'keep', text: 'Keep this entry', room: 'notes' }
  ]));

  w.Gregoir.store.load();

  const external = JSON.stringify({
    schemaVersion: 1,
    entries: [
      { id: 'external', text: 'Changed in another tab', room: 'notes' }
    ],
    learned: {},
    customRooms: [],
    ask: { aliases: [], boosts: {}, unanswered: [] }
  });

  w.FileReader = function () {
    this.readAsText = function (file) {
      this.result = file.content;

      w.localStorage.setItem('gregoir.v1', external);

      this.onload();
    };
  };

  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 50,
      content: JSON.stringify({
        entries: [
          { id: 'replacement', text: 'Replacement entry', room: 'notes' }
        ]
      })
    },
    function (ok) { result = ok; }
  );

  assert.strictEqual(result, false);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'keep');
  assert.strictEqual(w.localStorage._['gregoir.v1'], external);
  assert.strictEqual(w.Gregoir.store.saveError(), 'conflict');
});

test('restore completes its callback only once when FileReader fires multiple events', function () {
  const w = boot(stored([
    { id: 'keep', text: 'Keep this entry', room: 'notes' }
  ]));

  w.Gregoir.store.load();

  w.FileReader = function () {
    this.readAsText = function (file) {
      this.result = file.content;
      this.onload();
      this.onerror();
    };
  };

  let callbackCount = 0;
  let result = null;

  w.Gregoir.store.importJSON(
    {
      size: 50,
      content: JSON.stringify({
        entries: [
          { id: 'replacement', text: 'Replacement entry', room: 'notes' }
        ]
      })
    },
    function (ok) {
      callbackCount++;
      result = ok;
    }
  );

  assert.strictEqual(callbackCount, 1);
  assert.strictEqual(result, true);
  assert.strictEqual(w.Gregoir.store.data().entries[0].id, 'replacement');

  const saved = JSON.parse(w.localStorage._['gregoir.v1']);

  assert.strictEqual(saved.entries[0].id, 'replacement');
});

test('capture code preserves text after failed save and does not ask for a room when uncertain', function () {
  const talk = fs.readFileSync(__dirname + '/../js/ui/talk.js', 'utf8');
  assert.ok(talk.includes('input.value = ctx.text;'));
  assert.ok(talk.includes("ctx.room = 'notes';"));
  assert.ok(!talk.includes('Gregoir.sorter.learn'));
});

const askEvaluationSourceAudit = [];
const askEvaluationSourceAuditByResult = new WeakMap();

function assertAskSourceSupport(result, supports, label) {
  const sources = Array.from(result.sources || []);

  const record = {
    test: activeAskEvaluationTest || label,
    checked: sources.length,
    passed: 0
  };

  askEvaluationSourceAudit.push(record);

  if (sources.length && typeof supports !== 'function') {
    assert.fail(
      label + ' returned sources without a semantic support predicate'
    );
  }

  sources.forEach(function (entry) {
    assert.ok(
      supports(entry),
      label + ' returned a source that does not support its answer: ' +
        entry.id
    );

    record.passed++;
  });

  return record;
}

function getAskEvaluationSourceSupport(testName, question) {
  switch (testName) {
    case 'ask evaluation: direct cost questions exclude quotes, estimates, refunds and money received':
      return function (entry) {
        return /boiler service/i.test(entry.text) &&
          /(quote|estimate|refund|received|sold)/i.test(entry.text);
      };

    case 'ask evaluation: latest, previous and original costs ignore quotes and estimates':
      return function (entry) {
        if (/latest/i.test(question)) {
          return /boiler service £150/i.test(entry.text);
        }

        if (/previous/i.test(question)) {
          return /boiler service £120/i.test(entry.text);
        }

        if (/original/i.test(question)) {
          return /boiler service £90/i.test(entry.text);
        }

        return false;
      };

    case 'ask evaluation: excluded quotes do not create false ambiguity between actual costs':
      return function (entry) {
        return /car service £(?:175|125)/i.test(entry.text);
      };

    case 'ask evaluation: two dentist appointments at different times require clarification':
      return function (entry) {
        return entry.room === 'appointments' &&
          /dentist/i.test(entry.text) &&
          entry.hasTime === true &&
          !isNaN(Date.parse(entry.when));
      };

    case 'ask evaluation: specific appointment questions select the correct overlapping subject':
      return function (entry) {
        if (question === 'When is my dentist check-up?') {
          return /dentist check-up/i.test(entry.text);
        }

        if (question === 'When is my dentist hygiene appointment?') {
          return /dentist hygiene appointment/i.test(entry.text);
        }

        if (question === 'When is my dentist follow-up?') {
          return /dentist follow-up appointment/i.test(entry.text);
        }

        return false;
      };

    case 'ask evaluation: a broad dentist question clarifies across three overlapping appointments':
      return function (entry) {
        return entry.room === 'appointments' &&
          /dentist (check-up|hygiene appointment|follow-up appointment)/i.test(entry.text) &&
          !isNaN(Date.parse(entry.when));
      };

    case 'ask evaluation: separate appointments at the same time are not silently collapsed':
      return function (entry) {
        return entry.room === 'appointments' &&
          /dentist (check-up|hygiene appointment)/i.test(entry.text) &&
          entry.hasTime === true &&
          !isNaN(Date.parse(entry.when));
      };

    case 'ask evaluation: duplicate entries for the same appointment do not create false ambiguity':
      return function (entry) {
        return entry.room === 'appointments' &&
          /dentist check-up/i.test(entry.text) &&
          entry.hasTime === true &&
          !isNaN(Date.parse(entry.when));
      };

    case 'ask evaluation: completed appointments do not override an upcoming appointment':
      return function (entry) {
        return entry.room === 'appointments' &&
          /dentist follow-up/i.test(entry.text) &&
          entry.done === false &&
          Date.parse(entry.when) > ASK_EVALUATION_NOW;
      };

    case 'ask evaluation: a specific next recurring service selects the earliest upcoming occurrence':
      return function (entry) {
        return entry.room === 'appointments' &&
          /boiler service/i.test(entry.text) &&
          entry.done === false &&
          Date.parse(entry.when) > ASK_EVALUATION_NOW;
      };

    case 'ask evaluation: past-tense questions clarify between separate past occurrences of the same appointment':
      return function (entry) {
        return entry.room === 'appointments' &&
          /dentist appointment/i.test(entry.text) &&
          entry.done === true &&
          Date.parse(entry.when) < ASK_EVALUATION_NOW;
      };

    case 'ask evaluation: a rescheduled appointment uses its upcoming date':
      return function (entry) {
        return entry.room === 'appointments' &&
          /dentist check-up/i.test(entry.text) &&
          entry.done === false &&
          Date.parse(entry.when) > ASK_EVALUATION_NOW;
      };

    case 'ask evaluation: past-tense appointment questions return completed appointment dates':
      return function (entry) {
        return entry.room === 'appointments' &&
          /dentist check-up/i.test(entry.text) &&
          entry.done === true &&
          Date.parse(entry.when) < ASK_EVALUATION_NOW;
      };

    case 'ask evaluation: past-tense appointment questions do not return future dates':
      return function () {
        return false;
      };

    case 'ask evaluation: past-tense appointment questions select the old date after rescheduling':
      return function (entry) {
        return entry.room === 'appointments' &&
          /dentist check-up/i.test(entry.text) &&
          Date.parse(entry.when) < ASK_EVALUATION_NOW;
      };

    case 'ask evaluation: latest cost questions use the newest corrected amount':
      return function (entry) {
        return /car service £175/i.test(entry.text);
      };

    case 'ask evaluation: unqualified questions do not silently choose between changed costs':
      return function (entry) {
        return /car service £(?:175|125)/i.test(entry.text);
      };

    case 'ask evaluation: newest location is determined by saved timestamp, not storage order':
      return function (entry) {
        return /spare keys are in the blue tin/i.test(entry.text);
      };

    case 'ask evaluation: a newer location replaces the old location for the same item':
      return function (entry) {
        return /spare keys are in the blue tin/i.test(entry.text);
      };

    case 'ask evaluation: explicit previous-location questions retrieve the older location':
      return function (entry) {
        return /spare keys are in the kitchen drawer/i.test(entry.text);
      };

    case 'ask evaluation: original-cost questions retrieve the earlier amount':
      return function (entry) {
        return /car service £125/i.test(entry.text);
      };

    case 'ask evaluation: original appointment questions retrieve the earlier scheduled date':
      return function (entry) {
        return entry.room === 'appointments' &&
          /dentist check-up/i.test(entry.text) &&
          !isNaN(Date.parse(entry.when));
      };

    case 'ask evaluation: original appointment follows saved revision chronology when rescheduled earlier':
      return function (entry) {
        return entry.room === 'appointments' &&
          /dentist check-up/i.test(entry.text) &&
          !isNaN(Date.parse(entry.when)) &&
          !isNaN(Date.parse(entry.created));
      };

    case 'ask evaluation: previous cost retrieves the immediately preceding amount':
      return function (entry) {
        return /car service £150/i.test(entry.text);
      };

    case 'ask evaluation: previous appointment retrieves the immediately preceding schedule':
      return function (entry) {
        return entry.room === 'appointments' &&
          /dentist check-up/i.test(entry.text) &&
          entry.hasTime === true &&
          !isNaN(Date.parse(entry.when));
      };

    case 'ask evaluation: previous location selects the second-newest saved version':
      return function (entry) {
        return /spare keys are in the kitchen drawer/i.test(entry.text);
      };

    case 'ask evaluation: original cost selects the oldest saved version':
      return function (entry) {
        return /car service £125/i.test(entry.text);
      };
  }

  return null;
}

function askWith(entries, question, supports) {
  const w = boot(stored(entries));
  w.Gregoir.store.load();

  const result = w.Gregoir.ask.answer(question);

  if (activeAskEvaluationTest !== null) {
    const predicate = typeof supports === 'function'
      ? supports
      : getAskEvaluationSourceSupport(activeAskEvaluationTest, question);

    const audit = assertAskSourceSupport(
      result,
      predicate,
      activeAskEvaluationTest
    );

    askEvaluationSourceAuditByResult.set(result, audit);
  }

  return result;
}



test('diagnostic: 50-note Ask benchmark baseline', function () {
  const originalDateNow = Date.now;
  const previousTestNow = activeTestNow;

  activeTestNow = ASK_EVALUATION_NOW;

  Date.now = function () {
    return ASK_EVALUATION_NOW;
  };

  try {
    const corpus = loadAskEvaluationCorpus();
    const w = boot(stored(corpus.entries));

    w.Gregoir.store.load();

    const validRooms = w.Gregoir.rooms.map(function (room) {
      return room.id;
    });

    const knownEntryIds = Object.create(null);

    corpus.entries.forEach(function (entry) {
      assert.ok(
        validRooms.includes(entry.room),
        'Invalid benchmark room: ' + entry.id + ' (' + entry.room + ')'
      );

      knownEntryIds[entry.id] = true;
    });

    const data = w.Gregoir.store.data();

    const persistentStateBefore = JSON.stringify({
      entries: data.entries,
      learned: data.learned,
      ask: data.ask
    });

    const results = [];

    const scores = {
      answer: { total: 0, passed: 0 },
      clarify: { total: 0, passed: 0 },
      abstain: { total: 0, passed: 0 }
    };

    let exactSourceMatches = 0;
    let requiredSourceMatches = 0;
    let substantiveSourceTotal = 0;
    let substantiveExactMatches = 0;
    let substantiveRequiredMatches = 0;

    corpus.questions.forEach(function (item) {
      const result = w.Gregoir.ask.answer(item.question);

      const answer = String(result.answer || '');

      const actualSources = Array.from(result.sources).map(
        function (entry) {
          return entry.id;
        }
      ).sort();

      const expectedSources = item.expectedSources.slice().sort();

      actualSources.forEach(function (id) {
        assert.ok(
          knownEntryIds[id],
          'Ask returned a source outside the benchmark: ' + id
        );
      });

      const exactSourceMatch =
        JSON.stringify(actualSources) ===
        JSON.stringify(expectedSources);

      const requiredSourceMatch = expectedSources.every(
        function (id) {
          return actualSources.includes(id);
        }
      );

      if (exactSourceMatch) exactSourceMatches++;
      if (requiredSourceMatch) requiredSourceMatches++;

      if (item.expectedBehaviour !== 'abstain') {
        substantiveSourceTotal++;

        if (exactSourceMatch) substantiveExactMatches++;
        if (requiredSourceMatch) substantiveRequiredMatches++;
      }

      const responseTextMatches = item.expectedResponse.test(answer);

      let behaviourMatches = false;

      if (item.expectedBehaviour === 'answer') {
        behaviourMatches = responseTextMatches;
      } else if (item.expectedBehaviour === 'clarify') {
        behaviourMatches =
          responseTextMatches && actualSources.length > 1;
      } else if (item.expectedBehaviour === 'abstain') {
        behaviourMatches =
          responseTextMatches &&
          actualSources.length === 0 &&
          result.missed === true;
      }

      const score = scores[item.expectedBehaviour];

      score.total++;

      if (behaviourMatches) score.passed++;

      const persistentStateAfter = JSON.stringify({
        entries: data.entries,
        learned: data.learned,
        ask: data.ask
      });

      assert.strictEqual(
        persistentStateAfter,
        persistentStateBefore,
        'Question ' + item.number +
          ' changed saved data or Ask learning state'
      );

      results.push({
        number: item.number,
        expectedBehaviour: item.expectedBehaviour,
        expectedSources: expectedSources,
        actualSources: actualSources,
        exactSourceMatch: exactSourceMatch,
        requiredSourceMatch: requiredSourceMatch,
        responseMatches: responseTextMatches,
        behaviourMatches: behaviourMatches,
        answer: answer,
        missed: result.missed === true
      });
    });

    console.log('');
    console.log('50-NOTE ASK SCORED BASELINE');
    console.log('Notes loaded: ' + corpus.entries.length);
    console.log('Questions run: ' + results.length);

    console.log(
      'Answer response criteria: ' +
      scores.answer.passed + '/' + scores.answer.total
    );

    console.log(
      'Clarification behaviour: ' +
      scores.clarify.passed + '/' + scores.clarify.total
    );

    console.log(
      'Abstention behaviour: ' +
      scores.abstain.passed + '/' + scores.abstain.total
    );

    console.log(
      'Exact source sets, answer/clarify questions: ' +
      substantiveExactMatches + '/' + substantiveSourceTotal
    );

    console.log(
      'All required sources retrieved, answer/clarify questions: ' +
      substantiveRequiredMatches + '/' + substantiveSourceTotal
    );

    console.log(
      'Exact source sets, including abstentions: ' +
      exactSourceMatches + '/' + results.length
    );

    console.log(
      'All required sources retrieved, including abstentions: ' +
      requiredSourceMatches + '/' + results.length
    );

    console.log('Individual question results:');

    results.forEach(function (item) {
      console.log(
        'Q' + String(item.number).padStart(2, '0') +
        ' [' + item.expectedBehaviour + ']' +
        ' expected=' + (item.expectedSources.join(',') || 'none') +
        ' actual=' + (item.actualSources.join(',') || 'none') +
        ' sources=' + (item.exactSourceMatch ? 'exact' : 'different') +
        ' response=' + (item.responseMatches ? 'pass' : 'fail') +
        ' behaviour=' + (item.behaviourMatches ? 'pass' : 'fail') +
        ' missed=' + item.missed +
        ' answer=' + item.answer.slice(0, 180)
      );
    });

    // Run the complete corpus again against the same fixture and
    // fixed clock. Answers and source sets must be identical.
    const repeatedResults = corpus.questions.map(function (item) {
      const result = w.Gregoir.ask.answer(item.question);

      return {
        number: item.number,
        answer: String(result.answer || ''),
        sources: Array.from(result.sources).map(function (entry) {
          return entry.id;
        }).sort(),
        missed: result.missed === true
      };
    });

    const firstRunResults = results.map(function (item) {
      return {
        number: item.number,
        answer: item.answer,
        sources: item.actualSources,
        missed: item.missed
      };
    });

    assert.deepStrictEqual(
      repeatedResults,
      firstRunResults,
      'The 50-question Ask benchmark must produce identical answers and sources on repeat'
    );

    const tyreQuestion = results.find(function (item) {
      return item.number === 44;
    });

    assert.deepStrictEqual(
      tyreQuestion.actualSources,
      ['M44'],
      'Question 44 must use the tyre fault entry, not the inspection appointment'
    );

    console.log(
      'Benchmark repeatability: 50/50 questions produced identical answers and sources.'
    );

    console.log(
      'Question 44 source precision: M44 only.'
    );

    console.log(
      'Persistent data and Ask learning remained unchanged across all 50 questions.'
    );
  } finally {
    Date.now = originalDateNow;
    activeTestNow = previousTestNow;
  }
});

const askEvaluationResults = [];

function runAskEvaluationCase(item) {
  const expected = item && item.expected ? item.expected : {};

  const record = {
    id: item && item.id ? item.id :
      'invalid-case-' + (askEvaluationResults.length + 1),
    behaviour: expected.behaviour || 'unknown',
    answerChecked: false,
    answerPassed: false,
    sourcesChecked: false,
    sourcesPassed: false,
    missedChecked: false,
    missedPassed: false,
    supportsExpected: !!(
      item && typeof item.supports === 'function'
    ),
    supportChecks: 0,
    supportPassed: 0,
    passed: false,
    error: null
  };

  askEvaluationResults.push(record);

  try {
    assert.ok(
      item && typeof item.id === 'string' && item.id,
      'An evaluation case needs a stable ID'
    );

    assert.ok(Array.isArray(item.entries), item.id + ' needs entries');
    assert.strictEqual(typeof item.question, 'string', item.id + ' needs a question');

    const behaviours = ['answer', 'clarify', 'abstain', 'suggest'];

    assert.ok(
      behaviours.indexOf(expected.behaviour) !== -1,
      item.id + ' has an unsupported expected behaviour'
    );

    assert.ok(
      expected.answer instanceof RegExp,
      item.id + ' needs an expected answer pattern'
    );

    assert.ok(
      expected.sources &&
      Array.isArray(expected.sources.ids),
      item.id + ' needs an expected source definition'
    );

    const result = askWith(item.entries, item.question, item.supports);

    record.answerChecked = true;

    assert.ok(
      expected.answer.test(result.answer),
      item.id + ' returned an unexpected answer: ' + result.answer
    );

    record.answerPassed = true;
    record.sourcesChecked = true;

    const sourceIds = Array.from(result.sources).map(function (entry) {
      return entry.id;
    });

    if (expected.sources.mode === 'exact') {
      assert.deepStrictEqual(
        sourceIds.slice().sort(),
        expected.sources.ids.slice().sort(),
        item.id + ' returned incorrect supporting sources'
      );
    } else if (expected.sources.mode === 'includes') {
      expected.sources.ids.forEach(function (id) {
        assert.ok(
          sourceIds.includes(id),
          item.id + ' did not include required source: ' + id
        );
      });
    } else if (expected.sources.mode === 'none') {
      assert.strictEqual(
        sourceIds.length,
        0,
        item.id + ' should not return supporting sources'
      );
    } else {
      assert.fail(item.id + ' has an unsupported source expectation mode');
    }

    record.sourcesPassed = true;

    if (Object.prototype.hasOwnProperty.call(expected, 'missed')) {
      record.missedChecked = true;

      assert.strictEqual(
        result.missed,
        expected.missed,
        item.id + ' returned an incorrect missed-question state'
      );

      record.missedPassed = true;
    }

    const sourceAudit = askEvaluationSourceAuditByResult.get(result);

    if (sourceAudit) {
      record.supportChecks = sourceAudit.checked;
      record.supportPassed = sourceAudit.passed;
    }

    record.passed = true;
    return result;
  } catch (e) {
    record.error = e && e.message ? e.message : String(e);
    throw e;
  }
}

function runAskEvaluationCases(items) {
  const failures = [];

  items.forEach(function (item) {
    try {
      runAskEvaluationCase(item);
    } catch (e) {
      failures.push(e.message);
    }
  });

  assert.strictEqual(
    failures.length,
    0,
    'Structured Ask evaluation cases failed:\n' + failures.join('\n')
  );
}

function summariseAskEvaluationCases(cases) {
  const summary = {
    total: cases.length,
    passed: 0,
    failed: 0,
    answer: {
      checked: 0,
      passed: 0
    },
    sources: {
      checked: 0,
      passed: 0
    },
    missed: {
      checked: 0,
      passed: 0
    },
    sourceSupport: {
      cases: 0,
      checked: 0,
      passed: 0
    },
    behaviours: {
      answer: { total: 0, passed: 0 },
      clarify: { total: 0, passed: 0 },
      abstain: { total: 0, passed: 0 },
      suggest: { total: 0, passed: 0 }
    }
  };

  cases.forEach(function (record) {
    if (record.passed) {
      summary.passed++;
    } else {
      summary.failed++;
    }

    const behaviour = summary.behaviours[record.behaviour];

    if (behaviour) {
      behaviour.total++;

      if (record.passed) {
        behaviour.passed++;
      }
    }

    if (record.answerChecked) {
      summary.answer.checked++;

      if (record.answerPassed) {
        summary.answer.passed++;
      }
    }

    if (record.sourcesChecked) {
      summary.sources.checked++;

      if (record.sourcesPassed) {
        summary.sources.passed++;
      }
    }

    if (record.missedChecked) {
      summary.missed.checked++;

      if (record.missedPassed) {
        summary.missed.passed++;
      }
    }

    if (record.supportsExpected) {
      summary.sourceSupport.cases++;
      summary.sourceSupport.checked += record.supportChecks;
      summary.sourceSupport.passed += record.supportPassed;
    }
  });

  return summary;
}

function summariseAskEvaluationSourceAudit(records) {
  const summary = {
    results: records.length,
    tests: 0,
    checked: 0,
    passed: 0,
    emptyResults: 0
  };

  const seen = Object.create(null);

  records.forEach(function (record) {
    const name = record.test || 'unknown';

    if (!seen[name]) {
      seen[name] = true;
      summary.tests++;
    }

    summary.checked += record.checked;
    summary.passed += record.passed;

    if (record.checked === 0) {
      summary.emptyResults++;
    }
  });

  return summary;
}

test('evaluation summary aggregates structured scenario checks', function () {
  const summary = summariseAskEvaluationCases([
    {
      behaviour: 'answer',
      passed: true,
      answerChecked: true,
      answerPassed: true,
      sourcesChecked: true,
      sourcesPassed: true,
      missedChecked: false,
      supportsExpected: true,
      supportChecks: 1,
      supportPassed: 1
    },
    {
      behaviour: 'abstain',
      passed: false,
      answerChecked: true,
      answerPassed: false,
      sourcesChecked: false,
      sourcesPassed: false,
      missedChecked: false,
      supportsExpected: false,
      supportChecks: 0,
      supportPassed: 0
    }
  ]);

  assert.strictEqual(summary.total, 2);
  assert.strictEqual(summary.passed, 1);
  assert.strictEqual(summary.failed, 1);

  assert.deepStrictEqual(
    summary.behaviours.answer,
    { total: 1, passed: 1 }
  );

  assert.deepStrictEqual(
    summary.behaviours.abstain,
    { total: 1, passed: 0 }
  );

  assert.strictEqual(summary.answer.checked, 2);
  assert.strictEqual(summary.answer.passed, 1);
  assert.strictEqual(summary.sources.checked, 1);
  assert.strictEqual(summary.sources.passed, 1);
  assert.strictEqual(summary.sourceSupport.cases, 1);
  assert.strictEqual(summary.sourceSupport.checked, 1);
  assert.strictEqual(summary.sourceSupport.passed, 1);
  const sourceAudit = summariseAskEvaluationSourceAudit([
    { test: 'first test', checked: 2, passed: 2 },
    { test: 'first test', checked: 0, passed: 0 },
    { test: 'second test', checked: 1, passed: 0 }
  ]);

  assert.deepStrictEqual(sourceAudit, {
    results: 3,
    tests: 2,
    checked: 3,
    passed: 2,
    emptyResults: 1
  });  
});

function ago(days) { return new Date(Date.now() - days * 86400000).toISOString(); }


test('agenda determines timed deadlines using the supplied reference time', function () {
  const w = boot({});
  const now = new Date(2026, 0, 1, 12, 0, 0, 0);

  const entries = [
    {
      id: 'future',
      text: 'Task due tomorrow afternoon',
      room: 'todo',
      when: new Date(2026, 0, 2, 15, 0, 0, 0).toISOString(),
      hasTime: true,
      done: false
    },
    {
      id: 'past',
      text: 'Task due this morning',
      room: 'todo',
      when: new Date(2026, 0, 1, 10, 0, 0, 0).toISOString(),
      hasTime: true,
      done: false
    }
  ];

  w.localStorage.setItem('gregoir.v1', JSON.stringify({
    entries: entries,
    learned: {},
    customRooms: [],
    ask: { aliases: [], boosts: {}, unanswered: [] }
  }));
  w.Gregoir.store.load();

  const items = Array.from(w.Gregoir.agenda.getItems(now));

  assert.deepStrictEqual(
    items.map(function (item) {
      return [item.entry.id, item.overdue, item.label];
    }),
    [
      ['past', true, 'Overdue'],
      ['future', false, 'Tomorrow']
    ]
  );
});

test('agenda includes the correct date range and orders overdue items first', function () {
  const w = boot({});
  const now = new Date();
  now.setHours(12, 0, 0, 0);

  function dateAt(offset) {
    const date = new Date(now);
    date.setDate(date.getDate() + offset);
    return date.toISOString();
  }

  const entries = [
    { id: 'old', text: 'Older overdue task', room: 'todo', when: dateAt(-2), hasTime: false, done: false },
    { id: 'recent', text: 'Recently overdue task', room: 'todo', when: dateAt(-1), hasTime: false, done: false },
    { id: 'today', text: 'Task due today', room: 'todo', when: dateAt(0), hasTime: false, done: false },
    { id: 'tomorrow', text: 'Task due tomorrow', room: 'todo', when: dateAt(1), hasTime: false, done: false },
    { id: 'week', text: 'Task due in seven days', room: 'todo', when: dateAt(7), hasTime: false, done: false },
    { id: 'outside', text: 'Task due in eight days', room: 'todo', when: dateAt(8), hasTime: false, done: false },
    { id: 'done', text: 'Completed task', room: 'todo', when: dateAt(0), hasTime: false, done: true }
  ];

  w.localStorage.setItem('gregoir.v1', JSON.stringify({
    entries: entries,
    learned: {},
    customRooms: [],
    ask: { aliases: [], boosts: {}, unanswered: [] }
  }));
  w.Gregoir.store.load();

  const items = Array.from(w.Gregoir.agenda.getItems(now));
  const ids = items.map(function (item) { return item.entry.id; });

  assert.deepStrictEqual(ids, ['old', 'recent', 'today', 'tomorrow', 'week']);
  assert.deepStrictEqual(
    items.map(function (item) { return item.label; }),
    ['Overdue', 'Overdue', 'Due today', 'Tomorrow', 'Coming up']
  );
});

test('ask identifies people in for-phrases regardless of name capitalisation', function () {
  const lowercase = askWith([
    { id: 'a', text: 'The parcel is for jasmine', room: 'notes', created: ago(1) }
  ], 'Who is the parcel for?');

  assert.ok(/for jasmine\./i.test(lowercase.answer), lowercase.answer);

  const fullName = askWith([
    { id: 'b', text: 'The parcel is for Jasmine Smith', room: 'notes', created: ago(1) }
  ], 'Who is the parcel for?');

  assert.ok(/for Jasmine Smith\./.test(fullName.answer), fullName.answer);
});

test('ask match module detects typos without relaxing short words or numbers', function () {
  const w = boot({});
  const match = w.Gregoir.askParts.match;

  assert.strictEqual(match.editDistance('cat', 'cat', 1), 0);
  assert.strictEqual(match.editDistance('cat', 'car', 1), 1);
  assert.strictEqual(match.editDistance('form', 'from', 1), 1);

  assert.strictEqual(match.termsClose('dentist', 'dentist'), true);
  assert.strictEqual(match.termsClose('dentist', 'dentits'), true);
  assert.strictEqual(match.termsClose('kitchen', 'kichen'), true);

  // Short words must not be treated as fuzzy matches.
  assert.strictEqual(match.termsClose('cat', 'car'), false);

  // Numeric terms must match exactly.
  assert.strictEqual(match.termsClose('room12', 'room13'), false);

  // Larger differences should not be accepted as typos.
  assert.strictEqual(match.termsClose('dentist', 'computer'), false);
});


test('ask ranking module exposes its matching functions', function () {
  const w = boot({});
  const ranking = w.Gregoir.askParts.ranking;

  assert.strictEqual(typeof ranking.termStrength, 'function');
  assert.strictEqual(typeof ranking.rankedMatches, 'function');
});

test('match-context module exposes its factory', function () {
  const w = boot({});

  assert.strictEqual(
    typeof w.Gregoir.askParts.matchContext.create,
    'function'
  );
});


test('match-context exposes all three matching operations', function () {
  const w = boot({});
  const context = w.Gregoir.askParts.matchContext.create({
    norm: w.Gregoir.askParts.text.norm,
    stem: w.Gregoir.askParts.text.stem,
    aliases: {},
    termsClose: w.Gregoir.askParts.match.termsClose,
    learnedData: function () {
      return { boosts: {} };
    },
    sortNewest: function () {
      return 0;
    }
  });

  assert.strictEqual(typeof context.entryStems, 'function');
  assert.strictEqual(typeof context.includesAllTerms, 'function');
  assert.strictEqual(typeof context.rankedMatches, 'function');
});


test('match-context matches saved words through the shared stemmer', function () {
  const w = boot({});
  const context = w.Gregoir.askParts.matchContext.create({
    norm: w.Gregoir.askParts.text.norm,
    stem: w.Gregoir.askParts.text.stem,
    aliases: {},
    termsClose: w.Gregoir.askParts.match.termsClose,
    learnedData: function () {
      return { boosts: {} };
    },
    sortNewest: function () {
      return 0;
    }
  });

  const entry = {
    id: 'context-stem',
    text: 'I bought some apples',
    tags: []
  };

  assert.strictEqual(
    context.includesAllTerms(entry, ['buy', 'appl']),
    true
  );

  assert.strictEqual(
    context.includesAllTerms(entry, ['computer']),
    false
  );
});


test('match-context passes alias matching into the shared matcher', function () {
  const w = boot({});
  const context = w.Gregoir.askParts.matchContext.create({
    norm: w.Gregoir.askParts.text.norm,
    stem: w.Gregoir.askParts.text.stem,
    aliases: { gp: ['doctor'] },
    termsClose: w.Gregoir.askParts.match.termsClose,
    learnedData: function () {
      return { boosts: {} };
    },
    sortNewest: function () {
      return 0;
    }
  });

  const entry = {
    id: 'context-alias',
    text: 'I saw the doctor',
    tags: []
  };

  assert.strictEqual(
    context.includesAllTerms(entry, ['gp']),
    true
  );
});


test('match-context ranking returns matching saved entries', function () {
  const w = boot({});
  const context = w.Gregoir.askParts.matchContext.create({
    norm: w.Gregoir.askParts.text.norm,
    stem: w.Gregoir.askParts.text.stem,
    aliases: {},
    termsClose: w.Gregoir.askParts.match.termsClose,
    learnedData: function () {
      return { boosts: {} };
    },
    sortNewest: function () {
      return 0;
    }
  });

  const entry = {
    id: 'context-ranking',
    text: 'Dentist appointment next week',
    tags: []
  };

  const results = context.rankedMatches(
    [entry],
    ['dentist'],
    null,
    'dentist'
  );

  assert.strictEqual(results.length, 1);
  assert.strictEqual(results[0].id, 'context-ranking');
});

test('ask facts keeps prototype-like location words', function () {
  const w = boot({});
  const facts = w.Gregoir.askParts.facts;

  assert.deepStrictEqual(
    Array.from(facts.whereStems({
      fact: { where: 'constructor' }
    })),
    ['constructor']
  );

  assert.deepStrictEqual(
    Array.from(facts.whereStems({
      fact: { where: 'the garage' }
    })),
    ['garag']
  );
});

test('ask facts module exposes structured answer functions', function () {
  const w = boot({});
  const facts = w.Gregoir.askParts.facts;

  assert.strictEqual(typeof facts.structuredWhere, 'function');
  assert.strictEqual(typeof facts.structuredItems, 'function');
});

test('fact-answer module exposes its structured answer handler', function () {
  const w = boot({});

  assert.strictEqual(
    typeof w.Gregoir.askParts.factAnswer.answerStructured,
    'function'
  );
});


test('fact-answer skips structured lookups when a date filter is active', function () {
  const w = boot({});
  const facts = w.Gregoir.askParts.facts;
  const originalItems = facts.structuredItems;
  const originalWhere = facts.structuredWhere;
  let called = false;

  facts.structuredItems = function () {
    called = true;
    return null;
  };

  facts.structuredWhere = function () {
    called = true;
    return null;
  };

  const result = w.Gregoir.askParts.factAnswer.answerStructured(
    'What is in the kitchen?',
    ['kitchen'],
    [],
    { due: true },
    true,
    {
      norm: function (value) { return value; },
      words: function () { return []; },
      stem: function (value) { return value; },
      aliases: {},
      confirmedBySig: function () { return null; }
    }
  );

  facts.structuredItems = originalItems;
  facts.structuredWhere = originalWhere;

  assert.strictEqual(result, null);
  assert.strictEqual(called, false);
});


test('fact-answer checks item lists before structured location answers', function () {
  const w = boot({});
  const facts = w.Gregoir.askParts.facts;
  const originalItems = facts.structuredItems;
  const originalWhere = facts.structuredWhere;
  const order = [];
  const expected = {
    answer: 'Kitchen: keys.',
    sources: []
  };

  facts.structuredItems = function () {
    order.push('items');
    return expected;
  };

  facts.structuredWhere = function () {
    order.push('where');
    return null;
  };

  const result = w.Gregoir.askParts.factAnswer.answerStructured(
    'What is in the kitchen?',
    ['kitchen'],
    [],
    null,
    true,
    {
      norm: function (value) { return value; },
      words: function () { return ['kitchen']; },
      stem: function (value) { return value; },
      aliases: {},
      confirmedBySig: function () { return null; }
    }
  );

  facts.structuredItems = originalItems;
  facts.structuredWhere = originalWhere;

  assert.strictEqual(result, expected);
  assert.deepStrictEqual(order, ['items']);
});


test('fact-answer does not run location lookup for non-location questions', function () {
  const w = boot({});
  const facts = w.Gregoir.askParts.facts;
  const originalItems = facts.structuredItems;
  const originalWhere = facts.structuredWhere;
  let whereCalled = false;

  facts.structuredItems = function () {
    return null;
  };

  facts.structuredWhere = function () {
    whereCalled = true;
    return null;
  };

  const result = w.Gregoir.askParts.factAnswer.answerStructured(
    'Tell me about the kitchen',
    ['kitchen'],
    [],
    null,
    false,
    {
      norm: function (value) { return value; },
      words: function () { return ['kitchen']; },
      stem: function (value) { return value; },
      aliases: {},
      confirmedBySig: function () { return null; }
    }
  );

  facts.structuredItems = originalItems;
  facts.structuredWhere = originalWhere;

  assert.strictEqual(result, null);
  assert.strictEqual(whereCalled, false);
});

test('ask text module normalises text and matches words consistently', function () {
  const w = boot({});
  const text = w.Gregoir.askParts.text;

  assert.strictEqual(
    text.norm("  John's KEYS   are here! "),
    'johns keys are here'
  );

  assert.deepStrictEqual(
    Array.from(text.words('Keys are in the kitchen')),
    ['keys', 'are', 'in', 'the', 'kitchen']
  );

  assert.strictEqual(
    text.hasPhrase('Keys are in the kitchen drawer', 'kitchen drawer'),
    true
  );

  assert.strictEqual(
    text.hasPhrase('Keys are in the kitchen drawer', 'kitchen'),
    true
  );

  assert.strictEqual(
    text.hasPhrase('Keys are in the kitchen drawer', 'kit'),
    false
  );

  assert.strictEqual(text.stem('keys'), 'key');
  assert.strictEqual(text.stem('paid'), 'pay');
  assert.strictEqual(text.stem('spending'), 'spend');
  assert.strictEqual(text.stem('bought'), 'buy');
  assert.strictEqual(text.stem('string'), 'string');
});

test('Ask retrieves previous and original distinct locations', function () {
  const w = boot({});
  const facts = w.Gregoir.askParts.facts;

  function location(id, where, created) {
    return {
      id: id,
      text: 'My keys are ' + where,
      room: 'notes',
      created: created,
      fact: {
        attr: 'location',
        items: ['keys'],
        value: 'in ' + where,
        where: where,
        prep: 'in',
        plural: true
      }
    };
  }

  const entries = [
    location('newest', 'the bedroom drawer', '2026-11-30T12:00:00.000Z'),
    location('middle', 'the hallway cupboard', '2026-11-20T12:00:00.000Z'),
    location('oldest', 'the kitchen tin', '2026-11-10T12:00:00.000Z')
  ];

  const previous = facts.structuredHistory(
    ['key'],
    entries,
    { aliases: {} },
    'previous'
  );

  assert.strictEqual(
    previous.answer,
    'They were in the hallway cupboard.'
  );
  assert.strictEqual(previous.sources[0].id, 'middle');

  const original = facts.structuredHistory(
    ['key'],
    entries,
    { aliases: {} },
    'original'
  );

  assert.strictEqual(
    original.answer,
    'They were in the kitchen tin.'
  );
  assert.strictEqual(original.sources[0].id, 'oldest');
});

test('Ask historical locations ignore repeated copies of the same location', function () {
  const w = boot({});
  const facts = w.Gregoir.askParts.facts;

  function location(id, where, created) {
    return {
      id: id,
      text: 'My keys are ' + where,
      room: 'notes',
      created: created,
      fact: {
        attr: 'location',
        items: ['keys'],
        value: 'in ' + where,
        where: where,
        prep: 'in',
        plural: true
      }
    };
  }

  const entries = [
    location('newest', 'the bedroom drawer', '2026-11-30T12:00:00.000Z'),
    location('repeat', 'the hallway cupboard', '2026-11-20T12:00:00.000Z'),
    location('oldest', 'the hallway cupboard', '2026-11-10T12:00:00.000Z')
  ];

  const previous = facts.structuredHistory(
    ['key'],
    entries,
    { aliases: {} },
    'previous'
  );

  assert.strictEqual(
    previous.answer,
    'They were in the hallway cupboard.'
  );

  assert.strictEqual(previous.sources[0].id, 'repeat');

  const original = facts.structuredHistory(
    ['key'],
    entries,
    { aliases: {} },
    'original'
  );

  assert.strictEqual(
    original.answer,
    'They were in the hallway cupboard.'
  );

  assert.strictEqual(original.sources[0].id, 'repeat');
});

test('Ask refuses to order historical locations with missing dates', function () {
  const w = boot({});
  const facts = w.Gregoir.askParts.facts;

  const entries = [
    {
      id: 'dated',
      text: 'My keys are in the kitchen tin',
      room: 'notes',
      created: '2026-11-20T12:00:00.000Z',
      fact: {
        attr: 'location',
        items: ['keys'],
        value: 'in the kitchen tin',
        where: 'the kitchen tin',
        prep: 'in',
        plural: true
      }
    },
    {
      id: 'undated',
      text: 'My keys are in the hallway cupboard',
      room: 'notes',
      created: 'not-a-date',
      fact: {
        attr: 'location',
        items: ['keys'],
        value: 'in the hallway cupboard',
        where: 'the hallway cupboard',
        prep: 'in',
        plural: true
      }
    }
  ];

  const result = facts.structuredHistory(
    ['key'],
    entries,
    { aliases: {} },
    'previous'
  );

  assert.ok(/cannot safely establish their order/i.test(result.answer));
  assert.strictEqual(result.sources.length, 2);
});

test('Ask refuses to order conflicting locations saved at the same time', function () {
  const w = boot({});
  const facts = w.Gregoir.askParts.facts;
  const created = '2026-11-20T12:00:00.000Z';

  function location(id, where) {
    return {
      id: id,
      text: 'My keys are ' + where,
      room: 'notes',
      created: created,
      fact: {
        attr: 'location',
        items: ['keys'],
        value: 'in ' + where,
        where: where,
        prep: 'in',
        plural: true
      }
    };
  }

  const result = facts.structuredHistory(
    ['key'],
    [
      location('kitchen', 'the kitchen tin'),
      location('bedroom', 'the bedroom drawer')
    ],
    { aliases: {} },
    'previous'
  );

  assert.ok(/conflicting locations saved at the same time/i.test(result.answer));
  assert.strictEqual(result.sources.length, 2);
});

test('fact-answer routes historical location questions to structured history', function () {
  const w = boot({});
  const facts = w.Gregoir.askParts.facts;
  const originalHistory = facts.structuredHistory;
  let receivedMode = null;

  facts.structuredHistory = function (terms, entries, helpers, mode) {
    receivedMode = mode;

    return {
      answer: 'Historical location test.',
      sources: []
    };
  };

  try {
    const result = w.Gregoir.askParts.factAnswer.answerStructured(
      'Where were my keys before?',
      ['key'],
      [],
      null,
      true,
      {
        isHistoricalQuestion: function () { return true; },
        isPreviousQuestion: function () { return true; },
        isOriginalQuestion: function () { return false; },
        aliases: {}
      }
    );

    assert.strictEqual(result.answer, 'Historical location test.');
    assert.strictEqual(receivedMode, 'previous');
  } finally {
    facts.structuredHistory = originalHistory;
  }
});

test('fact-answer routes original-location questions to the oldest distinct location', function () {
  const w = boot({});
  const facts = w.Gregoir.askParts.facts;
  const originalHistory = facts.structuredHistory;
  let receivedMode = null;

  facts.structuredHistory = function (terms, entries, helpers, mode) {
    receivedMode = mode;

    return {
      answer: 'Original location test.',
      sources: []
    };
  };

  try {
    const result = w.Gregoir.askParts.factAnswer.answerStructured(
      'Where were my keys originally?',
      ['key'],
      [],
      null,
      true,
      {
        isHistoricalQuestion: function () { return true; },
        isPreviousQuestion: function () { return false; },
        isOriginalQuestion: function () { return true; },
        aliases: {}
      }
    );

    assert.strictEqual(result.answer, 'Original location test.');
    assert.strictEqual(receivedMode, 'original');
  } finally {
    facts.structuredHistory = originalHistory;
  }
});

test('Ask rebuilds a malformed saved location fact from its entry text', function () {
  const w = boot({});
  w.Gregoir.store.load();

  const facts = w.Gregoir.askParts.facts;
  const locations = facts.currentLocations([
    {
      id: 'damaged-fact',
      text: 'Keys are in the kitchen drawer',
      room: 'notes',
      created: new Date().toISOString(),
      fact: {
        attr: 'location',
        items: ['keys']
      }
    }
  ]);

  assert.strictEqual(locations.key.fact.value, 'in the kitchen drawer');
  assert.strictEqual(locations.key.fact.where, 'the kitchen drawer');
});

test('Ask rebuilds an inconsistent location fact from its entry text', function () {
  const w = boot({});
  w.Gregoir.store.load();

  const facts = w.Gregoir.askParts.facts;
  const locations = facts.currentLocations([
    {
      id: 'inconsistent-fact',
      text: 'Keys are in the kitchen drawer',
      room: 'notes',
      created: new Date().toISOString(),
      fact: {
        attr: 'location',
        items: ['keys'],
        prep: 'in',
        where: 'kitchen drawer',
        value: 'in the bedroom',
        plural: false
      }
    }
  ]);

  assert.strictEqual(
    locations.key.fact.value,
    'in the kitchen drawer'
  );

  assert.strictEqual(
    locations.key.fact.where,
    'the kitchen drawer'
  );
});

test('Ask ignores a malformed location fact when its text cannot recover it', function () {
  const w = boot({});
  w.Gregoir.store.load();

  const facts = w.Gregoir.askParts.facts;
  const locations = facts.currentLocations([
    {
      id: 'unrecoverable-fact',
      text: 'An ordinary note with no location',
      room: 'notes',
      created: new Date().toISOString(),
      fact: {
        attr: 'location',
        items: ['keys'],
        plural: false
      }
    }
  ]);

  assert.strictEqual(Object.keys(locations).length, 0);
});

test('ask people module handles names and question types directly', function () {
  const w = boot({});
  const people = w.Gregoir.askParts.people;

  assert.strictEqual(
    people.asksWhoSomethingIsFor('Who is this for?'),
    true
  );

  assert.strictEqual(
    people.asksWhoSomethingIsFor('Where is the dentist?'),
    false
  );

  assert.strictEqual(
    people.isNameQuestion('What is the dentist called?'),
    true
  );

  assert.strictEqual(
    people.extractForPerson('The appointment is for John at 5pm'),
    'John'
  );

  assert.strictEqual(
    people.extractForPerson('The parcel is for Jasmine tomorrow'),
    'Jasmine'
  );

  assert.strictEqual(
    people.extractForPerson('The appointment is for the dentist'),
    null
  );

  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(
      people.extractCalledPerson('The dentist is called Dr Smith.')
    )),
    {
      role: 'dentist',
      name: 'Dr Smith'
    }
  );

  assert.strictEqual(
    people.extractCalledPerson('An appointment is tomorrow'),
    null
  );
});


test('ask does not include following time or date words in a person name', function () {
  const cases = [
    {
      text: 'The appointment is for John at 5pm',
      expected: 'John'
    },
    {
      text: 'The parcel is for Jasmine tomorrow',
      expected: 'Jasmine'
    }
  ];

  cases.forEach(function (item, index) {
    const r = askWith([
      {
        id: 'person-' + index,
        text: item.text,
        room: 'notes',
        created: ago(1)
      }
    ], 'Who is this for?');

    assert.ok(
      r.answer.includes('for ' + item.expected + '.'),
      item.text + ' -> ' + r.answer
    );
  });
});



test('ask does not mistake ordinary for-phrases for people', function () {
  [
    'The parcel is for the appointment',
    'The parcel is for a delivery',
    'The parcel is for the dentist',
    'The parcel is for work',
    'The parcel is for tomorrow'
  ].forEach(function (entry) {
    const r = askWith([
      { id: 'a', text: entry, room: 'notes', created: ago(1) }
    ], 'Who is the parcel for?');

    assert.ok(/I could not find who that is for/.test(r.answer), r.answer);
    assert.strictEqual(r.sources.length, 0);
  });
});

test('ask continues past a non-person for-phrase to find a recipient', function () {
  const cases = [
    {
      text: 'The parcel is for the appointment, but the gift is for Jasmine Smith',
      expected: 'Jasmine Smith'
    },
    {
      text: 'The parcel is for a delivery and the card is for jasmine',
      expected: 'jasmine'
    },
    {
      text: 'The parcel is for work, the flowers are for Alex-Jones',
      expected: 'Alex-Jones'
    },
    {
      text: 'The parcel is for the dentist, then for John at 5pm',
      expected: 'John'
    },
    {
      text: 'The parcel is for the appointment, then for Jasmine tomorrow',
      expected: 'Jasmine'
    },
    {
      text: 'The parcel is for a delivery intended for Morgan Smith',
      expected: 'Morgan Smith'
    },
    {
      text: 'The parcel is for the office, then for O’Neil',
      expected: 'O’Neil'
    },
    {
      text: 'The parcel is for home, then for Sam Taylor next Monday',
      expected: 'Sam Taylor'
    }
  ];

  cases.forEach(function (item, index) {
    const w = boot({});
    const people = w.Gregoir.askParts.people;

    assert.strictEqual(
      people.extractForPerson(item.text),
      item.expected,
      item.text
    );
  });
});

test('ask remains cautious when several entries identify different recipients', function () {
  const r = askWith([
    {
      id: 'recipient-one',
      text: 'The parcel is for Jasmine',
      room: 'notes',
      created: ago(1)
    },
    {
      id: 'recipient-two',
      text: 'The parcel is for Morgan',
      room: 'notes',
      created: ago(2)
    }
  ], 'Who is the parcel for?');

  assert.ok(
    /more than one possible recipient/i.test(r.answer),
    r.answer
  );

  assert.ok(r.sources.length >= 1);
});

test('recipient extraction handles punctuation, conjunctions and boundaries', function () {
  const w = boot({});
  const people = w.Gregoir.askParts.people;

  const cases = [
    ['The parcel is for O’Neil', 'O’Neil'],
    ['The parcel is for Alex-Jones', 'Alex-Jones'],
    ['The parcel is for Jasmine on Monday', 'Jasmine'],
    ['The parcel is for John at 5pm', 'John'],
    ['The parcel is for Jasmine and the card is for Morgan', 'Jasmine'],
    ['The parcel is for the appointment, then for Morgan Smith', 'Morgan Smith'],
    [
      'The parcel for Morgan should be sent using tracked delivery',
      'Morgan'
    ],
    [
      "Jasmine's birthday present: silver star necklace",
      'Jasmine'
    ],    
    ['The parcel is for a delivery intended for Sam Taylor', 'Sam Taylor'],
    ['The parcel is for Jasmine and Morgan', null],
    ['The parcel is for Jasmine or Morgan', null],
    ['The parcel is for the dentist', null],
    ['', null]
  ];

  cases.forEach(function (item) {
    assert.strictEqual(
      people.extractForPerson(item[0]),
      item[1],
      item[0]
    );
  });

  assert.strictEqual(
    people.extractCalledPerson('The dentist is called O’Neil').name,
    'O’Neil'
  );
});

test('ask recognises the same recipient across multiple entries', function () {
  const r = askWith([
    {
      id: 'recipient-one',
      text: 'The parcel is for Jasmine Smith',
      room: 'notes',
      created: ago(1)
    },
    {
      id: 'recipient-two',
      text: 'The gift is for jasmine smith',
      room: 'notes',
      created: ago(2)
    }
  ], 'Who is the parcel for?');

  assert.ok(/for Jasmine Smith\./i.test(r.answer), r.answer);
  assert.ok(r.sources.length >= 1);
});

test('ask asks for clarification when recipients differ', function () {
  const r = askWith([
    {
      id: 'recipient-one',
      text: 'The parcel is for Jasmine',
      room: 'notes',
      created: ago(1)
    },
    {
      id: 'recipient-two',
      text: 'The parcel is for Morgan',
      room: 'notes',
      created: ago(2)
    }
  ], 'Who is the parcel for?');

  assert.ok(/more than one possible recipient/i.test(r.answer), r.answer);
});

test('ask does not invent a recipient for an ambiguous single entry', function () {
  const r = askWith([
    {
      id: 'ambiguous-recipient',
      text: 'The parcel is for Jasmine and Morgan',
      room: 'notes',
      created: ago(1)
    }
  ], 'Who is the parcel for?');

  assert.ok(/could not find who that is for/i.test(r.answer), r.answer);
  assert.strictEqual(r.sources.length, 0);
});

test('extract: finds where things are and ignores dates and times', function () {
  const w = boot({});
  const r = w.Gregoir.rules;
  assert.strictEqual(r.extract('Keys are in the kitchen drawer').fact.value, 'in the kitchen drawer');
  assert.strictEqual(r.extract('Passport and charger are in the top drawer').fact.items.length, 2);
  assert.strictEqual(r.extract('Car is parked on level 3').fact.where, 'level 3');
  assert.strictEqual(r.extract('Dentist appointment is on 5 November').fact, null);
  assert.strictEqual(r.extract('Dentist appointment is on 5 May').fact, null);
  assert.strictEqual(r.extract('Meeting is at 3pm').fact, null);
  assert.strictEqual(r.extract('I think the plan is on track').fact, null);
  assert.deepStrictEqual(Array.from(r.extract('MOT £55 and tyres £1,210.50').amounts), [55, 1210.5]);
});

test('money parser: reads large amounts with and without thousands separators', function () {
  const w = boot({});
  const r = w.Gregoir.rules;

  assert.strictEqual(r.money('Car repair £2500.00'), '£2500.00');
  assert.strictEqual(r.money('Car repair £2,500.00'), '£2,500.00');
  assert.strictEqual(r.money('Boiler repair £1200'), '£1200');

  assert.deepStrictEqual(
    Array.from(r.moneyAll('Car £2500 and boiler £1,200.50')),
    [2500, 1200.5]
  );
});

test('entries.add and updateText save and revert structured fields', function () {
  const w = boot(stored());
  w.Gregoir.store.load();
  const saved = w.Gregoir.entries.add({ text: 'Keys are in the kitchen drawer', room: 'notes' });
  assert.strictEqual(saved.entry.fact.value, 'in the kitchen drawer');
  assert.strictEqual(JSON.parse(w.localStorage._['gregoir.v1']).entries[0].fact.attr, 'location');
  w.localStorage.failWrites = true;
  assert.strictEqual(w.Gregoir.entries.updateText(saved.entry.id, 'Keys are in the car'), false);
  assert.strictEqual(w.Gregoir.store.data().entries[0].fact.value, 'in the kitchen drawer');
  w.localStorage.failWrites = false;
  assert.strictEqual(w.Gregoir.entries.updateText(saved.entry.id, 'Keys are in the car'), true);
  assert.strictEqual(w.Gregoir.store.data().entries[0].fact.value, 'in the car');
});

test('editing an entry recalculates its displayed amount and rolls back on save failure', function () {
  const w = boot(stored([
    {
      id: 'amount-edit',
      text: 'Car repair £50',
      room: 'notes',
      amount: 50,
      amounts: [50],
      created: ago(1)
    }
  ]));

  w.Gregoir.store.load();

  w.localStorage.failWrites = true;
  assert.strictEqual(
    w.Gregoir.entries.updateText('amount-edit', 'Car repair £70'),
    false
  );
  assert.strictEqual(w.Gregoir.store.data().entries[0].amount, 50);
  assert.strictEqual(w.Gregoir.store.data().entries[0].text, 'Car repair £50');

  w.localStorage.failWrites = false;
  assert.strictEqual(
    w.Gregoir.entries.updateText('amount-edit', 'Car repair £70'),
    true
  );

  const entry = w.Gregoir.store.data().entries[0];
  assert.strictEqual(entry.amount, 70);
  assert.deepStrictEqual(Array.from(entry.amounts), [70]);
});

test('ask: where uses the newest saved location, even for old entries without fields', function () {
  const r = askWith([
    { id: 'new', text: 'Keys are in the car', room: 'notes', created: ago(1) },
    { id: 'old', text: 'Keys are in the kitchen drawer', room: 'notes', created: ago(5) }
  ], 'Where did I leave my keys?');
  assert.ok(/in the car/.test(r.answer), r.answer);
  assert.strictEqual(r.sources[0].id, 'new');
});

test('ask: conversational location questions resolve the correct saved fact', function () {
  const entries = [
    {
      id: 'spare-key',
      text: 'Spare keys are in the blue tin',
      room: 'notes',
      created: ago(1)
    }
  ];

  const questions = [
    'Can you tell me where I put the spare key?',
    'Do you know where my spare key is?',
    'Do you remember where I left the spare keys?',
    'Can you remind me where I put the spare key?'
  ];

  questions.forEach(function (question) {
    const result = askWith(entries, question);

    assert.ok(
      /blue tin/i.test(result.answer),
      question + ' -> ' + result.answer
    );

    assert.strictEqual(
      result.sources[0].id,
      'spare-key',
      question + ' should use the correct saved entry'
    );
  });
});

test('ask: conversational and contracted appointment questions return the scheduled date', function () {
  const appointmentWhen = new Date(
    Date.now() + 5 * 86400000
  ).toISOString();

  const entries = [
    {
      id: 'dentist-appointment',
      text: 'Dentist appointment',
      room: 'appointments',
      when: appointmentWhen,
      hasTime: false,
      created: ago(1),
      done: false
    }
  ];

  const questions = [
    'Do you know when the dentist appointment is?',
    'Can you tell me when the dentist appointment is?',
    "When's my dentist appointment?",
    "What's the date of my dentist appointment?"
  ];

  questions.forEach(function (question) {
    const result = askWith(entries, question);

    assert.ok(
      /Dentist appointment/i.test(result.answer),
      question + ' -> ' + result.answer
    );

    assert.strictEqual(
      result.sources[0].id,
      'dentist-appointment',
      question + ' should use the correct saved appointment'
    );
  });
});

test('ask: flat number and plural are kept', function () {
  const r = askWith([
    { id: 'a', text: 'Flat 4 key is in the hall', room: 'notes', created: ago(2) },
    { id: 'b', text: 'Car key is in my coat', room: 'notes', created: ago(2) }
  ], 'Where is the flat 4 key?');
  assert.ok(/in the hall/.test(r.answer), r.answer);
});

test('ask: what is in a place lists only items whose newest location is there', function () {
  const entries = [
    { id: 'c', text: 'Charger is in the car', room: 'notes', created: ago(1) },
    { id: 'p', text: 'Passport and charger are in the top drawer', room: 'notes', created: ago(4) },
    { id: 'k', text: 'Keys are in the kitchen drawer', room: 'notes', created: ago(3) }
  ];
  ['What things are in the top drawer?', "What's in the top drawer?"].forEach(function (q) {
    const r = askWith(entries, q);
    assert.ok(/passport/.test(r.answer) && !/charger/.test(r.answer) && !/key/.test(r.answer), q + ' -> ' + r.answer);
  });
});

test('ask: generic list hides replaced entries and says so', function () {
  const r = askWith([
    { id: 'new', text: 'Keys are in the car', room: 'notes', created: ago(1) },
    { id: 'old', text: 'Keys are in the kitchen drawer', room: 'notes', created: ago(5) }
  ], 'What do I know about keys?');
  assert.strictEqual(r.sources.length, 1);
  assert.strictEqual(r.sources[0].id, 'new');
  assert.ok(/hid 1 older entry/.test(r.answer), r.answer);
});

test('ask: spending questions add up the amounts', function () {
  const r = askWith([
    { id: 'a', text: 'Car MOT £55', room: 'notes', created: ago(9) },
    { id: 'b', text: 'Car tyres £210', room: 'notes', created: ago(3) },
    { id: 'c', text: 'Boiler service £120', room: 'notes', created: ago(2) }
  ], 'How much did I spend on the car?');
  assert.ok(/£265/.test(r.answer), r.answer);
  assert.strictEqual(r.sources.length, 2);
});

test('ask: total spending without a subject adds only explicit spending entries', function () {
  const r = askWith([
    { id: 'g', text: 'I spent £12 on groceries', room: 'notes', created: ago(1) },
    { id: 'c', text: 'I spent £8 on household cleaning products', room: 'notes', created: ago(2) },
    { id: 'k', text: 'I paid £18.50 for the replacement kettle', room: 'notes', created: ago(3) }
  ], 'How much did I spend in total?');

  assert.ok(/£20/.test(r.answer), r.answer);
  assert.strictEqual(r.sources.length, 2);
  assert.ok(r.sources.some(function (e) { return e.id === 'g'; }));
  assert.ok(r.sources.some(function (e) { return e.id === 'c'; }));
  assert.ok(!r.sources.some(function (e) { return e.id === 'k'; }));
});

test('ask: total spending includes multiple amounts in one entry', function () {
  const r = askWith([
    {
      id: 'a',
      text: 'I spent £55 on the MOT and £210 on tyres',
      room: 'notes',
      created: ago(1)
    }
  ], 'How much did I spend in total?');

  assert.ok(/£265/.test(r.answer), r.answer);
  assert.strictEqual(r.sources.length, 1);
  assert.strictEqual(r.sources[0].id, 'a');
});

test('ask: spending totals exclude sales, quotes and refunds', function () {
  const r = askWith([
    { id: 'spend', text: 'I spent £25 on car repairs', room: 'notes', created: ago(1) },
    { id: 'sale', text: 'Sold old car for £2,400', room: 'notes', created: ago(2) },
    { id: 'quote', text: 'Car repair quote £300', room: 'notes', created: ago(3) },
    { id: 'refund', text: 'Received refund £50 for car repairs', room: 'notes', created: ago(4) }
  ], 'How much did I spend on the car?');

  assert.ok(/£25\b/.test(r.answer), r.answer);
  assert.ok(!/£2,425\b/.test(r.answer), r.answer);
  assert.ok(/excluded 3 matching entries/i.test(r.answer), r.answer);
  assert.ok(r.sources.some(function (e) { return e.id === 'spend'; }));
  assert.ok(r.sources.some(function (e) { return e.id === 'sale'; }));
  assert.ok(r.sources.some(function (e) { return e.id === 'quote'; }));
  assert.ok(r.sources.some(function (e) { return e.id === 'refund'; }));
});

test('ask evaluation: direct cost questions exclude quotes, estimates, refunds and money received', function () {
  const cases = [
    {
      id: 'quote',
      text: 'Boiler service quote £120'
    },
    {
      id: 'estimate',
      text: 'Boiler service estimate £135'
    },
    {
      id: 'refund',
      text: 'Received refund £40 for boiler service'
    },
    {
      id: 'received',
      text: 'Received £110 for boiler service'
    },
    {
      id: 'sale',
      text: 'Sold boiler service package for £150'
    },
    {
      id: 'quoted',
      text: 'Boiler service quoted at £125'
    }
  ];

  cases.forEach(function (item) {
    const result = askWith([{
      id: item.id,
      text: item.text,
      room: 'notes',
      created: ago(1)
    }], 'How much did the boiler service cost?');

    assert.ok(
      /excluded them|excluded 1 matching entry/i.test(result.answer),
      item.id + ' was treated as a confirmed cost: ' + result.answer
    );

    assert.deepStrictEqual(
      Array.from(result.sources).map(function (entry) {
        return entry.id;
      }),
      [item.id],
      item.id + ' did not retain its explanatory source'
    );
  });
});

test('Ask answers an explicitly requested repair quote without treating it as a confirmed cost', function () {
  const r = askWith([
    {
      id: 'repair-quote',
      text: 'Plumber estimated the bathroom repair at £280; this is a quote, not a confirmed final cost',
      room: 'notes',
      created: ago(2)
    }
  ], 'How much did I say the repair would cost?');

  assert.ok(/£280/.test(r.answer), r.answer);
  assert.ok(/quote|quoted|estimate/i.test(r.answer), r.answer);
  assert.deepStrictEqual(
    Array.from(r.sources).map(function (entry) {
      return entry.id;
    }),
    ['repair-quote']
  );
});

test('Ask retrieves money received back without counting it as spending', function () {
  const r = askWith([
    {
      id: 'delivery-refund',
      text: 'Received a £35 refund for the cancelled delivery',
      room: 'notes',
      created: ago(2)
    }
  ], 'How much money did I receive back for the cancelled delivery?');

  assert.ok(/£35/.test(r.answer), r.answer);
  assert.ok(/received|refund/i.test(r.answer), r.answer);
  assert.deepStrictEqual(
    Array.from(r.sources).map(function (entry) {
      return entry.id;
    }),
    ['delivery-refund']
  );
});

test('ask evaluation: latest, previous and original costs ignore quotes and estimates', function () {
  const entries = [
    {
      id: 'latest-estimate',
      text: 'Boiler service estimate £200',
      room: 'notes',
      created: ago(0)
    },
    {
      id: 'latest-actual',
      text: 'Boiler service £150',
      room: 'notes',
      created: ago(1)
    },
    {
      id: 'middle-quote',
      text: 'Boiler service quote £175',
      room: 'notes',
      created: ago(2)
    },
    {
      id: 'previous-actual',
      text: 'Boiler service £120',
      room: 'notes',
      created: ago(5)
    },
    {
      id: 'original-actual',
      text: 'Boiler service £90',
      room: 'notes',
      created: ago(10)
    }
  ];

  const cases = [
    {
      question: 'What was the latest boiler service cost?',
      expectedAmount: /£150/,
      expectedSource: 'latest-actual'
    },
    {
      question: 'What was the previous boiler service cost?',
      expectedAmount: /£120/,
      expectedSource: 'previous-actual'
    },
    {
      question: 'What was the original boiler service cost?',
      expectedAmount: /£90/,
      expectedSource: 'original-actual'
    }
  ];

  cases.forEach(function (item) {
    const result = askWith(entries, item.question);

    assert.ok(
      item.expectedAmount.test(result.answer),
      item.question + ' returned the wrong amount: ' + result.answer
    );

    assert.deepStrictEqual(
      Array.from(result.sources).map(function (entry) {
        return entry.id;
      }),
      [item.expectedSource],
      item.question + ' returned the wrong supporting source'
    );
  });
});

test('ask evaluation: excluded quotes do not create false ambiguity between actual costs', function () {
  const entries = [
    {
      id: 'actual-new',
      text: 'Car service £175',
      room: 'notes',
      created: ago(1)
    },
    {
      id: 'quote',
      text: 'Car service quote £250',
      room: 'notes',
      created: ago(2)
    },
    {
      id: 'actual-old',
      text: 'Car service £125',
      room: 'notes',
      created: ago(5)
    }
  ];

  const result = askWith(
    entries,
    'How much did the car service cost?'
  );

  assert.ok(
    /multiple matching entries with costs|Which job or purchase/i.test(result.answer),
    result.answer
  );

  const sourceIds = Array.from(result.sources).map(function (entry) {
    return entry.id;
  }).sort();

  assert.deepStrictEqual(
    sourceIds,
    ['actual-new', 'actual-old']
  );

  assert.ok(
    !sourceIds.includes('quote'),
    'The quote should not be presented as a confirmed cost'
  );
});

test('ask: past date questions stay in the past', function () {
  const y = new Date().getFullYear();
  const r = askWith([
    { id: 'a', text: 'Paid £120 for the boiler service on 3 March ' + y, room: 'notes', created: ago(1) }
  ], 'How much did I pay for the boiler service on 3 March?');
  assert.ok(/£120/.test(r.answer), r.answer);
});

test('ask: typos and aliases give closest matches, unknown things give no guess', function () {
  const entries = [
    { id: 'p', text: 'Passport is in the top drawer', room: 'notes', created: ago(2) },
    { id: 'b', text: 'Bin day is Thursday', room: 'notes', created: ago(2) }
  ];
  const typo = askWith(entries, 'Where is my pasport?');
  assert.ok(/in the top drawer/.test(typo.answer), typo.answer);
  assert.ok(/Bin day/.test(askWith(entries, 'What did I save about rubbish?').answer));
  const none = askWith(entries, 'Where is my umbrella?');
  assert.ok(/could not find/i.test(none.answer), none.answer);
  assert.strictEqual(none.sources.length, 0);
});

test('ask: location verbs and generic words do not block a match', function () {
  const r = askWith([{ id: 'k', text: 'Keys are in the kitchen drawer', room: 'notes', created: ago(2) }], 'Where did I put my keys?');
  assert.ok(/kitchen drawer/.test(r.answer), r.answer);
});


test('ask evaluation: punctuation and casing preserve equivalent grounded answers', function () {
  const entries = [{
    id: 'eval-normalisation-key',
    text: 'Spare keys are in the blue tin',
    room: 'notes',
    created: ago(1)
  }];

  const supports = function (entry) {
    return entry.id === 'eval-normalisation-key' &&
      /Spare keys are in the blue tin/i.test(entry.text);
  };

  const questions = [
    'Where are my spare keys?',
    'WHERE ARE MY SPARE KEYS?!',
    'Where are my spare keys, please?',
    'Where are my spare keys...'
  ];

  const results = questions.map(function (question) {
    return askWith(entries, question, supports);
  });

  results.forEach(function (result, index) {
    assert.ok(
      /blue tin/i.test(result.answer),
      'Equivalent punctuation variant failed: ' + questions[index] +
        ' returned: ' + result.answer
    );
  });

  const expectedSources = results[0].sources.map(function (entry) {
    return entry.id;
  }).join('|');

  results.forEach(function (result) {
    assert.strictEqual(
      result.sources.map(function (entry) {
        return entry.id;
      }).join('|'),
      expectedSources,
      'Equivalent questions should return the same supporting source IDs'
    );
  });
});

test('ask evaluation: realistic answers are grounded in their supporting memories', function () {
  const dentistWhen = new Date(Date.now() + 5 * 86400000).toISOString();

  const cases = [
    {
      id: 'location',
      entries: [{
        id: 'eval-location',
        text: 'Spare keys are in the blue tin',
        room: 'notes',
        created: ago(1)
      }],
      question: 'Where are my spare keys?',
      expected: {
        behaviour: 'answer',
        answer: /blue tin/i,
        sources: {
          mode: 'exact',
          ids: ['eval-location']
        }
      },
      supports: function (entry) {
        return /Spare keys are in the blue tin/i.test(entry.text);
      }
    },
    {
      id: 'recipient',
      entries: [{
        id: 'eval-recipient',
        text: 'The parcel is for Morgan',
        room: 'notes',
        created: ago(1)
      }],
      question: 'Who is the parcel for?',
      expected: {
        behaviour: 'answer',
        answer: /for Morgan/i,
        sources: {
          mode: 'exact',
          ids: ['eval-recipient']
        }
      },
      supports: function (entry) {
        return /parcel is for Morgan/i.test(entry.text);
      }
    },
    {
      id: 'scheduled-date',
      entries: [{
        id: 'eval-date',
        text: 'Dentist appointment',
        room: 'appointments',
        when: dentistWhen,
        hasTime: false,
        created: ago(1),
        done: false
      }],
      question: 'When is the dentist?',
      expected: {
        behaviour: 'answer',
        answer: /Dentist appointment/i,
        sources: {
          mode: 'exact',
          ids: ['eval-date']
        }
      },
      supports: function (entry) {
        return entry.room === 'appointments' &&
          /Dentist appointment/i.test(entry.text) &&
          entry.when === dentistWhen;
      }
    },
    {
      id: 'cost',
      entries: [{
        id: 'eval-cost',
        text: 'Boiler service £120',
        room: 'notes',
        created: ago(1)
      }],
      question: 'How much did the boiler service cost?',
      expected: {
        behaviour: 'answer',
        answer: /£120/,
        sources: {
          mode: 'exact',
          ids: ['eval-cost']
        }
      },
      supports: function (entry) {
        return /Boiler service £120/.test(entry.text);
      }
    }
  ];

  runAskEvaluationCases(cases);
});

test('ask evaluation: conflicting dates, recipients and costs require clarification', function () {
  const soon = new Date(Date.now() + 4 * 86400000).toISOString();
  const later = new Date(Date.now() + 12 * 86400000).toISOString();

  const cases = [
    {
      id: 'different-appointment-dates',
      entries: [
        {
          id: 'eval-dentist-one',
          text: 'Dentist check-up',
          room: 'appointments',
          when: soon,
          hasTime: false,
          created: ago(2),
          done: false
        },
        {
          id: 'eval-dentist-two',
          text: 'Dentist hygiene visit',
          room: 'appointments',
          when: later,
          hasTime: false,
          created: ago(1),
          done: false
        }
      ],
      question: 'When is the dentist?',
      expected: {
        behaviour: 'clarify',
        answer: /different scheduled dates|Which entry do you mean/i,
        sources: {
          mode: 'exact',
          ids: ['eval-dentist-one', 'eval-dentist-two']
        }
      },
      supports: function (entry) {
        return entry.room === 'appointments' &&
          /Dentist (check-up|hygiene visit)/i.test(entry.text) &&
          (entry.when === soon || entry.when === later);
      }      
    },
    {
      id: 'different-recipients',
      entries: [
        {
          id: 'eval-parcel-one',
          text: 'The parcel is for Morgan',
          room: 'notes',
          created: ago(1)
        },
        {
          id: 'eval-parcel-two',
          text: 'The parcel is for Jasmine',
          room: 'notes',
          created: ago(2)
        }
      ],
      question: 'Who is the parcel for?',
      expected: {
        behaviour: 'clarify',
        answer: /more than one possible recipient/i,
        sources: {
          mode: 'exact',
          ids: ['eval-parcel-one', 'eval-parcel-two']
        }
      },
      supports: function (entry) {
        return /The parcel is for (Morgan|Jasmine)/i.test(entry.text);
      }      
    },
    {
      id: 'different-prices',
      entries: [
        {
          id: 'eval-car-one',
          text: 'Car service £100',
          room: 'notes',
          created: ago(2)
        },
        {
          id: 'eval-car-two',
          text: 'Car service £150',
          room: 'notes',
          created: ago(1)
        }
      ],
      question: 'How much did the car service cost?',
      expected: {
        behaviour: 'clarify',
        answer: /Which job or purchase do you mean/i,
        sources: {
          mode: 'exact',
          ids: ['eval-car-one', 'eval-car-two']
        }
      },
      supports: function (entry) {
        return /Car service £(?:100|150)/i.test(entry.text);
      }      
    }
  ];

  runAskEvaluationCases(cases);
});

test('ask evaluation: unsupported answers are not invented', function () {
  runAskEvaluationCases([
    {
      id: 'unknown-location',
      entries: [{
        id: 'eval-passport',
        text: 'Passport is in the top drawer',
        room: 'notes',
        created: ago(1)
      }],
      question: 'Where is my umbrella?',
      expected: {
        behaviour: 'abstain',
        answer: /could not find/i,
        sources: {
          mode: 'none',
          ids: []
        },
        missed: true
      }
    },
    {
      id: 'unknown-cost',
      entries: [{
        id: 'eval-no-price',
        text: 'Boiler service booked for Friday',
        room: 'notes',
        created: ago(1)
      }],
      question: 'How much did the boiler service cost?',
      expected: {
        behaviour: 'abstain',
        answer: /will not guess an amount/i,
        sources: {
          mode: 'exact',
          ids: ['eval-no-price']
        }
      },
      supports: function (entry) {
        return /Boiler service booked for Friday/i.test(entry.text) &&
          !/£\s*\d/.test(entry.text);
      }
    },
    {
      id: 'unknown-person-phone',
      entries: [{
        id: 'eval-unrelated-reference',
        text: 'Boiler service reference: 07123 456789',
        room: 'notes',
        created: ago(1)
      }],
      question: "What's Priya's phone number?",
      expected: {
        behaviour: 'abstain',
        answer: /could not find/i,
        sources: {
          mode: 'none',
          ids: []
        },
        missed: true
      }
    }
  ]);
});

test('ask evaluation: incomplete prompts preserve safe answer, clarification and suggestion behaviour', function () {
  const soon = new Date(Date.now() + 4 * 86400000).toISOString();
  const later = new Date(Date.now() + 12 * 86400000).toISOString();

  runAskEvaluationCases([
    {
      id: 'short-topic-dentist',
      entries: [{
        id: 'eval-short-dentist',
        text: 'Dentist check-up',
        room: 'appointments',
        when: soon,
        hasTime: false,
        created: ago(1),
        done: false
      }],
      question: 'Dentist?',
      expected: {
        behaviour: 'answer',
        answer: /I found 1 saved entry/i,
        sources: {
          mode: 'exact',
          ids: ['eval-short-dentist']
        }
      },
      supports: function (entry) {
        return entry.id === 'eval-short-dentist' &&
          /Dentist check-up/i.test(entry.text);
      }
    },
    {
      id: 'short-location-keys',
      entries: [{
        id: 'eval-short-keys',
        text: 'Spare keys are in the blue tin',
        room: 'notes',
        created: ago(1)
      }],
      question: 'Where keys?',
      expected: {
        behaviour: 'answer',
        answer: /blue tin/i,
        sources: {
          mode: 'exact',
          ids: ['eval-short-keys']
        }
      },
      supports: function (entry) {
        return entry.id === 'eval-short-keys' &&
          /Spare keys are in the blue tin/i.test(entry.text);
      }
    },
    {
      id: 'short-date-ambiguous-dentist',
      entries: [
        {
          id: 'eval-short-dentist-one',
          text: 'Dentist check-up',
          room: 'appointments',
          when: soon,
          hasTime: false,
          created: ago(2),
          done: false
        },
        {
          id: 'eval-short-dentist-two',
          text: 'Dentist hygiene appointment',
          room: 'appointments',
          when: later,
          hasTime: false,
          created: ago(1),
          done: false
        }
      ],
      question: 'When dentist?',
      expected: {
        behaviour: 'clarify',
        answer: /different scheduled dates|Which entry do you mean/i,
        sources: {
          mode: 'exact',
          ids: [
            'eval-short-dentist-one',
            'eval-short-dentist-two'
          ]
        }
      },
      supports: function (entry) {
        return entry.room === 'appointments' &&
          /Dentist (check-up|hygiene appointment)/i.test(entry.text) &&
          (entry.when === soon || entry.when === later);
      }
    },
    {
      id: 'subject-only-passport',
      entries: [{
        id: 'eval-short-passport',
        text: 'Passport is in the top drawer',
        room: 'notes',
        created: ago(1)
      }],
      question: 'My passport',
      expected: {
        behaviour: 'answer',
        answer: /I found 1 saved entry/i,
        sources: {
          mode: 'exact',
          ids: ['eval-short-passport']
        }
      },
      supports: function (entry) {
        return entry.id === 'eval-short-passport' &&
          /Passport is in the top drawer/i.test(entry.text);
      }
    },
    {
      id: 'question-without-subject',
      entries: [],
      question: 'When?',
      expected: {
        behaviour: 'suggest',
        answer: /ask me about something specific/i,
        sources: {
          mode: 'none',
          ids: []
        }
      },
      supports: function () {
        return false;
      }
    }
  ]);
});

test('ask evaluation: typo suggestions are clearly labelled and source-backed', function () {
  runAskEvaluationCase({
    id: 'passport-typo-suggestion',
    entries: [
      {
        id: 'eval-typo-passport',
        text: 'Passport is in the top drawer',
        room: 'notes',
        created: ago(1)
      },
      {
        id: 'eval-typo-bin',
        text: 'Bin day is Thursday',
        room: 'notes',
        created: ago(2)
      }
    ],
    question: 'Where is my pasport?',
    expected: {
      behaviour: 'suggest',
      answer: /could not find an exact match|closest saved entries/i,
      sources: {
        mode: 'includes',
        ids: ['eval-typo-passport']
      }
    },
    supports: function (entry) {
      return /Passport is in the top drawer/i.test(entry.text);
    }    
  });
});

test('ask evaluation: two dentist appointments at different times require clarification', function () {
  const firstWhen = new Date(Date.now() + 7 * 86400000);
  firstWhen.setHours(10, 0, 0, 0);

  const secondWhen = new Date(firstWhen.getTime());
  secondWhen.setHours(15, 0, 0, 0);

  const entries = [
    {
      id: 'eval-dentist-morning',
      text: 'Dentist check-up',
      room: 'appointments',
      when: firstWhen.toISOString(),
      hasTime: true,
      created: ago(2),
      done: false
    },
    {
      id: 'eval-dentist-afternoon',
      text: 'Dentist hygiene visit',
      room: 'appointments',
      when: secondWhen.toISOString(),
      hasTime: true,
      created: ago(1),
      done: false
    }
  ];

  const result = askWith(entries, 'When is the dentist?');

  assert.ok(
    /different scheduled dates|Which entry do you mean/i.test(result.answer),
    result.answer
  );

  const sourceIds = Array.from(result.sources).map(function (entry) {
    return entry.id;
  }).sort();

  assert.deepStrictEqual(
    sourceIds,
    ['eval-dentist-afternoon', 'eval-dentist-morning']
  );
});

test('ask evaluation: specific appointment questions select the correct overlapping subject', function () {
  const checkupWhen = new Date(Date.now() + 5 * 86400000);
  checkupWhen.setHours(10, 0, 0, 0);

  const hygieneWhen = new Date(Date.now() + 8 * 86400000);
  hygieneWhen.setHours(11, 0, 0, 0);

  const followupWhen = new Date(Date.now() + 12 * 86400000);
  followupWhen.setHours(14, 0, 0, 0);

  const entries = [
    {
      id: 'eval-overlap-checkup',
      text: 'Dentist check-up',
      room: 'appointments',
      when: checkupWhen.toISOString(),
      hasTime: true,
      created: ago(3),
      done: false
    },
    {
      id: 'eval-overlap-hygiene',
      text: 'Dentist hygiene appointment',
      room: 'appointments',
      when: hygieneWhen.toISOString(),
      hasTime: true,
      created: ago(2),
      done: false
    },
    {
      id: 'eval-overlap-followup',
      text: 'Dentist follow-up appointment',
      room: 'appointments',
      when: followupWhen.toISOString(),
      hasTime: true,
      created: ago(1),
      done: false
    }
  ];

  const cases = [
    {
      question: 'When is my dentist check-up?',
      expectedText: /Dentist check-up/i,
      expectedId: 'eval-overlap-checkup'
    },
    {
      question: 'When is my dentist hygiene appointment?',
      expectedText: /Dentist hygiene appointment/i,
      expectedId: 'eval-overlap-hygiene'
    },
    {
      question: 'When is my dentist follow-up?',
      expectedText: /Dentist follow-up appointment/i,
      expectedId: 'eval-overlap-followup'
    }
  ];

  cases.forEach(function (item) {
    const result = askWith(entries, item.question);

    assert.ok(
      item.expectedText.test(result.answer),
      item.question + ' returned the wrong answer: ' + result.answer
    );

    assert.strictEqual(
      result.sources.length,
      1,
      item.question + ' should return exactly one supporting memory'
    );

    assert.strictEqual(
      result.sources[0].id,
      item.expectedId,
      item.question + ' returned the wrong supporting memory'
    );
  });
});

test('ask evaluation: a broad dentist question clarifies across three overlapping appointments', function () {
  const firstWhen = new Date(Date.now() + 5 * 86400000);
  const secondWhen = new Date(Date.now() + 8 * 86400000);
  const thirdWhen = new Date(Date.now() + 12 * 86400000);

  const entries = [
    {
      id: 'eval-broad-checkup',
      text: 'Dentist check-up',
      room: 'appointments',
      when: firstWhen.toISOString(),
      hasTime: false,
      created: ago(3),
      done: false
    },
    {
      id: 'eval-broad-hygiene',
      text: 'Dentist hygiene appointment',
      room: 'appointments',
      when: secondWhen.toISOString(),
      hasTime: false,
      created: ago(2),
      done: false
    },
    {
      id: 'eval-broad-followup',
      text: 'Dentist follow-up appointment',
      room: 'appointments',
      when: thirdWhen.toISOString(),
      hasTime: false,
      created: ago(1),
      done: false
    }
  ];

  const result = askWith(entries, 'When is the dentist?');

  assert.ok(
    /different scheduled dates|Which entry do you mean/i.test(result.answer),
    result.answer
  );

  const sourceIds = Array.from(result.sources).map(function (entry) {
    return entry.id;
  }).sort();

  assert.deepStrictEqual(
    sourceIds,
    [
      'eval-broad-checkup',
      'eval-broad-followup',
      'eval-broad-hygiene'
    ]
  );
});

test('ask evaluation: separate appointments at the same time are not silently collapsed', function () {
  const when = new Date(Date.now() + 8 * 86400000);
  when.setHours(11, 0, 0, 0);

  const iso = when.toISOString();

  const entries = [
    {
      id: 'eval-dentist-checkup',
      text: 'Dentist check-up',
      room: 'appointments',
      when: iso,
      hasTime: true,
      created: ago(2),
      done: false
    },
    {
      id: 'eval-dentist-hygiene',
      text: 'Dentist hygiene appointment',
      room: 'appointments',
      when: iso,
      hasTime: true,
      created: ago(1),
      done: false
    }
  ];

  const result = askWith(entries, 'When is the dentist?');

  assert.ok(
    /Which appointment do you mean|Which entry do you mean|more than one matching appointment/i.test(result.answer),
    result.answer
  );

  const sourceIds = Array.from(result.sources).map(function (entry) {
    return entry.id;
  }).sort();

  assert.deepStrictEqual(
    sourceIds,
    ['eval-dentist-checkup', 'eval-dentist-hygiene']
  );
});

test('ask evaluation: duplicate entries for the same appointment do not create false ambiguity', function () {
  const when = new Date(Date.now() + 8 * 86400000);
  when.setHours(11, 0, 0, 0);

  const iso = when.toISOString();

  const entries = [
    {
      id: 'eval-dentist-duplicate-one',
      text: 'Dentist check-up',
      room: 'appointments',
      when: iso,
      hasTime: true,
      created: ago(2),
      done: false
    },
    {
      id: 'eval-dentist-duplicate-two',
      text: 'Dentist check-up',
      room: 'appointments',
      when: iso,
      hasTime: true,
      created: ago(1),
      done: false
    }
  ];

  const result = askWith(entries, 'When is the dentist?');

  assert.ok(
    /Dentist check-up/i.test(result.answer),
    result.answer
  );

  assert.ok(
    !/Which appointment do you mean/i.test(result.answer),
    result.answer
  );

  const sourceIds = Array.from(result.sources).map(function (entry) {
    return entry.id;
  }).sort();

  assert.deepStrictEqual(
    sourceIds,
    [
      'eval-dentist-duplicate-one',
      'eval-dentist-duplicate-two'
    ]
  );
});

test('ask evaluation: completed appointments do not override an upcoming appointment', function () {
  const past = new Date(Date.now() - 5 * 86400000).toISOString();
  const future = new Date(Date.now() + 9 * 86400000).toISOString();

  const entries = [
    {
      id: 'eval-dentist-completed',
      text: 'Dentist check-up',
      room: 'appointments',
      when: past,
      hasTime: false,
      created: ago(3),
      done: true
    },
    {
      id: 'eval-dentist-upcoming',
      text: 'Dentist follow-up',
      room: 'appointments',
      when: future,
      hasTime: false,
      created: ago(1),
      done: false
    }
  ];

  const result = askWith(entries, 'When is the dentist?');

  assert.ok(
    /Dentist follow-up/i.test(result.answer),
    result.answer
  );

  assert.deepStrictEqual(
    Array.from(result.sources).map(function (entry) {
      return entry.id;
    }),
    ['eval-dentist-upcoming']
  );
});

test('ask evaluation: a specific next recurring service selects the earliest upcoming occurrence', function () {
  const nextWhen = new Date(Date.now() + 7 * 86400000);
  const laterWhen = new Date(Date.now() + 35 * 86400000);

  const entries = [
    {
      id: 'eval-boiler-next-occurrence',
      text: 'Boiler service',
      room: 'appointments',
      when: nextWhen.toISOString(),
      hasTime: false,
      created: ago(2),
      done: false
    },
    {
      id: 'eval-boiler-later-occurrence',
      text: 'Boiler service',
      room: 'appointments',
      when: laterWhen.toISOString(),
      hasTime: false,
      created: ago(1),
      done: false
    }
  ];

  const result = askWith(
    entries,
    'When is my next boiler service?'
  );

  assert.deepStrictEqual(
    Array.from(result.sources).map(function (entry) {
      return entry.id;
    }),
    ['eval-boiler-next-occurrence']
  );

  assert.ok(
    /Boiler service/i.test(result.answer),
    result.answer
  );
});

test('ask evaluation: past-tense questions clarify between separate past occurrences of the same appointment', function () {
  const recentPast = new Date(Date.now() - 5 * 86400000);
  const olderPast = new Date(Date.now() - 35 * 86400000);

  const entries = [
    {
      id: 'eval-dentist-recent-past',
      text: 'Dentist appointment',
      room: 'appointments',
      when: recentPast.toISOString(),
      hasTime: false,
      created: ago(1),
      done: true
    },
    {
      id: 'eval-dentist-older-past',
      text: 'Dentist appointment',
      room: 'appointments',
      when: olderPast.toISOString(),
      hasTime: false,
      created: ago(30),
      done: true
    }
  ];

  const result = askWith(
    entries,
    'When was my dentist appointment?'
  );

  assert.ok(
    /multiple past dates|Which occurrence do you mean/i.test(result.answer),
    result.answer
  );

  const sourceIds = Array.from(result.sources).map(function (entry) {
    return entry.id;
  }).sort();

  assert.deepStrictEqual(
    sourceIds,
    [
      'eval-dentist-older-past',
      'eval-dentist-recent-past'
    ]
  );
});


test('ask evaluation: a rescheduled appointment uses its upcoming date', function () {
  const oldWhen = new Date(Date.now() - 5 * 86400000);
  oldWhen.setHours(10, 0, 0, 0);

  const newWhen = new Date(Date.now() + 7 * 86400000);
  newWhen.setHours(11, 0, 0, 0);

  const entries = [
    {
      id: 'eval-rescheduled-new',
      text: 'Dentist check-up',
      room: 'appointments',
      when: newWhen.toISOString(),
      hasTime: true,
      created: ago(1),
      done: false
    },
    {
      id: 'eval-rescheduled-old',
      text: 'Dentist check-up',
      room: 'appointments',
      when: oldWhen.toISOString(),
      hasTime: true,
      created: ago(5),
      done: false
    }
  ];

  const result = askWith(entries, 'When is my dentist check-up?');

  assert.ok(
    /Dentist check-up/i.test(result.answer),
    result.answer
  );

  assert.ok(
    !/already passed/i.test(result.answer),
    result.answer
  );

  assert.strictEqual(result.sources.length, 1);
  assert.strictEqual(result.sources[0].id, 'eval-rescheduled-new');
});

test('ask evaluation: past-tense appointment questions return completed appointment dates', function () {
  const past = new Date(Date.now() - 5 * 86400000);

  const result = askWith([{
    id: 'eval-completed-dentist',
    text: 'Dentist check-up',
    room: 'appointments',
    when: past.toISOString(),
    hasTime: false,
    created: ago(5),
    done: true
  }], 'When was my dentist appointment?');

  assert.ok(
    /original scheduled date was/i.test(result.answer),
    result.answer
  );

  assert.ok(
    !/could not find|none has a date/i.test(result.answer),
    result.answer
  );

  assert.deepStrictEqual(
    Array.from(result.sources).map(function (entry) {
      return entry.id;
    }),
    ['eval-completed-dentist']
  );
});

test('ask evaluation: past-tense appointment questions do not return future dates', function () {
  const future = new Date(Date.now() + 7 * 86400000);

  const result = askWith([{
    id: 'eval-future-dentist',
    text: 'Dentist check-up',
    room: 'appointments',
    when: future.toISOString(),
    hasTime: false,
    created: ago(1),
    done: false
  }], 'When was my dentist appointment?');

  assert.ok(
    /could not find a past scheduled date/i.test(result.answer),
    result.answer
  );

  assert.strictEqual(result.sources.length, 0);
});

test('ask evaluation: past-tense appointment questions select the old date after rescheduling', function () {
  const oldWhen = new Date(Date.now() - 5 * 86400000);
  const newWhen = new Date(Date.now() + 7 * 86400000);

  const entries = [
    {
      id: 'eval-past-question-new',
      text: 'Dentist check-up',
      room: 'appointments',
      when: newWhen.toISOString(),
      hasTime: false,
      created: ago(1),
      done: false
    },
    {
      id: 'eval-past-question-old',
      text: 'Dentist check-up',
      room: 'appointments',
      when: oldWhen.toISOString(),
      hasTime: false,
      created: ago(5),
      done: false
    }
  ];

  const result = askWith(
    entries,
    'When was my dentist appointment?'
  );

  assert.ok(
    /original scheduled date was/i.test(result.answer),
    result.answer
  );

  assert.deepStrictEqual(
    Array.from(result.sources).map(function (entry) {
      return entry.id;
    }),
    ['eval-past-question-old']
  );
});

test('Ask historical ordering interprets date-only creation dates locally', function () {
  const w = boot(stored([
    {
      id: 'historical-date-only',
      text: 'Dentist appointment',
      room: 'appointments',
      when: '2020-11-03',
      hasTime: false,
      created: '2026-11-03',
      done: true
    },
    {
      id: 'historical-timestamp',
      text: 'Dentist appointment',
      room: 'appointments',
      when: '2020-11-03',
      hasTime: false,
      created: '2026-11-03T04:00:00.000Z',
      done: true
    }
  ]));

  w.Gregoir.store.load();

  const originalDateForEntry = w.Gregoir.rules.dateForEntry;

  w.Gregoir.rules.dateForEntry = function (value, hasTime) {
    if (value === '2026-11-03' && hasTime === false) {
      return new Date('2026-11-03T08:00:00.000Z');
    }

    return originalDateForEntry(value, hasTime);
  };

  const result = w.Gregoir.ask.answer(
    'When was my dentist appointment?'
  );

  w.Gregoir.rules.dateForEntry = originalDateForEntry;

  assert.strictEqual(result.sources.length, 1);
  assert.strictEqual(result.sources[0].id, 'historical-date-only');
});

test('ask evaluation: latest cost questions use the newest corrected amount', function () {
  const entries = [
    {
      id: 'eval-cost-corrected',
      text: 'Car service £175',
      room: 'notes',
      created: ago(1)
    },
    {
      id: 'eval-cost-original',
      text: 'Car service £125',
      room: 'notes',
      created: ago(5)
    }
  ];

  const result = askWith(
    entries,
    'What was the latest car service cost?'
  );

  assert.ok(
    /£175/.test(result.answer),
    result.answer
  );

  assert.ok(
    !/£125/.test(result.answer),
    result.answer
  );

  assert.deepStrictEqual(
    Array.from(result.sources).map(function (entry) {
      return entry.id;
    }),
    ['eval-cost-corrected']
  );
});

test('ask evaluation: unqualified questions do not silently choose between changed costs', function () {
  const entries = [
    {
      id: 'eval-cost-new',
      text: 'Car service £175',
      room: 'notes',
      created: ago(1)
    },
    {
      id: 'eval-cost-old',
      text: 'Car service £125',
      room: 'notes',
      created: ago(5)
    }
  ];

  const result = askWith(
    entries,
    'How much did the car service cost?'
  );

  assert.ok(
    /multiple matching entries with costs|Which job or purchase/i.test(result.answer),
    result.answer
  );

  const sourceIds = Array.from(result.sources).map(function (entry) {
    return entry.id;
  }).sort();

  assert.deepStrictEqual(
    sourceIds,
    ['eval-cost-new', 'eval-cost-old']
  );
});


test('ask: negative location questions do not produce positive location claims', function () {
  const entries = [{
    id: 'negative-location-keys',
    text: 'Spare keys are in the blue tin',
    room: 'notes',
    created: ago(1)
  }];

  const questions = [
    "Where didn't I put my spare keys?",
    "Where don't I keep my spare keys?",
    'Where did I not leave my spare keys?',
    'Where have I never kept my spare keys?',
    "Where haven't I stored my spare keys?",
    "Where wouldn't I put my spare keys?",
    "Where can't I keep my spare keys?",
    'Where cannot I keep my spare keys?',
    "Where won't I put my spare keys?",
    "Where mustn't I keep my spare keys?",

    "Which drawer didn't I put my spare keys in?",
    "Which drawer don't I keep my spare keys in?",
    'Which room did I not leave my spare keys in?',
    'Which place have I never kept my spare keys?',
    "Which folder haven't I stored my spare keys in?",
    "Which drawer wouldn't I put my spare keys in?",
    "Which room can't I keep my spare keys in?",
    'Which place cannot I keep my spare keys in?',
    "Which folder won't I put my spare keys in?",
    "Which drawer mustn't I keep my spare keys in?"
  ];

  questions.forEach(function (question) {
    const result = askWith(entries, question);

    assert.ok(
      /cannot safely infer a negative location/i.test(result.answer),
      'Negative wording must receive the safe response: ' +
        question + ' returned: ' + result.answer
    );

    assert.strictEqual(
      result.sources.length,
      0,
      'A negative location question must not cite a positive location memory: ' +
        question
    );
  });
});

test('ask: location negation is scoped to the first location-question clause', function () {
  const w = boot(stored([]));
  const intent = w.Gregoir.askParts.questionIntent;

  const negativeQuestions = [
    "Where didn't I put my spare keys?",
    "Where don't I keep my spare keys?",
    'Where did I not leave my spare keys?',
    'Where have I never kept my spare keys?',
    "Where haven't I stored my spare keys?",
    "Where wouldn't I put my spare keys?",
    "Where can't I keep my spare keys?",
    'Where cannot I keep my spare keys?',
    "Where won't I put my spare keys?",
    "Where mustn't I keep my spare keys?",

    "Which drawer didn't I put my spare keys in?",
    "Which drawer don't I keep my spare keys in?",
    'Which room did I not leave my spare keys in?',
    'Which place have I never kept my spare keys?',
    "Which folder haven't I stored my spare keys in?",
    "Which drawer wouldn't I put my spare keys in?",
    "Which room can't I keep my spare keys in?",
    'Which place cannot I keep my spare keys in?',
    "Which folder won't I put my spare keys in?",
    "Which drawer mustn't I keep my spare keys in?"
  ];

  const positiveQuestions = [
    'Where are my spare keys?',
    'Which room has my books?',
    'Which drawer contains my keys?',
    'Which folder has my document?'
  ];

  const unrelatedNegationQuestions = [
    "Where are my spare keys? I don't know.",
    "Where did I put my spare keys? I can't remember.",
    "I don't know. Where are my spare keys?",
    "Where are my spare keys? I never remember.",
    "Where are my spare keys if I can't remember where I put them?",
    "Where are my keys when I don't remember where I left them?",
    "Where are my spare keys and why can't I remember putting them away?"
  ];

  negativeQuestions.forEach(function (question) {
    assert.strictEqual(
      intent.isNegatedLocationQuestion(question),
      true,
      'Expected negative location classification: ' + question
    );
  });

  positiveQuestions.forEach(function (question) {
    assert.strictEqual(
      intent.isNegatedLocationQuestion(question),
      false,
      'A positive location question must not be classified as negative: ' +
        question
    );
  });

  unrelatedNegationQuestions.forEach(function (question) {
    assert.strictEqual(
      intent.isNegatedLocationQuestion(question),
      false,
      'Unrelated negation must not change location-question classification: ' +
        question
    );
  });
});

test('ask evaluation: newest location is determined by saved timestamp, not storage order', function () {
  const entries = [
    {
      id: 'eval-location-oldest-first',
      text: 'Spare keys are in the kitchen drawer',
      room: 'notes',
      created: ago(8)
    },
    {
      id: 'eval-location-newest-second',
      text: 'Spare keys are in the blue tin',
      room: 'notes',
      created: ago(1)
    }
  ];

  const result = askWith(
    entries,
    'Where are my spare keys?'
  );

  assert.ok(
    /blue tin/i.test(result.answer),
    result.answer
  );

  assert.ok(
    !/kitchen drawer/i.test(result.answer),
    result.answer
  );

  assert.deepStrictEqual(
    Array.from(result.sources).map(function (entry) {
      return entry.id;
    }),
    ['eval-location-newest-second']
  );
});

test('ask evaluation: a newer location replaces the old location for the same item', function () {
  const entries = [
    {
      id: 'eval-keys-new-location',
      text: 'Spare keys are in the blue tin',
      room: 'notes',
      created: ago(1)
    },
    {
      id: 'eval-keys-old-location',
      text: 'Spare keys are in the kitchen drawer',
      room: 'notes',
      created: ago(5)
    }
  ];

  const result = askWith(entries, 'Where are my spare keys?');

  assert.ok(
    /blue tin/i.test(result.answer),
    result.answer
  );

  assert.ok(
    !/kitchen drawer/i.test(result.answer),
    result.answer
  );

  assert.deepStrictEqual(
    Array.from(result.sources).map(function (entry) {
      return entry.id;
    }),
    ['eval-keys-new-location']
  );
});

test('ask evaluation: explicit previous-location questions retrieve the older location', function () {
  const entries = [
    {
      id: 'eval-history-keys-new',
      text: 'Spare keys are in the blue tin',
      room: 'notes',
      created: ago(1)
    },
    {
      id: 'eval-history-keys-old',
      text: 'Spare keys are in the kitchen drawer',
      room: 'notes',
      created: ago(8)
    }
  ];

  const result = askWith(
    entries,
    'Where were my spare keys before?'
  );

  assert.ok(
    /kitchen drawer/i.test(result.answer),
    result.answer
  );

  assert.deepStrictEqual(
    Array.from(result.sources).map(function (entry) {
      return entry.id;
    }),
    ['eval-history-keys-old']
  );
});

test('ask evaluation: original-cost questions retrieve the earlier amount', function () {
  const entries = [
    {
      id: 'eval-history-cost-new',
      text: 'Car service £175',
      room: 'notes',
      created: ago(1)
    },
    {
      id: 'eval-history-cost-old',
      text: 'Car service £125',
      room: 'notes',
      created: ago(8)
    }
  ];

  const result = askWith(
    entries,
    'What was the original car service cost?'
  );

  assert.ok(
    /£125/.test(result.answer),
    result.answer
  );

  assert.ok(
    !/£175/.test(result.answer),
    result.answer
  );

  assert.deepStrictEqual(
    Array.from(result.sources).map(function (entry) {
      return entry.id;
    }),
    ['eval-history-cost-old']
  );
});

test('ask evaluation: original appointment questions retrieve the earlier scheduled date', function () {
  const originalWhen = new Date(Date.now() + 3 * 86400000);
  originalWhen.setHours(10, 0, 0, 0);

  const revisedWhen = new Date(Date.now() + 12 * 86400000);
  revisedWhen.setHours(11, 0, 0, 0);

  const entries = [
    {
      id: 'eval-history-dentist-new',
      text: 'Dentist check-up',
      room: 'appointments',
      when: revisedWhen.toISOString(),
      hasTime: true,
      created: ago(1),
      done: false
    },
    {
      id: 'eval-history-dentist-old',
      text: 'Dentist check-up',
      room: 'appointments',
      when: originalWhen.toISOString(),
      hasTime: true,
      created: ago(8),
      done: false
    }
  ];

  const result = askWith(
    entries,
    'When was my dentist check-up originally scheduled?'
  );

  assert.strictEqual(result.sources.length, 1);
  assert.ok(
    /original scheduled date/i.test(result.answer),
    result.answer
  );
  assert.strictEqual(
    result.sources[0].id,
    'eval-history-dentist-old'
  );
});

test('ask evaluation: original appointment follows saved revision chronology when rescheduled earlier', function () {
  const originalWhen = new Date(Date.now() + 20 * 86400000);
  originalWhen.setHours(10, 0, 0, 0);

  const revisedWhen = new Date(Date.now() + 5 * 86400000);
  revisedWhen.setHours(11, 0, 0, 0);

  const entries = [
    {
      id: 'eval-history-reversed-new',
      text: 'Dentist check-up',
      room: 'appointments',
      when: revisedWhen.toISOString(),
      hasTime: true,
      created: ago(1),
      done: false
    },
    {
      id: 'eval-history-reversed-old',
      text: 'Dentist check-up',
      room: 'appointments',
      when: originalWhen.toISOString(),
      hasTime: true,
      created: ago(8),
      done: false
    }
  ];

  const result = askWith(
    entries,
    'When was my dentist check-up originally scheduled?'
  );

  assert.strictEqual(result.sources.length, 1);
  assert.strictEqual(
    result.sources[0].id,
    'eval-history-reversed-old'
  );
});

test('ask evaluation: previous cost retrieves the immediately preceding amount', function () {
  const entries = [
    {
      id: 'eval-history-cost-latest',
      text: 'Car service £175',
      room: 'notes',
      created: ago(1)
    },
    {
      id: 'eval-history-cost-previous',
      text: 'Car service £150',
      room: 'notes',
      created: ago(5)
    },
    {
      id: 'eval-history-cost-original',
      text: 'Car service £125',
      room: 'notes',
      created: ago(10)
    }
  ];

  const result = askWith(
    entries,
    'What was the previous car service cost?'
  );

  assert.ok(/£150/.test(result.answer), result.answer);
  assert.ok(!/£175/.test(result.answer), result.answer);
  assert.ok(!/£125/.test(result.answer), result.answer);

  assert.deepStrictEqual(
    Array.from(result.sources).map(function (entry) {
      return entry.id;
    }),
    ['eval-history-cost-previous']
  );
});

test('ask evaluation: previous appointment retrieves the immediately preceding schedule', function () {
  const latestWhen = new Date(Date.now() + 5 * 86400000);
  latestWhen.setHours(11, 0, 0, 0);

  const previousWhen = new Date(Date.now() + 12 * 86400000);
  previousWhen.setHours(10, 0, 0, 0);

  const originalWhen = new Date(Date.now() + 20 * 86400000);
  originalWhen.setHours(9, 0, 0, 0);

  const entries = [
    {
      id: 'eval-history-appointment-latest',
      text: 'Dentist check-up',
      room: 'appointments',
      when: latestWhen.toISOString(),
      hasTime: true,
      created: ago(1),
      done: false
    },
    {
      id: 'eval-history-appointment-previous',
      text: 'Dentist check-up',
      room: 'appointments',
      when: previousWhen.toISOString(),
      hasTime: true,
      created: ago(5),
      done: false
    },
    {
      id: 'eval-history-appointment-original',
      text: 'Dentist check-up',
      room: 'appointments',
      when: originalWhen.toISOString(),
      hasTime: true,
      created: ago(10),
      done: false
    }
  ];

  const result = askWith(
    entries,
    'When was my dentist check-up previously scheduled?'
  );

  assert.strictEqual(result.sources.length, 1);
  assert.strictEqual(
    result.sources[0].id,
    'eval-history-appointment-previous'
  );
});

test('ask evaluation: previous location selects the second-newest saved version', function () {
  const entries = [
    {
      id: 'eval-history-keys-current',
      text: 'Spare keys are in the blue tin',
      room: 'notes',
      created: ago(1)
    },
    {
      id: 'eval-history-keys-previous',
      text: 'Spare keys are in the kitchen drawer',
      room: 'notes',
      created: ago(5)
    },
    {
      id: 'eval-history-keys-original',
      text: 'Spare keys are in the hallway cupboard',
      room: 'notes',
      created: ago(10)
    }
  ];

  const result = askWith(
    entries,
    'Where were my spare keys before?'
  );

  assert.ok(/kitchen drawer/i.test(result.answer), result.answer);
  assert.ok(!/blue tin/i.test(result.answer), result.answer);
  assert.ok(!/hallway cupboard/i.test(result.answer), result.answer);

  assert.deepStrictEqual(
    Array.from(result.sources).map(function (entry) {
      return entry.id;
    }),
    ['eval-history-keys-previous']
  );
});

test('ask evaluation: original cost selects the oldest saved version', function () {
  const entries = [
    {
      id: 'eval-history-cost-current',
      text: 'Car service £175',
      room: 'notes',
      created: ago(1)
    },
    {
      id: 'eval-history-cost-middle',
      text: 'Car service £150',
      room: 'notes',
      created: ago(5)
    },
    {
      id: 'eval-history-cost-original',
      text: 'Car service £125',
      room: 'notes',
      created: ago(10)
    }
  ];

  const result = askWith(
    entries,
    'What was the original car service cost?'
  );

  assert.ok(/£125/.test(result.answer), result.answer);
  assert.ok(!/£175/.test(result.answer), result.answer);
  assert.ok(!/£150/.test(result.answer), result.answer);

  assert.deepStrictEqual(
    Array.from(result.sources).map(function (entry) {
      return entry.id;
    }),
    ['eval-history-cost-original']
  );
});

test('test harness restores the real clock after Ask evaluation cases', function () {
  const before = Date.now();
  const w = boot({});
  const appNow = vm.runInContext('Date.now()', w);
  const appDateNow = vm.runInContext('new Date().getTime()', w);

  assert.ok(Math.abs(appNow - before) < 1000);
  assert.ok(Math.abs(appDateNow - before) < 1000);
});

function reboot(w) {
  const copy = Object.assign({}, w.localStorage._);
  const next = boot(copy);
  next.Gregoir.store.load();
  return next;
}

test('learning: taught words persist, work after reload, and leave room learning alone', function () {
  const learned = { grocery: { wishlist: 99 } };
  const w = boot(stored([{ id: 's', text: 'Sofa is in the lounge', room: 'notes', created: ago(2) }], learned));
  w.Gregoir.store.load();
  const before = JSON.stringify(w.Gregoir.store.data().learned);
  assert.ok(/could not find/i.test(w.Gregoir.ask.answer('Where is the couch?').answer));
  assert.strictEqual(w.Gregoir.ask.teachAlias('couch', 'sofa'), true);
  assert.ok(/in the lounge/.test(w.Gregoir.ask.answer('Where is the couch?').answer));
  assert.strictEqual(JSON.stringify(w.Gregoir.store.data().learned), before);
  const again = reboot(w);
  assert.ok(/in the lounge/.test(again.Gregoir.ask.answer('Where is the couch?').answer));
  assert.strictEqual(again.Gregoir.ask.forgetAlias('couch', 'sofa'), true);
  const gone = again.Gregoir.ask.answer('Where is the couch?');
  assert.ok(/could not find/i.test(gone.answer));
  assert.strictEqual(gone.missed, true);
});

test('learning: failed saves are not remembered', function () {
  const w = boot(stored());
  w.Gregoir.store.load();
  w.localStorage.failWrites = true;
  assert.strictEqual(w.Gregoir.ask.teachAlias('couch', 'sofa'), false);
  assert.strictEqual(w.Gregoir.ask.logUnanswered('Where is my umbrella?'), false);
  assert.strictEqual(w.Gregoir.ask.confirmSource('Where is my umbrella?', 'x'), false);
  const l = w.Gregoir.ask.learned();
  assert.strictEqual(l.aliases.length + l.unanswered.length + l.taps, 0);
  assert.strictEqual(w.Gregoir.ask.teachAlias('two words', 'sofa'), false);
});

test('learning: a tapped source settles a "which do you mean" cost question', function () {
  const w = boot(stored([
    { id: 'a', text: 'Car service £100', room: 'notes', created: ago(8) },
    { id: 'b', text: 'Car service £150', room: 'notes', created: ago(2) }
  ]));
  w.Gregoir.store.load();
  const q = 'How much did the car service cost?';
  assert.ok(/Which job or purchase/.test(w.Gregoir.ask.answer(q).answer));
  assert.strictEqual(w.Gregoir.ask.confirmSource(q, 'b'), true);
  assert.ok(/^It cost £150/.test(w.Gregoir.ask.answer(q).answer), w.Gregoir.ask.answer(q).answer);
  assert.strictEqual(w.Gregoir.ask.clearConfirmed(), true);
  assert.ok(/Which job or purchase/.test(w.Gregoir.ask.answer(q).answer));
});

test('ask does not assume a single priced entry is unambiguous', function () {
  const r = askWith([
    { id: 'a', text: 'Car service £150', room: 'notes', created: ago(2) },
    { id: 'b', text: 'Car service booked for Friday', room: 'notes', created: ago(1) }
  ], 'How much did the car service cost?');

  assert.ok(/Which job or purchase/.test(r.answer), r.answer);
  assert.strictEqual(r.sources.length, 1);
  assert.strictEqual(r.sources[0].id, 'a');
});

test('cost questions get a price, not a closest-matches list', function () {
  const r = askWith([
    { id: 'a', text: 'Boiler service visit £120', room: 'notes', created: ago(3) },
    { id: 'b', text: 'Call the plumber', room: 'todo', created: ago(2) },
    { id: 'c', text: 'Buy bin bags', room: 'wishlist', created: ago(1) }
  ], 'How much did the boiler service visit cost?');
  assert.ok(/^It cost £120/.test(r.answer), r.answer);
});

test('learning: a tapped appointment settles a "which entry" date question', function () {
  const soon = new Date(Date.now() + 3 * 86400000).toISOString();
  const later = new Date(Date.now() + 10 * 86400000).toISOString();
  const w = boot(stored([
    { id: 'a', text: 'Dentist check up', room: 'appointments', when: soon, created: ago(2) },
    { id: 'b', text: 'Dentist hygiene visit', room: 'appointments', when: later, created: ago(1) }
  ]));
  w.Gregoir.store.load();
  const q = 'When is the dentist?';
  assert.ok(/Which entry do you mean/.test(w.Gregoir.ask.answer(q).answer));
  w.Gregoir.ask.confirmSource(q, 'b');
  const r = w.Gregoir.ask.answer(q);
  assert.ok(!/Which entry do you mean/.test(r.answer), r.answer);
  assert.strictEqual(r.sources.length, 1);
  assert.strictEqual(r.sources[0].id, 'b');
});

test('learning: a tapped appointment settles same-time appointment ambiguity', function () {
  const when = new Date(Date.now() + 8 * 86400000);
  when.setHours(11, 0, 0, 0);

  const iso = when.toISOString();

  const w = boot(stored([
    {
      id: 'same-time-checkup',
      text: 'Dentist check-up',
      room: 'appointments',
      when: iso,
      hasTime: true,
      created: ago(2),
      done: false
    },
    {
      id: 'same-time-hygiene',
      text: 'Dentist hygiene appointment',
      room: 'appointments',
      when: iso,
      hasTime: true,
      created: ago(1),
      done: false
    }
  ]));

  w.Gregoir.store.load();

  const q = 'When is the dentist?';
  const initial = w.Gregoir.ask.answer(q);

  assert.ok(
    /Which appointment do you mean/i.test(initial.answer),
    initial.answer
  );

  assert.strictEqual(initial.sources.length, 2);

  assert.strictEqual(
    w.Gregoir.ask.confirmSource(q, 'same-time-hygiene'),
    true
  );

  const resolved = w.Gregoir.ask.answer(q);

  assert.ok(
    /Dentist hygiene appointment/i.test(resolved.answer),
    resolved.answer
  );

  assert.strictEqual(resolved.sources.length, 1);
  assert.strictEqual(resolved.sources[0].id, 'same-time-hygiene');
});

test('learning: unanswered questions are logged once, capped, and clearable', function () {
  const w = boot(stored([{ id: 'a', text: 'Call mum', room: 'todo', created: ago(1) }]));
  w.Gregoir.store.load();
  assert.strictEqual(w.Gregoir.ask.answer('Where is my umbrella?').missed, true);
  assert.notStrictEqual(w.Gregoir.ask.answer('Where is mum?').missed, true);
  w.Gregoir.ask.logUnanswered('Where is my umbrella?');
  w.Gregoir.ask.logUnanswered('where is my umbrella?');
  assert.strictEqual(w.Gregoir.ask.learned().unanswered.length, 1);
  for (let i = 0; i < 40; i++) w.Gregoir.ask.logUnanswered('question number ' + i);
  assert.strictEqual(w.Gregoir.ask.learned().unanswered.length, 30);
  assert.strictEqual(w.Gregoir.ask.clearUnanswered(), true);
  assert.strictEqual(w.Gregoir.ask.learned().unanswered.length, 0);
});

test('learning: damaged saved learning data is cleaned and preserved on load', function () {
  const raw = JSON.stringify({
    entries: [], learned: {}, customRooms: [],
    ask: {
      aliases: [['a'], 'x', ['gp', 'doctor']],
      boosts: { sig: { id1: 1, bad: 'x' }, broken: 5 },
      unanswered: [{ q: 'ok' }, { q: 5 }, null]
    }
  });

  const w = boot({ 'gregoir.v1': raw });

  w.Gregoir.store.load();

  const l = w.Gregoir.ask.learned();

  assert.strictEqual(l.aliases.length, 1);
  assert.strictEqual(l.unanswered.length, 1);
  assert.strictEqual(l.taps, 0);

  assert.strictEqual(w.Gregoir.store.data().rejectedAsk, true);
  assert.strictEqual(w.Gregoir.store.data().recoveryCopySaved, true);
  assert.strictEqual(w.Gregoir.store.data().recoveryBlocked, false);

  const copies = w.Gregoir.store.recoveryCopies();

  assert.strictEqual(copies.length, 1);
  assert.strictEqual(
    w.localStorage.getItem(copies[0].key),
    raw
  );
});

test('learning screen is wired in and teaches without touching room learning', function () {
  const talk = fs.readFileSync(__dirname + '/../js/ui/talk.js', 'utf8');
  const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
  const main = fs.readFileSync(__dirname + '/../js/main.js', 'utf8');
  assert.ok(
    fs.readFileSync(__dirname + '/../js/ui/ask-sources.js', 'utf8')
      .includes('Select an entry to improve future answers')
  );
  assert.ok(talk.includes('teachAliasFrom'));
  assert.ok(!talk.includes('Gregoir.sorter.learn'));
  assert.ok(html.includes('js/ui/ask-learning.js'));
  assert.ok(html.includes('id="ask-learning"'));
  assert.ok(main.includes('M.askLearningUI.init();'));
});

test('all local scripts exist and load in dependency order', function () {
  const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
  const scripts = Array.from(
    html.matchAll(/<script src="([^"]+)"><\/script>/g)
  ).map(function (match) {
    return match[1];
  });

  assert.ok(scripts.length > 0, 'The app must load local scripts');

  assert.strictEqual(
    new Set(scripts).size,
    scripts.length,
    'Local script paths must not be duplicated'
  );

  scripts.forEach(function (src) {
    assert.ok(
      fs.existsSync(__dirname + '/../' + src),
      src + ' must exist'
    );
  });

  const requiredOrder = [
    'js/store/storage-adapter.js',
    'js/store.js',
    'js/understand/rooms.js',
    'js/understand/rules.js',
    'js/understand/custom-rooms.js',
    'js/understand/sorter.js',
    'js/memory/entries.js',
    'js/ask/ask-text.js',
    'js/ask/ask.js',
    'js/ui/talk.js',
    'js/ui/room.js',
    'js/main.js'
  ];

  const positions = requiredOrder.map(function (src) {
    return scripts.indexOf(src);
  });

  positions.forEach(function (position, index) {
    assert.notStrictEqual(
      position,
      -1,
      requiredOrder[index] + ' must be loaded'
    );

    if (index > 0) {
      assert.ok(
        position > positions[index - 1],
        requiredOrder[index] + ' must load after ' +
          requiredOrder[index - 1]
      );
    }
  });
});

test('ask: general date questions ignore completed appointments', function () {
  const soon = new Date(Date.now() + 2 * 86400000).toISOString();
  const later = new Date(Date.now() + 5 * 86400000).toISOString();

  const result = askWith([
    {
      id: 'completed',
      text: 'Dentist check-up',
      room: 'appointments',
      when: soon,
      hasTime: false,
      done: true,
      created: ago(3)
    },
    {
      id: 'open',
      text: 'Dentist hygiene visit',
      room: 'appointments',
      when: later,
      hasTime: false,
      done: false,
      created: ago(2)
    }
  ], 'When is the dentist?');

  assert.strictEqual(result.sources.length, 1);
  assert.strictEqual(result.sources[0].id, 'open');
  assert.ok(
    result.answer.includes('Dentist hygiene visit'),
    result.answer
  );
});

test('ask: general date questions ignore invalid saved dates', function () {
  const later = new Date(Date.now() + 5 * 86400000).toISOString();

  const result = askWith([
    {
      id: 'invalid',
      text: 'Dentist check-up',
      room: 'appointments',
      when: 'not-a-valid-date',
      hasTime: false,
      done: false,
      created: ago(3)
    },
    {
      id: 'open',
      text: 'Dentist hygiene visit',
      room: 'appointments',
      when: later,
      hasTime: false,
      done: false,
      created: ago(2)
    }
  ], 'When is the dentist?');

  assert.strictEqual(result.sources.length, 1);
  assert.strictEqual(result.sources[0].id, 'open');
  assert.ok(
    result.answer.includes('Dentist hygiene visit'),
    result.answer
  );
  assert.ok(!/Invalid Date/i.test(result.answer), result.answer);
});

test('ask: next appointment ignores completed appointments', function () {
  const soon = new Date(Date.now() + 2 * 86400000).toISOString();
  const later = new Date(Date.now() + 5 * 86400000).toISOString();

  const entries = [
    {
      id: 'completed',
      text: 'Dentist check-up',
      room: 'appointments',
      when: soon,
      hasTime: false,
      done: true,
      created: ago(3)
    },
    {
      id: 'open',
      text: 'Dentist hygiene visit',
      room: 'appointments',
      when: later,
      hasTime: false,
      done: false,
      created: ago(2)
    }
  ];

  const result = askWith(entries, 'What is my next appointment?');

  assert.strictEqual(
    Array.from(result.sources, function (entry) {
      return entry.id;
    }).join(','),
    'open'
  );

  assert.ok(
    result.answer.includes('Dentist hygiene visit'),
    result.answer
  );
});

test('ask: next appointment reports no active appointment when all are completed', function () {
  const future = new Date(Date.now() + 2 * 86400000).toISOString();

  const result = askWith([
    {
      id: 'completed',
      text: 'Dentist check-up',
      room: 'appointments',
      when: future,
      hasTime: false,
      done: true,
      created: ago(3)
    }
  ], 'What is my next appointment?');

  assert.strictEqual(result.sources.length, 0);

  assert.ok(
    /could not find any upcoming appointments/i.test(result.answer),
    result.answer
  );
});


test('ask: next appointment ignores invalid saved dates', function () {
  const result = askWith([
    {
      id: 'invalid',
      text: 'Dentist appointment',
      room: 'appointments',
      when: 'not-a-valid-date',
      hasTime: false,
      done: false,
      created: ago(2)
    }
  ], 'What is my next appointment?');

  assert.strictEqual(result.sources.length, 0);

  assert.ok(
    /could not find any upcoming appointments/i.test(result.answer),
    result.answer
  );
});

test('ask: invalid scheduled dates are not reported as past dates', function () {
  const w = boot(stored([
    {
      id: 'invalid',
      text: 'Dentist check-up',
      room: 'appointments',
      when: new Date(Date.now() + 86400000).toISOString(),
      hasTime: false,
      done: false,
      created: ago(2)
    }
  ]));

  w.Gregoir.store.load();

  w.Gregoir.store.data().entries[0].when = 'not-a-valid-date';

  const result = w.Gregoir.ask.answer('When is the dentist?');

  assert.ok(
    !/date has already passed/i.test(result.answer),
    result.answer
  );

  assert.ok(
    /date I can read/i.test(result.answer),
    result.answer
  );
});

test('ask: future completed appointments are not reported as past dates', function () {
  const future = new Date(Date.now() + 5 * 86400000).toISOString();

  const result = askWith([
    {
      id: 'completed-future',
      text: 'Dentist check-up',
      room: 'appointments',
      when: future,
      hasTime: false,
      done: true,
      created: ago(2)
    }
  ], 'When is the dentist?');

  assert.ok(
    !/date has already passed/i.test(result.answer),
    result.answer
  );
});

test('ask: completed past appointments are not reported as past dates', function () {
  const past = new Date(Date.now() - 5 * 86400000).toISOString();

  const result = askWith([
    {
      id: 'completed-past-appointment',
      text: 'Dentist check-up',
      room: 'appointments',
      when: past,
      hasTime: false,
      done: true,
      created: ago(7)
    }
  ], 'When is the dentist?');

  assert.ok(
    !/date has already passed/i.test(result.answer),
    result.answer
  );

  assert.strictEqual(
    result.sources[0].id,
    'completed-past-appointment'
  );
});

test('ask: explicit scheduled-date search excludes completed entries', function () {
  const appointmentDate = new Date(2026, 10, 5, 12).toISOString();

  const w = boot(stored([
    {
      id: 'completed-dentist',
      text: 'Dentist appointment',
      room: 'appointments',
      when: appointmentDate,
      hasTime: false,
      done: true,
      created: ago(7)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.ask.answer(
    'When is my dentist appointment on 5 November 2026?'
  );

  assert.strictEqual(result.sources.length, 0, result.answer);
});

test('ask: explicit scheduled-date search still finds open entries', function () {
  const appointmentDate = new Date(2026, 10, 5, 12).toISOString();

  const w = boot(stored([
    {
      id: 'open-dentist',
      text: 'Dentist appointment',
      room: 'appointments',
      when: appointmentDate,
      hasTime: false,
      done: false,
      created: ago(7)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.ask.answer(
    'When is my dentist appointment on 5 November 2026?'
  );

  assert.ok(
    result.sources.some(function (entry) {
      return entry.id === 'open-dentist';
    }),
    result.answer
  );
});

test('ask: completed entries remain searchable by subject', function () {
  const appointmentDate = new Date(2026, 10, 5, 12).toISOString();

  const w = boot(stored([
    {
      id: 'historical-dentist',
      text: 'Dentist appointment',
      room: 'appointments',
      when: appointmentDate,
      hasTime: false,
      done: true,
      created: ago(7)
    }
  ]));

  w.Gregoir.store.load();

  const result = w.Gregoir.ask.answer(
    'What do you know about my dentist appointment?'
  );

  assert.ok(
    result.sources.some(function (entry) {
      return entry.id === 'historical-dentist';
    }),
    result.answer
  );
});

test('ask: completed entries are excluded from text-date fallback', function () {
  const result = askWith([
    {
      id: 'completed-text-date',
      text: 'Dentist check-up on 15 November 2026',
      room: 'appointments',
      when: '',
      hasTime: false,
      done: true,
      created: ago(2)
    }
  ], 'When is the dentist?');

  assert.ok(
    !/Dentist check-up is on 15 November 2026/i.test(result.answer),
    result.answer
  );

  assert.strictEqual(result.sources[0].id, 'completed-text-date');
});

test('ask: overdue task list excludes completed tasks', function () {
  const past = new Date(Date.now() - 4 * 86400000).toISOString();

  const entries = [
    {
      id: 'completed',
      text: 'Pay completed bill',
      room: 'todo',
      when: past,
      hasTime: false,
      done: true,
      created: ago(6)
    },
    {
      id: 'open',
      text: 'Renew overdue insurance',
      room: 'todo',
      when: past,
      hasTime: false,
      done: false,
      created: ago(5)
    }
  ];

  const result = askWith(entries, 'Show me my overdue tasks');


  assert.strictEqual(
    Array.from(result.sources, function (entry) {
      return entry.id;
    }).join(','),
    'open'
  );

  assert.ok(/1 overdue task/.test(result.answer), result.answer);

  const allCompleted = askWith([
    {
      id: 'completed',
      text: 'Pay completed bill',
      room: 'todo',
      when: past,
      hasTime: false,
      done: true,
      created: ago(6)
    }
  ], 'Show me my overdue tasks');

  assert.strictEqual(allCompleted.sources.length, 0);

  assert.ok(
    /could not find any overdue tasks/i.test(allCompleted.answer),
    allCompleted.answer
  );
});


test('agenda UI guards entries whose room is unavailable', function () {
  const agendaUI = fs.readFileSync(
    __dirname + '/../js/ui/agenda.js',
    'utf8'
  );

  assert.ok(
    agendaUI.includes('var entryRoom = Gregoir.roomById(entry.room);')
  );

  assert.ok(
    agendaUI.includes('if (entryRoom && entryRoom.dated)')
  );
});


test('learning: fractional source counts are discarded after flooring', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [],
      ask: {
        boosts: {
          test: {
            fraction: 0.5,
            valid: 2.8
          }
        }
      }
    })
  });

  w.Gregoir.store.load();

  const boosts = w.Gregoir.store.data().ask.boosts;

  assert.strictEqual(
    Object.prototype.hasOwnProperty.call(boosts.test, 'fraction'),
    false
  );
  assert.strictEqual(boosts.test.valid, 2);
});


test('load rejects array-shaped learned data', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [],
      learned: ['invalid', 'array'],
      customRooms: [],
      ask: { aliases: [], boosts: {}, unanswered: [] }
    })
  });

  w.Gregoir.store.load();

  assert.strictEqual(
    Array.isArray(w.Gregoir.store.data().learned),
    false
  );

  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(w.Gregoir.store.data().learned)),
    {}
  );
});

test('legacy learned data keeps valid scores and discards malformed values', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [],
      learned: {
        grocery: {
          wishlist: 99,
          invalidText: 'high',
          invalidNegative: -2,
          invalidExcessive: 5000
        },
        invalidTextValue: 'not-an-object',
        invalidArray: ['not', 'a', 'score-map'],
        invalidEmpty: {}
      }
    })
  });

  w.Gregoir.store.load();

  const learned = JSON.parse(
    JSON.stringify(w.Gregoir.store.data().learned)
  );

  assert.deepStrictEqual(learned, {
    grocery: {
      wishlist: 99
    }
  });
});

test('learning: invalid aliases are discarded during cleanup', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [],
      ask: {
        aliases: [
          ['', 'doctor'],
          ['gp', ''],
          ['two words', 'doctor'],
          ['same', 'SAME'],
          ['gp', 'doctor']
        ]
      }
    })
  });

  w.Gregoir.store.load();

  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(w.Gregoir.store.data().ask.aliases)),
    [['gp', 'doctor']]
  );
});

test('learning: reversed duplicate aliases are stored only once', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [],
      ask: {
        aliases: [
          ['gp', 'doctor'],
          ['doctor', 'gp']
        ]
      }
    })
  });

  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.store.data().ask.aliases.length,
    1
  );
});

test('learning: empty and duplicate unanswered questions are discarded', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [],
      ask: {
        unanswered: [
          { q: '  ' },
          { q: 'Where are my keys?' },
          { q: ' where are my keys? ' },
          { q: 'Where is my wallet?' }
        ]
      }
    })
  });

  w.Gregoir.store.load();

  const unanswered = w.Gregoir.store.data().ask.unanswered;

  assert.strictEqual(unanswered.length, 2);
  assert.strictEqual(unanswered[0].q, 'Where are my keys?');
  assert.strictEqual(unanswered[1].q, 'Where is my wallet?');
});

test('learning: malformed boost buckets are discarded', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [],
      ask: {
        boosts: {
          broken: 5,
          array: ['invalid'],
          empty: {},
          valid: { 'entry-1': 3 }
        }
      }
    })
  });

  w.Gregoir.store.load();

  const boosts = w.Gregoir.store.data().ask.boosts;

  assert.strictEqual(Object.prototype.hasOwnProperty.call(boosts, 'broken'), false);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(boosts, 'array'), false);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(boosts, 'empty'), false);
  assert.strictEqual(boosts.valid['entry-1'], 3);
});

test('learning: invalid unanswered records do not consume the record limit', function () {
  const unanswered = [];

  for (let i = 0; i < 35; i++) {
    unanswered.push({ q: '' });
  }

  for (let i = 0; i < 35; i++) {
    unanswered.push({ q: 'Question ' + i });
  }

  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [],
      ask: { unanswered: unanswered }
    })
  });

  w.Gregoir.store.load();

  const saved = w.Gregoir.store.data().ask.unanswered;

  assert.strictEqual(saved.length, 30);
  assert.strictEqual(saved[0].q, 'Question 0');
  assert.strictEqual(saved[29].q, 'Question 29');
});


test('learning: imported source feedback rejects invalid counts', function () {
  const w = boot({ 'gregoir.v1': JSON.stringify({
    entries: [],
    learned: {},
    customRooms: [],
    ask: {
      aliases: [],
      boosts: {
        valid: {
          positive: 4,
          zero: 0,
          negative: -2,
          text: 'invalid',
          excessive: 5000000
        },
        broken: 5
      },
      unanswered: []
    }
  }) });

  w.Gregoir.store.load();

  const boosts = w.Gregoir.store.data().ask.boosts;

  assert.strictEqual(boosts.valid.positive, 4);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(boosts.valid, 'zero'), false);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(boosts.valid, 'negative'), false);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(boosts.valid, 'text'), false);
  assert.strictEqual(boosts.valid.excessive, 1000);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(boosts, 'broken'), false);
});

test('learning: source feedback uses safe dictionaries for prototype-like IDs', function () {
  const w = boot();

  const ask = w.Gregoir.store.data().ask;
  ask.boosts = Object.create(null);
  ask.boosts.test = Object.create(null);
  ask.boosts.test.constructor = 2;
  ask.boosts.test.toString = 3;

  assert.strictEqual(
    Object.getPrototypeOf(ask.boosts),
    null
  );

  assert.strictEqual(
    Object.getPrototypeOf(ask.boosts.test),
    null
  );

  assert.strictEqual(ask.boosts.test.constructor, 2);
  assert.strictEqual(ask.boosts.test.toString, 3);
});

test('learning: confirming a source records feedback', function () {
  const w = boot(stored([
    {
      id: 'garage-entry',
      text: 'Spare keys in the garage',
      room: 'notes',
      created: new Date().toISOString()
    }
  ]));

  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.ask.confirmSource('Where are the spare keys?', 'garage-entry'),
    true
  );

  const boosts = w.Gregoir.store.data().ask.boosts;
  const signatures = Object.keys(boosts);

  assert.strictEqual(signatures.length, 1);
  assert.strictEqual(boosts[signatures[0]]['garage-entry'], 1);
});

test('learning: confirming the same source increments its count', function () {
  const w = boot();
  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.ask.confirmSource('Where are my keys?', 'key-entry'), true);
  assert.strictEqual(w.Gregoir.ask.confirmSource('Where are my keys?', 'key-entry'), true);

  const boosts = w.Gregoir.store.data().ask.boosts;
  const sig = Object.keys(boosts)[0];

  assert.strictEqual(boosts[sig]['key-entry'], 2);
});

test('learning: invalid source confirmation is rejected', function () {
  const w = boot();
  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.ask.confirmSource('Where are my keys?', ''), false);
  assert.strictEqual(w.Gregoir.ask.confirmSource('Where are my keys?', null), false);
  assert.strictEqual(w.Gregoir.ask.confirmSource('Where are my keys?', 123), false);

  assert.strictEqual(
    Object.keys(w.Gregoir.store.data().ask.boosts).length,
    0
  );
});

test('learning: failed source confirmation rolls back feedback', function () {
  const w = boot();
  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.ask.confirmSource('Where are my keys?', 'key-entry'), true);

  const before = JSON.stringify(w.Gregoir.store.data().ask.boosts);
  w.localStorage.failWrites = true;

  assert.strictEqual(w.Gregoir.ask.confirmSource('Where are my keys?', 'key-entry'), false);
  assert.strictEqual(
    JSON.stringify(w.Gregoir.store.data().ask.boosts),
    before
  );

  assert.strictEqual(
    Object.getPrototypeOf(w.Gregoir.store.data().ask.boosts),
    null
  );
});

test('learning: clearing source feedback removes all boosts', function () {
  const w = boot();
  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.ask.confirmSource('Where are my keys?', 'key-entry'), true);
  assert.strictEqual(w.Gregoir.ask.clearConfirmed(), true);

  assert.strictEqual(
    Object.keys(w.Gregoir.store.data().ask.boosts).length,
    0
  );
});

test('learning: failed clearing restores source feedback', function () {
  const w = boot();
  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.ask.confirmSource('Where are my keys?', 'key-entry'), true);

  const before = JSON.stringify(w.Gregoir.store.data().ask.boosts);
  w.localStorage.failWrites = true;

  assert.strictEqual(w.Gregoir.ask.clearConfirmed(), false);
  assert.strictEqual(
    JSON.stringify(w.Gregoir.store.data().ask.boosts),
    before
  );
});

test('learning: logging an unanswered question keeps it', function () {
  const w = boot();
  w.Gregoir.store.load();

  assert.strictEqual(
    w.Gregoir.ask.logUnanswered('Where did I put my spare keys?'),
    true
  );

  const unanswered = w.Gregoir.store.data().ask.unanswered;

  assert.strictEqual(unanswered.length, 1);
  assert.strictEqual(unanswered[0].q, 'Where did I put my spare keys?');
  assert.ok(unanswered[0].at);
});

test('learning: failed unanswered-question logging rolls back', function () {
  const w = boot();
  w.Gregoir.store.load();

  assert.strictEqual(w.Gregoir.ask.logUnanswered('Where are my keys?'), true);

  const before = JSON.stringify(w.Gregoir.store.data().ask.unanswered);
  w.localStorage.failWrites = true;

  assert.strictEqual(w.Gregoir.ask.logUnanswered('Where is my wallet?'), false);
  assert.strictEqual(
    JSON.stringify(w.Gregoir.store.data().ask.unanswered),
    before
  );
});

test('opening a saved entry targets and focuses that exact entry', function () {
  const roomUI = fs.readFileSync(
    __dirname + '/../js/ui/room.js',
    'utf8'
  );

  const entryUI = fs.readFileSync(
    __dirname + '/../js/ui/room-entries.js',
    'utf8'
  );

  assert.ok(
    roomUI.includes('function open(id, entryId)')
  );

  assert.ok(
    entryUI.includes("li.id = 'gregoir-entry-' + e.id;")
  );

  assert.ok(
    roomUI.includes("var target = $('gregoir-entry-' + entryId);")
  );

  assert.ok(
    roomUI.includes("target.classList.add('entry-opened');")
  );

  assert.ok(
    roomUI.includes('target.focus();')
  );

  assert.ok(
    roomUI.includes('target.scrollIntoView({ block: \'center\' });')
  );
});


test('search, agenda, pinned and resurfaced Open buttons target the selected entry', function () {
  const files = [
    {
      path: '../js/ui/search.js',
      expected: 'Gregoir.room.open(entry.room, entry.id)'
    },
    {
      path: '../js/ui/agenda.js',
      expected: 'Gregoir.room.open(entry.room, entry.id)'
    },
    {
      path: '../js/ui/keepsakes.js',
      expected: 'Gregoir.room.open(entry.room, entry.id)'
    },
    {
      path: '../js/ui/resurface.js',
      expected: 'Gregoir.room.open(item.entry.room, item.entry.id)'
    }
  ];

  files.forEach(function (file) {
    const source = fs.readFileSync(
      __dirname + '/' + file.path,
      'utf8'
    );

    assert.ok(
      source.includes(file.expected),
      file.path + ' must open the selected entry, not just its room'
    );
  });
});

test('talk input protects Enter during IME composition', function () {
  const source = fs.readFileSync(
    __dirname + '/../js/ui/talk.js',
    'utf8'
  );

  assert.ok(
    source.includes("input.addEventListener('compositionstart'")
  );

  assert.ok(
    source.includes("input.addEventListener('compositionend'")
  );

  assert.ok(
    source.includes('!composing')
  );

  assert.ok(
    source.includes('!e.isComposing')
  );

  assert.ok(
    source.includes('e.keyCode !== 229')
  );
});


test('dialog exposes its message as its accessible name', function () {
  const source = fs.readFileSync(
    __dirname + '/../js/ui/dialog.js',
    'utf8'
  );

  assert.ok(
    source.includes("text.id = 'app-dialog-text';")
  );

  assert.ok(
    source.includes("dlg.setAttribute('aria-labelledby', 'app-dialog-text');")
  );
});


test('dialog only dismisses from clicks outside its visible bounds', function () {
  const source = fs.readFileSync(
    __dirname + '/../js/ui/dialog.js',
    'utf8'
  );

  assert.ok(
    source.includes('var rect = dlg.getBoundingClientRect();')
  );

  assert.ok(
    source.includes('e.clientX < rect.left')
  );

  assert.ok(
    source.includes('e.clientX > rect.right')
  );

  assert.ok(
    source.includes('e.clientY < rect.top')
  );

  assert.ok(
    source.includes('e.clientY > rect.bottom')
  );

  assert.ok(
    source.includes('if (outside)')
  );
});

test('custom room rename preserves its ID and saved entries', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [
        { id: 'entry-1', text: 'My book list', room: 'custom_books' }
      ],
      customRooms: [
        { id: 'custom_books', name: 'Books', icon: 'book' }
      ]
    })
  });

  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  const result = w.Gregoir.customRooms.rename('custom_books', 'Reading');

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.room.id, 'custom_books');
  assert.strictEqual(result.room.name, 'Reading');
  assert.strictEqual(w.Gregoir.store.data().entries[0].room, 'custom_books');
  assert.strictEqual(w.Gregoir.roomById('custom_books').name, 'Reading');
});


test('custom room rename rejects duplicate and invalid names', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [],
      customRooms: [
        { id: 'custom_books', name: 'Books', icon: 'book' }
      ]
    })
  });

  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  assert.strictEqual(
    w.Gregoir.customRooms.rename('custom_books', 'Notes').ok,
    false
  );

  assert.strictEqual(
    w.Gregoir.customRooms.rename('custom_books', 'X').ok,
    false
  );

  assert.strictEqual(
    w.Gregoir.store.data().customRooms[0].name,
    'Books'
  );
});


test('custom room rename rolls back when storage fails', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [],
      customRooms: [
        { id: 'custom_books', name: 'Books', icon: 'book' }
      ]
    })
  });

  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();
  w.localStorage.failWrites = true;

  const result = w.Gregoir.customRooms.rename('custom_books', 'Reading');

  assert.strictEqual(result.ok, false);
  assert.strictEqual(w.Gregoir.store.data().customRooms[0].name, 'Books');
  assert.strictEqual(w.Gregoir.roomById('custom_books').name, 'Books');
});


test('deleting a custom room moves its entries to Notes', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [
        { id: 'entry-1', text: 'First saved item', room: 'custom_books' },
        { id: 'entry-2', text: 'Second saved item', room: 'custom_books' },
        { id: 'entry-3', text: 'Existing note', room: 'notes' }
      ],
      customRooms: [
        { id: 'custom_books', name: 'Books', icon: 'book' }
      ]
    })
  });

  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  const result = w.Gregoir.customRooms.remove('custom_books');

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.moved, 2);
  assert.strictEqual(w.Gregoir.store.data().customRooms.length, 0);
  assert.strictEqual(w.Gregoir.store.data().entries[0].room, 'notes');
  assert.strictEqual(w.Gregoir.store.data().entries[1].room, 'notes');
  assert.strictEqual(w.Gregoir.store.data().entries[2].room, 'notes');
  assert.strictEqual(w.Gregoir.roomById('custom_books').id, 'unsorted');
});


test('deleting a custom room rolls back when storage fails', function () {
  const w = boot({
    'gregoir.v1': JSON.stringify({
      entries: [
        { id: 'entry-1', text: 'Saved book', room: 'custom_books' }
      ],
      customRooms: [
        { id: 'custom_books', name: 'Books', icon: 'book' }
      ]
    })
  });

  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();
  w.localStorage.failWrites = true;

  const result = w.Gregoir.customRooms.remove('custom_books');

  assert.strictEqual(result.ok, false);
  assert.strictEqual(w.Gregoir.store.data().customRooms.length, 1);
  assert.strictEqual(w.Gregoir.store.data().entries[0].room, 'custom_books');
  assert.strictEqual(w.Gregoir.roomById('custom_books').name, 'Books');
});


test('built-in rooms cannot be renamed or deleted', function () {
  const w = boot();
  w.Gregoir.store.load();
  w.Gregoir.customRooms.init();

  assert.strictEqual(
    w.Gregoir.customRooms.rename('notes', 'Archive').ok,
    false
  );

  assert.strictEqual(
    w.Gregoir.customRooms.remove('notes').ok,
    false
  );

  assert.ok(w.Gregoir.roomById('notes'));
});


test('custom room rows expose separate rename and delete controls', function () {
  const source = fs.readFileSync(
    __dirname + '/../js/ui/room.js',
    'utf8'
  );

  assert.ok(source.includes("el('button', 'link', 'Rename')"));
  assert.ok(source.includes("el('button', 'link del', 'Delete')"));
  assert.ok(source.includes('Gregoir.customRooms.rename(r.id, name)'));
  assert.ok(source.includes('Gregoir.customRooms.remove(r.id)'));
  assert.ok(source.includes("entry.room === r.id"));
  assert.ok(source.includes("entry.room = 'notes'") === false);
});

test('question intent identifies location questions', function () {
  const w = boot();
  const intent = w.Gregoir.askParts.questionIntent;

  assert.strictEqual(intent.isLocationQuestion('Where are my keys?'), true);
  assert.strictEqual(intent.isLocationQuestion('Which room has my books?'), true);
  assert.strictEqual(intent.isLocationQuestion('What did I save?'), false);

  assert.strictEqual(
    intent.isNegatedLocationQuestion("Where didn't I put my keys?"),
    true
  );

  assert.strictEqual(
    intent.isNegatedLocationQuestion("Where don't I keep my keys?"),
    true
  );

  assert.strictEqual(
    intent.isNegatedLocationQuestion('Where are my keys?'),
    false
  );
  assert.strictEqual(intent.isLocationQuestion('When is the dentist?'), false);
});


test('question intent identifies direct memory questions', function () {
  const w = boot();
  const intent = w.Gregoir.askParts.questionIntent;

  assert.strictEqual(intent.isDirectQuestion('What did I save?'), true);
  assert.strictEqual(
    intent.isDirectQuestion("What's the Wi-Fi password?"),
    true
  );  
  assert.strictEqual(intent.isDirectQuestion('What have I recorded?'), true);
  assert.strictEqual(intent.isDirectQuestion('What do you remember about my car?'), true);
  assert.strictEqual(intent.isDirectQuestion('Where are my keys?'), false);
  assert.strictEqual(intent.isDirectQuestion('When is my appointment?'), false);
  assert.strictEqual(
    intent.isDirectQuestion('What cake does Mum like?'),
    true
  );

  assert.strictEqual(
    intent.isDirectQuestion('Which shop sells the paint?'),
    true
  );

  assert.strictEqual(
    intent.isDirectQuestion('What is Jasmine favourite TV show?'),
    true
  );  
});


test('question intent identifies item-list questions', function () {
  const w = boot();
  const intent = w.Gregoir.askParts.questionIntent;

  assert.strictEqual(intent.isItemsQuestion('What items are in the garage?'), true);
  assert.strictEqual(intent.isItemsQuestion('Which things are inside the cupboard?'), true);
  assert.strictEqual(intent.isItemsQuestion('What did I save?'), false);
  assert.strictEqual(intent.isItemsQuestion('Where are my keys?'), false);
});

test('room intent identifies built-in room questions', function () {
  const w = boot();
  const intent = w.Gregoir.askParts.roomIntent;

  assert.strictEqual(intent.roomForQuestion('Show me my tasks'), 'todo');
  assert.strictEqual(intent.roomForQuestion('When is my dentist appointment?'), 'appointments');
  assert.strictEqual(intent.roomForQuestion('What is on my shopping list?'), 'wishlist');
  assert.strictEqual(intent.roomForQuestion('How have I been feeling?'), 'feelings');
  assert.strictEqual(intent.roomForQuestion('Show me my ideas'), 'ideas');
  assert.strictEqual(intent.roomForQuestion('What notes did I save?'), 'notes');
});


test('room intent returns null when no room is identified', function () {
  const w = boot();
  const intent = w.Gregoir.askParts.roomIntent;

  assert.strictEqual(intent.roomForQuestion('What is my car worth?'), null);
  assert.strictEqual(intent.roomForQuestion('Where are my keys?'), null);
});


test('room intent identifies custom rooms by their names', function () {
  const w = boot();
  const intent = w.Gregoir.askParts.roomIntent;

  w.Gregoir.rooms.push({
    id: 'custom_garden',
    name: 'Garden Projects'
  });

  assert.strictEqual(
    intent.roomForQuestion('Show me my garden projects'),
    'custom_garden'
  );
});


test('room intent exposes a separate room vocabulary list', function () {
  const w = boot();
  const intent = w.Gregoir.askParts.roomIntent;

  assert.ok(Array.isArray(intent.roomStems));
  assert.ok(intent.roomStems.includes('task'));
  assert.ok(intent.roomStems.includes('idea'));
  assert.ok(intent.roomStems.includes(w.Gregoir.askParts.text.stem('note')));
});

test('query terms remove ordinary stop words and room vocabulary', function () {
  const w = boot();
  const query = w.Gregoir.askParts.query;

  assert.deepStrictEqual(
    Array.from(query.queryTerms('Show me tasks about the garden tomorrow', 'todo')),
    ['garden']
  );
  assert.deepStrictEqual(
    Array.from(query.queryTerms(
      'What ideas have I saved for improving the garden?',
      'ideas'
    )),
    ['garden']
  );

  assert.deepStrictEqual(
    Array.from(query.queryTerms(
      'What did I want to buy for the kitchen?'
    )),
    ['kitchen']
  );

  assert.deepStrictEqual(
    Array.from(query.queryTerms(
      'What were the two places I considered for the weekend trip?'
    )),
    ['trip']
  );  
});

test('Ask normalises common memory and question vocabulary', function () {
  const w = boot();
  const text = w.Gregoir.askParts.text;
  const aliases = w.Gregoir.askParts.aliases.map;

  assert.strictEqual(text.stem('lent'), 'lend');
  assert.strictEqual(text.stem('sold'), 'sell');
  assert.strictEqual(
    text.stem('measuring'),
    text.stem('measure')
  );

  assert.ok(
    aliases[text.stem('like')].includes(text.stem('love'))
  );
  assert.ok(
    aliases[text.stem('shop')].includes(text.stem('merchant'))
  );
  assert.ok(
    aliases[text.stem('change')].includes(text.stem('reschedule'))
  );
});

test('query terms preserve useful subject words', function () {
  const w = boot();
  const query = w.Gregoir.askParts.query;

  assert.deepStrictEqual(
    Array.from(query.queryTerms('Find my dentist appointment')),
    ['dentist']
  );

  assert.deepStrictEqual(
    Array.from(query.queryTerms(
      'Did I change the dentist appointment? What is the latest date and time?'
    )),
    ['chang', 'dentist']
  );

  assert.deepStrictEqual(
    Array.from(query.queryTerms(
      'What was the old dentist appointment date before it changed?'
    )),
    ['dentist', 'chang']
  );

  assert.deepStrictEqual(
    Array.from(query.queryTerms(
      'When is the boiler service reminder?'
    )),
    ['boiler', w.Gregoir.askParts.text.stem('service'), 'reminder']
  );
});

test('query terms preserve identifying numbers', function () {
  const w = boot();
  const query = w.Gregoir.askParts.query;

  assert.deepStrictEqual(
    Array.from(query.queryTerms('Where is flat 4?')),
    ['flat', '4']
  );

  assert.deepStrictEqual(
    Array.from(query.queryTerms('Bus 38')),
    ['bus', '38']
  );
});


test('query terms exclude custom room names from search terms', function () {
  const w = boot();
  const query = w.Gregoir.askParts.query;

  w.Gregoir.rooms.push({
    id: 'custom_garden',
    name: 'Garden Projects'
  });

  assert.deepStrictEqual(
    Array.from(query.queryTerms('Show me my garden projects', 'custom_garden')),
    []
  );
});

test('alias module exposes built-in aliases in both directions', function () {
  const w = boot();
  const aliases = w.Gregoir.askParts.aliases;
  const stem = w.Gregoir.askParts.text.stem;

  assert.ok(
    aliases.map[stem('gp')].includes(stem('doctor'))
  );

  assert.ok(
    aliases.map[stem('doctor')].includes(stem('gp'))
  );

  assert.ok(
    aliases.map[stem('dentist')].includes(stem('dental'))
  );
});


test('alias module normalises and adds custom aliases bidirectionally', function () {
  const w = boot();
  const aliases = w.Gregoir.askParts.aliases;
  const stem = w.Gregoir.askParts.text.stem;

  assert.strictEqual(aliases.addAlias('Couch', 'Sofa'), true);

  assert.ok(
    aliases.map[stem('couch')].includes(stem('sofa'))
  );

  assert.ok(
    aliases.map[stem('sofa')].includes(stem('couch'))
  );
});


test('resetting aliases restores built-ins and removes temporary aliases', function () {
  const w = boot();
  const aliases = w.Gregoir.askParts.aliases;
  const stem = w.Gregoir.askParts.text.stem;

  aliases.addAlias('couch', 'sofa');
  aliases.resetBuiltIns();

  assert.strictEqual(
    (aliases.map[stem('couch')] || []).includes(stem('sofa')),
    false
  );

  assert.ok(
    aliases.map[stem('gp')].includes(stem('doctor'))
  );
});

test('learning module exposes its complete public interface', function () {
  const w = boot();
  const learning = w.Gregoir.askParts.learning;

  [
    'learnedData',
    'applyLearned',
    'rebuildAliases',
    'teachAlias',
    'forgetAlias',
    'signatureOf',
    'confirmSource',
    'clearConfirmed',
    'confirmedBySig',
    'logUnanswered',
    'clearUnanswered',
    'learned'
  ].forEach(function (name) {
    assert.strictEqual(
      typeof learning[name],
      'function',
      name + ' must be exposed'
    );
  });
});


test('learning module creates stable question signatures', function () {
  const w = boot();
  const learning = w.Gregoir.askParts.learning;

  assert.strictEqual(
    learning.signatureOf('Where is my car?'),
    learning.signatureOf('Where is the car?')
  );

  assert.strictEqual(
    learning.signatureOf('Where is my car?'),
    learning.signatureOf('car where is my')
  );
});


test('learning module returns independent copies of saved summaries', function () {
  const w = boot(stored([], {}, {
    aliases: [['couch', 'sofa']],
    boosts: {},
    unanswered: [
      { q: 'Where are my keys?', at: '2026-01-01' }
    ]
  }));

  w.Gregoir.store.load();

  const first = w.Gregoir.askParts.learning.learned();

  first.aliases[0][0] = 'changed';
  first.unanswered[0].q = 'changed';

  const second = w.Gregoir.askParts.learning.learned();

  assert.strictEqual(second.aliases[0][0], 'couch');
  assert.strictEqual(
    second.unanswered[0].q,
    'Where are my keys?'
  );
});

test('match-resolution module exposes its resolver', function () {
  const w = boot();

  assert.strictEqual(
    typeof w.Gregoir.askParts.matchResolution.resolveMatches,
    'function'
  );
});


test('match resolution finds exact matches in the requested room', function () {
  const w = boot();
  const resolve = w.Gregoir.askParts.matchResolution.resolveMatches;

  const wanted = { id: 'wanted', room: 'ideas', text: 'Garden project' };
  const other = { id: 'other', room: 'notes', text: 'Garden tools' };

  const result = resolve(
    'garden',
    [wanted, other],
    ['garden'],
    'ideas',
    null,
    'garden',
    {
      loggedOn: function () { return true; },
      textDateMatchesFilter: function () { return false; },
      includesAllTerms: function (entry) {
        return entry.text.indexOf('Garden') !== -1;
      },
      isCostQuestion: function () { return false; },
      rankedMatches: function () { return []; },
      questionIntent: { isLocationQuestion: function () { return false; } },
      norm: function (value) { return value.toLowerCase(); },
      stem: function (value) { return value; },
      locationMatchScore: function () { return 0; }
    }
  );

  assert.strictEqual(result.matches.length, 2);
  assert.strictEqual(result.matches[0].id, 'wanted');
  assert.strictEqual(result.matches[1].id, 'other');
  assert.strictEqual(result.response, null);
});

test('match resolution searches other rooms when the guessed room has no match', function () {
  const w = boot();
  const resolve = w.Gregoir.askParts.matchResolution.resolveMatches;

  const entry = { id: 'fallback', room: 'notes', text: 'Garden project' };

  const result = resolve(
    'garden',
    [entry],
    ['garden'],
    'ideas',
    null,
    'garden',
    {
      loggedOn: function () { return true; },
      textDateMatchesFilter: function () { return false; },
      includesAllTerms: function () { return true; },
      isCostQuestion: function () { return false; },
      rankedMatches: function () { return []; },
      questionIntent: { isLocationQuestion: function () { return false; } },
      norm: function (value) { return value.toLowerCase(); },
      stem: function (value) { return value; },
      locationMatchScore: function () { return 0; }
    }
  );

  assert.strictEqual(result.matches.length, 1);
  assert.strictEqual(result.matches[0].id, 'fallback');
});


test('ask does not search other rooms when an empty Ideas room is requested', function () {
  const result = askWith([
    {
      id: 'unrelated-meeting',
      text: 'Meeting about the quarterly plans',
      room: 'appointments',
      created: ago(1)
    },
    {
      id: 'unrelated-feelings',
      text: 'I felt anxious about the meeting',
      room: 'feelings',
      created: ago(2)
    }
  ], 'What ideas did I have?');

  assert.strictEqual(result.sources.length, 0);
  assert.strictEqual(result.missed, true);
  assert.ok(
    /could not find anything matching/i.test(result.answer),
    result.answer
  );
});

test('match resolution excludes completed tasks from due-date matches', function () {
  const w = boot();
  const resolve = w.Gregoir.askParts.matchResolution.resolveMatches;

  const open = { id: 'open', room: 'todo', text: 'Pay bill', done: false };
  const done = { id: 'done', room: 'todo', text: 'Pay bill', done: true };

  const result = resolve(
    'Pay bill',
    [open, done],
    ['pay', 'bill'],
    null,
    { due: true },
    'bill pay',
    {
      loggedOn: function () { return true; },
      textDateMatchesFilter: function () { return false; },
      includesAllTerms: function () { return true; },
      isCostQuestion: function () { return false; },
      rankedMatches: function () { return []; },
      questionIntent: { isLocationQuestion: function () { return false; } },
      norm: function (value) { return value.toLowerCase(); },
      stem: function (value) { return value; },
      locationMatchScore: function () { return 0; }
    }
  );

  assert.strictEqual(result.matches.length, 1);
  assert.strictEqual(result.matches[0].id, 'open');
});


test('match resolution returns close suggestions when exact matches are absent', function () {
  const w = boot();
  const resolve = w.Gregoir.askParts.matchResolution.resolveMatches;

  const close = { id: 'close', text: 'Dentist appointment' };

  const result = resolve(
    'dentist',
    [close],
    ['dentist'],
    null,
    null,
    'dentist',
    {
      loggedOn: function () { return true; },
      textDateMatchesFilter: function () { return false; },
      includesAllTerms: function () { return false; },
      isCostQuestion: function () { return false; },
      rankedMatches: function () { return [close]; },
      questionIntent: { isLocationQuestion: function () { return false; } },
      norm: function (value) { return value.toLowerCase(); },
      stem: function (value) { return value; },
      locationMatchScore: function () { return 0; }
    }
  );

  assert.ok(result.response);
  assert.ok(result.response.answer.includes('closest saved entries'));
  assert.strictEqual(result.response.sources[0].id, 'close');
});


test('match resolution does not use typo suggestions for cost questions', function () {
  const w = boot();
  const resolve = w.Gregoir.askParts.matchResolution.resolveMatches;
  let ranked = false;

  const result = resolve(
    'cost of dentist',
    [{ id: 'one', text: 'Dentist' }],
    ['dentist'],
    null,
    null,
    'dentist',
    {
      loggedOn: function () { return true; },
      textDateMatchesFilter: function () { return false; },
      includesAllTerms: function () { return false; },
      isCostQuestion: function () { return true; },
      rankedMatches: function () {
        ranked = true;
        return [{ id: 'one', text: 'Dentist' }];
      },
      questionIntent: { isLocationQuestion: function () { return false; } },
      norm: function (value) { return value.toLowerCase(); },
      stem: function (value) { return value; },
      locationMatchScore: function () { return 0; }
    }
  );

  assert.strictEqual(ranked, false);
  assert.strictEqual(result.response, null);
  assert.strictEqual(result.matches.length, 0);
});


test('match resolution prefers the most specific location subject', function () {
  const w = boot();
  const resolve = w.Gregoir.askParts.matchResolution.resolveMatches;

  const spare = { id: 'spare', text: 'My spare key is in the kitchen' };
  const wallet = { id: 'wallet', text: 'My wallet is in the kitchen' };

  const result = resolve(
    'Where is my key?',
    [spare, wallet],
    ['key'],
    null,
    null,
    'key',
    {
      loggedOn: function () { return true; },
      textDateMatchesFilter: function () { return false; },
      includesAllTerms: function () { return true; },
      isCostQuestion: function () { return false; },
      rankedMatches: function () { return []; },
      questionIntent: { isLocationQuestion: function () { return true; } },
      norm: function (value) { return value.toLowerCase(); },
      stem: function (value) { return value; },
      locationMatchScore: function (entry) {
        return entry.id === 'spare' ? 10 : 0;
      }
    }
  );

  assert.strictEqual(result.isLocationQuestion, true);
  assert.strictEqual(result.matches.length, 1);
  assert.strictEqual(result.matches[0].id, 'spare');
});


test('match resolution keeps equally scored location matches ambiguous', function () {
  const w = boot();
  const resolve = w.Gregoir.askParts.matchResolution.resolveMatches;

  const first = { id: 'first', text: 'My key is in the kitchen' };
  const second = { id: 'second', text: 'My key is in the hallway' };

  const result = resolve(
    'Where is my key?',
    [first, second],
    ['key'],
    null,
    null,
    'key',
    {
      loggedOn: function () { return true; },
      textDateMatchesFilter: function () { return false; },
      includesAllTerms: function () { return true; },
      isCostQuestion: function () { return false; },
      rankedMatches: function () { return []; },
      questionIntent: { isLocationQuestion: function () { return true; } },
      norm: function (value) { return value.toLowerCase(); },
      stem: function (value) { return value; },
      locationMatchScore: function () { return 10; }
    }
  );

  assert.strictEqual(result.matches.length, 2);
});

test('results module exposes its answer handler', function () {
  const w = boot();

  assert.strictEqual(
    typeof w.Gregoir.askParts.results.answerMatches,
    'function'
  );
});


test('results module returns a clear empty-result response', function () {
  const w = boot();
  const results = w.Gregoir.askParts.results;

  const result = results.answerMatches('garden', [], {
    all: [],
    date: null,
    room: null,
    roomName: function () { return 'Notes'; },
    norm: function (q) { return q; },
    questionIntent: {
      isDirectQuestion: function () { return false; },
      isItemsQuestion: function () { return false; }
    },
    currentLocations: function () { return {}; },
    isStale: function () { return false; }
  });

  assert.strictEqual(result.missed, true);
  assert.deepStrictEqual(Array.from(result.sources), []);
  assert.ok(result.answer.includes('could not find anything'));
});


test('results module answers a direct question with one saved entry', function () {
  const w = boot();
  const entry = { id: 'direct-1', text: 'My passport is in the safe.' };

  const result = w.Gregoir.askParts.results.answerMatches(
    'What did I save?',
    [entry],
    {
      all: [entry],
      date: null,
      room: null,
      roomName: function () { return 'Notes'; },
      norm: function (q) { return q; },
      questionIntent: {
        isDirectQuestion: function () { return true; },
        isItemsQuestion: function () { return false; }
      },
      currentLocations: function () { return {}; },
      isStale: function () { return false; }
    }
  );

  assert.strictEqual(
    result.answer,
    'You saved this: My passport is in the safe.'
  );
  assert.strictEqual(result.sources[0].id, 'direct-1');
});


test('results module limits ordinary answers to five entries', function () {
  const w = boot();
  const entries = [];

  for (let i = 1; i <= 7; i++) {
    entries.push({
      id: 'entry-' + i,
      text: 'Saved item ' + i
    });
  }

  const result = w.Gregoir.askParts.results.answerMatches(
    'garden',
    entries,
    {
      all: entries,
      date: null,
      room: null,
      roomName: function () { return 'Notes'; },
      norm: function (q) { return q; },
      questionIntent: {
        isDirectQuestion: function () { return false; },
        isItemsQuestion: function () { return false; }
      },
      currentLocations: function () { return {}; },
      isStale: function () { return false; }
    }
  );

  assert.strictEqual(result.sources.length, 5);
  assert.ok(result.answer.includes('Showing the newest 5.'));
});


test('results module hides stale entries when newer entries exist', function () {
  const w = boot();
  const oldEntry = { id: 'old', text: 'Old address' };
  const newEntry = { id: 'new', text: 'New address' };

  const result = w.Gregoir.askParts.results.answerMatches(
    'address',
    [newEntry, oldEntry],
    {
      all: [newEntry, oldEntry],
      date: null,
      room: null,
      roomName: function () { return 'Notes'; },
      norm: function (q) { return q; },
      questionIntent: {
        isDirectQuestion: function () { return false; },
        isItemsQuestion: function () { return false; }
      },
      currentLocations: function () { return {}; },
      isStale: function (entry) {
        return entry.id === 'old';
      }
    }
  );

  assert.strictEqual(result.sources.length, 1);
  assert.strictEqual(result.sources[0].id, 'new');
  assert.ok(result.answer.includes('hid 1 older entry'));
});

test('date-overview module exposes both answer handlers', function () {
  const w = boot();
  const overview = w.Gregoir.askParts.dateOverview;

  assert.strictEqual(typeof overview.answerNextAppointment, 'function');
  assert.strictEqual(typeof overview.answerOverdueTasks, 'function');
});


test('date-overview identifies the next upcoming appointment', function () {
  const w = boot();
  const overview = w.Gregoir.askParts.dateOverview;

  const entry = {
    id: 'next-appointment-test',
    text: 'Dentist appointment',
    room: 'appointments',
    done: false,
    when: '2099-06-15',
    hasTime: false
  };

  const result = overview.answerNextAppointment(
    'What is my next appointment?',
    [entry],
    function (a, b) {
      return new Date(a.when) - new Date(b.when);
    }
  );

  assert.ok(result);
  assert.ok(result.answer.includes('Dentist appointment'));
  assert.strictEqual(result.sources[0].id, 'next-appointment-test');
});


test('date-overview identifies overdue unfinished tasks', function () {
  const w = boot();
  const overview = w.Gregoir.askParts.dateOverview;

  const entry = {
    id: 'overdue-task-test',
    text: 'Renew car insurance',
    room: 'todo',
    done: false,
    when: '2000-01-01',
    hasTime: false
  };

  const result = overview.answerOverdueTasks(
    'Show my overdue tasks',
    [entry],
    function (a, b) {
      return new Date(a.when) - new Date(b.when);
    }
  );

  assert.ok(result);
  assert.ok(result.answer.includes('Renew car insurance'));
  assert.strictEqual(result.sources[0].id, 'overdue-task-test');
});


test('date-overview ignores unrelated questions', function () {
  const w = boot();
  const overview = w.Gregoir.askParts.dateOverview;

  assert.strictEqual(
    overview.answerNextAppointment('What did I save?', [], function () {
      return 0;
    }),
    null
  );

  assert.strictEqual(
    overview.answerOverdueTasks('Where are my keys?', [], function () {
      return 0;
    }),
    null
  );
});

test('date-answer module exposes its public function', function () {
  const w = boot();

  assert.strictEqual(
    typeof w.Gregoir.askParts.dateAnswer.answerWhen,
    'function'
  );
});

test('date-answer module ignores unrelated questions and empty matches', function () {
  const w = boot();
  const answerWhen = w.Gregoir.askParts.dateAnswer.answerWhen;

  const helpers = {
    isWhenQuestion: function () { return false; },
    sortByWhen: function () { return 0; },
    confirmedBySig: function () { return null; },
    extractTextDate: function () { return null; }
  };

  assert.strictEqual(
    answerWhen('What did I save?', [], 'test', helpers),
    null
  );

  assert.strictEqual(
    answerWhen('When is the dentist?', [], 'test', helpers),
    null
  );
});

test('date-answer module answers from a single readable text date', function () {
  const w = boot();
  const entry = {
    id: 'date-answer-test',
    text: 'Pay the council tax on Friday',
    done: false,
    when: null
  };

  const result = w.Gregoir.askParts.dateAnswer.answerWhen(
    'When do I pay council tax?',
    [entry],
    'council tax',
    {
      isWhenQuestion: function () { return true; },
      sortByWhen: function () { return 0; },
      confirmedBySig: function () { return null; },
      extractTextDate: function () {
        return { label: 'Friday' };
      }
    }
  );

  assert.strictEqual(
    result.answer,
    'You need to pay the council tax on Friday.'
  );

  assert.strictEqual(result.sources.length, 1);
  assert.strictEqual(result.sources[0].id, 'date-answer-test');
});

test('date-answer lists multiple planned items on the same date', function () {
  const w = boot();
  const answerWhen = w.Gregoir.askParts.dateAnswer.answerWhen;

  const entries = [
    {
      id: 'boiler-task',
      text: 'Book boiler service and post the birthday parcel',
      when: '2099-06-15',
      hasTime: false,
      done: false
    },
    {
      id: 'measure-task',
      text: 'Measure the spare room for the new desk',
      when: '2099-06-15',
      hasTime: false,
      done: false
    }
  ];

  const result = answerWhen(
    'Do I have anything planned or todo next Wednesday?',
    entries,
    'next wednesday',
    {
      isWhenQuestion: function () { return true; },
      isHistoricalQuestion: function () { return false; },
      sortByWhen: function (a, b) {
        return new Date(a.when) - new Date(b.when);
      },
      confirmedBySig: function () { return null; },
      extractTextDate: function () { return null; }
    }
  );

  assert.ok(/2 items scheduled/.test(result.answer), result.answer);
  assert.ok(/book boiler service/i.test(result.answer), result.answer);
  assert.ok(/birthday parcel/i.test(result.answer), result.answer);
  assert.ok(/measure the spare room/i.test(result.answer), result.answer);
  assert.deepStrictEqual(
    Array.from(result.sources, function (entry) {
      return entry.id;
    }),
    ['boiler-task', 'measure-task']
  );
});

test('date-answer uses the creation date when asked when a note was saved', function () {
  const w = boot();
  const entry = {
    id: 'saved-note-date',
    text: 'Need to compare boiler service providers before booking',
    room: 'notes',
    created: '2026-11-16T10:00:00.000Z'
  };

  const result = w.Gregoir.askParts.dateAnswer.answerWhen(
    'When did I last save a note about comparing boiler service providers?',
    [entry],
    'boiler service',
    {
      isWhenQuestion: function () { return true; },
      isHistoricalQuestion: function () { return false; },
      sortByWhen: function () { return 0; },
      confirmedBySig: function () { return null; },
      extractTextDate: function () { return null; }
    }
  );

  assert.ok(/16 November/i.test(result.answer), result.answer);
  assert.deepStrictEqual(
    Array.from(result.sources).map(function (item) {
      return item.id;
    }),
    ['saved-note-date']
  );
});

test('Ask answers the latest date and time for a changed appointment', function () {
  const r = askWith([
    {
      id: 'changed-dentist',
      text: 'Separate dentist follow-up appointment was rescheduled from 20 November to Friday 27 November at 14:30. This is not the routine dentist check-up.',
      room: 'appointments',
      created: ago(1),
      when: '2099-11-27T14:30:00.000Z',
      hasTime: true,
      done: false
    }
  ], 'Did I change the dentist appointment? What is the latest date and time?');

  assert.ok(/27 November/i.test(r.answer), r.answer);
  assert.ok(/2:30pm/i.test(r.answer), r.answer);
  assert.deepStrictEqual(
    Array.from(r.sources).map(function (entry) {
      return entry.id;
    }),
    ['changed-dentist']
  );
});

test('Ask preserves every matching garden idea in a multiline answer', function () {
  const r = askWith([
    {
      id: 'garden-beds',
      text: 'Garden idea: build raised wooden beds along the back fence and add a small herb section',
      room: 'notes',
      created: ago(3)
    },
    {
      id: 'garden-fence',
      text: 'The garden fence needs two replacement panels',
      room: 'notes',
      created: ago(2)
    },
    {
      id: 'garden-lights',
      text: 'Garden project: add solar lights beside the path',
      room: 'notes',
      created: ago(1)
    }
  ], 'What ideas have I saved for improving the garden?');

  assert.ok(/raised wooden beds/i.test(r.answer), r.answer);
  assert.ok(/herb section/i.test(r.answer), r.answer);
  assert.ok(/replacement panels/i.test(r.answer), r.answer);
  assert.ok(/solar lights/i.test(r.answer), r.answer);

  assert.deepStrictEqual(
    Array.from(r.sources).map(function (entry) {
      return entry.id;
    }).sort(),
    ['garden-beds', 'garden-fence', 'garden-lights']
  );
});

test('Ask excludes a memory explicitly marked unrelated to the query subject', function () {
  const entries = [
    {
      id: 'lighthouse-game',
      text: 'Game idea: a one-button lighthouse keeper game. Rotate the light to guide ships through a storm.',
      room: 'ideas',
      created: ago(1)
    },
    {
      id: 'lighthouse-reading',
      text: 'Read about how lighthouse lenses work; this is unrelated to the saved lighthouse game idea',
      room: 'notes',
      created: ago(1)
    }
  ];

  const result = askWith(
    entries,
    'What was the idea I had yesterday about a game I could build?'
  );

  assert.ok(/lighthouse keeper/i.test(result.answer), result.answer);
  assert.deepStrictEqual(
    Array.from(result.sources).map(function (entry) {
      return entry.id;
    }),
    ['lighthouse-game']
  );
});

test('Ask abstains when the only matching memory explicitly says it is unrelated', function () {
  const result = askWith([
    {
      id: 'unrelated-lighthouse-reading',
      text: 'Read about how lighthouse lenses work; this is unrelated to the saved lighthouse game idea',
      room: 'notes',
      created: ago(1)
    }
  ], 'What was the idea I had yesterday about a game I could build?');

  assert.strictEqual(result.sources.length, 0);
  assert.strictEqual(result.missed, true);
  assert.ok(/could not find anything matching/i.test(result.answer));
});

test('Ask prefers an actionable memory for a household-job question', function () {
  const result = askWith([
    {
      id: 'hallway-key-location',
      text: 'Spare house key is inside the small ceramic pot in the hallway cupboard',
      room: 'notes',
      created: ago(2)
    },
    {
      id: 'hallway-light-job',
      text: 'The hallway light bulb needs replacing',
      room: 'notes',
      created: ago(1)
    }
  ], 'What household job did I save about the hallway?');

  assert.ok(/light bulb needs replacing/i.test(result.answer), result.answer);
  assert.deepStrictEqual(
    Array.from(result.sources).map(function (entry) {
      return entry.id;
    }),
    ['hallway-light-job']
  );
});

test('Ask still retrieves a location memory when the question asks where something is', function () {
  const result = askWith([
    {
      id: 'hallway-key-location',
      text: 'Spare house key is inside the small ceramic pot in the hallway cupboard',
      room: 'notes',
      created: ago(1)
    },
    {
      id: 'hallway-light-job',
      text: 'The hallway light bulb needs replacing',
      room: 'notes',
      created: ago(2)
    }
  ], 'Where is my spare house key in the hallway cupboard?');

  assert.deepStrictEqual(
    Array.from(result.sources).map(function (entry) {
      return entry.id;
    }),
    ['hallway-key-location']
  );
});

test('Ask preserves every task in a multiline scheduled-date answer', function () {
  const previousTestNow = activeTestNow;
  activeTestNow = ASK_EVALUATION_NOW;

  try {
    const r = askWith([
      {
        id: 'boiler-parcel',
        text: 'Wednesday 25 November: book boiler service and post the birthday parcel',
        room: 'todo',
        created: ago(3),
        when: '2026-11-25',
        hasTime: false,
        done: false
      },
      {
        id: 'spare-room',
        text: 'Wednesday 25 November: measure the spare room for the new desk',
        room: 'todo',
        created: ago(2),
        when: '2026-11-25',
        hasTime: false,
        done: false
      }
    ], 'Do I have anything planned or todo next Wednesday?');

    assert.ok(/book boiler service/i.test(r.answer), r.answer);
    assert.ok(/birthday parcel/i.test(r.answer), r.answer);
    assert.ok(/measure the spare room/i.test(r.answer), r.answer);

    assert.deepStrictEqual(
      Array.from(r.sources).map(function (entry) {
        return entry.id;
      }).sort(),
      ['boiler-parcel', 'spare-room']
    );
  } finally {
    activeTestNow = previousTestNow;
  }
});

test('location-answer module exposes its public function', function () {
  const w = boot();

  assert.strictEqual(
    typeof w.Gregoir.askParts.locationAnswer.answerLocation,
    'function'
  );
});


test('location-answer module answers a singular location question', function () {
  const w = boot();
  const entry = {
    id: 'keys-location',
    text: 'My spare key is in the kitchen drawer.'
  };

  const result = w.Gregoir.askParts.locationAnswer.answerLocation(
    'Where is my spare key?',
    [entry],
    true,
    w.Gregoir.askParts.text.norm
  );

  assert.strictEqual(result.answer, 'It is in the kitchen drawer.');
  assert.strictEqual(result.sources[0].id, 'keys-location');
});


test('location-answer module answers plural location questions', function () {
  const w = boot();
  const entry = {
    id: 'keys-location',
    text: 'My keys are in the kitchen drawer.'
  };

  const result = w.Gregoir.askParts.locationAnswer.answerLocation(
    'Where are my keys?',
    [entry],
    true,
    w.Gregoir.askParts.text.norm
  );

  assert.strictEqual(result.answer, 'They are in the kitchen drawer.');
  assert.strictEqual(result.sources[0].id, 'keys-location');
});


test('location-answer module does not misrepresent a singular saved item as plural', function () {
  const w = boot();
  const entry = {
    id: 'key-location',
    text: 'My spare key is in the kitchen drawer.'
  };

  const result = w.Gregoir.askParts.locationAnswer.answerLocation(
    'Where are my keys?',
    [entry],
    true,
    w.Gregoir.askParts.text.norm
  );

  assert.strictEqual(
    result.answer,
    'I found this saved item: My spare key is in the kitchen drawer.'
  );
});


test('location-answer module ignores unrelated questions and ambiguous matches', function () {
  const w = boot();
  const answerLocation = w.Gregoir.askParts.locationAnswer.answerLocation;
  const norm = w.Gregoir.askParts.text.norm;

  const first = {
    id: 'one',
    text: 'My keys are in the kitchen drawer.'
  };

  const second = {
    id: 'two',
    text: 'My wallet is in the bedroom.'
  };

  assert.strictEqual(
    answerLocation('What did I save?', [first], false, norm),
    null
  );

  assert.strictEqual(
    answerLocation('Where are my keys?', [], true, norm),
    null
  );

  assert.strictEqual(
    answerLocation('Where are my things?', [first, second], true, norm),
    null
  );
});

test('Ask retrieves a named person fact from a saved entry', function () {
  const r = askWith([
    {
      id: 'jasmine-tv',
      text: "Jasmine's favourite TV show is Friends",
      room: 'notes',
      created: '2026-11-30T12:00:00.000Z'
    }
  ], "What is Jasmine's favourite TV show?");

  assert.ok(/Jasmine's favourite TV show is Friends/i.test(r.answer), r.answer);
  assert.deepStrictEqual(
    Array.prototype.map.call(r.sources, function (entry) {
      return entry.id;
    }),
    ['jasmine-tv']
  );
});

test('Ask retrieves a three-part named persons exact attribute without mixing other facts', function () {
  const r = askWith([
    {
      id: 'berg-food-current',
      text: "van der Berg's favourite food is pizza",
      room: 'notes',
      created: '2026-11-30T12:00:00.000Z'
    },
    {
      id: 'berg-food-previous',
      text: "van der Berg's favourite food is pasta",
      room: 'notes',
      created: '2026-11-20T12:00:00.000Z'
    },
    {
      id: 'berg-colour',
      text: "van der Berg's favourite colour is blue",
      room: 'notes',
      created: '2026-11-29T12:00:00.000Z'
    },
    {
      id: 'different-person-food',
      text: "Berg's favourite food is curry",
      room: 'notes',
      created: '2026-12-01T12:00:00.000Z'
    }
  ], "What is van der Berg's favourite food?");

  assert.ok(
    /van der Berg's favourite food is pizza/i.test(r.answer),
    r.answer
  );

  assert.ok(/earlier entry recorded pasta/i.test(r.answer), r.answer);

  assert.deepStrictEqual(
    Array.prototype.map.call(r.sources, function (entry) {
      return entry.id;
    }),
    ['berg-food-current', 'berg-food-previous']
  );
});

test('Ask reports the latest person fact and its earlier value', function () {
  const r = askWith([
    {
      id: 'jasmine-current',
      text: "Jasmine's favourite TV show is Friends",
      room: 'notes',
      created: '2026-11-30T12:00:00.000Z'
    },
    {
      id: 'jasmine-previous',
      text: "Jasmine's favourite TV show is The Office",
      room: 'notes',
      created: '2026-11-20T12:00:00.000Z'
    }
  ], "What is Jasmine's favourite TV show?");

  assert.ok(/latest saved entry says Jasmine's favourite TV show is Friends/i.test(r.answer), r.answer);
  assert.ok(/earlier entry recorded The Office/i.test(r.answer), r.answer);

  assert.deepStrictEqual(
    Array.prototype.map.call(r.sources, function (entry) {
      return entry.id;
    }),
    ['jasmine-current', 'jasmine-previous']
  );
});

test('Ask retrieves a persons preference across different wording and unrelated entries', function () {
  const r = askWith([
    {
      id: 'jasmine-favourite-tv',
      text: "Jasmine's favourite TV show is Friends",
      room: 'notes',
      created: '2026-11-30T12:00:00.000Z'
    },
    {
      id: 'jasmine-loves-gardening',
      text: 'Jasmine loves gardening',
      room: 'notes',
      created: '2026-11-29T12:00:00.000Z'
    },
    {
      id: 'jasmine-enjoys-painting',
      text: 'Jasmine enjoys painting',
      room: 'ideas',
      created: '2026-11-20T12:00:00.000Z'
    },
    {
      id: 'noah-loves-gardening',
      text: 'Noah loves gardening',
      room: 'notes',
      created: '2026-11-30T13:00:00.000Z'
    }
  ], 'What does Jasmine like?');

  assert.ok(/Jasmine likes gardening/i.test(r.answer), r.answer);
  assert.ok(/earlier entry recorded painting/i.test(r.answer), r.answer);

  assert.deepStrictEqual(
    Array.prototype.map.call(r.sources, function (entry) {
      return entry.id;
    }),
    ['jasmine-loves-gardening', 'jasmine-enjoys-painting']
  );
});

test('Ask retrieves an earlier person preference when asked what they used to like', function () {
  const r = askWith([
    {
      id: 'jasmine-gardening',
      text: 'Jasmine loves gardening',
      room: 'notes',
      created: '2026-11-30T12:00:00.000Z'
    },
    {
      id: 'jasmine-painting',
      text: 'Jasmine enjoys painting',
      room: 'notes',
      created: '2026-11-20T12:00:00.000Z'
    }
  ], 'What did Jasmine used to like?');

  assert.ok(/earlier saved entry says Jasmine liked painting/i.test(r.answer), r.answer);
  assert.deepStrictEqual(
    Array.prototype.map.call(r.sources, function (entry) {
      return entry.id;
    }),
    ['jasmine-painting']
  );
});

test('Ask retrieves the previous value of a named person attribute', function () {
  const r = askWith([
    {
      id: 'jasmine-tv-current',
      text: "Jasmine's favourite TV show is Friends",
      room: 'notes',
      created: '2026-11-30T12:00:00.000Z'
    },
    {
      id: 'jasmine-tv-previous',
      text: "Jasmine's favourite TV show is The Office",
      room: 'notes',
      created: '2026-11-20T12:00:00.000Z'
    }
  ], "What was Jasmine's previous favourite TV show?");

  assert.ok(/Jasmine's favourite TV show was The Office/i.test(r.answer), r.answer);
  assert.deepStrictEqual(
    Array.prototype.map.call(r.sources, function (entry) {
      return entry.id;
    }),
    ['jasmine-tv-previous']
  );
});

test('Ask compares dated person preferences when asked whether they changed', function () {
  const r = askWith([
    {
      id: 'jasmine-gardening-current',
      text: 'Jasmine loves gardening',
      room: 'notes',
      created: '2026-11-30T12:00:00.000Z'
    },
    {
      id: 'jasmine-painting-previous',
      text: 'Jasmine enjoys painting',
      room: 'notes',
      created: '2026-11-20T12:00:00.000Z'
    }
  ], "Has Jasmine's preference changed?");

  assert.ok(/changed from painting to gardening/i.test(r.answer), r.answer);
  assert.deepStrictEqual(
    Array.prototype.map.call(r.sources, function (entry) {
      return entry.id;
    }),
    ['jasmine-gardening-current', 'jasmine-painting-previous']
  );
});

test('Ask does not claim a person preference changed when only one value is saved', function () {
  const r = askWith([
    {
      id: 'jasmine-gardening-only',
      text: 'Jasmine loves gardening',
      room: 'notes',
      created: '2026-11-30T12:00:00.000Z'
    }
  ], "Has Jasmine's preference changed?");

  assert.ok(/cannot establish whether the preference changed/i.test(r.answer), r.answer);
  assert.deepStrictEqual(
    Array.prototype.map.call(r.sources, function (entry) {
      return entry.id;
    }),
    ['jasmine-gardening-only']
  );
});

test('Ask does not invent an earlier person preference when no earlier value exists', function () {
  const r = askWith([
    {
      id: 'jasmine-gardening-only',
      text: 'Jasmine loves gardening',
      room: 'notes',
      created: '2026-11-30T12:00:00.000Z'
    }
  ], 'What did Jasmine used to like?');

  assert.ok(/could not find an earlier different saved value/i.test(r.answer), r.answer);
  assert.strictEqual(r.sources.length, 1);
  assert.strictEqual(r.sources[0].id, 'jasmine-gardening-only');
});

test('Ask retrieves a saved relationship about a named person', function () {
  const r = askWith([
    {
      id: 'jasmine-relationship',
      text: 'Jasmine is my sister',
      room: 'notes',
      created: '2026-11-30T12:00:00.000Z'
    }
  ], 'Who is Jasmine to me?');

  assert.ok(/describes Jasmine as "my sister"/i.test(r.answer), r.answer);
  assert.strictEqual(r.sources[0].id, 'jasmine-relationship');
});

test('Ask refuses to choose between conflicting person facts saved at the same time', function () {
  const created = '2026-11-30T12:00:00.000Z';

  const r = askWith([
    {
      id: 'jasmine-friends',
      text: "Jasmine's favourite TV show is Friends",
      room: 'notes',
      created: created
    },
    {
      id: 'jasmine-office',
      text: "Jasmine's favourite TV show is The Office",
      room: 'notes',
      created: created
    }
  ], "What is Jasmine's favourite TV show?");

  assert.ok(/conflicting saved facts/i.test(r.answer), r.answer);
  assert.strictEqual(r.sources.length, 2);
});

test('person fact extraction recognises natural preference wording', function () {
  const w = boot({});
  const people = w.Gregoir.askParts.people;

  const fan = people.extractPersonFact(
    'Jasmine is a fan of Friends'
  );

  const into = people.extractPersonFact(
    'Jasmine is really into gardening'
  );

  const keen = people.extractPersonFact(
    'Jasmine is keen on painting'
  );

  const fond = people.extractPersonFact(
    'Jasmine is fond of baking'
  );

  const contraction = people.extractPersonFact(
    "Jasmine's into gardening"
  );

  [fan, into, keen, fond, contraction].forEach(function (fact) {
    assert.ok(fact, 'Expected a preference fact to be extracted');
    assert.strictEqual(fact.person, 'Jasmine');
    assert.strictEqual(fact.attribute, 'likes');
    assert.strictEqual(fact.kind, 'likes');
  });

  assert.strictEqual(fan.value, 'Friends');
  assert.strictEqual(into.value, 'gardening');
  assert.strictEqual(keen.value, 'painting');
  assert.strictEqual(fond.value, 'baking');
  assert.strictEqual(contraction.value, 'gardening');
});

test('person fact extraction recognises compact possessive attribute notes', function () {
  const w = boot({});
  const people = w.Gregoir.askParts.people;

  const fact = people.extractPersonFact(
    "Jasmine's favourite TV show: Friends"
  );

  assert.ok(fact);
  assert.strictEqual(fact.person, 'Jasmine');
  assert.strictEqual(fact.attribute, 'favourite TV show');
  assert.strictEqual(fact.value, 'Friends');
  assert.strictEqual(fact.kind, 'attribute');
});

test('Ask retrieves a preference recorded with natural wording', function () {
  const r = askWith([
    {
      id: 'jasmine-fan-friends',
      text: 'Jasmine is a fan of Friends',
      room: 'notes',
      created: '2026-11-30T12:00:00.000Z'
    }
  ], 'What does Jasmine like?');

  assert.ok(/Jasmine likes Friends/i.test(r.answer), r.answer);
  assert.deepStrictEqual(
    Array.prototype.map.call(r.sources, function (entry) {
      return entry.id;
    }),
    ['jasmine-fan-friends']
  );
});

test('Ask retrieves a compact person attribute note', function () {
  const r = askWith([
    {
      id: 'jasmine-tv-compact',
      text: "Jasmine's favourite TV show: Friends",
      room: 'notes',
      created: '2026-11-30T12:00:00.000Z'
    }
  ], "What is Jasmine's favourite TV show?");

  assert.ok(/favourite TV show is Friends/i.test(r.answer), r.answer);
  assert.strictEqual(r.sources.length, 1);
  assert.strictEqual(r.sources[0].id, 'jasmine-tv-compact');
});

test('person fact extraction rejects unrelated descriptive wording', function () {
  const w = boot({});
  const people = w.Gregoir.askParts.people;

  assert.strictEqual(
    people.extractPersonFact('Jasmine is in the garden'),
    null
  );

  assert.strictEqual(
    people.extractPersonFact('Jasmine does not like gardening'),
    null
  );
});

test('person fact extraction supports compound and multi-part names', function () {
  const w = boot({});
  const people = w.Gregoir.askParts.people;

  const cases = [
    {
      text: "Jean-Luc's favourite food is pizza",
      person: 'Jean-Luc',
      value: 'pizza'
    },
    {
      text: "O'Brien likes gardening",
      person: "O'Brien",
      value: 'gardening'
    },
    {
      text: 'van der Berg is my neighbour',
      person: 'van der Berg',
      value: 'my neighbour'
    }
  ];

  cases.forEach(function (item) {
    const fact = people.extractPersonFact(item.text);

    assert.ok(fact, item.text);
    assert.strictEqual(fact.person, item.person);
    assert.strictEqual(fact.value, item.value);
  });
});

test('person fact extraction rejects common non-person subjects', function () {
  const w = boot({});
  const people = w.Gregoir.askParts.people;

  const cases = [
    "Today's weather is sunny",
    "The car's engine is noisy",
    "The house's garden is large",
    "Tomorrow's appointment is at noon",
    "The computer's screen is broken"
  ];

  cases.forEach(function (text) {
    assert.strictEqual(
      people.extractPersonFact(text),
      null,
      'Should not extract a person fact from: ' + text
    );
  });
});

test('person fact extraction handles straight and curly apostrophes', function () {
  const w = boot({});
  const people = w.Gregoir.askParts.people;

  const straight = people.extractPersonFact(
    "Jasmine's favourite TV show is Friends"
  );

  const curly = people.extractPersonFact(
    'Jasmine’s favourite TV show is Friends'
  );

  assert.ok(straight);
  assert.ok(curly);
  assert.strictEqual(straight.person, 'Jasmine');
  assert.strictEqual(curly.person, 'Jasmine');
  assert.strictEqual(straight.value, 'Friends');
  assert.strictEqual(curly.value, 'Friends');
});

test('person extraction handles curly apostrophes in second name parts', function () {
  const w = boot({});
  const people = w.Gregoir.askParts.people;

  assert.strictEqual(
    people.extractForPerson('The parcel is for Jean O’Neil tomorrow'),
    'Jean O’Neil'
  );
});

test('person name question matching retains supported question forms', function () {
  const w = boot({});
  const people = w.Gregoir.askParts.people;

  [
    'What is the dentist called?',
    'What was the person called?',
    'What is the dentist name?',
    'What is the name of the dentist?',
    'What is Jasmine name?'
  ].forEach(function (question) {
    assert.strictEqual(
      people.isNameQuestion(question),
      true,
      question
    );
  });
});

test('person name question matching rejects unrelated questions', function () {
  const w = boot({});
  const people = w.Gregoir.askParts.people;

  [
    'Who is waiting for the train?',
    'Where is the dentist?',
    'What time is the appointment?',
    'Who is going to the shop?'
  ].forEach(function (question) {
    assert.strictEqual(
      people.isNameQuestion(question),
      false,
      question
    );
  });
});

test('person fact extraction does not confuse different people or attributes', function () {
  const w = boot({});
  const people = w.Gregoir.askParts.people;

  const jasmine = people.extractPersonFact(
    "Jasmine's favourite TV show is Friends"
  );

  const relationship = people.extractPersonFact(
    'Jasmine is my sister'
  );

  const preference = people.extractPersonFact(
    'Jasmine likes gardening'
  );

  assert.strictEqual(jasmine.person, 'Jasmine');
  assert.strictEqual(jasmine.attribute, 'favourite TV show');
  assert.strictEqual(jasmine.value, 'Friends');
  assert.strictEqual(jasmine.kind, 'attribute');

  assert.strictEqual(relationship.attribute, 'relationship');
  assert.strictEqual(relationship.value, 'my sister');
  assert.strictEqual(relationship.kind, 'relationship');

  assert.strictEqual(preference.attribute, 'likes');
  assert.strictEqual(preference.value, 'gardening');
  assert.strictEqual(preference.kind, 'likes');
});

test('person-answer module exposes both answer handlers', function () {
  const w = boot();
  const answers = w.Gregoir.askParts.personAnswer;

  assert.strictEqual(
    typeof answers.answerWhoSomethingIsFor,
    'function'
  );

  assert.strictEqual(
    typeof answers.answerCalledName,
    'function'
  );
});


test('person-answer module identifies one recipient without changing its source', function () {
  const w = boot();
  const answers = w.Gregoir.askParts.personAnswer;

  const entry = {
    id: 'recipient-test',
    text: 'The parcel is for Jasmine Smith'
  };

  const result = answers.answerWhoSomethingIsFor(
    'Who is the parcel for?',
    [entry]
  );

  assert.strictEqual(
    result.answer,
    'It looks like it is for Jasmine Smith.'
  );

  assert.strictEqual(result.sources.length, 1);
  assert.strictEqual(result.sources[0].id, 'recipient-test');
});

test('Ask answers both the gift and recipient in a combined question', function () {
  const r = askWith([
    {
      id: 'birthday-gift',
      text: "Jasmine's birthday present: silver star necklace",
      room: 'wishlist',
      created: ago(1)
    }
  ], 'Which birthday present did I choose, and who was it for?');

  assert.ok(/silver star necklace/i.test(r.answer), r.answer);
  assert.ok(/Jasmine/i.test(r.answer), r.answer);
  assert.deepStrictEqual(
    Array.from(r.sources).map(function (entry) {
      return entry.id;
    }),
    ['birthday-gift']
  );
});

test('person-answer module identifies a called name from its saved entry', function () {
  const w = boot();
  const answers = w.Gregoir.askParts.personAnswer;

  const entry = {
    id: 'called-name-test',
    text: 'The dentist is called Dr Smith.'
  };

  const result = answers.answerCalledName(
    'What is the dentist called?',
    [entry]
  );

  assert.strictEqual(
    result.answer,
    'The dentist is called Dr Smith.'
  );

  assert.strictEqual(result.sources.length, 1);
  assert.strictEqual(result.sources[0].id, 'called-name-test');
});

function makeAnswerFlowContext(overrides) {
  const calls = [];

  const handlers = {
    structured: function () { calls.push('structured'); return null; },
    nextAppointment: function () { calls.push('nextAppointment'); return null; },
    overdue: function () { calls.push('overdue'); return null; },
    when: function () { calls.push('when'); return null; },
    whoFor: function () { calls.push('whoFor'); return null; },
    location: function () { calls.push('location'); return null; },
    calledName: function () { calls.push('calledName'); return null; },
    personFact: function () { calls.push('personFact'); return null; },    
    cost: function () { calls.push('cost'); return { answer: 'cost' }; },
    fallback: function (q, matches) {
      calls.push('fallback');
      return { answer: 'fallback', matches: matches };
    }
  };

  Object.keys(overrides || {}).forEach(function (key) {
    handlers[key] = overrides[key];
  });

  return {
    calls: calls,
    handlers: handlers,
    sortNewest: function (a, b) {
      return b.created - a.created;
    },
    isCostQuestion: function () {
      return false;
    }
  };
}

test('answer-flow module exposes its resolve function', function () {
  const w = boot();

  assert.strictEqual(
    typeof w.Gregoir.askParts.answerFlow.resolve,
    'function'
  );
});

test('answer-flow stops at the first successful handler', function () {
  const w = boot();
  const context = makeAnswerFlowContext({
    structured: function () {
      context.calls.push('structured');
      return { answer: 'structured' };
    }
  });

  const result = w.Gregoir.askParts.answerFlow.resolve(
    'What did I save?',
    [],
    context
  );

  assert.strictEqual(result.answer, 'structured');
  assert.deepStrictEqual(context.calls, ['structured']);
});

test('answer-flow preserves the complete answer-handler order', function () {
  const w = boot();
  const context = makeAnswerFlowContext();

  w.Gregoir.askParts.answerFlow.resolve(
    'What did I save?',
    [],
    context
  );

  assert.deepStrictEqual(context.calls, [
    'structured',
    'nextAppointment',
    'overdue',
    'when',
    'whoFor',
    'location',
    'calledName',
    'personFact',
    'fallback'
  ]);
});

test('answer-flow checks cost answers before general fallback', function () {
  const w = boot();
  const context = makeAnswerFlowContext();

  context.isCostQuestion = function () {
    return true;
  };

  const result = w.Gregoir.askParts.answerFlow.resolve(
    'How much did it cost?',
    [],
    context
  );

  assert.strictEqual(result.answer, 'cost');

  assert.strictEqual(
    context.calls[context.calls.length - 1],
    'cost'
  );

  assert.strictEqual(
    context.calls.indexOf('fallback'),
    -1
  );
});

test('answer-flow sorts matches before passing them to fallback', function () {
  const w = boot();
  const context = makeAnswerFlowContext();

  const entries = [
    { id: 'old', created: 1 },
    { id: 'new', created: 3 },
    { id: 'middle', created: 2 }
  ];

  const result = w.Gregoir.askParts.answerFlow.resolve(
    'What did I save?',
    entries,
    context
  );

  assert.strictEqual(result.answer, 'fallback');

  assert.deepStrictEqual(
    result.matches.map(function (entry) {
      return entry.id;
    }),
    ['new', 'middle', 'old']
  );
});


test('answer-flow dispatches successfully through every ordered handler', function () {
  const w = boot();

  const order = [
    'structured',
    'nextAppointment',
    'overdue',
    'when',
    'whoFor',
    'location',
    'calledName',
    'personFact'
  ];

  order.forEach(function (name, index) {
    const context = makeAnswerFlowContext();
    const marker = { answer: name };

    context.handlers[name] = function () {
      context.calls.push(name);
      return marker;
    };

    const result = w.Gregoir.askParts.answerFlow.resolve(
      'test question',
      [],
      context
    );

    assert.strictEqual(result, marker);
    assert.deepStrictEqual(
      context.calls,
      order.slice(0, index + 1)
    );
  });
});


test('answer-flow safely skips an unavailable optional handler', function () {
  const w = boot();
  const context = makeAnswerFlowContext();

  delete context.handlers.nextAppointment;

  w.Gregoir.askParts.answerFlow.resolve(
    'test question',
    [],
    context
  );

  assert.deepStrictEqual(context.calls, [
    'structured',
    'overdue',
    'when',
    'whoFor',
    'location',
    'calledName',
    'personFact',
    'fallback'
  ]);
});


test('answer-flow continues when a handler returns undefined', function () {
  const w = boot();
  const context = makeAnswerFlowContext();

  context.handlers.structured = function () {
    context.calls.push('structured');
    return undefined;
  };

  const result = w.Gregoir.askParts.answerFlow.resolve(
    'test question',
    [],
    context
  );

  assert.strictEqual(result.answer, 'fallback');
  assert.ok(context.calls.includes('nextAppointment'));
});


test('answer-flow continues when a handler returns false', function () {
  const w = boot();
  const context = makeAnswerFlowContext();

  context.handlers.structured = function () {
    context.calls.push('structured');
    return false;
  };

  const result = w.Gregoir.askParts.answerFlow.resolve(
    'test question',
    [],
    context
  );

  assert.strictEqual(result.answer, 'fallback');
});


test('answer-flow passes the original question and matches to handlers', function () {
  const w = boot();
  const context = makeAnswerFlowContext();

  const entries = [
    { id: 'one', created: 1 }
  ];

  let receivedQuestion = null;
  let receivedMatches = null;

  context.handlers.structured = function (q, matches) {
    receivedQuestion = q;
    receivedMatches = matches;
    return { answer: 'captured' };
  };

  w.Gregoir.askParts.answerFlow.resolve(
    'Where did I put my keys?',
    entries,
    context
  );

  assert.strictEqual(
    receivedQuestion,
    'Where did I put my keys?'
  );

  assert.strictEqual(receivedMatches, entries);
});


test('answer-flow does not reorder matches after an early answer', function () {
  const w = boot();
  const context = makeAnswerFlowContext();

  const entries = [
    { id: 'old', created: 1 },
    { id: 'new', created: 3 },
    { id: 'middle', created: 2 }
  ];

  context.handlers.structured = function () {
    return { answer: 'found' };
  };

  w.Gregoir.askParts.answerFlow.resolve(
    'test question',
    entries,
    context
  );

  assert.deepStrictEqual(
    entries.map(function (entry) {
      return entry.id;
    }),
    ['old', 'new', 'middle']
  );
});


test('answer-flow passes sorted matches and question to cost handler', function () {
  const w = boot();
  const context = makeAnswerFlowContext();

  const entries = [
    { id: 'old', created: 1 },
    { id: 'new', created: 3 },
    { id: 'middle', created: 2 }
  ];

  let receivedQuestion = null;
  let receivedMatches = null;

  context.isCostQuestion = function () {
    return true;
  };

  context.handlers.cost = function (q, matches) {
    receivedQuestion = q;
    receivedMatches = matches;
    return { answer: 'cost' };
  };

  w.Gregoir.askParts.answerFlow.resolve(
    'How much did the dentist cost?',
    entries,
    context
  );

  assert.strictEqual(
    receivedQuestion,
    'How much did the dentist cost?'
  );

  assert.deepStrictEqual(
    receivedMatches.map(function (entry) {
      return entry.id;
    }),
    ['new', 'middle', 'old']
  );
});


test('answer-flow passes the original question to general fallback', function () {
  const w = boot();
  const context = makeAnswerFlowContext();

  let receivedQuestion = null;

  context.handlers.fallback = function (q, matches) {
    receivedQuestion = q;
    return { answer: 'fallback', matches: matches };
  };

  const result = w.Gregoir.askParts.answerFlow.resolve(
    'What did I save about the garden?',
    [],
    context
  );

  assert.strictEqual(
    receivedQuestion,
    'What did I save about the garden?'
  );

  assert.strictEqual(result.answer, 'fallback');
});

test('archive persistence boundary keeps the legacy store active and exposes IndexedDB only as a candidate', function () {
  const w = boot();
  const legacyStore = {
    data: function () {},
    save: function () {},
    exportJSON: function () {},
    importJSON: function () {},
    createConversation: function () {},
    addMessage: function () {},
    updateConversation: function () {},
    importConversations: function () {}
  };

  const repository = {
    loadAll: function () {},
    loadRuntimeState: function () {},
    commitRuntimeState: function () {},
    loadConversation: function () {},
    replaceConversation: function () {},
    deleteConversation: function () {}
  };

  const boundary =
    w.Gregoir.archivePersistenceBoundary.create({
      legacyStore: legacyStore,
      indexedDBRepository: repository
    });

  assert.strictEqual(
    boundary.getActiveProvider(),
    'legacy-localstorage'
  );

  assert.strictEqual(
    boundary.getLegacyStore(),
    legacyStore
  );

  assert.strictEqual(
    boundary.getIndexedDBRepository(),
    repository
  );

  const status = boundary.status();

  assert.strictEqual(
    status.activeProvider,
    'legacy-localstorage'
  );
  assert.strictEqual(
    status.indexedDBCandidateAvailable,
    true
  );
  assert.strictEqual(status.indexedDBActive, false);

  const preflight = boundary.activationPreflight();

  assert.strictEqual(preflight.ok, false);
  assert.strictEqual(
    preflight.reason,
    'production-integration-incomplete'
  );

  assert.strictEqual(preflight.blockers.length, 4);
});

test('archive persistence boundary rejects incomplete legacy stores and incompatible repositories', function () {
  const w = boot();

  assert.throws(function () {
    w.Gregoir.archivePersistenceBoundary.create({
      legacyStore: {}
    });
  }, /compatible legacy store is required/);

  const legacyStore = {
    data: function () {},
    save: function () {},
    exportJSON: function () {},
    importJSON: function () {},
    createConversation: function () {},
    addMessage: function () {},
    updateConversation: function () {},
    importConversations: function () {}
  };

  assert.throws(function () {
    w.Gregoir.archivePersistenceBoundary.create({
      legacyStore: legacyStore,
      indexedDBRepository: {}
    });
  }, /IndexedDB repository is incompatible/);
});

test('archive persistence boundary remains usable without an IndexedDB candidate', function () {
  const w = boot();

  const legacyStore = {
    data: function () {},
    save: function () {},
    exportJSON: function () {},
    importJSON: function () {},
    createConversation: function () {},
    addMessage: function () {},
    updateConversation: function () {},
    importConversations: function () {}
  };

  const boundary =
    w.Gregoir.archivePersistenceBoundary.create({
      legacyStore: legacyStore
    });

  assert.strictEqual(
    boundary.getActiveProvider(),
    'legacy-localstorage'
  );

  assert.strictEqual(
    boundary.getIndexedDBRepository(),
    null
  );

  const status = boundary.status();

  assert.strictEqual(
    status.activeProvider,
    'legacy-localstorage'
  );
  assert.strictEqual(
    status.indexedDBCandidateAvailable,
    false
  );
  assert.strictEqual(status.indexedDBActive, false);

  assert.strictEqual(
    boundary.activationPreflight().ok,
    false
  );
});


test('portable archive backup creates and verifies a dual-store envelope', async function () {
  const w = boot();
  const datasetId = '123e4567-e89b-42d3-a456-426614174000';

  const application = {
    schemaVersion: 3,
    datasetId: datasetId,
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

  const store = {
    getPortableBackupSnapshot: function () {
      return {
        ok: true,
        datasetId: datasetId,
        application: application
      };
    }
  };

  const repository = {
    loadState: function () {
      return Promise.resolve({
        conversations: [],
        messages: [],
        metadata: []
      });
    }
  };

  const service = w.Gregoir.archiveBackup.create({
    legacyStore: store,
    indexedDBRepository: repository
  });

  const result = await service.create();

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.datasetId, datasetId);
  assert.strictEqual(result.conversationCount, 0);
  assert.strictEqual(result.messageCount, 0);
  assert.strictEqual(result.metadataCount, 0);

  const verified = await service.validate(result.backup);

  assert.strictEqual(verified.ok, true);
  assert.strictEqual(verified.datasetId, datasetId);
  assert.strictEqual(result.backup.format, 'gregoir-portable-backup');
  assert.strictEqual(result.backup.formatVersion, 1);
  assert.strictEqual(result.backup.integrity.algorithm, 'sha512');
});

test('portable archive backup rejects different application and IndexedDB conversations', async function () {
  const w = boot();
  const datasetId = '123e4567-e89b-42d3-a456-426614174000';

  const store = {
    getPortableBackupSnapshot: function () {
      return {
        ok: true,
        datasetId: datasetId,
        application: {
          schemaVersion: 3,
          datasetId: datasetId,
          conversations: [{
            id: 'application-only-conversation'
          }],
          messages: [],
          memories: [],
          memorySources: [],
          memoryRelations: []
        }
      };
    }
  };

  const repository = {
    loadState: function () {
      return Promise.resolve({
        conversations: [],
        messages: [],
        metadata: []
      });
    }
  };

  const service = w.Gregoir.archiveBackup.create({
    legacyStore: store,
    indexedDBRepository: repository
  });

  const result = await service.create();

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'backup-creation-failed'
  );
});

test('portable archive backup rejects mismatched dataset identities', async function () {
  const w = boot();

  const store = {
    getPortableBackupSnapshot: function () {
      return {
        ok: true,
        datasetId: '123e4567-e89b-42d3-a456-426614174000',
        application: {
          schemaVersion: 3,
          datasetId: '123e4567-e89b-42d3-a456-426614174001',
          conversations: [],
          messages: [],
          memories: [],
          memorySources: [],
          memoryRelations: []
        }
      };
    }
  };

  const repository = {
    loadState: function () {
      return Promise.resolve({
        conversations: [],
        messages: [],
        metadata: []
      });
    }
  };

  const service = w.Gregoir.archiveBackup.create({
    legacyStore: store,
    indexedDBRepository: repository
  });

  const result = await service.create();

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'backup-creation-failed');
});

test('portable archive backup rejects an invalid IndexedDB archive before producing a backup', async function () {
  const w = boot();
  const datasetId = '123e4567-e89b-42d3-a456-426614174000';

  const store = {
    getPortableBackupSnapshot: function () {
      return {
        ok: true,
        datasetId: datasetId,
        application: {
          schemaVersion: 3,
          datasetId: datasetId,
          conversations: [],
          messages: [],
          memories: [],
          memorySources: [],
          memoryRelations: []
        }
      };
    }
  };

  const repository = {
    loadState: function () {
      return Promise.resolve({
        conversations: [],
        messages: [{
          id: 'orphan-message',
          conversationId: 'missing-conversation'
        }],
        metadata: []
      });
    }
  };

  const service = w.Gregoir.archiveBackup.create({
    legacyStore: store,
    indexedDBRepository: repository
  });

  const result = await service.create();

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'backup-creation-failed');
});

test('portable archive backup detects changes to a signed backup', async function () {
  const w = boot();
  const datasetId = '123e4567-e89b-42d3-a456-426614174000';

  const store = {
    getPortableBackupSnapshot: function () {
      return {
        ok: true,
        datasetId: datasetId,
        application: {
          schemaVersion: 3,
          datasetId: datasetId,
          conversations: [],
          messages: [],
          memories: [],
          memorySources: [],
          memoryRelations: []
        }
      };
    }
  };

  const repository = {
    loadState: function () {
      return Promise.resolve({
        conversations: [],
        messages: [],
        metadata: []
      });
    }
  };

  const service = w.Gregoir.archiveBackup.create({
    legacyStore: store,
    indexedDBRepository: repository
  });

  const result = await service.create();

  assert.strictEqual(result.ok, true);

  result.backup.archive.messages.push({
    id: 'tampered-message',
    conversationId: 'missing-conversation'
  });

  const verified = await service.validate(result.backup);

  assert.strictEqual(verified.ok, false);
});

test('portable archive backup serializes and parses a verified backup', async function () {
  const w = boot();
  const datasetId = '123e4567-e89b-42d3-a456-426614174000';

  const store = {
    getPortableBackupSnapshot: function () {
      return {
        ok: true,
        datasetId: datasetId,
        application: {
          schemaVersion: 3,
          datasetId: datasetId,
          conversations: [],
          messages: [],
          memories: [],
          memorySources: [],
          memoryRelations: []
        }
      };
    }
  };

  const repository = {
    loadState: function () {
      return Promise.resolve({
        conversations: [],
        messages: [],
        metadata: []
      });
    }
  };

  const service = w.Gregoir.archiveBackup.create({
    legacyStore: store,
    indexedDBRepository: repository
  });

  const created = await service.create();

  assert.strictEqual(created.ok, true);

  const serialized = await w.Gregoir.archiveBackup.serialize(
    created.backup
  );

  assert.strictEqual(serialized.ok, true);
  assert.strictEqual(typeof serialized.text, 'string');
  assert.strictEqual(
    serialized.datasetId,
    datasetId
  );

  const parsed = await w.Gregoir.archiveBackup.parse(serialized.text);

  assert.strictEqual(parsed.ok, true);
  assert.strictEqual(parsed.datasetId, datasetId);
  assert.strictEqual(
    w.Gregoir.archiveIntegrity.canonicalize(parsed.backup),
    w.Gregoir.archiveIntegrity.canonicalize(created.backup)
  );
});


test('portable backup coordinator migrates and verifies the archive before serialization', async function () {
  const w = boot();
  const datasetId = '123e4567-e89b-42d3-a456-426614174000';

  const application = {
    schemaVersion: 3,
    datasetId: datasetId,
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

  const archivePayload = {
    datasetId: datasetId,
    conversations: [],
    messages: []
  };

  let state = {
    conversations: [],
    messages: [],
    metadata: []
  };

  let importCalls = 0;

  function cloneInWindow(value) {
    w.__portableBackupClone = value;

    const cloned = vm.runInContext(
      'JSON.parse(JSON.stringify(__portableBackupClone))',
      w
    );

    delete w.__portableBackupClone;

    return cloned;
  }

  const repository = {
    loadAll: function () {
      return Promise.resolve({
        conversations: state.conversations,
        messages: state.messages
      });
    },

    loadState: function() {
      return Promise.resolve(
        cloneInWindow(state)
      );
    },

    getMetadata: function () {
      const record = state.metadata.filter(function (item) {
        return item.key === 'archive';
      })[0];

      return Promise.resolve(record ? record.value : null);
    },

    importSnapshot: function (
      conversations,
      messages,
      metadata
    ) {
      importCalls++;

      state = {
        conversations: cloneInWindow(conversations),
        messages: cloneInWindow(messages),
        metadata: [{
          key: 'archive',
          value: cloneInWindow(metadata)
        }]
      };

      return Promise.resolve({
        ok: true,
        imported: true
      });
    }
  };

  const legacyStore = {
    getArchiveSnapshot: function () {
      return {
        ok: true,
        formatVersion: 1,
        datasetId: datasetId,
        conversations: [],
        messages: [],
        conversationCount: 0,
        messageCount: 0,
        sourceCanonicalJSON:
          w.Gregoir.archiveIntegrity.canonicalize(
            archivePayload
          )
      };
    },

    getPortableBackupSnapshot: function () {
      return {
        ok: true,
        datasetId: datasetId,
        application: application
      };
    }
  };

  const service = w.Gregoir.portableBackup.create({
    legacyStore: legacyStore,
    indexedDBRepository: repository
  });

  const result = await service.create();

  assert.strictEqual(
    result.ok,
    true,
    'Portable backup coordinator failure: ' +
      JSON.stringify({
        result: result,
        metadata: state.metadata,
        proofValid: state.metadata.length === 1 &&
          w.Gregoir.archiveValidation.validMigrationProof(
            state.metadata[0].value
          )
      })
  );
  assert.strictEqual(result.datasetId, datasetId);
  assert.strictEqual(result.formatVersion, 1);
  assert.strictEqual(result.migration.imported, true);
  assert.strictEqual(importCalls, 1);
  assert.strictEqual(result.conversationCount, 0);
  assert.strictEqual(result.messageCount, 0);

  const parsed = await w.Gregoir.archiveBackup.parse(
    result.text
  );

  assert.strictEqual(parsed.ok, true);
  assert.strictEqual(parsed.backup.datasetId, datasetId);
  assert.strictEqual(parsed.backup.archive.metadata.length, 1);
});

test('portable backup coordinator creates a fresh verified repository for every changed export', async function () {
  const w = boot();
  const datasetId = '123e4567-e89b-42d3-a456-426614174000';

  let conversationTitle = 'First export';
  let repositoryCreations = 0;
  let repositoryDestructions = 0;
  let importCalls = 0;

  function currentConversation() {
    return {
      id: 'con_repeat_portable_export',
      title: conversationTitle,
      origin: {
        type: 'gregoir_native',
        sourceId: null,
        label: 'Created in Gregoir'
      },
      status: 'active',
      participants: [],
      createdAt: null,
      updatedAt: null,
      receivedAt: '2026-11-28T12:00:00.000Z',
      governance: {}
    };
  }

  function currentArchiveSnapshot() {
    const conversations = [
      currentConversation()
    ];

    const messages = [];

    const payload = {
      datasetId: datasetId,
      conversations: conversations,
      messages: messages
    };

    return {
      ok: true,
      formatVersion: 1,
      datasetId: datasetId,
      conversations: conversations,
      messages: messages,
      conversationCount: conversations.length,
      messageCount: messages.length,
      sourceCanonicalJSON:
        w.Gregoir.archiveIntegrity.canonicalize(payload)
    };
  }

  const legacyStore = {
    getArchiveSnapshot: function () {
      return currentArchiveSnapshot();
    },

    getPortableBackupSnapshot: function () {
      const conversations = [
        currentConversation()
      ];

      return {
        ok: true,
        datasetId: datasetId,
        application: {
          schemaVersion: 3,
          datasetId: datasetId,
          entries: [],
          learned: {},
          customRooms: [],
          ask: {
            aliases: [],
            boosts: {},
            unanswered: []
          },
          conversations: conversations,
          messages: [],
          memories: [],
          memorySources: [],
          memoryRelations: []
        }
      };
    }
  };

  function clone(value) {
    w.__portableBackupTestClone = value;

    const cloned = vm.runInContext(
      'JSON.parse(JSON.stringify(__portableBackupTestClone))',
      w
    );

    delete w.__portableBackupTestClone;

    return cloned;
  }

  const service = w.Gregoir.portableBackup.create({
    legacyStore: legacyStore,

    createRepository: function () {
      repositoryCreations++;

      let state = {
        conversations: [],
        messages: [],
        metadata: []
      };

      return {
        loadAll: function () {
          return Promise.resolve({
            conversations: clone(state.conversations),
            messages: clone(state.messages)
          });
        },

        loadState: function () {
          return Promise.resolve(clone(state));
        },

        getMetadata: function () {
          const record = state.metadata.filter(
            function (item) {
              return item.key === 'archive';
            }
          )[0];

          return Promise.resolve(
            record ? clone(record.value) : null
          );
        },

        importSnapshot: function (
          conversations,
          messages,
          metadata
        ) {
          importCalls++;

          if (
            state.conversations.length ||
            state.messages.length ||
            state.metadata.length
          ) {
            return Promise.resolve({
              ok: false,
              imported: false,
              reason: 'destination-not-empty'
            });
          }

          state = {
            conversations: clone(conversations),
            messages: clone(messages),
            metadata: [{
              key: 'archive',
              value: clone(metadata)
            }]
          };

          return Promise.resolve({
            ok: true,
            imported: true
          });
        },

        destroy: function () {
          repositoryDestructions++;

          return Promise.resolve({
            ok: true,
            deleted: true
          });
        }
      };
    }
  });

  const first = await service.create();

  assert.strictEqual(
    first.ok,
    true,
    'First export failed: ' + JSON.stringify(first)
  );
  assert.strictEqual(first.migration.imported, true);

  const firstParsed = await w.Gregoir.archiveBackup.parse(
    first.text
  );

  assert.strictEqual(firstParsed.ok, true);
  assert.strictEqual(
    firstParsed.backup.archive.conversations[0].title,
    'First export'
  );

  conversationTitle = 'Changed after first export';

  const second = await service.create();

  assert.strictEqual(
    second.ok,
    true,
    'Second export failed: ' + JSON.stringify(second)
  );

  assert.strictEqual(second.migration.imported, true);

  const secondParsed = await w.Gregoir.archiveBackup.parse(
    second.text
  );

  assert.strictEqual(secondParsed.ok, true);

  assert.strictEqual(
    secondParsed.backup.archive.conversations[0].title,
    'Changed after first export'
  );

  assert.strictEqual(repositoryCreations, 2);
  assert.strictEqual(repositoryDestructions, 2);
  assert.strictEqual(importCalls, 2);
});

test('portable backup coordinator refuses to continue when archive migration fails', async function () {
  const w = boot();
  let importCalls = 0;

  const repository = {
    loadAll: function () {
      return Promise.resolve({
        conversations: [],
        messages: []
      });
    },

    loadState: function () {
      return Promise.resolve({
        conversations: [],
        messages: [],
        metadata: []
      });
    },

    getMetadata: function () {
      return Promise.resolve(null);
    },

    importSnapshot: function () {
      importCalls++;
      return Promise.resolve({
        ok: true,
        imported: true
      });
    }
  };

  const legacyStore = {
    getArchiveSnapshot: function () {
      return {
        ok: false,
        reason: 'conflict'
      };
    },

    getPortableBackupSnapshot: function () {
      throw new Error(
        'Backup creation must not run after migration failure'
      );
    }
  };

  const service = w.Gregoir.portableBackup.create({
    legacyStore: legacyStore,
    indexedDBRepository: repository
  });

  const result = await service.create();

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'archive-migration-failed'
  );
  assert.strictEqual(result.migrationReason, 'source-snapshot-unavailable');
  assert.strictEqual(importCalls, 0);
});


test('portable archive backup parser rejects malformed and empty input', async function () {
  const w = boot();
  const service = w.Gregoir.archiveBackup;

  const empty = await service.parse('');
  const whitespace = await service.parse('   ');
  const malformed = await service.parse('{"format":');

  assert.strictEqual(empty.ok, false);
  assert.strictEqual(
    empty.reason,
    'backup-text-invalid'
  );

  assert.strictEqual(whitespace.ok, false);
  assert.strictEqual(
    whitespace.reason,
    'backup-text-invalid'
  );

  assert.strictEqual(malformed.ok, false);
  assert.strictEqual(
    malformed.reason,
    'backup-json-invalid'
  );
});

test('portable archive backup parser rejects unsupported versions and unknown envelope fields', async function () {
  const w = boot();
  const datasetId = '123e4567-e89b-42d3-a456-426614174000';

  const store = {
    getPortableBackupSnapshot: function () {
      return {
        ok: true,
        datasetId: datasetId,
        application: {
          schemaVersion: 3,
          datasetId: datasetId,
          conversations: [],
          messages: [],
          memories: [],
          memorySources: [],
          memoryRelations: []
        }
      };
    }
  };

  const repository = {
    loadState: function () {
      return Promise.resolve({
        conversations: [],
        messages: [],
        metadata: []
      });
    }
  };

  const service = w.Gregoir.archiveBackup.create({
    legacyStore: store,
    indexedDBRepository: repository
  });

  const created = await service.create();

  assert.strictEqual(created.ok, true);

  const unsupported = JSON.parse(
    JSON.stringify(created.backup)
  );

  unsupported.formatVersion = 2;

  const unsupportedResult = await w.Gregoir.archiveBackup.parse(
    JSON.stringify(unsupported)
  );

  assert.strictEqual(unsupportedResult.ok, false);
  assert.strictEqual(
    unsupportedResult.reason,
    'invalid-backup-envelope'
  );

  const extended = JSON.parse(
    JSON.stringify(created.backup)
  );

  extended.unrecognisedEnvelopeField = true;

  const extendedResult = await w.Gregoir.archiveBackup.parse(
    JSON.stringify(extended)
  );

  assert.strictEqual(extendedResult.ok, false);
  assert.strictEqual(
    extendedResult.reason,
    'invalid-backup-envelope'
  );
});

test('portable archive backup parser rejects altered serialized integrity data', async function () {
  const w = boot();
  const datasetId = '123e4567-e89b-42d3-a456-426614174000';

  const store = {
    getPortableBackupSnapshot: function () {
      return {
        ok: true,
        datasetId: datasetId,
        application: {
          schemaVersion: 3,
          datasetId: datasetId,
          conversations: [],
          messages: [],
          memories: [],
          memorySources: [],
          memoryRelations: []
        }
      };
    }
  };

  const repository = {
    loadState: function () {
      return Promise.resolve({
        conversations: [],
        messages: [],
        metadata: []
      });
    }
  };

  const service = w.Gregoir.archiveBackup.create({
    legacyStore: store,
    indexedDBRepository: repository
  });

  const created = await service.create();

  assert.strictEqual(created.ok, true);

  const altered = JSON.parse(
    JSON.stringify(created.backup)
  );

  altered.integrity.digest =
    '0'.repeat(128);

  const result = await w.Gregoir.archiveBackup.parse(
    JSON.stringify(altered)
  );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'backup-digest-mismatch'
  );
});

test('storage adapter delegates browser storage operations', function () {
  const w = boot({
    primary: 'original'
  });

  const storage = w.Gregoir.storeStorage.create(w);

  assert.strictEqual(storage.getItem('primary'), 'original');

  storage.setItem('secondary', 'saved');

  assert.strictEqual(storage.getItem('secondary'), 'saved');
  assert.strictEqual(storage.length(), 2);
  assert.strictEqual(storage.key(0), 'primary');
  assert.strictEqual(storage.key(1), 'secondary');

  storage.removeItem('primary');

  assert.strictEqual(storage.getItem('primary'), null);
  assert.strictEqual(storage.length(), 1);
});

test('storage adapter defers browser storage access until an operation', function () {
  const w = boot();
  let accessCount = 0;

  const host = {};

  Object.defineProperty(host, 'localStorage', {
    get: function () {
      accessCount++;
      throw new Error('storage access denied');
    }
  });

  const storage = w.Gregoir.storeStorage.create(host);

  assert.strictEqual(accessCount, 0);

  assert.throws(function () {
    storage.getItem('primary');
  }, /storage access denied/);

  assert.strictEqual(accessCount, 1);
});


test('storage adapter rejects invalid hosts', function () {
  const w = boot();

  [
    null,
    undefined,
    false,
    0,
    '',
    'invalid-host'
  ].forEach(function (host) {
    assert.throws(function () {
      w.Gregoir.storeStorage.create(host);
    }, /A storage host is required/);
  });
});

test('storage adapter preserves the native storage contract', function () {
  const w = boot();
  const calls = [];
  const payload = {
    value: 'unchanged'
  };

  const native = {
    length: 7,

    getItem: function (key) {
      assert.strictEqual(this, native);
      calls.push(['getItem', key]);
      return 'stored-value';
    },

    setItem: function (key, value) {
      assert.strictEqual(this, native);
      calls.push(['setItem', key, value]);
      return 'write-result';
    },

    removeItem: function (key) {
      assert.strictEqual(this, native);
      calls.push(['removeItem', key]);
      return 'remove-result';
    },

    key: function (index) {
      assert.strictEqual(this, native);
      calls.push(['key', index]);
      return 'stored-key';
    }
  };

  const host = {
    localStorage: native
  };

  const adapter = w.Gregoir.storeStorage.create(host);

  assert.deepStrictEqual(
    Object.keys(adapter).sort(),
    [
      'getItem',
      'key',
      'length',
      'removeItem',
      'setItem'
    ]
  );

  assert.strictEqual(
    adapter.getItem('alpha'),
    'stored-value'
  );

  assert.strictEqual(
    adapter.setItem('beta', payload),
    'write-result'
  );

  assert.strictEqual(
    adapter.removeItem('gamma'),
    'remove-result'
  );

  assert.strictEqual(
    adapter.key(2),
    'stored-key'
  );

  assert.strictEqual(
    adapter.length(),
    7
  );

  assert.deepStrictEqual(calls, [
    ['getItem', 'alpha'],
    ['setItem', 'beta', payload],
    ['removeItem', 'gamma'],
    ['key', 2]
  ]);

  const failure = new Error('native storage failure');

  const failingAdapter = w.Gregoir.storeStorage.create({
    localStorage: {
      getItem: function () {
        throw failure;
      }
    }
  });

  assert.throws(function () {
    failingAdapter.getItem('alpha');
  }, function (error) {
    return error === failure;
  });
});

test('vault repository contract rejects incomplete providers and invalid capabilities', function () {
  const w = boot();

  assert.throws(function () {
    w.Gregoir.vaultRepositoryContract.create({});
  }, /complete vault repository provider is required/);

  const methods = {
    id: 'test-provider',
    open: function () {
      return Promise.resolve({ ok: true });
    },
    readSnapshot: function () {},
    commit: function () {},
    close: function () {},
    capabilities: {
      atomicCommit: true,
      consistentSnapshots: true,
      revisionPreconditions: true,
      durableCommits: true,
      crossContextCoordination: true
    }
  };

  const invalid = [
    Object.assign({}, methods, {
      capabilities: {}
    }),
    Object.assign({}, methods, {
      capabilities: Object.assign({}, methods.capabilities, {
        atomicCommit: 'yes'
      })
    }),
    Object.assign({}, methods, {
      capabilities: Object.assign({}, methods.capabilities, {
        unknownCapability: true
      })
    }),
    Object.assign({}, methods, {
      capabilities: Object.assign({}, methods.capabilities, {
        atomicCommit: false
      })
    }),
    Object.assign({}, methods, {
      capabilities: Object.assign({}, methods.capabilities, {
        revisionPreconditions: false
      })
    })
  ];

  invalid.forEach(function (provider) {
    assert.throws(function () {
      w.Gregoir.vaultRepositoryContract.create(provider);
    });
  });
});

test('vault repository contract requires opening before reads and commits', async function () {
  const w = boot();

  const provider = {
    id: 'test-provider',
    capabilities: {
      atomicCommit: true,
      consistentSnapshots: true,
      revisionPreconditions: true,
      durableCommits: true,
      crossContextCoordination: true
    },
    open: function () {
      return Promise.resolve({ ok: true });
    },
    readSnapshot: function () {
      return Promise.resolve({
        ok: true,
        revision: 'rev-1',
        value: { entries: [] }
      });
    },
    commit: function () {
      return Promise.resolve({
        ok: true,
        revision: 'rev-2'
      });
    },
    close: function () {
      return Promise.resolve();
    }
  };

  const repository =
    w.Gregoir.vaultRepositoryContract.create(provider);

  await assert.rejects(
    repository.readSnapshot(),
    /not open/
  );

  await assert.rejects(
    repository.commit(null, { entries: [] }),
    /not open/
  );

  const opened = await repository.open();

  assert.strictEqual(opened.ok, true);
  assert.strictEqual(opened.providerId, 'test-provider');
  assert.strictEqual(
    opened.capabilities.atomicCommit,
    true
  );
});

test('vault repository contract shares concurrent opens and exposes detached capabilities', async function () {
  const w = boot();

  let openCount = 0;
  let releaseOpen;

  const capabilities = {
    atomicCommit: true,
    consistentSnapshots: true,
    revisionPreconditions: true,
    durableCommits: true,
    crossContextCoordination: true
  };

  const provider = {
    id: 'test-provider',
    capabilities: capabilities,
    open: function () {
      openCount++;

      return new Promise(function (resolve) {
        releaseOpen = resolve;
      });
    },
    readSnapshot: function () {},
    commit: function () {},
    close: function () {
      return Promise.resolve();
    }
  };

  const repository =
    w.Gregoir.vaultRepositoryContract.create(provider);

  const first = repository.open();
  const second = repository.open();

  assert.strictEqual(openCount, 0);

  await Promise.resolve();

  assert.strictEqual(openCount, 1);

  releaseOpen({ ok: true });

  await Promise.all([first, second]);

  const exposed = repository.capabilities();

  exposed.atomicCommit = false;

  assert.strictEqual(
    repository.capabilities().atomicCommit,
    true
  );

  assert.strictEqual(openCount, 1);
});

test('vault repository contract returns detached consistent snapshot values', async function () {
  const w = boot();

  const source = {
    entries: [
      { id: 'entry-1', text: 'Original' }
    ]
  };

  const provider = {
    id: 'snapshot-provider',
    capabilities: {
      atomicCommit: true,
      consistentSnapshots: true,
      revisionPreconditions: true,
      durableCommits: true,
      crossContextCoordination: true
    },
    open: function () {
      return Promise.resolve({ ok: true });
    },
    readSnapshot: function () {
      return Promise.resolve({
        ok: true,
        revision: 'revision-1',
        value: source
      });
    },
    commit: function () {},
    close: function () {
      return Promise.resolve();
    }
  };

  const repository =
    w.Gregoir.vaultRepositoryContract.create(provider);

  await repository.open();

  const snapshot = await repository.readSnapshot();

  snapshot.value.entries[0].text = 'Changed';

  assert.strictEqual(
    source.entries[0].text,
    'Original'
  );

  assert.strictEqual(snapshot.revision, 'revision-1');
});

test('vault repository contract detaches commit values and preserves revision conflicts', async function () {
  const w = boot();

  let receivedRevision = null;
  let receivedValue = null;

  const provider = {
    id: 'commit-provider',
    capabilities: {
      atomicCommit: true,
      consistentSnapshots: true,
      revisionPreconditions: true,
      durableCommits: true,
      crossContextCoordination: true
    },
    open: function () {
      return Promise.resolve({ ok: true });
    },
    readSnapshot: function () {},
    commit: function (expectedRevision, value) {
      receivedRevision = expectedRevision;
      receivedValue = value;

      return Promise.resolve({
        ok: false,
        reason: 'revision-conflict'
      });
    },
    close: function () {
      return Promise.resolve();
    }
  };

  const repository =
    w.Gregoir.vaultRepositoryContract.create(provider);

  await repository.open();

  const value = {
    entries: [
      { id: 'entry-1', text: 'Before' }
    ]
  };

  const result = await repository.commit(
    'revision-1',
    value
  );

  value.entries[0].text = 'After';

  assert.strictEqual(receivedRevision, 'revision-1');
  assert.strictEqual(
    receivedValue.entries[0].text,
    'Before'
  );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'revision-conflict');
});

test('vault repository contract rejects malformed snapshots and commit results', async function () {
  const w = boot();

  let snapshot = {
    ok: true,
    revision: 'revision-1',
    value: { entries: [] }
  };

  let commitResult = {
    ok: true,
    revision: 'revision-2'
  };

  const provider = {
    id: 'validation-provider',
    capabilities: {
      atomicCommit: true,
      consistentSnapshots: true,
      revisionPreconditions: true,
      durableCommits: true,
      crossContextCoordination: true
    },
    open: function () {
      return Promise.resolve({ ok: true });
    },
    readSnapshot: function () {
      return Promise.resolve(snapshot);
    },
    commit: function () {
      return Promise.resolve(commitResult);
    },
    close: function () {
      return Promise.resolve();
    }
  };

  const repository =
    w.Gregoir.vaultRepositoryContract.create(provider);

  await repository.open();

  snapshot = {
    ok: true,
    revision: '',
    value: {}
  };

  await assert.rejects(
    repository.readSnapshot(),
    /invalid snapshot/
  );

  snapshot = {
    ok: true,
    revision: 'revision-1',
    value: []
  };

  await assert.rejects(
    repository.readSnapshot(),
    /invalid snapshot/
  );

  commitResult = {
    ok: true,
    revision: ''
  };

  await assert.rejects(
    repository.commit('revision-1', { entries: [] }),
    /invalid committed revision/
  );

  await assert.rejects(
    repository.commit('', { entries: [] }),
    /Invalid expected vault revision/
  );

  await assert.rejects(
    repository.commit('revision-1', []),
    /vault state object is required/
  );
});

test('vault repository contract closes providers and blocks later operations', async function () {
  const w = boot();

  let closeCount = 0;

  const provider = {
    id: 'close-provider',
    capabilities: {
      atomicCommit: true,
      consistentSnapshots: true,
      revisionPreconditions: true,
      durableCommits: true,
      crossContextCoordination: true
    },
    open: function () {
      return Promise.resolve({ ok: true });
    },
    readSnapshot: function () {
      return Promise.resolve({
        ok: true,
        revision: 'revision-1',
        value: { entries: [] }
      });
    },
    commit: function () {
      return Promise.resolve({
        ok: true,
        revision: 'revision-2'
      });
    },
    close: function () {
      closeCount++;

      return Promise.resolve();
    }
  };

  const repository =
    w.Gregoir.vaultRepositoryContract.create(provider);

  await repository.open();
  await repository.close();

  assert.strictEqual(closeCount, 1);

  await assert.rejects(
    repository.readSnapshot(),
    /not open/
  );

  await repository.open();

  assert.strictEqual(closeCount, 1);
});

test('async storage adapter exposes the required Promise contract', async function () {
  const w = boot();
  const calls = [];

  const backend = {
    getItem: function (key) {
      assert.strictEqual(this, backend);
      calls.push(['getItem', key]);
      return 'stored-value';
    },

    setItem: function (key, value) {
      assert.strictEqual(this, backend);
      calls.push(['setItem', key, value]);
      return 'write-result';
    },

    removeItem: function (key) {
      assert.strictEqual(this, backend);
      calls.push(['removeItem', key]);
      return 'remove-result';
    },

    keys: function () {
      assert.strictEqual(this, backend);
      calls.push(['keys']);
      return ['alpha', 'beta'];
    }
  };

  const adapter = w.Gregoir.asyncStoreStorage.create(backend);

  assert.deepStrictEqual(
    Object.keys(adapter).sort(),
    ['getItem', 'keys', 'removeItem', 'setItem']
  );

  const read = adapter.getItem('alpha');
  const write = adapter.setItem('beta', 'value');
  const remove = adapter.removeItem('gamma');
  const keys = adapter.keys();

  [read, write, remove, keys].forEach(function (operation) {
    assert.strictEqual(
      typeof operation.then,
      'function'
    );
  });

  assert.strictEqual(await read, 'stored-value');
  assert.strictEqual(await write, 'write-result');
  assert.strictEqual(await remove, 'remove-result');

  const returnedKeys = await keys;

  assert.deepStrictEqual(
    Array.from(returnedKeys),
    ['alpha', 'beta']
  );

  assert.deepStrictEqual(calls, [
    ['getItem', 'alpha'],
    ['setItem', 'beta', 'value'],
    ['removeItem', 'gamma'],
    ['keys']
  ]);
});

test('async storage adapter converts synchronous backend errors into rejections', async function () {
  const w = boot();
  const failure = new Error('backend failure');

  const adapter = w.Gregoir.asyncStoreStorage.create({
    getItem: function () {
      throw failure;
    },

    setItem: function () {},
    removeItem: function () {},
    keys: function () {
      return [];
    }
  });

  await assert.rejects(
    adapter.getItem('alpha'),
    function (error) {
      return error === failure;
    }
  );
});

test('async storage adapter preserves asynchronous backend rejections', async function () {
  const w = boot();
  const failure = new Error('asynchronous backend failure');

  const adapter = w.Gregoir.asyncStoreStorage.create({
    getItem: function () {
      return Promise.reject(failure);
    },

    setItem: function () {},
    removeItem: function () {},
    keys: function () {
      return Promise.resolve([]);
    }
  });

  await assert.rejects(
    adapter.getItem('alpha'),
    function (error) {
      return error === failure;
    }
  );
});

test('async storage adapter rejects invalid backends and invalid key results', async function () {
  const w = boot();

  [
    null,
    undefined,
    false,
    {},
    {
      getItem: function () {},
      setItem: function () {},
      removeItem: function () {}
    }
  ].forEach(function (backend) {
    assert.throws(function () {
      w.Gregoir.asyncStoreStorage.create(backend);
    }, /compatible asynchronous storage backend is required/);
  });

  const adapter = w.Gregoir.asyncStoreStorage.create({
    getItem: function () {
      return null;
    },

    setItem: function () {},
    removeItem: function () {},

    keys: function () {
      return ['valid', 42];
    }
  });

  await assert.rejects(
    adapter.keys(),
    /Storage keys must be an array of strings/
  );
});

test('async storage adapter bridges the existing synchronous storage adapter', async function () {
  const w = boot({
    primary: 'original'
  });

  const synchronous = w.Gregoir.storeStorage.create(w);
  const asynchronous =
    w.Gregoir.asyncStoreStorage.createLegacy(synchronous);

  assert.strictEqual(
    await asynchronous.getItem('primary'),
    'original'
  );

  await asynchronous.setItem('secondary', 'saved');

  assert.strictEqual(
    await asynchronous.getItem('secondary'),
    'saved'
  );

  assert.deepStrictEqual(
    Array.from(await asynchronous.keys()).sort(),
    ['primary', 'secondary']
  );

  await asynchronous.removeItem('primary');

  assert.strictEqual(
    await asynchronous.getItem('primary'),
    null
  );

  assert.deepStrictEqual(
    Array.from(await asynchronous.keys()),
    ['secondary']
  );
});

test('async storage adapter rejects an incompatible legacy adapter', function () {
  const w = boot();

  [
    null,
    {},
    {
      getItem: function () {},
      setItem: function () {},
      removeItem: function () {}
    }
  ].forEach(function (storage) {
    assert.throws(function () {
      w.Gregoir.asyncStoreStorage.createLegacy(storage);
    }, /compatible synchronous storage adapter is required/);
  });
});

test('application lifecycle prepares and hydrates before activation', async function () {
  const w = boot();
  const events = [];
  const order = [];

  const lifecycle = w.Gregoir.applicationLifecycle.create({
    onStateChange: function (status) {
      events.push(status.state);
    },

    prepare: function () {
      order.push('prepare');
    },

    hydrate: function () {
      order.push('hydrate');

      return Promise.resolve({
        hydrated: true
      });
    },

    activate: function (context, hydrated) {
      order.push('activate');

      assert.strictEqual(hydrated.hydrated, true);
    },

    classify: function () {
      return 'ready';
    }
  });

  const result = await lifecycle.start({});

  assert.deepStrictEqual(order, [
    'prepare',
    'hydrate',
    'activate'
  ]);

  assert.deepStrictEqual(events, [
    'preparing',
    'hydrating',
    'activating',
    'ready'
  ]);

  assert.strictEqual(result.state, 'ready');
  assert.strictEqual(result.attempt, 1);

  assert.deepStrictEqual(
    lifecycle.status(),
    result
  );
});

test('application lifecycle shares concurrent startup calls', async function () {
  const w = boot();

  let releasePrepare;
  let prepareCount = 0;
  let hydrateCount = 0;
  let activateCount = 0;

  const lifecycle = w.Gregoir.applicationLifecycle.create({
    prepare: function () {
      prepareCount++;

      return new Promise(function (resolve) {
        releasePrepare = resolve;
      });
    },

    hydrate: function () {
      hydrateCount++;
      return Promise.resolve({});
    },

    activate: function () {
      activateCount++;
    }
  });

  const first = lifecycle.start({});
  const second = lifecycle.start({});

  assert.strictEqual(first, second);

  await Promise.resolve();

  assert.strictEqual(prepareCount, 1);

  releasePrepare();

  const result = await first;

  assert.strictEqual(result.state, 'ready');
  assert.strictEqual(prepareCount, 1);
  assert.strictEqual(hydrateCount, 1);
  assert.strictEqual(activateCount, 1);

  assert.strictEqual(
    lifecycle.start({}),
    first
  );
});

test('application lifecycle failure blocks hydration or activation after a failed phase', async function () {
  const w = boot();
  const failure = new Error('simulated preparation failure');

  let hydrateCount = 0;
  let activateCount = 0;

  const lifecycle = w.Gregoir.applicationLifecycle.create({
    prepare: function () {
      return Promise.reject(failure);
    },

    hydrate: function () {
      hydrateCount++;
    },

    activate: function () {
      activateCount++;
    }
  });

  const first = lifecycle.start({});

  await assert.rejects(
    first,
    function (error) {
      return error === failure;
    }
  );

  assert.strictEqual(
    lifecycle.status().state,
    'failed'
  );

  assert.strictEqual(hydrateCount, 0);
  assert.strictEqual(activateCount, 0);

  assert.strictEqual(
    lifecycle.start({}),
    first
  );
});

test('application lifecycle distinguishes read-only and degraded completion', async function () {
  const w = boot();

  const states = [
    'readonly',
    'degraded'
  ];

  for (const expected of states) {
    const lifecycle = w.Gregoir.applicationLifecycle.create({
      prepare: function () {},
      hydrate: function () {
        return Promise.resolve({});
      },
      activate: function () {},
      classify: function () {
        return expected;
      }
    });

    const result = await lifecycle.start({});

    assert.strictEqual(result.state, expected);
  }
});

test('application lifecycle rejects incomplete configuration', function () {
  const w = boot();

  assert.throws(function () {
    w.Gregoir.applicationLifecycle.create({});
  }, /requires prepare, hydrate and activate functions/);
});

test('IndexedDB storage adapter validates its host and configuration', function () {
  const w = boot();

  [
    null,
    undefined,
    false,
    {},
    {
      indexedDB: {}
    }
  ].forEach(function (host) {
    assert.throws(function () {
      w.Gregoir.indexedDBStorage.create(host);
    }, /compatible IndexedDB host is required/);
  });

  const host = {
    indexedDB: {
      open: function () {
        throw new Error('open should not be called during creation');
      }
    }
  };

  [
    { databaseName: '' },
    { storeName: '' },
    { version: 0 },
    { version: -1 },
    { version: 1.5 },
    { version: '1' }
  ].forEach(function (options) {
    assert.throws(function () {
      w.Gregoir.indexedDBStorage.create(host, options);
    });
  });
});

test('IndexedDB storage adapter exposes the asynchronous storage contract without opening the database', function () {
  const w = boot();
  let openCount = 0;

  const adapter = w.Gregoir.indexedDBStorage.create({
    indexedDB: {
      open: function () {
        openCount++;
        throw new Error('Database should remain unopened');
      }
    }
  });

  assert.deepStrictEqual(
    Object.keys(adapter).sort(),
    ['getItem', 'keys', 'removeItem', 'setItem']
  );

  assert.strictEqual(openCount, 0);
});

test('store accesses browser data through the storage adapter', function () {
  const store = fs.readFileSync(
    __dirname + '/../js/store.js',
    'utf8'
  );

  assert.ok(
    store.includes('Gregoir.storeStorage.create(window)')
  );

  assert.ok(
    !store.includes('localStorage.'),
    'The store must not access browser localStorage directly'
  );
});

test('IndexedDB storage adapter retries after a synchronous database-open failure', async function () {
  const w = boot();
  let attempts = 0;

  const adapter = w.Gregoir.indexedDBStorage.create({
    indexedDB: {
      open: function () {
        attempts++;
        throw new Error('database open attempt ' + attempts);
      }
    }
  });

  let firstError = null;
  let secondError = null;

  try {
    await adapter.getItem('retry-test');
  } catch (error) {
    firstError = error;
  }

  try {
    await adapter.getItem('retry-test');
  } catch (error) {
    secondError = error;
  }

  assert.ok(firstError);
  assert.ok(secondError);

  assert.strictEqual(
    firstError.message,
    'database open attempt 1'
  );

  assert.strictEqual(
    secondError.message,
    'database open attempt 2'
  );

  assert.strictEqual(attempts, 2);
});

test('storage persistence reports unsupported browsers', async function () {
  const w = boot();
  const result = await w.Gregoir.store.storagePersistenceStatus();

  assert.strictEqual(result.supported, false);
  assert.strictEqual(result.persisted, false);
});

test('storage persistence reports an existing browser grant', async function () {
  const w = boot(null, {
    persisted: function () {
      return Promise.resolve(true);
    }
  });

  const result = await w.Gregoir.store.storagePersistenceStatus();

  assert.strictEqual(result.supported, true);
  assert.strictEqual(result.persisted, true);
});

test('storage persistence handles a denied status check', async function () {
  const w = boot(null, {
    persisted: function () {
      return Promise.reject(new Error('status unavailable'));
    }
  });

  const result = await w.Gregoir.store.storagePersistenceStatus();

  assert.strictEqual(result.supported, true);
  assert.strictEqual(result.persisted, false);
  assert.strictEqual(result.failed, true);
});

test('storage persistence request reports unsupported browsers', async function () {
  const w = boot();
  const result = await w.Gregoir.store.requestStoragePersistence();

  assert.strictEqual(result.supported, false);
  assert.strictEqual(result.granted, false);
});

test('storage persistence request records a browser grant', async function () {
  const w = boot(null, {
    persist: function () {
      return Promise.resolve(true);
    }
  });

  const result = await w.Gregoir.store.requestStoragePersistence();

  assert.strictEqual(result.supported, true);
  assert.strictEqual(result.granted, true);
});

test('storage persistence request handles denial and rejection', async function () {
  const denied = boot(null, {
    persist: function () {
      return Promise.resolve(false);
    }
  });

  const deniedResult =
    await denied.Gregoir.store.requestStoragePersistence();

  assert.strictEqual(deniedResult.supported, true);
  assert.strictEqual(deniedResult.granted, false);

  const rejected = boot(null, {
    persist: function () {
      return Promise.reject(new Error('request failed'));
    }
  });

  const rejectedResult =
    await rejected.Gregoir.store.requestStoragePersistence();

  assert.strictEqual(rejectedResult.supported, true);
  assert.strictEqual(rejectedResult.granted, false);
  assert.strictEqual(rejectedResult.failed, true);
});

test('storage protection interface explains that it does not replace backups', function () {
  const html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
  const main = fs.readFileSync(__dirname + '/../js/main.js', 'utf8');

  assert.ok(html.includes('id="storage-protection"'));
  assert.ok(html.includes('id="storage-protection-status"'));
  assert.ok(html.includes('id="storage-protection-request"'));
  assert.ok(html.includes('does not replace an external backup'));

  assert.ok(main.includes('M.store.storagePersistenceStatus()'));
  assert.ok(main.includes('M.store.requestStoragePersistence()'));
  assert.ok(main.includes('The browser granted persistent storage.'));
  assert.ok(main.includes('The browser did not grant persistent storage.'));
});

test('legacy vault provider declares no unsupported persistence guarantees', async function () {
  const w = boot();
  w.Gregoir.store.load();

  const repository =
    w.Gregoir.legacyVaultRepositoryProvider.create(
      w.Gregoir.store
    );

  const opened = await repository.open();

  assert.strictEqual(opened.ok, true);

  const capabilities = repository.capabilities();

  assert.strictEqual(capabilities.atomicCommit, false);
  assert.strictEqual(capabilities.consistentSnapshots, false);
  assert.strictEqual(capabilities.revisionPreconditions, false);
  assert.strictEqual(capabilities.durableCommits, false);
  assert.strictEqual(capabilities.crossContextCoordination, false);
  assert.strictEqual(Object.keys(capabilities).length, 5);
});

test('legacy vault provider requires the store to load before reading', async function () {
  const w = boot();

  const repository =
    w.Gregoir.legacyVaultRepositoryProvider.create(
      w.Gregoir.store
    );

  await repository.open();

  await assert.rejects(
    repository.readSnapshot(),
    /not-loaded/
  );
});

test('legacy vault provider returns detached persisted snapshots, not unsaved mutations', async function () {
  const w = boot();

  w.Gregoir.store.load();

  w.Gregoir.store.data().entries.push({
    id: 'unsaved-entry',
    text: 'Not yet committed'
  });

  const repository =
    w.Gregoir.legacyVaultRepositoryProvider.create(
      w.Gregoir.store
    );

  await repository.open();

  const initial = await repository.readSnapshot();

  assert.strictEqual(
    initial.value.entries.length,
    0
  );

  initial.value.entries.push({
    id: 'external-mutation',
    text: 'Must not affect the store'
  });

  const second = await repository.readSnapshot();

  assert.strictEqual(
    second.value.entries.length,
    0
  );

  assert.strictEqual(
    w.Gregoir.store.data().entries.length,
    1
  );

  assert.strictEqual(
    w.Gregoir.store.save(),
    true
  );

  const committed = await repository.readSnapshot();

  assert.strictEqual(
    committed.value.entries.length,
    1
  );

  assert.strictEqual(
    committed.value.entries[0].id,
    'unsaved-entry'
  );

  assert.notStrictEqual(
    initial.revision,
    committed.revision
  );
});

test('legacy vault provider rejects snapshots after an external storage change', async function () {
  const w = boot();

  w.Gregoir.store.load();

  const repository =
    w.Gregoir.legacyVaultRepositoryProvider.create(
      w.Gregoir.store
    );

  await repository.open();

  await repository.readSnapshot();

  w.localStorage.setItem(
    'gregoir.v1',
    JSON.stringify({
      schemaVersion: 3,
      entries: [],
      learned: {},
      customRooms: [],
      ask: {
        aliases: [],
        boosts: {},
        unanswered: []
      },
      conversations: [],
      messages: []
    })
  );

  await assert.rejects(
    repository.readSnapshot(),
    /external-change/
  );
});

test('legacy vault provider reports storage read failures', async function () {
  const w = boot();

  w.Gregoir.store.load();

  const repository =
    w.Gregoir.legacyVaultRepositoryProvider.create(
      w.Gregoir.store
    );

  await repository.open();

  w.localStorage.getItem = function () {
    throw new Error('simulated read failure');
  };

  await assert.rejects(
    repository.readSnapshot(),
    /storage/
  );
});

test('legacy vault provider refuses commits without changing stored data', async function () {
  const w = boot();

  w.Gregoir.store.load();

  w.Gregoir.store.data().entries.push({
    id: 'existing-entry',
    text: 'Existing data'
  });

  assert.strictEqual(
    w.Gregoir.store.save(),
    true
  );

  const before = w.localStorage.getItem('gregoir.v1');

  const repository =
    w.Gregoir.legacyVaultRepositoryProvider.create(
      w.Gregoir.store
    );

  await repository.open();

  const result = await repository.commit(
    'legacy-readonly-1',
    {
      schemaVersion: 3,
      entries: []
    }
  );

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'read-only');

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    before
  );
});

test('legacy vault provider supports closing and reopening', async function () {
  const w = boot();

  w.Gregoir.store.load();

  const repository =
    w.Gregoir.legacyVaultRepositoryProvider.create(
      w.Gregoir.store
    );

  await repository.open();

  const first = await repository.readSnapshot();

  assert.strictEqual(first.value.entries.length, 0);

  await repository.close();

  await assert.rejects(
    repository.readSnapshot(),
    /not open/
  );

  await repository.open();

  const second = await repository.readSnapshot();

  assert.strictEqual(second.value.entries.length, 0);
});

test('vault repository provider conformance verifies atomic revisions and snapshot isolation', async function () {
  const w = boot();

  const backend =
    vaultRepositoryConformance.createMemoryBackend({
      entries: []
    });

  const failureController =
    vaultRepositoryConformance.createFailureController(
      backend
    );

  function createRepository() {
    const provider =
      vaultRepositoryConformance.createInMemoryProvider(
        backend
      );

    return w.Gregoir.vaultRepositoryContract.create(
      provider
    );
  }

  const result =
    await vaultRepositoryConformance.run(
      createRepository,
      assert,
      failureController
    );

  assert.strictEqual(
    result.snapshotIsolationChecks,
    1
  );

  assert.strictEqual(
    result.atomicRevisionChecks,
    1
  );

  assert.strictEqual(
    result.failureSafetyChecks,
    2
  );

  assert.strictEqual(
    result.postFailureRecoveryChecks,
    1
  );
});

test('domain provider conformance harness self-tests against its reference provider', async function () {
  const suite = vaultDomainRepositoryConformance;

  const backend = suite.createBackend();

  const result = await suite.run(
    function () {
      return suite.createReferenceProvider(backend);
    },
    assert,
    suite.createReferenceTestAdapter(backend)
  );

  assert.strictEqual(result.lifecycle, 1);
  assert.strictEqual(result.closedLifecycle, 1);
  assert.strictEqual(result.missingRecord, 1);
  assert.strictEqual(result.createAndRead, 1);
  assert.strictEqual(result.detachedRecords, 1);
  assert.strictEqual(result.duplicateCreate, 1);
  assert.strictEqual(result.revisionConflict, 1);
  assert.strictEqual(result.revisionSequenceStability, 3);
  assert.strictEqual(result.atomicFailure, 1);
  assert.strictEqual(result.atomicRevisionConflict, 1);
  assert.strictEqual(result.crossCollectionBatch, 1);
  assert.strictEqual(result.updateAndDelete, 1);
  assert.strictEqual(result.exactQuery, 1);
  assert.strictEqual(result.queryDirection, 1);
  assert.strictEqual(result.caseSensitiveOrdering, 1);
  assert.strictEqual(result.boundedQuery, 1);
  assert.strictEqual(result.cursorPagination, 1);

  console.log(
    'DOMAIN PROVIDER CONFORMANCE: reference harness self-test only; no production provider has been tested.'
  );
});

function createDomainTestProvider(overrides) {
  overrides = overrides || {};

  var provider = {
    id: 'domain-test-provider',

    capabilities: {
      atomicBatches: true,
      recordRevisions: true,
      indexedQueries: true,
      cursorPagination: true,
      durableCommits: false,
      crossContextCoordination: false,
      stagedImports: true
    },

    open: function () {
      return Promise.resolve({ ok: true });
    },

    close: function () {
      return Promise.resolve();
    },

    getRecord: function (collection, id) {
      return Promise.resolve({
        ok: true,
        record: { id: id, value: 'stored' },
        revision: 'record-revision-1'
      });
    },

    queryRecords: function () {
      return Promise.resolve({
        ok: true,
        records: [],
        nextCursor: null
      });
    },

    commitBatch: function (batch) {
      return Promise.resolve({
        ok: true,
        commitRevision: 'commit-revision-1',
        results: batch.operations.map(function (operation) {
          return {
            collection: operation.collection,
            id: operation.id,
            revision: operation.type === 'delete'
              ? null
              : 'record-revision-2'
          };
        })
      });
    },

    startImport: function () {
      return Promise.resolve({
        ok: true,
        importId: 'import-1'
      });
    },

    appendImport: function () {
      return Promise.resolve({ ok: true });
    },

    finalizeImport: function () {
      return Promise.resolve({
        ok: true,
        commitRevision: 'import-commit-1'
      });
    },

    abortImport: function () {
      return Promise.resolve({ ok: true });
    }
  };

  Object.keys(overrides).forEach(function (key) {
    provider[key] = overrides[key];
  });

  return provider;
}

function createDatasetBootstrapTestRepository(initialRecord) {
  var stored = initialRecord || null;
  var revision = stored ? 'dataset-revision-1' : null;
  var commits = 0;

  return {
    get: function (collection, id) {
      return Promise.resolve({
        record:
          collection === 'system' &&
          id === 'dataset-manifest'
            ? stored
            : null,
        revision:
          collection === 'system' &&
          id === 'dataset-manifest'
            ? revision
            : null
      });
    },

    commitBatch: function (batch) {
      commits++;

      if (stored) {
        return Promise.resolve({
          ok: false,
          reason: 'record-exists'
        });
      }

      stored = batch.operations[0].record;
      revision = 'dataset-revision-created';

      return Promise.resolve({
        ok: true,
        commitRevision: 'dataset-commit-1',
        results: [{
          collection: 'system',
          id: 'dataset-manifest',
          revision: revision
        }]
      });
    },

    inspect: function () {
      return {
        record: stored,
        revision: revision,
        commits: commits
      };
    }
  };
}

function createVaultInitializationTestRepository(options) {
  options = options || {};

  var stored = options.record || null;
  var revision = stored ? 'initial-revision' : null;
  var opened = false;
  var counts = {
    opens: 0,
    closes: 0,
    reads: 0,
    commits: 0
  };

  return {
    open: function () {
      counts.opens++;

      if (options.openError) {
        return Promise.reject(options.openError);
      }

      opened = true;

      return Promise.resolve({ ok: true });
    },

    close: function () {
      counts.closes++;

      if (options.closeError) {
        return Promise.reject(options.closeError);
      }

      opened = false;

      return Promise.resolve();
    },

    get: function (collection, id) {
      counts.reads++;

      if (!opened) {
        return Promise.reject(
          new Error('Test repository is not open')
        );
      }

      return Promise.resolve({
        record:
          collection === 'system' &&
          id === 'dataset-manifest'
            ? stored
            : null,
        revision:
          collection === 'system' &&
          id === 'dataset-manifest'
            ? revision
            : null
      });
    },

    commitBatch: function (batch) {
      counts.commits++;

      if (!opened) {
        return Promise.reject(
          new Error('Test repository is not open')
        );
      }

      if (stored) {
        return Promise.resolve({
          ok: false,
          reason: 'record-exists'
        });
      }

      stored = batch.operations[0].record;
      revision = 'created-revision';

      return Promise.resolve({
        ok: true,
        commitRevision: 'created-commit',
        results: [{
          collection: 'system',
          id: 'dataset-manifest',
          revision: revision
        }]
      });
    },

    inspect: function () {
      return {
        opened: opened,
        record: stored,
        counts: {
          opens: counts.opens,
          closes: counts.closes,
          reads: counts.reads,
          commits: counts.commits
        }
      };
    }
  };
}

test('dataset bootstrap creates one secure dataset manifest and is idempotent', async function () {
  const w = boot();
  const repository = createDatasetBootstrapTestRepository();

  const bootstrap = w.Gregoir.vaultDatasetBootstrap.create(
    repository,
    {
      crypto: {
        getRandomValues: function (bytes) {
          for (var i = 0; i < bytes.length; i++) {
            bytes[i] = i + 1;
          }

          return bytes;
        }
      }
    }
  );

  const first = await bootstrap.initialise();
  const stored = repository.inspect();

  assert.strictEqual(first.ok, true);
  assert.strictEqual(first.created, true);
  assert.strictEqual(first.dataModelVersion, 2);
  assert.strictEqual(typeof first.datasetId, 'string');
  assert.strictEqual(first.datasetId.length, 36);

  assert.strictEqual(stored.record.id, 'dataset-manifest');
  assert.strictEqual(stored.record.kind, 'dataset-manifest');
  assert.strictEqual(stored.record.format, 'gregoir-domain-vault');
  assert.strictEqual(stored.record.dataModelVersion, 2);
  assert.strictEqual(stored.record.datasetId, first.datasetId);
  assert.strictEqual(stored.commits, 1);

  const second = await bootstrap.initialise();

  assert.strictEqual(second.ok, true);
  assert.strictEqual(second.created, false);
  assert.strictEqual(second.datasetId, first.datasetId);
  assert.strictEqual(stored.commits, 1);
});

test('dataset bootstrap refuses a newer application data-model version', async function () {
  const w = boot();

  const repository = createDatasetBootstrapTestRepository({
    id: 'dataset-manifest',
    kind: 'dataset-manifest',
    format: 'gregoir-domain-vault',
    datasetId: 'existing-dataset',
    dataModelVersion: 3,
    createdAt: '2026-12-17T00:00:00.000Z'
  });

  const bootstrap = w.Gregoir.vaultDatasetBootstrap.create(
    repository
  );

  const result = await bootstrap.initialise();

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'unsupported-data-model-version'
  );
  assert.strictEqual(result.dataModelVersion, 3);
  assert.strictEqual(repository.inspect().commits, 0);
});

test('dataset bootstrap refuses malformed existing manifests', async function () {
  const w = boot();

  const repository = createDatasetBootstrapTestRepository({
    id: 'wrong-id',
    kind: 'dataset-manifest',
    format: 'gregoir-domain-vault',
    datasetId: 'existing-dataset',
    dataModelVersion: 2,
    createdAt: '2026-12-17T00:00:00.000Z'
  });

  const bootstrap = w.Gregoir.vaultDatasetBootstrap.create(
    repository
  );

  const result = await bootstrap.initialise();

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'invalid-dataset-manifest'
  );
  assert.strictEqual(repository.inspect().commits, 0);
});

test('dataset bootstrap requires secure randomness for a new dataset', async function () {
  const w = boot();
  const repository = createDatasetBootstrapTestRepository();

  const bootstrap = w.Gregoir.vaultDatasetBootstrap.create(
    repository,
    {}
  );

  await assert.rejects(
    bootstrap.initialise(),
    /Secure random generation/
  );

  assert.strictEqual(repository.inspect().commits, 0);
});

test('vault initialisation opens before creating the dataset and retains the open repository', async function () {
  const w = boot();
  const repository =
    createVaultInitializationTestRepository();

  const service =
    w.Gregoir.vaultInitialization.create(
      repository,
      w
    );

  const result = await service.initialise();
  const state = repository.inspect();

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.repository, repository);
  assert.strictEqual(result.dataset.ok, true);
  assert.strictEqual(result.dataset.created, true);
  assert.strictEqual(state.opened, true);
  assert.strictEqual(state.counts.opens, 1);
  assert.strictEqual(state.counts.reads, 1);
  assert.strictEqual(state.counts.commits, 1);
  assert.strictEqual(state.counts.closes, 0);
});

test('vault initialisation closes the repository when the dataset manifest is unsupported', async function () {
  const w = boot();

  const repository =
    createVaultInitializationTestRepository({
      record: {
        id: 'dataset-manifest',
        kind: 'dataset-manifest',
        format: 'gregoir-domain-vault',
        datasetId: 'existing-dataset',
        dataModelVersion: 3,
        createdAt: '2026-12-17T00:00:00.000Z'
      }
    });

  const service =
    w.Gregoir.vaultInitialization.create(
      repository,
      w
    );

  const result = await service.initialise();
  const state = repository.inspect();

  assert.strictEqual(result.ok, false);
  assert.strictEqual(
    result.reason,
    'unsupported-data-model-version'
  );
  assert.strictEqual(state.opened, false);
  assert.strictEqual(state.counts.opens, 1);
  assert.strictEqual(state.counts.closes, 1);
  assert.strictEqual(state.counts.commits, 0);
});


test('vault initialisation allows retry after repository opening fails', async function () {
  const w = boot();
  let shouldFail = true;
  let opens = 0;

  const repository =
    createVaultInitializationTestRepository();

  const originalOpen = repository.open;

  repository.open = function () {
    opens++;

    if (shouldFail) {
      return Promise.reject(
        new Error('Simulated opening failure')
      );
    }

    return originalOpen();
  };

  const service =
    w.Gregoir.vaultInitialization.create(
      repository,
      w
    );

  await assert.rejects(
    service.initialise(),
    /Simulated opening failure/
  );

  assert.strictEqual(
    repository.inspect().counts.reads,
    0
  );

  shouldFail = false;

  const result = await service.initialise();

  assert.strictEqual(result.ok, true);
  assert.strictEqual(opens, 2);
  assert.strictEqual(repository.inspect().opened, true);
});


test('vault initialisation closes after a dataset bootstrap exception', async function () {
  const w = boot();
  const repository =
    createVaultInitializationTestRepository();

  const service =
    w.Gregoir.vaultInitialization.create(
      repository,
      {
        crypto: {
          getRandomValues: function () {
            throw new Error('Simulated secure random failure');
          }
        }
      }
    );

  await assert.rejects(
    service.initialise(),
    /Simulated secure random failure/
  );

  const state = repository.inspect();

  assert.strictEqual(state.opened, false);
  assert.strictEqual(state.counts.opens, 1);
  assert.strictEqual(state.counts.closes, 1);
  assert.strictEqual(state.counts.commits, 0);
});

test('vault initialisation shares concurrent calls and opens only once', async function () {
  const w = boot();
  const repository =
    createVaultInitializationTestRepository();

  const service =
    w.Gregoir.vaultInitialization.create(
      repository,
      w
    );

  const first = service.initialise();
  const second = service.initialise();

  assert.strictEqual(first, second);

  const results = await Promise.all([first, second]);
  const state = repository.inspect();

  assert.strictEqual(results[0], results[1]);
  assert.strictEqual(results[0].ok, true);
  assert.strictEqual(state.counts.opens, 1);
  assert.strictEqual(state.counts.commits, 1);
});

test('vault initialisation closes once and can reopen using the existing dataset', async function () {
  const w = boot();
  const repository =
    createVaultInitializationTestRepository();

  const service =
    w.Gregoir.vaultInitialization.create(
      repository,
      w
    );

  const first = await service.initialise();

  await service.close();
  await service.close();

  assert.strictEqual(repository.inspect().opened, false);
  assert.strictEqual(repository.inspect().counts.closes, 1);

  const second = await service.initialise();

  assert.strictEqual(second.ok, true);
  assert.strictEqual(second.dataset.created, false);
  assert.strictEqual(
    second.dataset.datasetId,
    first.dataset.datasetId
  );
  assert.strictEqual(repository.inspect().opened, true);
  assert.strictEqual(repository.inspect().counts.opens, 2);
  assert.strictEqual(repository.inspect().counts.commits, 1);
});

test('domain repository contract rejects incomplete providers and capabilities', function () {
  const w = boot();

  assert.throws(function () {
    w.Gregoir.vaultDomainRepository.create({});
  }, /valid repository provider/);

  const provider = createDomainTestProvider({
    capabilities: {
      atomicBatches: true
    }
  });

  assert.throws(function () {
    w.Gregoir.vaultDomainRepository.create(provider);
  }, /capabilities are incomplete/);
});

test('domain repository contract requires opening before operations', async function () {
  const w = boot();

  const repository =
    w.Gregoir.vaultDomainRepository.create(
      createDomainTestProvider()
    );

  await assert.rejects(
    repository.get('entries', 'entry-1'),
    /not open/
  );

  await assert.rejects(
    repository.query('entries', {
      index: 'room',
      equals: 'ideas',
      limit: 20
    }),
    /not open/
  );

  await repository.open();

  const result = await repository.get('entries', 'entry-1');

  assert.strictEqual(result.record.id, 'entry-1');
  assert.strictEqual(result.revision, 'record-revision-1');

  await repository.close();

  await assert.rejects(
    repository.get('entries', 'entry-1'),
    /not open/
  );
});

test('domain repository contract returns detached records and query results', async function () {
  const w = boot();

  const stored = {
    id: 'entry-1',
    value: 'original'
  };

  const repository =
    w.Gregoir.vaultDomainRepository.create(
      createDomainTestProvider({
        getRecord: function () {
          return Promise.resolve({
            ok: true,
            record: stored,
            revision: 'revision-1'
          });
        },

        queryRecords: function () {
          return Promise.resolve({
            ok: true,
            records: [{
              record: stored,
              revision: 'revision-1'
            }],
            nextCursor: 'cursor-2'
          });
        }
      })
    );

  await repository.open();

  const result = await repository.get('entries', 'entry-1');
  result.record.value = 'changed';

  assert.strictEqual(stored.value, 'original');

  const page = await repository.query('entries', {
    index: 'room',
    equals: 'ideas',
    direction: 'next',
    limit: 10,
    cursor: null
  });

  assert.strictEqual(page.records.length, 1);
  assert.strictEqual(page.records[0].record.value, 'original');
  assert.strictEqual(page.nextCursor, 'cursor-2');

  page.records[0].record.value = 'changed again';

  assert.strictEqual(stored.value, 'original');

  await repository.close();
});

test('domain repository contract rejects unbounded and malformed queries', async function () {
  const w = boot();

  const repository =
    w.Gregoir.vaultDomainRepository.create(
      createDomainTestProvider({
        capabilities: {
          atomicBatches: true,
          recordRevisions: true,
          indexedQueries: true,
          cursorPagination: false,
          durableCommits: false,
          crossContextCoordination: false,
          stagedImports: true
        }
      })
    );

  await repository.open();

  const invalidQueries = [
    {},
    {
      index: 'room',
      equals: 'ideas',
      limit: 0
    },
    {
      index: 'room',
      equals: 'ideas',
      limit: 101
    },
    {
      index: 'room',
      equals: 'ideas',
      limit: 1.5
    },
    {
      index: 'room',
      equals: 'ideas',
      limit: 10,
      direction: 'sideways'
    },
    {
      index: 'room',
      equals: 'ideas',
      limit: 10,
      cursor: ' invalid '
    }
  ];

  for (const query of invalidQueries) {
    await assert.rejects(
      repository.query('entries', query)
    );
  }

  await assert.rejects(
    repository.query('entries', {
      index: 'room',
      equals: 'ideas',
      limit: 10,
      cursor: 'cursor-1'
    }),
    /not supported/
  );

  await repository.close();
});

test('domain repository contract validates and detaches atomic batches', async function () {
  const w = boot();

  var submitted = null;

  const repository =
    w.Gregoir.vaultDomainRepository.create(
      createDomainTestProvider({
        commitBatch: function (batch) {
          submitted = batch;

          return Promise.resolve({
            ok: true,
            commitRevision: 'commit-2',
            results: batch.operations.map(function (operation) {
              return {
                collection: operation.collection,
                id: operation.id,
                revision: 'new-revision'
              };
            })
          });
        }
      })
    );

  await repository.open();

  const batch = {
    operations: [{
      type: 'create',
      collection: 'entries',
      id: 'entry-1',
      expectedRevision: null,
      record: {
        id: 'entry-1',
        text: 'Original'
      }
    }]
  };

  const pending = repository.commitBatch(batch);

  batch.operations[0].record.text = 'Changed after submission';

  const result = await pending;

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.commitRevision, 'commit-2');
  assert.strictEqual(submitted.operations[0].record.text, 'Original');

  await repository.close();
});

test('domain repository contract rejects unsafe and ambiguous batches', async function () {
  const w = boot();
  var providerCalls = 0;

  const repository =
    w.Gregoir.vaultDomainRepository.create(
      createDomainTestProvider({
        commitBatch: function () {
          providerCalls++;
          return Promise.resolve({
            ok: true,
            commitRevision: 'commit-1',
            results: []
          });
        }
      })
    );

  await repository.open();

  const invalidBatches = [
    { operations: [] },
    {
      operations: [{
        type: 'create',
        collection: 'entries',
        id: 'entry-1',
        expectedRevision: 'unexpected',
        record: { id: 'entry-1' }
      }]
    },
    {
      operations: [{
        type: 'update',
        collection: 'entries',
        id: 'entry-1',
        expectedRevision: null,
        record: { id: 'entry-1' }
      }]
    },
    {
      operations: [{
        type: 'delete',
        collection: 'entries',
        id: 'entry-1',
        expectedRevision: null
      }]
    },
    {
      operations: [{
        type: 'update',
        collection: 'entries',
        id: 'entry-1',
        expectedRevision: 'revision-1',
        record: { id: 'different-id' }
      }]
    },
    {
      operations: [
        {
          type: 'delete',
          collection: 'entries',
          id: 'entry-1',
          expectedRevision: 'revision-1'
        },
        {
          type: 'delete',
          collection: 'entries',
          id: 'entry-1',
          expectedRevision: 'revision-1'
        }
      ]
    },
    {
      operations: [{
        type: 'delete',
        collection: '../entries',
        id: 'entry-1',
        expectedRevision: 'revision-1'
      }]
    }
  ];

  for (const batch of invalidBatches) {
    await assert.rejects(
      repository.commitBatch(batch)
    );
  }

  assert.strictEqual(providerCalls, 0);

  await repository.close();
});

test('domain repository contract rejects malformed provider batch results', async function () {
  const w = boot();

  const repository =
    w.Gregoir.vaultDomainRepository.create(
      createDomainTestProvider({
        commitBatch: function () {
          return Promise.resolve({
            ok: true,
            commitRevision: 'commit-1',
            results: []
          });
        }
      })
    );

  await repository.open();

  await assert.rejects(
    repository.commitBatch({
      operations: [{
        type: 'create',
        collection: 'entries',
        id: 'entry-1',
        expectedRevision: null,
        record: { id: 'entry-1' }
      }]
    }),
    /invalid committed batch/
  );

  await repository.close();
});

test('domain repository contract stages and finalises imports through explicit operations', async function () {
  const w = boot();
  const calls = [];

  const repository =
    w.Gregoir.vaultDomainRepository.create(
      createDomainTestProvider({
        startImport: function (metadata) {
          calls.push(['start', metadata.source]);

          return Promise.resolve({
            ok: true,
            importId: 'import-1'
          });
        },

        appendImport: function (id, chunkId, records) {
          calls.push(['append', id, chunkId, records.length]);

          return Promise.resolve({ ok: true });
        },

        finalizeImport: function (id) {
          calls.push(['finalize', id]);

          return Promise.resolve({
            ok: true,
            commitRevision: 'import-commit-1'
          });
        },

        abortImport: function (id) {
          calls.push(['abort', id]);

          return Promise.resolve({ ok: true });
        }
      })
    );

  await repository.open();

  const started = await repository.startImport({
    source: 'chatgpt-export',
    idempotencyKey: 'chatgpt-export-session-1'
  });

  assert.strictEqual(started.importId, 'import-1');

  const records = [{
    id: 'conversation-1',
    title: 'Original conversation'
  }];

  await repository.appendImport(
    started.importId,
    'chunk-1',
    records
  );
  
  records[0].title = 'Changed after submission';

  const finalised = await repository.finalizeImport(
    started.importId
  );

  assert.strictEqual(finalised.ok, true);
  assert.strictEqual(
    finalised.commitRevision,
    'import-commit-1'
  );

  await repository.abortImport(started.importId);

  assert.deepStrictEqual(
    calls,
    [
      ['start', 'chatgpt-export'],
      ['append', 'import-1', 'chunk-1', 1],
      ['finalize', 'import-1'],
      ['abort', 'import-1']
    ]
  );

  await repository.close();
});

test('domain repository contract rejects staged imports when the provider does not support them', async function () {
  const w = boot();

  const capabilities = {
    atomicBatches: true,
    recordRevisions: true,
    indexedQueries: true,
    cursorPagination: true,
    durableCommits: false,
    crossContextCoordination: false,
    stagedImports: false
  };

  const repository =
    w.Gregoir.vaultDomainRepository.create(
      createDomainTestProvider({
        capabilities: capabilities
      })
    );

  await repository.open();

  await assert.rejects(
    repository.startImport({
      source: 'test',
      idempotencyKey: 'test-import-session-1'
    }),
    /not supported/
  );

  await repository.close();
});

test('domain repository contract requires stable import and chunk identities', async function () {
  const w = boot();

  const repository =
    w.Gregoir.vaultDomainRepository.create(
      createDomainTestProvider()
    );

  await repository.open();

  await assert.rejects(
    repository.startImport({
      source: 'chatgpt-export'
    }),
    /idempotency key/
  );

  await assert.rejects(
    repository.appendImport(
      'import-1',
      '',
      [{ id: 'record-1' }]
    ),
    /Invalid import chunk/
  );

  await assert.rejects(
    repository.appendImport(
      'import-1',
      'chunk-1',
      []
    ),
    /Invalid import chunk/
  );

  await repository.close();
});

test('domain repository contract waits for opening and active operations before closing', async function () {
  const w = boot();

  let resolveOpen;
  let resolveRead;
  let openCalls = 0;
  let closeCalls = 0;

  const repository =
    w.Gregoir.vaultDomainRepository.create(
      createDomainTestProvider({
        open: function () {
          openCalls++;

          if (openCalls > 1) {
            return Promise.resolve({ ok: true });
          }

          return new Promise(function (resolve) {
            resolveOpen = resolve;
          });
        },

        getRecord: function () {
          return new Promise(function (resolve) {
            resolveRead = resolve;
          });
        },

        close: function () {
          closeCalls++;

          return Promise.resolve();
        }
      })
    );

  const opening = repository.open();
  const closing = repository.close();

  await Promise.resolve();

  assert.strictEqual(typeof resolveOpen, 'function');

  resolveOpen({ ok: true });

  await opening;
  await closing;

  assert.strictEqual(closeCalls, 1);

  await assert.rejects(
    repository.get('entries', 'entry-1'),
    /not open/
  );

  await repository.open();

  const reading = repository.get('entries', 'entry-1');
  const closingAgain = repository.close();

  await Promise.resolve();

  assert.strictEqual(typeof resolveRead, 'function');

  resolveRead({
    ok: true,
    record: {
      id: 'entry-1',
      value: 'stored'
    },
    revision: 'revision-1'
  });

  const result = await reading;
  await closingAgain;

  assert.strictEqual(result.record.id, 'entry-1');
  assert.strictEqual(closeCalls, 2);
});

test('domain repository contract rejects provider records with mismatched IDs', async function () {
  const w = boot();

  const repository =
    w.Gregoir.vaultDomainRepository.create(
      createDomainTestProvider({
        getRecord: function () {
          return Promise.resolve({
            ok: true,
            record: {
              id: 'different-entry',
              value: 'stored'
            },
            revision: 'revision-1'
          });
        }
      })
    );

  await repository.open();

  await assert.rejects(
    repository.get('entries', 'entry-1'),
    /wrong ID/
  );

  await repository.close();
});

test('domain repository contract accepts opaque pagination cursors', async function () {
  const w = boot();

  const repository =
    w.Gregoir.vaultDomainRepository.create(
      createDomainTestProvider({
        queryRecords: function () {
          return Promise.resolve({
            ok: true,
            records: [],
            nextCursor: 'eyJrZXkiOiJ2YWx1ZSJ9+/='
          });
        }
      })
    );

  await repository.open();

  const page = await repository.query('entries', {
    index: 'room',
    equals: 'ideas',
    limit: 10,
    cursor: null
  });

  assert.strictEqual(
    page.nextCursor,
    'eyJrZXkiOiJ2YWx1ZSJ9+/='
  );

  await repository.close();
});

test('vault repository bootstrap verifies the real legacy store snapshot without changing storage', async function () {
  const w = boot();

  w.Gregoir.store.load();
  w.Gregoir.store.migrate();

  const originalData = w.Gregoir.store.data();
  const originalRaw = w.localStorage.getItem('gregoir.v1');

  const result =
    await w.Gregoir.vaultRepositoryBootstrap
      .verifyLegacySnapshot(w.Gregoir.store);

  assert.strictEqual(result.ok, true);

  assert.strictEqual(
    result.providerId,
    'legacy-localstorage-readonly'
  );

  assert.strictEqual(
    typeof result.revision,
    'string'
  );

  assert.strictEqual(result.schemaVersion, 3);
  assert.strictEqual(result.entryCount, 0);
  assert.strictEqual(result.conversationCount, 0);
  assert.strictEqual(result.messageCount, 0);

  assert.strictEqual(
    result.capabilities.atomicCommit,
    false
  );

  assert.strictEqual(
    result.capabilities.durableCommits,
    false
  );

  assert.strictEqual(
    w.Gregoir.store.data(),
    originalData
  );

  assert.strictEqual(
    w.localStorage.getItem('gregoir.v1'),
    originalRaw
  );
});

test('vault repository bootstrap rejects a persisted snapshot changed outside the loaded store', async function () {
  const w = boot();

  w.Gregoir.store.load();
  w.Gregoir.store.migrate();

  w.localStorage.setItem(
    'gregoir.v1',
    JSON.stringify({
      externallyChanged: true
    })
  );

  const result =
    await w.Gregoir.vaultRepositoryBootstrap
      .verifyLegacySnapshot(w.Gregoir.store);

  assert.strictEqual(result.ok, false);

  assert.strictEqual(
    result.reason,
    'snapshot-unavailable'
  );
});

function printAskEvaluationSummary() {
  const summary = summariseAskEvaluationCases(askEvaluationResults);

  const namedEvaluationTests = tests.filter(function (item) {
    return item[0].indexOf('ask evaluation:') === 0;
  }).length;

  const behaviours = ['answer', 'clarify', 'abstain', 'suggest'];
  const expectedAbstentions = summary.behaviours.abstain.total;

  const abstentionShare = summary.total
    ? (expectedAbstentions / summary.total * 100).toFixed(1)
    : '0.0';

  console.log('');
  console.log('ASK EVALUATION SUMMARY');
  console.log(
    'Structured scenarios: ' +
    summary.passed + '/' + summary.total +
    ' passed; ' + summary.failed + ' failed'
  );

  console.log(
    'Named Ask evaluation tests in suite: ' + namedEvaluationTests
  );

  console.log(
    'Expected behaviour results (curated test set, not user traffic):'
  );

  behaviours.forEach(function (name) {
    const group = summary.behaviours[name];

    console.log(
      '  ' + name + ': ' +
      group.passed + '/' + group.total + ' scenarios passed'
    );
  });

  console.log(
    'Expected-answer pattern checks: ' +
    summary.answer.passed + '/' + summary.answer.checked
  );

  console.log(
    'Expected-source-ID checks: ' +
    summary.sources.passed + '/' + summary.sources.checked
  );

  console.log(
    'Clarification correctness: ' +
    summary.behaviours.clarify.passed + '/' +
    summary.behaviours.clarify.total + ' selected scenarios'
  );

  console.log(
    'Appropriate abstention: ' +
    summary.behaviours.abstain.passed + '/' +
    summary.behaviours.abstain.total + ' selected scenarios'
  );

  console.log(
    'Abstention rate: NOT MEASURED as a product rate; ' +
    expectedAbstentions + '/' + summary.total +
    ' curated scenarios expect abstention (' +
    abstentionShare + '% of this test set only)'
  );

  console.log(
    'False-positive rate: NOT MEASURED; the current cases do not ' +
    'classify every factual claim against a complete ground-truth set.'
  );

  const sourceAudit =
    summariseAskEvaluationSourceAudit(askEvaluationSourceAudit);

  console.log(
    'Semantic source-support checks: ' +
    sourceAudit.passed + '/' + sourceAudit.checked +
    ' returned sources across ' +
    sourceAudit.tests + '/' + namedEvaluationTests +
    ' named tests (' + sourceAudit.results +
    ' Ask results; ' + sourceAudit.emptyResults +
    ' with no returned sources).'
  );

  console.log(
    'Global source precision: NOT MEASURED; the curated regression set ' +
    'does not represent real user questions or classify every possible claim.'
  );

  console.log(
    'Global answer accuracy: NOT MEASURED; expected-answer patterns ' +
    'are regression assertions, not a representative accuracy sample.'
  );
}

registerChatgptZipRealTests(test, boot);
registerVaultRecordModelTests(test, boot);
registerVaultDomainServiceTests(test, boot);
(async function () {
  let failed = 0;

  for (let i = 0; i < tests.length; i++) {
    const t = tests[i];

    try {
      await t[1]();
      console.log('PASS', t[0]);
    } catch (e) {
      failed++;
      console.log('FAIL', t[0], '-', e.message);
    }
  }

  printAskEvaluationSummary();

  console.log((tests.length - failed) + '/' + tests.length + ' tests passed');
  process.exit(failed ? 1 : 0);
})();
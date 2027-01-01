
'use strict';

var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var playwright = require('playwright');
var registerVaultAssetServiceTests =
  require('./vault-asset-service');
var registryBenchmark = require('./schema-v4-registry-benchmark');
var registerIndexedDBV5MigrationTests =
  require('./indexeddb-v5-migration');
var registerIndexedDBAssetTests =
  require('./indexeddb-assets');
var registerStage1PersistenceAssuranceTests =
  require('./stage1-persistence-assurance');
  
var ROOT = path.resolve(__dirname, '..');
var server;
var browser;
var baseUrl;
var failures = 0;
var passed = 0;

var mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml'
};

function startServer() {
  server = http.createServer(function (req, res) {
    var pathname;

    try {
      pathname = decodeURIComponent(
        new URL(req.url, 'http://localhost').pathname
      );
    } catch (error) {
      res.writeHead(400);
      res.end('Bad request');
      return;
    }

    if (pathname === '/') pathname = '/index.html';

    var filePath = path.resolve(ROOT, '.' + pathname);

    if (!filePath.startsWith(ROOT + path.sep)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    fs.readFile(filePath, function (error, content) {
      if (error) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }

      res.writeHead(200, {
        'Content-Type': mimeTypes[path.extname(filePath)] ||
          'application/octet-stream',
        'Cache-Control': 'no-store'
      });

      res.end(content);
    });
  });

  return new Promise(function (resolve) {
    server.listen(0, '127.0.0.1', function () {
      baseUrl = 'http://127.0.0.1:' +
        server.address().port;
      resolve();
    });
  });
}

async function openPage(viewport) {
  var context = await browser.newContext({
    viewport: viewport || { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true
  });

  var page = await context.newPage();
  var pageErrors = [];

  page.on('pageerror', function (error) {
    pageErrors.push(error.message);
  });

  // External fonts must not make the tests network-dependent.
  await page.route(
    /^https:\/\/fonts\.(googleapis|gstatic)\.com\//,
    function (route) {
      return route.abort();
    }
  );

  await page.goto(baseUrl, { waitUntil: 'load' });

  return {
    page: page,
    context: context,
    pageErrors: pageErrors
  };
}

async function savedData(page) {
  return page.evaluate(function () {
    return JSON.parse(
      localStorage.getItem('gregoir.v1') || '{}'
    );
  });
}

async function saveText(page, text) {
  await page.locator('#talk-input').fill(text);
  await page.locator('#send').click();
}

function dateDaysAgo(days) {
  var date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() - days);
  return date.toISOString();
}

function dateLastYearToday() {
  var date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setFullYear(date.getFullYear() - 1);
  return date.toISOString();
}

function resurfaceEntry(id, text, room, created, done) {
  return {
    id: id,
    text: text,
    room: room,
    when: null,
    hasTime: false,
    amount: null,
    fact: null,
    amounts: null,
    created: created,
    done: Boolean(done)
  };
}

async function seedResurfaceEntries(page, entries) {
  await page.evaluate(function (savedEntries) {
    localStorage.setItem('gregoir.v1', JSON.stringify({
      schemaVersion: 1,
      entries: savedEntries,
      learned: {},
      customRooms: [],
      ask: {
        aliases: [],
        boosts: {},
        unanswered: []
      }
    }));
  }, entries);

  await page.reload({ waitUntil: 'load' });
}

async function check(name, test) {
  var opened;

  try {
    opened = await openPage();

    await opened.page.evaluate(function () {
      window.__makeArchiveMigrationProof = async function (
        migrationType,
        datasetId,
        conversations,
        messages
      ) {
        var integrity = window.Gregoir.archiveIntegrity;

        var sourcePayload = {
          datasetId: datasetId,
          conversations: conversations,
          messages: messages
        };

        return {
          migrationType: migrationType,
          formatVersion: 1,
          sourceSchemaVersion: 3,
          datasetId: datasetId,
          conversationCount: conversations.length,
          messageCount: messages.length,
          conversationOrder: conversations.map(function (record) {
            return record.id;
          }),
          messageOrder: messages.map(function (record) {
            return record.id;
          }),
          digestAlgorithm: 'sha256',
          digest: await integrity.digest(sourcePayload, 'sha256')
        };
      };
    });

    await test(opened.page);

    assert.deepStrictEqual(
      opened.pageErrors,
      [],
      'Browser JavaScript errors: ' +
        opened.pageErrors.join('; ')
    );

    passed++;
    console.log('PASS', name);
  } catch (error) {
    failures++;
    console.error('FAIL', name);
    console.error(error.stack || error.message);
  } finally {
    if (opened) {
      await opened.context.close();
    }
  }
}

async function runStorageBenchmark() {
  var opened = await openPage();

  try {
    var report = await opened.page.evaluate(function () {
      var sizes = [250, 1000, 3000, 5000];
      var store = window.Gregoir.store;
      var rows = [];

      function medianTime(fn) {
        var times = [];
        for (var i = 0; i < 3; i++) {
          var start = performance.now();
          fn();
          times.push(performance.now() - start);
        }
        times.sort(function (a, b) { return a - b; });
        return Number(times[1].toFixed(2));
      }

      sizes.forEach(function (size) {
        var entries = [];
        for (var i = 0; i < size; i++) {
          entries.push({
            id: 'benchmark_' + size + '_' + i,
            text: 'Synthetic memory ' + i +
              ': a representative note containing ordinary personal details, ' +
              'a location, a reminder and useful context.',
            room: 'notes',
            when: null,
            hasTime: false,
            amount: null,
            fact: null,
            amounts: null,
            created: '2026-01-15T12:00:00.000Z',
            done: false
          });
        }

        var data = store.data();
        data.schemaVersion = 1;
        data.entries = entries;
        data.learned = {};
        data.customRooms = [];
        data.ask = {
          aliases: [],
          boosts: Object.create(null),
          unanswered: []
        };

        var stringifyMs = medianTime(function () {
          JSON.stringify(data);
        });
        var start = performance.now();
        var saved = store.save();
        var saveMs = Number((performance.now() - start).toFixed(2));

        if (!saved) {
          rows.push({
            entries: size,
            saved: false,
            saveError: store.saveError()
          });
          return;
        }

        var raw = localStorage.getItem('gregoir.v1');
        var parseMs = medianTime(function () { JSON.parse(raw); });
        var loadMs = medianTime(function () { store.load(); });

        rows.push({
          entries: size,
          saved: true,
          jsonCharacters: raw.length,
          approximateUtf16Bytes: raw.length * 2,
          stringifyMedianMs: stringifyMs,
          saveMs: saveMs,
          parseMedianMs: parseMs,
          appLoadMedianMs: loadMs,
          loadedEntries: store.data().entries.length
        });
      });

      var longRows = [];
      var longSizes = [250, 500, 1000, 1500, 2000, 2500, 3000];

      longSizes.forEach(function (size) {
        var entries = [];

        for (var i = 0; i < size; i++) {
          var prefix = 'Maximum-length synthetic memory ' + i + ': ';
          var entryText = prefix +
            new Array(1000 - prefix.length + 1).join('x');

          entries.push({
            id: 'long_benchmark_' + size + '_' + i,
            text: entryText,
            room: 'notes',
            when: null,
            hasTime: false,
            amount: null,
            fact: null,
            amounts: null,
            created: '2026-01-15T12:00:00.000Z',
            done: false
          });
        }

        var data = store.data();
        data.schemaVersion = 1;
        data.entries = entries;
        data.learned = {};
        data.customRooms = [];
        data.ask = {
          aliases: [],
          boosts: Object.create(null),
          unanswered: []
        };

        var attemptedJson = JSON.stringify(data);

        var stringifyMs = medianTime(function () {
          JSON.stringify(data);
        });

        var start = performance.now();
        var saved = store.save();
        var saveMs = Number((performance.now() - start).toFixed(2));

        var row = {
          entries: size,
          entryCharacters: 1000,
          attemptedJsonCharacters: attemptedJson.length,
          approximateUtf16Bytes: attemptedJson.length * 2,
          stringifyMedianMs: stringifyMs,
          saveMs: saveMs,
          saved: saved,
          saveError: saved ? null : store.saveError()
        };

        if (saved) {
          var raw = localStorage.getItem('gregoir.v1');

          row.storedJsonCharacters = raw.length;

          row.parseMedianMs = medianTime(function () {
            JSON.parse(raw);
          });

          row.appLoadMedianMs = medianTime(function () {
            store.load();
          });

          row.loadedEntries = store.data().entries.length;
        }

        longRows.push(row);
      });
      
      var recoveryCount = 0;
      var recoveryCharacters = 0;
      var corruptCount = 0;
      var corruptCharacters = 0;

      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (!key) continue;
        if (
          key.indexOf('gregoir.v1.recovery.') !== 0 &&
          key.indexOf('gregoir.v1.corrupt.') !== 0
        ) continue;

        var value = localStorage.getItem(key) || '';
        if (key.indexOf('gregoir.v1.recovery.') === 0) {
          recoveryCount++;
          recoveryCharacters += key.length + value.length;
        } else {
          corruptCount++;
          corruptCharacters += key.length + value.length;
        }
      }

      var largest = rows[rows.length - 1];
      return {
        rows: rows,
        longRows: longRows,
        recoveryCount: recoveryCount,
        recoveryCharacters: recoveryCharacters,
        corruptCount: corruptCount,
        corruptCharacters: corruptCharacters,
        projectedCopies: largest && largest.saved
          ? [1, 5, 10].map(function (count) {
              return {
                additionalCopies: count,
                approximateUtf16Bytes: largest.approximateUtf16Bytes * count
              };
            })
          : []
      };
    });

    console.log('STORAGE BENCHMARK: SHORT ENTRIES');
    console.table(report.rows);

    console.log('STORAGE BENCHMARK: 1000-CHARACTER ENTRIES');
    console.table(report.longRows);
    console.log('Recovery copies:', report.recoveryCount,
      'Stored characters:', report.recoveryCharacters);
    console.log('Corrupt copies:', report.corruptCount,
      'Stored characters:', report.corruptCharacters);
    console.log('Projected extra full-record copies:', report.projectedCopies);

    assert.deepStrictEqual(opened.pageErrors, []);
    assert.strictEqual(report.rows.length, 4);
    assert.strictEqual(report.longRows.length, 7);

    report.rows.forEach(function (row) {
      if (row.saved) {
        assert.strictEqual(row.loadedEntries, row.entries);
      }
    });
    report.longRows.forEach(function (row) {
      if (row.saved) {
        assert.strictEqual(row.loadedEntries, row.entries);
      }
    });    
  } finally {
    await opened.context.close();
  }
}

async function runArchiveBenchmark() {
  var sizes = [
    { conversations: 10, messages: 100 },
    { conversations: 100, messages: 2000 },
    { conversations: 500, messages: 10000 }
  ];

  var rows = [];

  for (var sizeIndex = 0; sizeIndex < sizes.length; sizeIndex++) {
    var size = sizes[sizeIndex];
    var opened = await openPage();

    try {
      var result = await opened.page.evaluate(function (target) {
        var store = window.Gregoir.store;
        var data = store.data();
        var conversations = [];
        var messages = [];
        var receivedAt = '2026-11-29T12:00:00.000Z';

        function pad(value, width) {
          var result = String(value);

          while (result.length < width) {
            result = '0' + result;
          }

          return result;
        }

        function medianTime(fn) {
          var times = [];

          for (var i = 0; i < 3; i++) {
            var start = performance.now();
            fn();
            times.push(performance.now() - start);
          }

          times.sort(function (a, b) {
            return a - b;
          });

          return Number(times[1].toFixed(2));
        }

        data.schemaVersion = 3;
        data.entries = [];
        data.learned = {};
        data.customRooms = [];
        data.ask = {
          aliases: [],
          boosts: {},
          unanswered: []
        };
        data.conversations = [];
        data.messages = [];
        data.memories = [];
        data.memorySources = [];
        data.memoryRelations = [];

        var messagesPerConversation =
          target.messages / target.conversations;

        for (var c = 0; c < target.conversations; c++) {
          var conversationId = 'con_benchmark_' + pad(c, 4);
          var userId = 'par_benchmark_' + pad(c, 4) + '_user';
          var assistantId =
            'par_benchmark_' + pad(c, 4) + '_assistant';

          conversations.push({
            id: conversationId,
            title: 'Benchmark conversation ' + pad(c, 4),
            origin: {
              type: 'gregoir_native',
              sourceId: null,
              label: 'Created in Gregoir'
            },
            status: 'active',
            participants: [
              {
                id: userId,
                sourceParticipantId: null,
                kind: 'user',
                displayName: 'User',
                identityStatus: 'unresolved',
                identityKey: null,
                identityHistory: []
              },
              {
                id: assistantId,
                sourceParticipantId: null,
                kind: 'assistant',
                displayName: 'Assistant',
                identityStatus: 'unresolved',
                identityKey: null,
                identityHistory: []
              }
            ],
            createdAt: null,
            updatedAt: null,
            receivedAt: receivedAt,
            governance: {}
          });
        }

        for (var m = 0; m < target.messages; m++) {
          var conversationIndex = Math.floor(
            m / messagesPerConversation
          );

          var conversationKey =
            'con_benchmark_' + pad(conversationIndex, 4);

          var isUser = m % 2 === 0;
          var attribution = isUser ? 'user' : 'assistant';

          messages.push({
            id: 'msg_benchmark_' + pad(m, 6),
            conversationId: conversationKey,
            sequence: m % messagesPerConversation,
            role: null,
            author: {
              kind: 'participant',
              participantId:
                'par_benchmark_' +
                pad(conversationIndex, 4) +
                (isUser ? '_user' : '_assistant'),
              attribution: attribution
            },
            text:
              'Message ' + pad(m, 6) +
              ': We discussed the appointment, next steps, ' +
              'and the date to review the result.',
            originalTimestamp: null,
            timestamp: null,
            timestampPrecision: 'unknown',
            sourceTimezone: null,
            timestampStatus: 'unknown',
            receivedAt: receivedAt,
            origin: {
              type: 'gregoir_native',
              sourceConversationId: null,
              sourceMessageId: null
            },
            quotedSpeakers: [],
            governance: {}
          });
        }

        data.conversations = conversations;
        data.messages = messages;

        var saveStart = performance.now();
        var saved = store.save();
        var saveMs = Number(
          (performance.now() - saveStart).toFixed(2)
        );
        var saveError = saved ? null : store.saveError();

        var loadMedianMs = null;
        var loadedConversations = null;
        var loadedMessages = null;
        var loadPreservedExactText = false;

        if (saved) {
          loadMedianMs = medianTime(function () {
            store.load();
          });

          loadedConversations =
            store.data().conversations.length;

          loadedMessages =
            store.data().messages.length;

          loadPreservedExactText = (
            loadedMessages === target.messages &&
            store.data().messages[0].text ===
              'Message 000000: We discussed the appointment, next steps, and the date to review the result.' &&
            store.data().messages[loadedMessages - 1].text ===
              'Message ' +
              pad(target.messages - 1, 6) +
              ': We discussed the appointment, next steps, and the date to review the result.'
          );
        }

        var backupJson = '';
        var exportMedianMs = null;
        var backupBytes = 0;

        exportMedianMs = medianTime(function () {
          backupJson = JSON.stringify(store.data(), null, 2);
        });

        backupBytes = new Blob([backupJson]).size;

        return {
          conversations: target.conversations,
          messages: target.messages,
          saved: saved,
          saveError: saveError,
          saveMs: saveMs,
          loadAndValidationMedianMs: loadMedianMs,
          loadedConversations: loadedConversations,
          loadedMessages: loadedMessages,
          loadPreservedExactText: loadPreservedExactText,          exportSerializationMedianMs: exportMedianMs,
          backupBytes: backupBytes,
          backupMiB: Number(
            (backupBytes / (1024 * 1024)).toFixed(2)
          ),
          approximateStoredUtf16Bytes: saved
            ? localStorage.getItem('gregoir.v1').length * 2
            : null,
          backupJson: backupJson,
          expectedFirstText: messages[0].text,
          expectedLastText: messages[messages.length - 1].text
        };
      }, size);

      var restore = await opened.page.evaluate(async function (payload) {
        var store = window.Gregoir.store;
        var result = {
          attempted: false,
          restored: false,
          restoreMs: null,
          reason: null,
          conversations: 0,
          messages: 0,
          exactTextPreserved: false
        };

        if (payload.backupBytes > 5 * 1024 * 1024) {
          result.reason = 'backup-exceeds-existing-5-MiB-import-limit';
          return result;
        }

        localStorage.removeItem('gregoir.v1');
        store.load();

        var file = new Blob(
          [payload.backupJson],
          { type: 'application/json' }
        );

        result.attempted = true;

        var start = performance.now();

        var imported = await new Promise(function (resolve) {
          store.importJSON(file, function (ok) {
            resolve(ok);
          });
        });

        result.restoreMs = Number(
          (performance.now() - start).toFixed(2)
        );

        result.restored = imported;
        result.reason = imported ? null : store.saveError();

        if (imported) {
          var restoredData = store.data();

          result.conversations =
            restoredData.conversations.length;

          result.messages =
            restoredData.messages.length;

          result.exactTextPreserved = (
            restoredData.messages.length === payload.messages &&
            restoredData.messages[0].text ===
              payload.expectedFirstText &&
            restoredData.messages[
              restoredData.messages.length - 1
            ].text === payload.expectedLastText
          );
        }

        return result;
      }, result);

      var row = {
        conversations: result.conversations,
        messages: result.messages,
        saved: result.saved,
        saveError: result.saveError,
        saveMs: result.saveMs,
        loadAndValidationMedianMs:
          result.loadAndValidationMedianMs,
        loadedConversations: result.loadedConversations,
        loadedMessages: result.loadedMessages,
        loadPreservedExactText: result.loadPreservedExactText,          
        exportSerializationMedianMs:
          result.exportSerializationMedianMs,
        backupMiB: result.backupMiB,
        approximateStoredUtf16Bytes:
          result.approximateStoredUtf16Bytes,
        restoreAttempted: restore.attempted,
        restored: restore.restored,
        restoreMs: restore.restoreMs,
        restoreReason: restore.reason,
        restoredConversations: restore.conversations,
        restoredMessages: restore.messages,
        exactTextPreserved: restore.exactTextPreserved
      };

      rows.push(row);

      console.log(
        'ARCHIVE BENCHMARK: ' +
        size.conversations + ' conversations / ' +
        size.messages + ' messages'
      );

      console.table([row]);

      if (row.saved) {
        assert.strictEqual(
          row.loadAndValidationMedianMs !== null,
          true
        );
        assert.strictEqual(
          row.loadedConversations,
          row.conversations
        );

        assert.strictEqual(
          row.loadedMessages,
          row.messages
        );

        assert.strictEqual(
          row.loadPreservedExactText,
          true
        );        
      }

      if (row.restored) {
        assert.strictEqual(
          row.restoredConversations,
          row.conversations
        );

        assert.strictEqual(
          row.restoredMessages,
          row.messages
        );

        assert.strictEqual(
          row.exactTextPreserved,
          true
        );
      }
    } finally {
      await opened.context.close();
    }
  }

  console.log('ARCHIVE BENCHMARK SUMMARY');
  console.table(rows);

  assert.strictEqual(rows.length, 3);
}

async function run() {
  await startServer();

  browser = await playwright.chromium.launch({
    headless: true
  });

  await registerIndexedDBV5MigrationTests(check);
  await registerIndexedDBAssetTests(check);
  await registerVaultAssetServiceTests(check);
  await registerStage1PersistenceAssuranceTests(check);
  await check('portable archive incremental SHA-512 is available in the browser', async function (page) {
    var result = await page.evaluate(async function () {
      var api = window.Gregoir && window.Gregoir.archiveHashing;
  
      if (
        !api ||
        api.algorithm !== 'SHA-512' ||
        typeof api.hashReadableStream !== 'function' ||
        typeof api.hashBlob !== 'function'
      ) {
        return {
          available: false
        };
      }
  
      var bytes = new TextEncoder().encode('abc');
  
      var streamResult = await api.hashReadableStream(
        new ReadableStream({
          start: function (controller) {
            controller.enqueue(bytes.subarray(0, 1));
            controller.enqueue(bytes.subarray(1));
            controller.close();
          }
        }),
        {
          maxBytes: 3
        }
      );
  
      var blobResult = await api.hashBlob(
        new Blob([bytes]),
        {
          maxBytes: 3
        }
      );
  
      var limitRejected = false;
  
      try {
        await api.hashBlob(
          new Blob([bytes]),
          {
            maxBytes: 2
          }
        );
      } catch (error) {
        limitRejected = error instanceof RangeError;
      }
  
      return {
        available: true,
        streamResult: streamResult,
        blobResult: blobResult,
        limitRejected: limitRejected
      };
    });

    assert.strictEqual(result.available, true);

    var expected =
      'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a' +
      '2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f';

    assert.strictEqual(result.streamResult.algorithm, 'SHA-512');
    assert.strictEqual(result.streamResult.digest, expected);
    assert.strictEqual(result.streamResult.size, 3);

    assert.strictEqual(result.blobResult.algorithm, 'SHA-512');
    assert.strictEqual(result.blobResult.digest, expected);
    assert.strictEqual(result.blobResult.size, 3);

    assert.strictEqual(result.limitRejected, true);
  });
  await check('production startup keeps LocalStorage active behind the archive persistence boundary', async function (page) {
    var result = await page.evaluate(function () {
      var boundary = window.Gregoir.archivePersistence;

      if (!boundary) {
        return {
          available: false
        };
      }

      return {
        available: true,
        activeProvider: boundary.getActiveProvider(),
        legacyStoreMatches:
          boundary.getLegacyStore() === window.Gregoir.store,
        indexedDBCandidateAvailable:
          boundary.getIndexedDBRepository() !== null,
        status: boundary.status(),
        activation: boundary.activationPreflight(),
        lifecycleStatus:
          window.Gregoir.applicationLifecycleInstance.status(),
        appInert:
          document.getElementById('app').hasAttribute('inert'),
        startupStatusHidden:
          document.getElementById('startup-status').hidden,        
      };
    });

    assert.strictEqual(result.available, true);
    assert.ok(result.lifecycleStatus);

    assert.strictEqual(
      result.lifecycleStatus.state,
      'ready'
    );

    assert.strictEqual(result.appInert, false);
    assert.strictEqual(result.startupStatusHidden, true);

    assert.strictEqual(
      result.activeProvider,
      'legacy-localstorage'
    );
    assert.strictEqual(result.legacyStoreMatches, true);
    assert.strictEqual(
      result.status.indexedDBActive,
      false
    );
    assert.strictEqual(
      result.status.activeProvider,
      'legacy-localstorage'
    );
    assert.strictEqual(
      result.status.indexedDBCandidateAvailable,
      result.indexedDBCandidateAvailable
    );
    assert.strictEqual(result.activation.ok, false);
    assert.strictEqual(
      result.activation.reason,
      'production-integration-incomplete'
    );
    assert.strictEqual(
      result.activation.blockers.length,
      4
    );
  });


  await check('archive service exposes asynchronous detached snapshots without activating IndexedDB', async function (page) {
    var result = await page.evaluate(async function () {
      var service = window.Gregoir.archiveService;

      if (
        !service ||
        typeof service.read !== 'function'
      ) {
        return {
          available: false
        };
      }

      var firstPromise = service.read();
      var firstWasPromise = !!(
        firstPromise &&
        typeof firstPromise.then === 'function'
      );
      var first = await firstPromise;

      if (!first || first.ok !== true) {
        return {
          available: true,
          readOk: false,
          reason: first && first.reason
        };
      }

      var originalConversationCount =
        first.state.conversations.length;

      var originalMessageCount =
        first.state.messages.length;

      first.state.conversations.push({
        id: 'service-snapshot-mutation-probe'
      });

      first.state.messages.push({
        id: 'service-message-mutation-probe'
      });

      var second = await service.read();

      return {
        available: true,
        readOk: true,
        provider: service.provider(),
        firstWasPromise: firstWasPromise,
        secondReadOk: second.ok,
        originalConversationCount: originalConversationCount,
        originalMessageCount: originalMessageCount,
        secondConversationCount:
          second.state.conversations.length,
        secondMessageCount:
          second.state.messages.length,
        writeMode: second.state.writeMode,
        snapshotVerified: second.state.snapshotVerified,
        indexedDBActive:
          window.Gregoir.archivePersistence.status()
            .indexedDBActive
      };
    });

    assert.strictEqual(result.available, true);
    assert.strictEqual(result.readOk, true);
    assert.strictEqual(result.firstWasPromise, true);    
    assert.strictEqual(result.provider, 'legacy-localstorage');
    assert.strictEqual(result.secondReadOk, true);

    assert.strictEqual(
      result.secondConversationCount,
      result.originalConversationCount
    );

    assert.strictEqual(
      result.secondMessageCount,
      result.originalMessageCount
    );

    assert.strictEqual(result.indexedDBActive, false);
    assert.ok(
      result.writeMode === 'owner' ||
      result.writeMode === 'unprotected' ||
      result.writeMode === 'readonly'
    );
  });

  await check('application starts and displays its title', async function (page) {
    assert.strictEqual(
      await page.title(),
      'Gregoir'
    );

    assert.strictEqual(
      await page.locator('#screen-home').isVisible(),
      true
    );
  });

  await check('archive snapshot import is atomic and never overwrites an existing destination', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-archive-import-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName: databaseName,
            version: 1,
            validationMode: 'schema-v3'
          }
        );

      var conversation = {
        id: 'import-test-conversation',
        title: 'Imported conversation',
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

      var metadata = {
        migrationType: 'schema-v3-localstorage-copy',
        formatVersion: 1,
        datasetId: '123e4567-e89b-42d3-a456-426614174000'
      };

      var firstImport = await repository.importSnapshot(
        [conversation],
        [],
        metadata
      );

      var afterFirstImport = await repository.loadAll();
      var savedMetadata = await repository.getMetadata();

      var secondImport = await repository.importSnapshot(
        [conversation],
        [],
        metadata
      );

      var afterSecondImport = await repository.loadAll();

      var occupiedDatabaseName = databaseName + '-occupied';

      var occupiedRepository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName: occupiedDatabaseName,
            version: 1,
            validationMode: 'schema-v3'
          }
        );

      var existingConversation = Object.assign(
        {},
        conversation,
        {
          id: 'existing-destination-conversation',
          title: 'Must be preserved'
        }
      );

      await occupiedRepository.replaceAll(
        [existingConversation],
        [],
        {
          existing: true
        }
      );

      var occupiedImport =
        await occupiedRepository.importSnapshot(
          [conversation],
          [],
          metadata
        );

      var afterOccupiedImport =
        await occupiedRepository.loadAll();

      var occupiedMetadata =
        await occupiedRepository.getMetadata();

      return {
        firstImport: firstImport,
        firstConversationIds:
          afterFirstImport.conversations.map(function (item) {
            return item.id;
          }),
        firstMetadata: savedMetadata,
        secondImport: secondImport,
        secondConversationIds:
          afterSecondImport.conversations.map(function (item) {
            return item.id;
          }),
        occupiedImport: occupiedImport,
        occupiedConversationIds:
          afterOccupiedImport.conversations.map(function (item) {
            return item.id;
          }),
        occupiedMetadata: occupiedMetadata
      };
    });

    assert.strictEqual(result.firstImport.ok, true);
    assert.strictEqual(result.firstImport.imported, true);
    assert.strictEqual(result.firstImport.conversationCount, 1);
    assert.strictEqual(result.firstImport.messageCount, 0);

    assert.deepStrictEqual(
      result.firstConversationIds,
      ['import-test-conversation']
    );

    assert.deepStrictEqual(
      result.firstMetadata,
      {
        migrationType: 'schema-v3-localstorage-copy',
        formatVersion: 1,
        datasetId: '123e4567-e89b-42d3-a456-426614174000'
      }
    );

    assert.strictEqual(result.secondImport.ok, false);
    assert.strictEqual(
      result.secondImport.reason,
      'destination-not-empty'
    );

    assert.deepStrictEqual(
      result.secondConversationIds,
      ['import-test-conversation']
    );

    assert.strictEqual(result.occupiedImport.ok, false);
    assert.strictEqual(
      result.occupiedImport.reason,
      'destination-not-empty'
    );

    assert.deepStrictEqual(
      result.occupiedConversationIds,
      ['existing-destination-conversation']
    );

    assert.deepStrictEqual(
      result.occupiedMetadata,
      {
        existing: true
      }
    );
  });
  
  await check('archive repository shares changes across instances and handles database version upgrades safely', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-archive-lifecycle-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var firstRepository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName: databaseName,
            version: 1
          }
        );

      var secondRepository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName: databaseName,
            version: 1
          }
        );

      await firstRepository.replaceAll(
        [
          {
            id: 'lifecycle-conversation-one',
            title: 'First conversation'
          },
          {
            id: 'lifecycle-conversation-two',
            title: 'Second conversation'
          }
        ],
        [
          {
            id: 'lifecycle-message-one',
            conversationId: 'lifecycle-conversation-one',
            text: 'First original message'
          },
          {
            id: 'lifecycle-message-two',
            conversationId: 'lifecycle-conversation-one',
            text: 'Second original message'
          },
          {
            id: 'lifecycle-message-three',
            conversationId: 'lifecycle-conversation-two',
            text: 'Message to preserve'
          }
        ],
        {
          version: 1,
          source: 'lifecycle-test'
        }
      );

      var secondInstanceInitial =
        await secondRepository.loadAll();

      await secondRepository.putMessage({
        id: 'lifecycle-message-four',
        conversationId: 'lifecycle-conversation-two',
        text: 'Written by second instance'
      });

      var firstInstanceAfterWrite =
        await firstRepository.loadAll();

      await secondRepository.deleteConversation(
        'lifecycle-conversation-one'
      );

      var firstInstanceAfterDelete =
        await firstRepository.loadAll();

      var upgradedRepository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName: databaseName,
            version: 2
          }
        );

      var upgradedData =
        await upgradedRepository.loadAll();

      var oldVersionRejected = false;
      var oldVersionErrorName = '';

      try {
        await firstRepository.loadAll();
      } catch (error) {
        oldVersionRejected = true;
        oldVersionErrorName = error.name;
      }

      var currentVersionRepository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName: databaseName,
            version: 2
          }
        );

      var currentVersionData =
        await currentVersionRepository.loadAll();

      return {
        initialConversationIds:
          secondInstanceInitial.conversations.map(function (item) {
            return item.id;
          }),

        initialMessageCount:
          secondInstanceInitial.messages.length,

        messageCountAfterSecondInstanceWrite:
          firstInstanceAfterWrite.messages.length,

        messageIdsAfterDelete:
          firstInstanceAfterDelete.messages.map(function (item) {
            return item.id;
          }),

        conversationIdsAfterDelete:
          firstInstanceAfterDelete.conversations.map(function (item) {
            return item.id;
          }),

        upgradedConversationIds:
          upgradedData.conversations.map(function (item) {
            return item.id;
          }),

        upgradedMessageCount:
          upgradedData.messages.length,

        oldVersionRejected:
          oldVersionRejected,

        oldVersionErrorName:
          oldVersionErrorName,

        currentVersionConversationIds:
          currentVersionData.conversations.map(function (item) {
            return item.id;
          }),

        currentVersionMessageCount:
          currentVersionData.messages.length
      };
    });

    assert.deepStrictEqual(
      result.initialConversationIds,
      [
        'lifecycle-conversation-one',
        'lifecycle-conversation-two'
      ]
    );

    assert.strictEqual(
      result.initialMessageCount,
      3
    );

    assert.strictEqual(
      result.messageCountAfterSecondInstanceWrite,
      4
    );

    assert.deepStrictEqual(
      result.conversationIdsAfterDelete,
      ['lifecycle-conversation-two']
    );

    assert.deepStrictEqual(
      result.messageIdsAfterDelete.slice().sort(),
      [
        'lifecycle-message-four',
        'lifecycle-message-three'
      ]
    );

    assert.deepStrictEqual(
      result.upgradedConversationIds,
      ['lifecycle-conversation-two']
    );

    assert.strictEqual(
      result.upgradedMessageCount,
      2
    );

    assert.strictEqual(
      result.oldVersionRejected,
      true
    );

    assert.strictEqual(
      result.oldVersionErrorName,
      'VersionError'
    );

    assert.deepStrictEqual(
      result.currentVersionConversationIds,
      ['lifecycle-conversation-two']
    );

    assert.strictEqual(
      result.currentVersionMessageCount,
      2
    );
  });

  await check('archive repository keeps runtime metadata separate from migration metadata', async function (page) {
    var result = await page.evaluate(async function () {
      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName:
              'gregoir-archive-metadata-test-' +
              Date.now() +
              '-' +
              Math.floor(Math.random() * 1000000)
          }
        );

      var migrationMetadata = {
        migrationType: 'metadata-test',
        formatVersion: 1,
        datasetId: '123e4567-e89b-42d3-a456-426614174000'
      };

      await repository.importSnapshot(
        [{
          id: 'metadata-conversation',
          title: 'Metadata test conversation'
        }],
        [],
        migrationMetadata
      );

      await repository.putMetadataRecord('runtime-test', {
        formatVersion: 1,
        revision: 0
      });

      var before = await repository.loadState();
      var archiveMetadata = await repository.getMetadata();
      var runtimeMetadata =
        await repository.getMetadataRecord('runtime-test');

      var reservedWriteRejected = false;
      var reservedDeleteRejected = false;

      try {
        await repository.putMetadataRecord('archive', {
          changed: true
        });
      } catch (error) {
        reservedWriteRejected = error instanceof TypeError;
      }

      try {
        await repository.deleteMetadataRecord('archive');
      } catch (error) {
        reservedDeleteRejected = error instanceof TypeError;
      }

      var deletion =
        await repository.deleteMetadataRecord('runtime-test');

      var after = await repository.loadState();

      return {
        beforeKeys: before.metadata.map(function (record) {
          return record.key;
        }),
        afterKeys: after.metadata.map(function (record) {
          return record.key;
        }),
        archiveMetadata: archiveMetadata,
        runtimeMetadata: runtimeMetadata,
        reservedWriteRejected: reservedWriteRejected,
        reservedDeleteRejected: reservedDeleteRejected,
        deletion: deletion
      };
    });

    assert.deepStrictEqual(
      result.beforeKeys,
      ['archive', 'runtime-test']
    );

    assert.deepStrictEqual(
      result.afterKeys,
      ['archive']
    );

    assert.deepStrictEqual(
      result.archiveMetadata,
      {
        migrationType: 'metadata-test',
        formatVersion: 1,
        datasetId: '123e4567-e89b-42d3-a456-426614174000'
      }
    );

    assert.deepStrictEqual(
      result.runtimeMetadata,
      {
        formatVersion: 1,
        revision: 0
      }
    );

    assert.strictEqual(result.reservedWriteRejected, true);
    assert.strictEqual(result.reservedDeleteRejected, true);
    assert.strictEqual(result.deletion.ok, true);
  });


  await check('archive snapshot import refuses a destination containing only runtime metadata', async function (page) {
    var result = await page.evaluate(async function () {
      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName:
              'gregoir-archive-metadata-occupied-test-' +
              Date.now() +
              '-' +
              Math.floor(Math.random() * 1000000)
          }
        );

      await repository.putMetadataRecord('runtime-test', {
        formatVersion: 1,
        revision: 4
      });

      var imported = await repository.importSnapshot(
        [{
          id: 'must-not-import',
          title: 'Must not be imported'
        }],
        [],
        {
          migrationType: 'occupied-test'
        }
      );

      var state = await repository.loadState();

      return {
        imported: imported,
        conversations: state.conversations,
        messages: state.messages,
        metadata: state.metadata
      };
    });

    assert.strictEqual(result.imported.ok, false);
    assert.strictEqual(
      result.imported.reason,
      'destination-not-empty'
    );

    assert.deepStrictEqual(result.conversations, []);
    assert.deepStrictEqual(result.messages, []);

    assert.deepStrictEqual(
      result.metadata,
      [{
        key: 'runtime-test',
        value: {
          formatVersion: 1,
          revision: 4
        }
      }]
    );
  });


  await check('archive migration refuses a destination containing only runtime metadata', async function (page) {
    var result = await page.evaluate(async function () {
      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName:
              'gregoir-archive-migration-runtime-test-' +
              Date.now() +
              '-' +
              Math.floor(Math.random() * 1000000)
          }
        );

      await repository.putMetadataRecord('runtime-test', {
        formatVersion: 1,
        revision: 2
      });

      var snapshot = {
        ok: true,
        formatVersion: 1,
        datasetId: '123e4567-e89b-42d3-a456-426614174000',
        conversationCount: 1,
        messageCount: 0,
        conversations: [{
          id: 'migration-must-not-import',
          title: 'Migration must not overwrite runtime metadata'
        }],
        messages: []
      };

      snapshot.sourceCanonicalJSON =
        window.Gregoir.archiveIntegrity.canonicalize({
          datasetId: snapshot.datasetId,
          conversations: snapshot.conversations,
          messages: snapshot.messages
        });

      var migration =
        window.Gregoir.archiveMigration.create({
          getSnapshot: function () {
            return snapshot;
          },
          repository: repository
        });

      var outcome = await migration.run();
      var state = await repository.loadState();

      return {
        outcome: outcome,
        conversations: state.conversations,
        messages: state.messages,
        metadata: state.metadata
      };
    });

    assert.strictEqual(result.outcome.ok, false);
    assert.strictEqual(
      result.outcome.reason,
      'destination-not-empty'
    );

    assert.deepStrictEqual(result.conversations, []);
    assert.deepStrictEqual(result.messages, []);

    assert.deepStrictEqual(
      result.metadata,
      [{
        key: 'runtime-test',
        value: {
          formatVersion: 1,
          revision: 2
        }
      }]
    );
  });


  await check('archive replacement clears stale runtime metadata', async function (page) {
    var result = await page.evaluate(async function () {
      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName:
              'gregoir-archive-replacement-metadata-test-' +
              Date.now() +
              '-' +
              Math.floor(Math.random() * 1000000)
          }
        );

      await repository.putMetadataRecord('runtime-test', {
        formatVersion: 1,
        revision: 9
      });

      await repository.replaceAll(
        [{
          id: 'replacement-conversation',
          title: 'Replacement conversation'
        }],
        [],
        {
          migrationType: 'replacement-test'
        }
      );

      return repository.loadState();
    });

    assert.deepStrictEqual(
      result.conversations.map(function (record) {
        return record.id;
      }),
      ['replacement-conversation']
    );

    assert.deepStrictEqual(
      result.metadata.map(function (record) {
        return record.key;
      }),
      ['archive']
    );
  });

  await check('archive runtime commits atomically and enforce revision conflicts', async function (page) {
    var result = await page.evaluate(async function () {
      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName:
              'gregoir-runtime-commit-test-' +
              Date.now() +
              '-' +
              Math.floor(Math.random() * 1000000)
          }
        );

      var integrity = window.Gregoir.archiveIntegrity;

      var conversations = [{
        id: 'runtime-conversation',
        title: 'Runtime conversation'
      }];

      var messages = [{
        id: 'runtime-message',
        conversationId: 'runtime-conversation',
        text: 'Original runtime message'
      }];

      var migrationMetadata =
        await window.__makeArchiveMigrationProof(
          'runtime-commit-test',
          '123e4567-e89b-42d3-a456-426614174000',
          conversations,
          messages
        );

      await repository.importSnapshot(
        conversations,
        messages,
        migrationMetadata
      );

      var beforeActivation = await repository.loadRuntimeState();

      async function makeMetadata(revision, nextMessages) {
        var conversationOrder = conversations.map(function (item) {
          return item.id;
        });

        var messageOrder = nextMessages.map(function (item) {
          return item.id;
        });

        var payload = {
          formatVersion: 1,
          datasetId: migrationMetadata.datasetId,
          revision: revision,
          conversationOrder: conversationOrder,
          messageOrder: messageOrder,
          migrationProof: migrationMetadata,
          conversations: conversations,
          messages: nextMessages
        };

        return {
          formatVersion: 1,
          datasetId: migrationMetadata.datasetId,
          migrationProof: migrationMetadata,
          revision: revision,
          conversationCount: conversations.length,
          messageCount: nextMessages.length,
          conversationOrder: conversationOrder,
          messageOrder: messageOrder,
          digestAlgorithm: 'sha512',
          digest: await integrity.digest(payload, 'sha512')
        };
      }

      var firstMetadata = await makeMetadata(0, messages);

      var firstCommit = await repository.commitRuntimeState(
        null,
        conversations,
        messages,
        firstMetadata
      );

      var afterFirst = await repository.loadState();

      var changedMessages = [{
        id: 'runtime-message',
        conversationId: 'runtime-conversation',
        text: 'Updated runtime message'
      }];

      var secondMetadata = await makeMetadata(
        1,
        changedMessages
      );

      var secondCommit = await repository.commitRuntimeState(
        0,
        conversations,
        changedMessages,
        secondMetadata
      );

      var staleRejected = false;

      try {

        await repository.commitRuntimeState(
          0,
          conversations,
          changedMessages,
          secondMetadata
        );

      } catch (error) {
        staleRejected = /revision conflict/.test(error.message);
      }

      var rawRuntimeWriteRejected = false;

      try {
        await repository.putMetadataRecord('runtime', {
          formatVersion: 1,
          revision: 99
        });
      } catch (error) {
        rawRuntimeWriteRejected = error instanceof TypeError;
      }

      var legacyWriteRejected = false;

      try {
        await repository.putConversation({
          id: 'legacy-write',
          title: 'Must not bypass runtime'
        });
      } catch (error) {
        legacyWriteRejected = /runtime activation/.test(error.message);
      }

      var finalState = await repository.loadState();
      var loadedRuntime = await repository.loadRuntimeState();

      return {
        beforeActivation: beforeActivation,
        loadedRuntime: loadedRuntime,
        firstCommit: firstCommit,
        secondCommit: secondCommit,
        staleRejected: staleRejected,
        rawRuntimeWriteRejected: rawRuntimeWriteRejected,
        legacyWriteRejected: legacyWriteRejected,
        afterFirstMessage: afterFirst.messages[0].text,
        finalMessage: finalState.messages[0].text,
        runtime: finalState.metadata.filter(function (record) {
          return record.key === 'runtime';
        })[0] || null,
        migration: finalState.metadata.filter(function (record) {
          return record.key === 'archive';
        })[0] || null,
        conversationIds: finalState.conversations.map(function (item) {
          return item.id;
        })
      };
    });

    assert.strictEqual(result.beforeActivation.ok, false);
    assert.strictEqual(
      result.beforeActivation.reason,
      'runtime-not-activated'
    );

    assert.strictEqual(result.loadedRuntime.ok, true);
    assert.strictEqual(result.loadedRuntime.revision, 1);
    assert.strictEqual(
      result.loadedRuntime.datasetId,
      '123e4567-e89b-42d3-a456-426614174000'
    );
    assert.strictEqual(
      result.loadedRuntime.messages[0].text,
      'Updated runtime message'
    );

    assert.strictEqual(result.firstCommit.ok, true);
    assert.strictEqual(result.firstCommit.revision, 0);
    assert.strictEqual(result.secondCommit.ok, true);
    assert.strictEqual(result.secondCommit.revision, 1);

    assert.strictEqual(
      result.afterFirstMessage,
      'Original runtime message'
    );

    assert.strictEqual(
      result.finalMessage,
      'Updated runtime message'
    );

    assert.strictEqual(result.staleRejected, true);
    assert.strictEqual(result.rawRuntimeWriteRejected, true);
    assert.strictEqual(result.legacyWriteRejected, true);

    assert.deepStrictEqual(
      result.conversationIds,
      ['runtime-conversation']
    );

    assert.strictEqual(result.runtime.value.revision, 1);
    assert.strictEqual(result.migration.value.migrationType, 'runtime-commit-test');
  });

  await check('archive runtime commits roll back aborted writes and serialize competing revisions', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-runtime-atomicity-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName: databaseName
          }
        );

      var integrity = window.Gregoir.archiveIntegrity;
      var datasetId = '123e4567-e89b-42d3-a456-426614174000';

      var conversations = [{
        id: 'atomic-conversation',
        title: 'Original conversation'
      }];

      var originalMessages = [{
        id: 'atomic-message',
        conversationId: 'atomic-conversation',
        text: 'Original message'
      }];

      var migrationMetadata =
        await window.__makeArchiveMigrationProof(
          'runtime-atomicity-test',
          datasetId,
          conversations,
          originalMessages
        );

      await repository.importSnapshot(
        conversations,
        originalMessages,
        migrationMetadata
      );

      async function makeMetadata(revision, nextMessages) {
        var conversationOrder = conversations.map(function (item) {
          return item.id;
        });

        var messageOrder = nextMessages.map(function (item) {
          return item.id;
        });

        var payload = {
          formatVersion: 1,
          datasetId: datasetId,
          revision: revision,
          conversationOrder: conversationOrder,
          messageOrder: messageOrder,
          migrationProof: migrationMetadata,
          conversations: conversations,
          messages: nextMessages
        };

        return {
          formatVersion: 1,
          datasetId: datasetId,
          migrationProof: migrationMetadata,
          revision: revision,
          conversationCount: conversations.length,
          messageCount: nextMessages.length,
          conversationOrder: conversationOrder,
          messageOrder: messageOrder,
          digestAlgorithm: 'sha512',
          digest: await integrity.digest(payload, 'sha512')
        };
      }

      var abortInjected = false;
      var abortRejected = false;
      var abortNextConversationPut = true;
      var originalPut = window.IDBObjectStore.prototype.put;

      window.IDBObjectStore.prototype.put = function () {
        var request = originalPut.apply(this, arguments);

        if (
          abortNextConversationPut &&
          this.name === 'conversations' &&
          this.transaction.db.name === databaseName
        ) {
          abortNextConversationPut = false;
          abortInjected = true;
          this.transaction.abort();
        }

        return request;
      };

      try {
        await repository.commitRuntimeState(
          null,
          conversations,
          originalMessages,
          await makeMetadata(0, originalMessages)
        );
      } catch (error) {
        abortRejected = true;
      } finally {
        window.IDBObjectStore.prototype.put = originalPut;
      }

      var afterAbort = await repository.loadState();
      var runtimeAfterAbort =
        await repository.loadRuntimeState();

      var initialCommit = await repository.commitRuntimeState(
        null,
        conversations,
        originalMessages,
        await makeMetadata(0, originalMessages)
      );

      var candidateA = [{
        id: 'atomic-message',
        conversationId: 'atomic-conversation',
        text: 'Competing commit A'
      }];

      var candidateB = [{
        id: 'atomic-message',
        conversationId: 'atomic-conversation',
        text: 'Competing commit B'
      }];

      var competingResults = await Promise.all([
        repository.commitRuntimeState(
          0,
          conversations,
          candidateA,
          await makeMetadata(1, candidateA)
        ).then(function (value) {
          return {
            ok: true,
            value: value
          };
        }, function (error) {
          return {
            ok: false,
            error: error.message
          };
        }),

        repository.commitRuntimeState(
          0,
          conversations,
          candidateB,
          await makeMetadata(1, candidateB)
        ).then(function (value) {
          return {
            ok: true,
            value: value
          };
        }, function (error) {
          return {
            ok: false,
            error: error.message
          };
        })
      ]);

      var finalRuntime = await repository.loadRuntimeState();

      return {
        abortInjected: abortInjected,
        abortRejected: abortRejected,
        afterAbort: afterAbort,
        runtimeAfterAbort: runtimeAfterAbort,
        initialCommit: initialCommit,
        competingResults: competingResults,
        finalRuntime: finalRuntime
      };
    });

    assert.strictEqual(result.abortInjected, true);
    assert.strictEqual(result.abortRejected, true);

    assert.deepStrictEqual(
      result.afterAbort.conversations,
      [{
        id: 'atomic-conversation',
        title: 'Original conversation'
      }]
    );

    assert.deepStrictEqual(
      result.afterAbort.messages,
      [{
        id: 'atomic-message',
        conversationId: 'atomic-conversation',
        text: 'Original message'
      }]
    );

    assert.deepStrictEqual(
      result.afterAbort.metadata.map(function (record) {
        return record.key;
      }),
      ['archive']
    );

    assert.strictEqual(result.runtimeAfterAbort.ok, false);
    assert.strictEqual(
      result.runtimeAfterAbort.reason,
      'runtime-not-activated'
    );

    assert.strictEqual(result.initialCommit.ok, true);
    assert.strictEqual(result.initialCommit.revision, 0);

    var successfulCommits = result.competingResults.filter(
      function (item) {
        return item.ok;
      }
    );

    var rejectedCommits = result.competingResults.filter(
      function (item) {
        return !item.ok;
      }
    );

    assert.strictEqual(successfulCommits.length, 1);
    assert.strictEqual(rejectedCommits.length, 1);

    assert.match(
      rejectedCommits[0].error,
      /Runtime revision conflict/
    );

    assert.strictEqual(result.finalRuntime.ok, true);
    assert.strictEqual(result.finalRuntime.revision, 1);

    assert.ok(
      result.finalRuntime.messages[0].text ===
        'Competing commit A' ||
      result.finalRuntime.messages[0].text ===
        'Competing commit B'
    );
  });

  await check('archive runtime activation blocks every legacy mutation route without changing committed state', async function (page) {
    var result = await page.evaluate(async function () {
      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName:
              'gregoir-runtime-write-lock-test-' +
              Date.now() +
              '-' +
              Math.floor(Math.random() * 1000000)
          }
        );

      var integrity = window.Gregoir.archiveIntegrity;
      var datasetId = '123e4567-e89b-42d3-a456-426614174000';

      var conversations = [{
        id: 'locked-conversation',
        title: 'Committed conversation'
      }];

      var messages = [{
        id: 'locked-message',
        conversationId: 'locked-conversation',
        text: 'Committed message'
      }];

      var migrationMetadata =
        await window.__makeArchiveMigrationProof(
          'runtime-write-lock-test',
          datasetId,
          conversations,
          messages
        );

      await repository.importSnapshot(
        conversations,
        messages,
        migrationMetadata
      );

      var payload = {
        formatVersion: 1,
        datasetId: datasetId,
        revision: 0,
        conversationOrder: ['locked-conversation'],
        messageOrder: ['locked-message'],
        migrationProof: migrationMetadata,
        conversations: conversations,
        messages: messages
      };

      var runtimeMetadata = {
        formatVersion: 1,
        datasetId: datasetId,
        migrationProof: migrationMetadata,
        revision: 0,
        conversationCount: 1,
        messageCount: 1,
        conversationOrder: ['locked-conversation'],
        messageOrder: ['locked-message'],
        digestAlgorithm: 'sha512',
        digest: await integrity.digest(payload, 'sha512')
      };

      await repository.commitRuntimeState(
        null,
        conversations,
        messages,
        runtimeMetadata
      );

      var before = await repository.loadRuntimeState();

      async function attempt(operation) {
        try {
          await operation();
          return false;
        } catch (error) {
          return /Legacy archive writes are disabled after runtime activation/
            .test(error.message);
        }
      }

      var results = {
        replaceAll: await attempt(function () {
          return repository.replaceAll([], [], {
            version: 1
          });
        }),

        importSnapshot: await attempt(function () {
          return repository.importSnapshot([], [], {
            migrationType: 'legacy-import-attempt',
            formatVersion: 1,
            datasetId: datasetId
          });
        }),

        putConversation: await attempt(function () {
          return repository.putConversation({
            id: 'legacy-conversation',
            title: 'Must be blocked'
          });
        }),

        putMessage: await attempt(function () {
          return repository.putMessage({
            id: 'legacy-message',
            conversationId: 'locked-conversation',
            text: 'Must be blocked'
          });
        }),

        replaceConversation: await attempt(function () {
          return repository.replaceConversation(
            {
              id: 'locked-conversation',
              title: 'Must be blocked'
            },
            [{
              id: 'replacement-message',
              conversationId: 'locked-conversation',
              text: 'Must be blocked'
            }]
          );
        }),

        deleteConversation: await attempt(function () {
          return repository.deleteConversation(
            'locked-conversation'
          );
        }),

        putMetadataRecord: await attempt(function () {
          return repository.putMetadataRecord(
            'legacy-extra',
            { value: 'Must be blocked' }
          );
        }),

        deleteMetadataRecord: await attempt(function () {
          return repository.deleteMetadataRecord(
            'legacy-extra'
          );
        })
      };

      var after = await repository.loadRuntimeState();

      return {
        results: results,
        before: before,
        after: after
      };
    });

    Object.keys(result.results).forEach(function (method) {
      assert.strictEqual(
        result.results[method],
        true,
        method + ' must reject after runtime activation'
      );
    });

    assert.strictEqual(result.before.ok, true);
    assert.strictEqual(result.after.ok, true);

    assert.strictEqual(
      result.after.revision,
      result.before.revision
    );

    assert.strictEqual(
      result.after.runtimeMetadata.digest,
      result.before.runtimeMetadata.digest
    );

    assert.deepStrictEqual(
      result.after.conversations,
      result.before.conversations
    );

    assert.deepStrictEqual(
      result.after.messages,
      result.before.messages
    );
  });

  await check('archive runtime commit rejects invalid integrity metadata without changing data', async function (page) {
    var result = await page.evaluate(async function () {
      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName:
              'gregoir-runtime-invalid-test-' +
              Date.now() +
              '-' +
              Math.floor(Math.random() * 1000000)
          }
        );

      var integrityConversations = [{
        id: 'integrity-conversation',
        title: 'Integrity conversation'
      }];

      var integrityMessages = [];

      var migrationMetadata =
        await window.__makeArchiveMigrationProof(
          'integrity-test',
          '123e4567-e89b-42d3-a456-426614174000',
          integrityConversations,
          integrityMessages
        );

      await repository.importSnapshot(
        integrityConversations,
        integrityMessages,
        migrationMetadata
      );

      var before = await repository.loadState();

      var rejected = false;

      try {
        await repository.commitRuntimeState(
          null,
          before.conversations,
          before.messages,
          {
            formatVersion: 1,
            datasetId: '123e4567-e89b-42d3-a456-426614174000',
            migrationProof: migrationMetadata,
            revision: 0,
            conversationCount: 1,
            messageCount: 0,
            conversationOrder: ['integrity-conversation'],
            messageOrder: [],
            digestAlgorithm: 'sha512',
            digest: '0'.repeat(128)
          }
        );
      } catch (error) {
        rejected = /digest does not match/.test(error.message);
      }

      var after = await repository.loadState();

      return {
        rejected: rejected,
        beforeConversations: before.conversations,
        afterConversations: after.conversations,
        metadata: after.metadata
      };
    });

    assert.strictEqual(result.rejected, true);

    assert.deepStrictEqual(
      result.afterConversations,
      result.beforeConversations
    );

    assert.deepStrictEqual(
      result.metadata.map(function (record) {
        return record.key;
      }),
      ['archive']
    );
  });


  await check('archive runtime reader rejects data changed after its digest was committed', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-runtime-reader-corruption-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName: databaseName
          }
        );

      var integrity = window.Gregoir.archiveIntegrity;

      var conversations = [{
        id: 'reader-conversation',
        title: 'Reader conversation'
      }];

      var messages = [{
        id: 'reader-message',
        conversationId: 'reader-conversation',
        text: 'Original verified message'
      }];

      var datasetId = '123e4567-e89b-42d3-a456-426614174000';

      var migrationMetadata =
        await window.__makeArchiveMigrationProof(
          'runtime-reader-test',
          datasetId,
          conversations,
          messages
        );

      await repository.importSnapshot(
        conversations,
        messages,
        migrationMetadata
      );

      var payload = {
        formatVersion: 1,
        datasetId: datasetId,
        revision: 0,
        conversationOrder: ['reader-conversation'],
        messageOrder: ['reader-message'],
        migrationProof: migrationMetadata,
        conversations: conversations,
        messages: messages
      };

      var runtimeMetadata = {
        formatVersion: 1,
        datasetId: datasetId,
        migrationProof: migrationMetadata,
        revision: 0,
        conversationCount: 1,
        messageCount: 1,
        conversationOrder: ['reader-conversation'],
        messageOrder: ['reader-message'],
        digestAlgorithm: 'sha512',
        digest: await integrity.digest(payload, 'sha512')
      };

      await repository.commitRuntimeState(
        null,
        conversations,
        messages,
        runtimeMetadata
      );

      var database = await new Promise(function (resolve, reject) {
        var request = window.indexedDB.open(databaseName, 1);

        request.onsuccess = function () {
          resolve(request.result);
        };

        request.onerror = function () {
          reject(request.error);
        };
      });

      await new Promise(function (resolve, reject) {
        var transaction = database.transaction(
          ['messages'],
          'readwrite'
        );

        transaction.objectStore('messages').put({
          id: 'reader-message',
          conversationId: 'reader-conversation',
          text: 'Tampered message'
        });

        transaction.oncomplete = resolve;

        transaction.onerror = function () {
          reject(transaction.error);
        };

        transaction.onabort = function () {
          reject(
            transaction.error ||
            new Error('Tampering test transaction aborted')
          );
        };
      });

      database.close();

      var rejected = false;
      var errorMessage = '';

      try {
        await repository.loadRuntimeState();
      } catch (error) {
        rejected = true;
        errorMessage = error.message;
      }

      return {
        rejected: rejected,
        errorMessage: errorMessage
      };
    });

    assert.strictEqual(result.rejected, true);
    assert.match(
      result.errorMessage,
      /Runtime integrity digest does not match/
    );
  });

  await check('archive runtime activation rejects a migration proof whose source digest is false', async function (page) {
    var result = await page.evaluate(async function () {
      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName:
              'gregoir-runtime-source-proof-test-' +
              Date.now() +
              '-' +
              Math.floor(Math.random() * 1000000)
          }
        );

      var integrity = window.Gregoir.archiveIntegrity;
      var datasetId = '123e4567-e89b-42d3-a456-426614174000';

      var conversations = [{
        id: 'source-proof-conversation',
        title: 'Source proof conversation'
      }];

      var messages = [{
        id: 'source-proof-message',
        conversationId: 'source-proof-conversation',
        text: 'Original source message'
      }];

      var migrationMetadata =
        await window.__makeArchiveMigrationProof(
          'source-proof-test',
          datasetId,
          conversations,
          messages
        );

      migrationMetadata.digest =
        '0'.repeat(64);

      await repository.importSnapshot(
        conversations,
        messages,
        migrationMetadata
      );

      var payload = {
        formatVersion: 1,
        datasetId: datasetId,
        revision: 0,
        conversationOrder: ['source-proof-conversation'],
        messageOrder: ['source-proof-message'],
        migrationProof: migrationMetadata,
        conversations: conversations,
        messages: messages
      };

      var runtimeMetadata = {
        formatVersion: 1,
        datasetId: datasetId,
        revision: 0,
        conversationCount: conversations.length,
        messageCount: messages.length,
        conversationOrder: ['source-proof-conversation'],
        messageOrder: ['source-proof-message'],
        migrationProof: migrationMetadata,
        digestAlgorithm: 'sha512',
        digest: await integrity.digest(payload, 'sha512')
      };

      var rejected = false;
      var errorMessage = '';

      try {
        await repository.commitRuntimeState(
          null,
          conversations,
          messages,
          runtimeMetadata
        );
      } catch (error) {
        rejected = true;
        errorMessage = error.message;
      }

      var runtime = await repository.loadRuntimeState();

      return {
        rejected: rejected,
        errorMessage: errorMessage,
        runtime: runtime
      };
    });

    assert.strictEqual(result.rejected, true);

    assert.match(
      result.errorMessage,
      /Original migration source digest does not match/
    );

    assert.strictEqual(result.runtime.ok, false);
    assert.strictEqual(
      result.runtime.reason,
      'runtime-not-activated'
    );
  });


  await check('archive runtime activation rejects source changes between digest verification and commit', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-runtime-source-race-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName: databaseName
          }
        );

      var integrity = window.Gregoir.archiveIntegrity;
      var datasetId = '123e4567-e89b-42d3-a456-426614174000';

      var conversations = [{
        id: 'race-conversation',
        title: 'Race conversation'
      }];

      var messages = [{
        id: 'race-message',
        conversationId: 'race-conversation',
        text: 'Original source message'
      }];

      var migrationMetadata =
        await window.__makeArchiveMigrationProof(
          'runtime-source-race-test',
          datasetId,
          conversations,
          messages
        );

      await repository.importSnapshot(
        conversations,
        messages,
        migrationMetadata
      );

      var payload = {
        formatVersion: 1,
        datasetId: datasetId,
        revision: 0,
        conversationOrder: ['race-conversation'],
        messageOrder: ['race-message'],
        migrationProof: migrationMetadata,
        conversations: conversations,
        messages: messages
      };

      var runtimeMetadata = {
        formatVersion: 1,
        datasetId: datasetId,
        migrationProof: migrationMetadata,
        revision: 0,
        conversationCount: conversations.length,
        messageCount: messages.length,
        conversationOrder: ['race-conversation'],
        messageOrder: ['race-message'],
        digestAlgorithm: 'sha512',
        digest: await integrity.digest(payload, 'sha512')
      };

      async function mutateStoredMessage() {
        var database = await new Promise(function (resolve, reject) {
          var request = window.indexedDB.open(databaseName, 1);

          request.onsuccess = function () {
            resolve(request.result);
          };

          request.onerror = function () {
            reject(request.error);
          };
        });

        await new Promise(function (resolve, reject) {
          var transaction = database.transaction(
            ['messages'],
            'readwrite'
          );

          var store = transaction.objectStore('messages');
          var request = store.get('race-message');

          request.onsuccess = function () {
            var record = request.result;

            if (!record) {
              transaction.abort();
              return;
            }

            record.text = 'Changed after digest verification';
            store.put(record);
          };

          request.onerror = function () {
            transaction.abort();
          };

          transaction.oncomplete = resolve;

          transaction.onerror = function () {
            reject(
              transaction.error ||
              new Error('Source mutation transaction failed')
            );
          };

          transaction.onabort = function () {
            reject(
              transaction.error ||
              new Error('Source mutation transaction aborted')
            );
          };
        });

        database.close();
      }

      var originalVerify = integrity.verify;
      var mutationInjected = false;
      var rejected = false;
      var errorMessage = '';

      integrity.verify = function (value, algorithm, expected) {
        return originalVerify.call(
          integrity,
          value,
          algorithm,
          expected
        ).then(async function (matches) {
          if (algorithm === 'sha256' && !mutationInjected) {
            mutationInjected = true;
            await mutateStoredMessage();
          }

          return matches;
        });
      };

      try {
        await repository.commitRuntimeState(
          null,
          conversations,
          messages,
          runtimeMetadata
        );
      } catch (error) {
        rejected = true;
        errorMessage = error.message;
      } finally {
        integrity.verify = originalVerify;
      }

      var runtime = await repository.loadRuntimeState();
      var state = await repository.loadState();

      return {
        mutationInjected: mutationInjected,
        rejected: rejected,
        errorMessage: errorMessage,
        runtime: runtime,
        storedMessage: state.messages[0].text
      };
    });

    assert.strictEqual(result.mutationInjected, true);
    assert.strictEqual(result.rejected, true);

    assert.match(
      result.errorMessage,
      /Imported source archive changed before runtime activation/
    );

    assert.strictEqual(result.runtime.ok, false);
    assert.strictEqual(
      result.runtime.reason,
      'runtime-not-activated'
    );

    assert.strictEqual(
      result.storedMessage,
      'Changed after digest verification'
    );
  });



  await check('schema-v3 archive import snapshots caller data before asynchronous storage', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-import-snapshot-boundary-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName: databaseName,
            validationMode: 'schema-v3'
          }
        );

      var receivedAt = '2026-12-08T12:00:00.000Z';

      var conversations = [{
        id: 'snapshot-conversation',
        title: 'Original conversation title',
        origin: {
          type: 'gregoir_native',
          sourceId: null,
          label: 'Created in Gregoir'
        },
        status: 'active',
        participants: [{
          id: 'snapshot-user',
          sourceParticipantId: null,
          kind: 'user',
          displayName: 'User',
          identityStatus: 'unresolved',
          identityKey: null,
          identityHistory: []
        }],
        createdAt: null,
        updatedAt: null,
        receivedAt: receivedAt,
        governance: {}
      }];

      var messages = [{
        id: 'snapshot-message',
        conversationId: 'snapshot-conversation',
        sequence: 0,
        role: null,
        author: {
          kind: 'participant',
          participantId: 'snapshot-user',
          attribution: 'user'
        },
        text: 'Original message text',
        originalTimestamp: null,
        timestamp: null,
        timestampPrecision: 'unknown',
        sourceTimezone: null,
        timestampStatus: 'unknown',
        receivedAt: receivedAt,
        origin: {
          type: 'gregoir_native',
          sourceConversationId: null,
          sourceMessageId: null
        },
        quotedSpeakers: [],
        governance: {}
      }];

      var metadata = {
        migrationType: 'snapshot-boundary-test',
        formatVersion: 1,
        sourceSchemaVersion: 3,
        datasetId: '123e4567-e89b-42d3-a456-426614174000',
        conversationCount: 1,
        messageCount: 1,
        conversationOrder: ['snapshot-conversation'],
        messageOrder: ['snapshot-message'],
        digestAlgorithm: 'sha256',
        digest: '0'.repeat(64)
      };

      var importPromise = repository.importSnapshot(
        conversations,
        messages,
        metadata
      );

      conversations[0].title = 'Mutated caller title';
      conversations[0].participants[0].displayName =
        'Mutated participant';

      messages[0].text = 'Mutated caller message';
      metadata.migrationType = 'mutated caller metadata';

      var imported = await importPromise;
      var state = await repository.loadState();

      return {
        imported: imported.imported,
        conversationTitle: state.conversations[0].title,
        participantName:
          state.conversations[0].participants[0].displayName,
        messageText: state.messages[0].text,
        migrationType: state.metadata[0].value.migrationType
      };
    });

    assert.strictEqual(result.imported, true);
    assert.strictEqual(
      result.conversationTitle,
      'Original conversation title'
    );
    assert.strictEqual(result.participantName, 'User');
    assert.strictEqual(
      result.messageText,
      'Original message text'
    );
    assert.strictEqual(
      result.migrationType,
      'snapshot-boundary-test'
    );
  });


  await check('schema-v3 replaceAll snapshots caller data before asynchronous storage', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-replace-all-snapshot-boundary-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName: databaseName,
            version: 1,
            validationMode: 'schema-v3'
          }
        );

      var conversation = {
        id: 'replace-all-snapshot-conversation',
        title: 'Original conversation title',
        status: 'active',
        participants: [],
        origin: {
          type: 'gregoir_native',
          sourceId: null,
          label: 'Created in Gregoir'
        },
        createdAt: null,
        updatedAt: null,
        receivedAt: '2026-12-09T12:00:00.000Z',
        governance: {}
      };

      var message = {
        id: 'replace-all-snapshot-message',
        conversationId: 'replace-all-snapshot-conversation',
        sequence: 0,
        role: null,
        text: 'Original message text',
        originalTimestamp: null,
        timestamp: null,
        timestampPrecision: 'unknown',
        sourceTimezone: null,
        timestampStatus: 'unknown',
        receivedAt: '2026-12-09T12:00:00.000Z',
        origin: {
          type: 'gregoir_native',
          sourceConversationId: null,
          sourceMessageId: null
        },
        author: {
          kind: 'system',
          participantId: null,
          attribution: 'assistant'
        },
        quotedSpeakers: [],
        governance: {}
      };

      var conversations = [conversation];
      var messages = [message];
      var metadata = {
        migrationType: 'replace-all-snapshot-boundary',
        marker: {
          value: 'original metadata'
        }
      };

      var replacePromise = repository.replaceAll(
        conversations,
        messages,
        metadata
      );

      conversation.title = 'Mutated caller title';
      conversation.status = 'invalid';
      message.text = 'Mutated caller message';
      messages.push({
        id: 'invalid-caller-message',
        conversationId: 'missing-conversation',
        sequence: 1,
        text: 'Must not be stored'
      });
      metadata.migrationType = 'mutated caller metadata';
      metadata.marker.value = 'mutated nested metadata';

      var replacement = await replacePromise;
      var state = await repository.loadState();

      return {
        replacement: replacement,
        conversationCount: state.conversations.length,
        conversationTitle: state.conversations[0].title,
        conversationStatus: state.conversations[0].status,
        messageCount: state.messages.length,
        messageText: state.messages[0].text,
        migrationType: state.metadata[0].value.migrationType,
        metadataMarker: state.metadata[0].value.marker.value
      };
    });

    assert.deepStrictEqual(
      result.replacement,
      {
        conversations: 1,
        messages: 1
      }
    );
    assert.strictEqual(result.conversationCount, 1);
    assert.strictEqual(
      result.conversationTitle,
      'Original conversation title'
    );
    assert.strictEqual(result.conversationStatus, 'active');
    assert.strictEqual(result.messageCount, 1);
    assert.strictEqual(result.messageText, 'Original message text');
    assert.strictEqual(
      result.migrationType,
      'replace-all-snapshot-boundary'
    );
    assert.strictEqual(
      result.metadataMarker,
      'original metadata'
    );
  });

  await check('archive migration proof validator rejects malformed manifests and metadata', async function (page) {
    var result = await page.evaluate(async function () {
      var validation = window.Gregoir.archiveValidation;

      var conversations = [
        { id: 'proof-conversation-a' },
        { id: 'proof-conversation-b' }
      ];

      var messages = [
        { id: 'proof-message-a' }
      ];

      var validProof =
        await window.__makeArchiveMigrationProof(
          'proof-validator-test',
          '123e4567-e89b-42d3-a456-426614174000',
          conversations,
          messages
        );

      function alteredProof(change) {
        var proof = JSON.parse(JSON.stringify(validProof));
        change(proof);
        return validation.validMigrationProof(proof);
      }

      return {
        valid: validation.validMigrationProof(validProof),

        invalidFormatVersion: alteredProof(function (proof) {
          proof.formatVersion = 2;
        }),

        invalidSourceSchemaVersion: alteredProof(function (proof) {
          proof.sourceSchemaVersion = 2;
        }),

        negativeConversationCount: alteredProof(function (proof) {
          proof.conversationCount = -1;
        }),

        incorrectMessageCount: alteredProof(function (proof) {
          proof.messageCount = 2;
        }),

        duplicateConversationIds: alteredProof(function (proof) {
          proof.conversationOrder = [
            'proof-conversation-a',
            'proof-conversation-a'
          ];
        }),

        emptyMessageId: alteredProof(function (proof) {
          proof.messageOrder = [''];
        }),

        invalidDigestAlgorithm: alteredProof(function (proof) {
          proof.digestAlgorithm = 'sha512';
        }),

        invalidDigest: alteredProof(function (proof) {
          proof.digest = 'invalid';
        }),

        emptyMigrationType: alteredProof(function (proof) {
          proof.migrationType = '  ';
        })
      };
    });

    assert.strictEqual(result.valid, true);

    Object.keys(result).forEach(function (name) {
      if (name === 'valid') {
        return;
      }

      assert.strictEqual(
        result[name],
        false,
        name + ' must be rejected'
      );
    });
  });
  
  await check('archive runtime reader rejects missing migration proof and inconsistent persisted manifests', async function (page) {
    var result = await page.evaluate(async function () {
      var datasetId = '123e4567-e89b-42d3-a456-426614174000';

      var conversations = [
        {
          id: 'manifest-conversation-a',
          title: 'Conversation A'
        },
        {
          id: 'manifest-conversation-b',
          title: 'Conversation B'
        }
      ];

      var messages = [
        {
          id: 'manifest-message-a',
          conversationId: 'manifest-conversation-a',
          text: 'Message A'
        },
        {
          id: 'manifest-message-b',
          conversationId: 'manifest-conversation-b',
          text: 'Message B'
        }
      ];

      async function createCommittedRepository(label) {
        var databaseName =
          'gregoir-runtime-manifest-test-' +
          label + '-' +
          Date.now() + '-' +
          Math.floor(Math.random() * 1000000);

        var repository =
          window.Gregoir.archiveRepository.create(
            window,
            {
              databaseName: databaseName
            }
          );

        var integrity = window.Gregoir.archiveIntegrity;

        var migrationMetadata =
          await window.__makeArchiveMigrationProof(
            'runtime-manifest-test',
            datasetId,
            conversations,
            messages
          );

        await repository.importSnapshot(
          conversations,
          messages,
          migrationMetadata
        );

        var payload = {
          formatVersion: 1,
          datasetId: datasetId,
          revision: 0,
          conversationOrder: [
            'manifest-conversation-a',
            'manifest-conversation-b'
          ],
          messageOrder: [
            'manifest-message-a',
            'manifest-message-b'
          ],
          migrationProof: migrationMetadata,
          conversations: conversations,
          messages: messages
        };

        var runtimeMetadata = {
          formatVersion: 1,
          datasetId: datasetId,
          migrationProof: migrationMetadata,
          revision: 0,
          conversationCount: conversations.length,
          messageCount: messages.length,
          conversationOrder: payload.conversationOrder,
          messageOrder: payload.messageOrder,
          digestAlgorithm: 'sha512',
          digest: await integrity.digest(payload, 'sha512')
        };

        await repository.commitRuntimeState(
          null,
          conversations,
          messages,
          runtimeMetadata
        );

        return {
          repository: repository,
          databaseName: databaseName
        };
      }

      async function mutatePersistedMetadata(
        databaseName,
        key,
        mutation
      ) {
        var database = await new Promise(function (resolve, reject) {
          var request = window.indexedDB.open(databaseName, 1);

          request.onsuccess = function () {
            resolve(request.result);
          };

          request.onerror = function () {
            reject(request.error);
          };
        });

        await new Promise(function (resolve, reject) {
          var transaction = database.transaction(
            ['metadata'],
            'readwrite'
          );

          var store = transaction.objectStore('metadata');

          if (mutation === 'delete') {
            store.delete(key);
          } else {
            var request = store.get(key);

            request.onsuccess = function () {
              if (!request.result) {
                transaction.abort();
                return;
              }

              var record = request.result;

              mutation(record.value);

              store.put(record);
            };

            request.onerror = function () {
              transaction.abort();
            };
          }

          transaction.oncomplete = resolve;

          transaction.onerror = function () {
            reject(
              transaction.error ||
              new Error('Metadata mutation failed')
            );
          };

          transaction.onabort = function () {
            reject(
              transaction.error ||
              new Error('Metadata mutation transaction aborted')
            );
          };
        });

        database.close();
      }

      async function readFailure(label, key, mutation) {
        var setup = await createCommittedRepository(label);

        await mutatePersistedMetadata(
          setup.databaseName,
          key,
          mutation
        );

        try {
          await setup.repository.loadRuntimeState();

          return {
            rejected: false,
            error: ''
          };
        } catch (error) {
          return {
            rejected: true,
            error: error.message
          };
        }
      }

      var missingMigrationProof = await readFailure(
        'missing-migration-proof',
        'archive',
        'delete'
      );

      var incorrectConversationCount = await readFailure(
        'incorrect-conversation-count',
        'runtime',
        function (metadata) {
          metadata.conversationCount++;
        }
      );

      var incorrectMessageCount = await readFailure(
        'incorrect-message-count',
        'runtime',
        function (metadata) {
          metadata.messageCount++;
        }
      );

      var incorrectConversationOrder = await readFailure(
        'incorrect-conversation-order',
        'runtime',
        function (metadata) {
          metadata.conversationOrder = [
            'manifest-conversation-b',
            'manifest-conversation-a'
          ];
        }
      );

      var duplicateConversationOrder = await readFailure(
        'duplicate-conversation-order',
        'runtime',
        function (metadata) {
          metadata.conversationOrder = [
            'manifest-conversation-a',
            'manifest-conversation-a'
          ];
        }
      );

      var incorrectMessageOrder = await readFailure(
        'incorrect-message-order',
        'runtime',
        function (metadata) {
          metadata.messageOrder = [
            'manifest-message-b',
            'manifest-message-a'
          ];
        }
      );

      var invalidMigrationProofSchema = await readFailure(
        'invalid-migration-proof-schema',
        'archive',
        function (metadata) {
          metadata.sourceSchemaVersion = 2;
        }
      );

      var malformedMigrationProofDigest = await readFailure(
        'malformed-migration-proof-digest',
        'archive',
        function (metadata) {
          metadata.digest = 'not-a-sha256-digest';
        }
      );

      var alteredStoredMigrationProof = await readFailure(
        'altered-stored-migration-proof',
        'archive',
        function (metadata) {
          metadata.digest =
            metadata.digest.slice(0, 63) +
            (metadata.digest.charAt(63) === '0' ? '1' : '0');
        }
      );

      var alteredEmbeddedMigrationProof = await readFailure(
        'altered-embedded-migration-proof',
        'runtime',
        function (metadata) {
          metadata.migrationProof.digest =
            metadata.migrationProof.digest.slice(0, 63) +
            (
              metadata.migrationProof.digest.charAt(63) === '0'
                ? '1'
                : '0'
            );
        }
      );
      
      return {
        missingMigrationProof: missingMigrationProof,
        incorrectConversationCount: incorrectConversationCount,
        incorrectMessageCount: incorrectMessageCount,
        incorrectConversationOrder: incorrectConversationOrder,
        duplicateConversationOrder: duplicateConversationOrder,
        incorrectMessageOrder: incorrectMessageOrder,
        invalidMigrationProofSchema: invalidMigrationProofSchema,
        malformedMigrationProofDigest: malformedMigrationProofDigest,
        alteredStoredMigrationProof: alteredStoredMigrationProof,
        alteredEmbeddedMigrationProof: alteredEmbeddedMigrationProof
      };
    });

    Object.keys(result).forEach(function (scenario) {
      assert.strictEqual(
        result[scenario].rejected,
        true,
        scenario + ' must be rejected'
      );

      assert.ok(
        result[scenario].error.length > 0,
        scenario + ' must provide an error'
      );
    });

    assert.match(
      result.missingMigrationProof.error,
      /Runtime or migration metadata is missing or duplicated/
    );

    assert.match(
      result.incorrectConversationCount.error,
      /Invalid runtime integrity metadata/
    );

    assert.match(
      result.incorrectMessageCount.error,
      /Invalid runtime integrity metadata/
    );

    assert.match(
      result.incorrectConversationOrder.error,
      /Runtime conversation order does not match/
    );

    assert.match(
      result.duplicateConversationOrder.error,
      /Runtime conversation order does not match/
    );

    assert.match(
      result.incorrectMessageOrder.error,
      /Runtime message order does not match/
    );
  });

  await check('archive repository prevents orphan messages and preserves committed data after failed replacement', async function (page) {
    var result = await page.evaluate(async function () {
      var repository = window.Gregoir.archiveRepository.create(
        window,
        {
          databaseName:
            'gregoir-archive-integrity-test-' +
            Date.now() +
            '-' +
            Math.floor(Math.random() * 1000000)
        }
      );

      await repository.replaceAll(
        [
          {
            id: 'integrity-conversation',
            title: 'Original conversation'
          }
        ],
        [
          {
            id: 'integrity-message',
            conversationId: 'integrity-conversation',
            text: 'Original committed message'
          }
        ],
        {
          version: 1,
          source: 'integrity-test'
        }
      );

      var orphanRejected = false;
      var orphanError = '';

      try {
        await repository.putMessage({
          id: 'orphan-message',
          conversationId: 'missing-conversation',
          text: 'Must not be saved'
        });
      } catch (error) {
        orphanRejected = true;
        orphanError = error.message;
      }

      var afterOrphanAttempt = await repository.loadAll();

      var failedReplacementRejected = false;

      try {
        await repository.replaceAll(
          [
            {
              id: 'replacement-conversation',
              title: 'Replacement'
            }
          ],
          [
            {
              id: 'uncloneable-message',
              conversationId: 'replacement-conversation',
              text: 'Cannot be cloned',
              unsupported: function () {}
            }
          ],
          {
            version: 2
          }
        );
      } catch (error) {
        failedReplacementRejected = true;
      }

      var afterFailedReplacement = await repository.loadAll();
      var metadataAfterFailure = await repository.getMetadata();

      await repository.replaceAll(
        [
          {
            id: 'clean-conversation',
            title: 'Clean replacement'
          }
        ],
        [],
        null
      );

      var afterMetadataClear = await repository.loadAll();
      var metadataAfterClear = await repository.getMetadata();

      return {
        orphanRejected: orphanRejected,
        orphanError: orphanError,
        conversationCountAfterOrphan: afterOrphanAttempt.conversations.length,
        messageIdsAfterOrphan: afterOrphanAttempt.messages.map(function (item) {
          return item.id;
        }),
        failedReplacementRejected: failedReplacementRejected,
        conversationIdsAfterFailure: afterFailedReplacement.conversations.map(function (item) {
          return item.id;
        }),
        messageTextsAfterFailure: afterFailedReplacement.messages.map(function (item) {
          return item.text;
        }),
        metadataAfterFailure: metadataAfterFailure,
        conversationIdsAfterMetadataClear: afterMetadataClear.conversations.map(function (item) {
          return item.id;
        }),
        metadataAfterClear: metadataAfterClear
      };
    });

    assert.strictEqual(result.orphanRejected, true);

    assert.ok(
      /existing conversation/.test(result.orphanError)
    );

    assert.strictEqual(
      result.conversationCountAfterOrphan,
      1
    );

    assert.deepStrictEqual(
      result.messageIdsAfterOrphan,
      ['integrity-message']
    );

    assert.strictEqual(
      result.failedReplacementRejected,
      true
    );

    assert.deepStrictEqual(
      result.conversationIdsAfterFailure,
      ['integrity-conversation']
    );

    assert.deepStrictEqual(
      result.messageTextsAfterFailure,
      ['Original committed message']
    );

    assert.deepStrictEqual(
      result.metadataAfterFailure,
      {
        version: 1,
        source: 'integrity-test'
      }
    );

    assert.deepStrictEqual(
      result.conversationIdsAfterMetadataClear,
      ['clean-conversation']
    );

    assert.strictEqual(
      result.metadataAfterClear,
      null
    );
  });

  await check('putMessage prevents cross-conversation reassignment while allowing legitimate updates', async function (page) {
    var result = await page.evaluate(async function () {
      var repository = window.Gregoir.archiveRepository.create(
        window,
        {
          databaseName:
            'gregoir-archive-message-ownership-test-' +
            Date.now() +
            '-' +
            Math.floor(Math.random() * 1000000)
        }
      );

      await repository.replaceAll(
        [
          {
            id: 'ownership-conversation-one',
            title: 'Original owner'
          },
          {
            id: 'ownership-conversation-two',
            title: 'Other conversation'
          }
        ],
        [
          {
            id: 'ownership-message',
            conversationId: 'ownership-conversation-one',
            text: 'Original message'
          }
        ]
      );

      var reassignmentRejected = false;
      var reassignmentError = '';

      try {
        await repository.putMessage({
          id: 'ownership-message',
          conversationId: 'ownership-conversation-two',
          text: 'Attempted reassignment'
        });
      } catch (error) {
        reassignmentRejected = true;
        reassignmentError = error.message;
      }

      var afterRejectedReassignment =
        await repository.loadAll();

      await repository.putMessage({
        id: 'ownership-message',
        conversationId: 'ownership-conversation-one',
        text: 'Legitimate update'
      });

      await repository.putMessage({
        id: 'ownership-new-message',
        conversationId: 'ownership-conversation-two',
        text: 'New message'
      });

      var afterLegitimateWrites =
        await repository.loadAll();

      return {
        reassignmentRejected: reassignmentRejected,
        reassignmentError: reassignmentError,
        originalAfterRejection:
          afterRejectedReassignment.messages.filter(function (message) {
            return message.id === 'ownership-message';
          })[0],
        messageCountAfterRejection:
          afterRejectedReassignment.messages.length,
        finalMessages: afterLegitimateWrites.messages
      };
    });

    assert.strictEqual(
      result.reassignmentRejected,
      true
    );

    assert.strictEqual(
      result.reassignmentError,
      'Message ID already belongs to another conversation'
    );

    assert.deepStrictEqual(
      result.originalAfterRejection,
      {
        id: 'ownership-message',
        conversationId: 'ownership-conversation-one',
        text: 'Original message'
      }
    );

    assert.strictEqual(
      result.messageCountAfterRejection,
      1
    );

    assert.strictEqual(
      result.finalMessages.length,
      2
    );

    var originalMessage = result.finalMessages.filter(function (message) {
      return message.id === 'ownership-message';
    })[0];

    var newMessage = result.finalMessages.filter(function (message) {
      return message.id === 'ownership-new-message';
    })[0];

    assert.ok(originalMessage);
    assert.ok(newMessage);

    assert.strictEqual(
      originalMessage.conversationId,
      'ownership-conversation-one'
    );

    assert.strictEqual(
      originalMessage.text,
      'Legitimate update'
    );

    assert.strictEqual(
      newMessage.conversationId,
      'ownership-conversation-two'
    );

    assert.strictEqual(
      newMessage.text,
      'New message'
    );
  });
  
  await check('archive replacement rolls back all stores when the final metadata write fails', async function (page) {
    var result = await page.evaluate(async function () {
      var repository = window.Gregoir.archiveRepository.create(
        window,
        {
          databaseName:
            'gregoir-archive-final-write-atomicity-test-' +
            Date.now() +
            '-' +
            Math.floor(Math.random() * 1000000)
        }
      );

      await repository.replaceAll(
        [
          {
            id: 'atomic-original-conversation',
            title: 'Original conversation'
          }
        ],
        [
          {
            id: 'atomic-original-message',
            conversationId: 'atomic-original-conversation',
            text: 'Original committed message'
          }
        ],
        {
          version: 1,
          source: 'original-archive'
        }
      );

      var replacementRejected = false;

      try {
        await repository.replaceAll(
          [
            {
              id: 'atomic-replacement-conversation',
              title: 'Replacement conversation'
            }
          ],
          [
            {
              id: 'atomic-replacement-message',
              conversationId: 'atomic-replacement-conversation',
              text: 'Replacement message'
            }
          ],
          {
            version: 2,
            source: 'failed-replacement',
            unsupported: function () {}
          }
        );
      } catch (error) {
        replacementRejected = true;
      }

      var archiveAfterFailure = await repository.loadAll();
      var metadataAfterFailure = await repository.getMetadata();

      return {
        replacementRejected: replacementRejected,
        conversationIds: archiveAfterFailure.conversations.map(
          function (record) {
            return record.id;
          }
        ),
        messageIds: archiveAfterFailure.messages.map(
          function (record) {
            return record.id;
          }
        ),
        messageTexts: archiveAfterFailure.messages.map(
          function (record) {
            return record.text;
          }
        ),
        metadata: metadataAfterFailure
      };
    });

    assert.strictEqual(
      result.replacementRejected,
      true
    );

    assert.deepStrictEqual(
      result.conversationIds,
      ['atomic-original-conversation']
    );

    assert.deepStrictEqual(
      result.messageIds,
      ['atomic-original-message']
    );

    assert.deepStrictEqual(
      result.messageTexts,
      ['Original committed message']
    );

    assert.deepStrictEqual(
      result.metadata,
      {
        version: 1,
        source: 'original-archive'
      }
    );
  });

  await check('archive replacement remains consistent across concurrent repository instances', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-archive-concurrent-replacement-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var firstRepository =
        window.Gregoir.archiveRepository.create(
          window,
          { databaseName: databaseName }
        );

      var secondRepository =
        window.Gregoir.archiveRepository.create(
          window,
          { databaseName: databaseName }
        );

      await Promise.all([
        firstRepository.loadAll(),
        secondRepository.loadAll()
      ]);

      var firstReplacement = firstRepository.replaceAll(
        [
          {
            id: 'concurrent-first-conversation',
            title: 'First complete archive'
          }
        ],
        [
          {
            id: 'concurrent-first-message',
            conversationId: 'concurrent-first-conversation',
            text: 'First committed message'
          }
        ],
        {
          version: 1,
          source: 'first-instance'
        }
      );

      var intermediateRead = secondRepository.loadAll();
      var intermediateMetadata = secondRepository.getMetadata();

      var secondReplacement = secondRepository.replaceAll(
        [
          {
            id: 'concurrent-second-conversation-one',
            title: 'Second archive conversation one'
          },
          {
            id: 'concurrent-second-conversation-two',
            title: 'Second archive conversation two'
          }
        ],
        [
          {
            id: 'concurrent-second-message-one',
            conversationId: 'concurrent-second-conversation-one',
            text: 'Second archive first message'
          },
          {
            id: 'concurrent-second-message-two',
            conversationId: 'concurrent-second-conversation-two',
            text: 'Second archive second message'
          }
        ],
        {
          version: 2,
          source: 'second-instance'
        }
      );

      await Promise.all([
        firstReplacement,
        secondReplacement
      ]);

      var intermediate = await intermediateRead;
      var intermediateMeta = await intermediateMetadata;
      var finalArchive = await firstRepository.loadAll();
      var finalMetadata = await firstRepository.getMetadata();

      return {
        intermediateConversationIds:
          intermediate.conversations.map(function (record) {
            return record.id;
          }),
        intermediateMessageIds:
          intermediate.messages.map(function (record) {
            return record.id;
          }),
        intermediateMessageTexts:
          intermediate.messages.map(function (record) {
            return record.text;
          }),
        intermediateMetadata: intermediateMeta,
        finalConversationIds:
          finalArchive.conversations.map(function (record) {
            return record.id;
          }).sort(),
        finalMessageIds:
          finalArchive.messages.map(function (record) {
            return record.id;
          }).sort(),
        finalMessageTexts:
          finalArchive.messages.map(function (record) {
            return record.text;
          }).sort(),
        finalMetadata: finalMetadata
      };
    });

    assert.deepStrictEqual(
      result.intermediateConversationIds,
      ['concurrent-first-conversation']
    );

    assert.deepStrictEqual(
      result.intermediateMessageIds,
      ['concurrent-first-message']
    );

    assert.deepStrictEqual(
      result.intermediateMessageTexts,
      ['First committed message']
    );

    assert.deepStrictEqual(
      result.intermediateMetadata,
      {
        version: 1,
        source: 'first-instance'
      }
    );

    assert.deepStrictEqual(
      result.finalConversationIds,
      [
        'concurrent-second-conversation-one',
        'concurrent-second-conversation-two'
      ]
    );

    assert.deepStrictEqual(
      result.finalMessageIds,
      [
        'concurrent-second-message-one',
        'concurrent-second-message-two'
      ]
    );

    assert.deepStrictEqual(
      result.finalMessageTexts,
      [
        'Second archive first message',
        'Second archive second message'
      ]
    );

    assert.deepStrictEqual(
      result.finalMetadata,
      {
        version: 2,
        source: 'second-instance'
      }
    );
  });

  await check('concurrent archive deletion and replacement preserve transaction consistency', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-archive-delete-replace-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var firstRepository =
        window.Gregoir.archiveRepository.create(
          window,
          { databaseName: databaseName }
        );

      var secondRepository =
        window.Gregoir.archiveRepository.create(
          window,
          { databaseName: databaseName }
        );

      await firstRepository.replaceAll(
        [
          {
            id: 'delete-target-conversation',
            title: 'Conversation to delete'
          },
          {
            id: 'delete-preserved-conversation',
            title: 'Conversation to preserve'
          }
        ],
        [
          {
            id: 'delete-target-message-one',
            conversationId: 'delete-target-conversation',
            text: 'Target message one'
          },
          {
            id: 'delete-target-message-two',
            conversationId: 'delete-target-conversation',
            text: 'Target message two'
          },
          {
            id: 'delete-preserved-message',
            conversationId: 'delete-preserved-conversation',
            text: 'Preserved message'
          }
        ],
        {
          version: 1,
          source: 'original-archive'
        }
      );

      await secondRepository.loadAll();

      var deletion = firstRepository.deleteConversation(
        'delete-target-conversation'
      );

      var intermediateRead = secondRepository.loadAll();
      var intermediateMetadata = secondRepository.getMetadata();

      var replacement = secondRepository.replaceAll(
        [
          {
            id: 'delete-replacement-conversation-one',
            title: 'Replacement conversation one'
          },
          {
            id: 'delete-replacement-conversation-two',
            title: 'Replacement conversation two'
          }
        ],
        [
          {
            id: 'delete-replacement-message-one',
            conversationId: 'delete-replacement-conversation-one',
            text: 'Replacement message one'
          },
          {
            id: 'delete-replacement-message-two',
            conversationId: 'delete-replacement-conversation-two',
            text: 'Replacement message two'
          }
        ],
        {
          version: 2,
          source: 'replacement-archive'
        }
      );

      var deletionResult = await deletion;

      await replacement;

      var intermediate = await intermediateRead;
      var intermediateMeta = await intermediateMetadata;
      var finalArchive = await firstRepository.loadAll();
      var finalMetadata = await firstRepository.getMetadata();

      return {
        deletionResult: deletionResult,
        intermediateConversationIds:
          intermediate.conversations.map(function (record) {
            return record.id;
          }).sort(),
        intermediateMessageIds:
          intermediate.messages.map(function (record) {
            return record.id;
          }).sort(),
        intermediateMetadata: intermediateMeta,
        finalConversationIds:
          finalArchive.conversations.map(function (record) {
            return record.id;
          }).sort(),
        finalMessageIds:
          finalArchive.messages.map(function (record) {
            return record.id;
          }).sort(),
        finalMessageConversationIds:
          finalArchive.messages.map(function (record) {
            return record.conversationId;
          }).sort(),
        finalMetadata: finalMetadata
      };
    });

    assert.deepStrictEqual(
      result.deletionResult,
      {
        ok: true,
        id: 'delete-target-conversation',
        conversationDeleted: true,
        messagesDeleted: 2
      }
    );

    assert.deepStrictEqual(
      result.intermediateConversationIds,
      ['delete-preserved-conversation']
    );

    assert.deepStrictEqual(
      result.intermediateMessageIds,
      ['delete-preserved-message']
    );

    assert.deepStrictEqual(
      result.intermediateMetadata,
      {
        version: 1,
        source: 'original-archive'
      }
    );

    assert.deepStrictEqual(
      result.finalConversationIds,
      [
        'delete-replacement-conversation-one',
        'delete-replacement-conversation-two'
      ]
    );

    assert.deepStrictEqual(
      result.finalMessageIds,
      [
        'delete-replacement-message-one',
        'delete-replacement-message-two'
      ]
    );

    assert.deepStrictEqual(
      result.finalMessageConversationIds,
      [
        'delete-replacement-conversation-one',
        'delete-replacement-conversation-two'
      ]
    );

    assert.deepStrictEqual(
      result.finalMetadata,
      {
        version: 2,
        source: 'replacement-archive'
      }
    );
  });

  await check('conversation replacement atomically updates one conversation and preserves unrelated archive records', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-archive-conversation-replace-test-' +
        Date.now() + '-' + Math.floor(Math.random() * 1000000);

      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          { databaseName: databaseName }
        );

      await repository.replaceAll(
        [
          {
            id: 'replace-target',
            title: 'Original title'
          },
          {
            id: 'replace-unrelated',
            title: 'Unrelated conversation'
          }
        ],
        [
          {
            id: 'replace-old-one',
            conversationId: 'replace-target',
            text: 'Old message one'
          },
          {
            id: 'replace-old-two',
            conversationId: 'replace-target',
            text: 'Old message two'
          },
          {
            id: 'replace-unrelated-message',
            conversationId: 'replace-unrelated',
            text: 'Unrelated message'
          }
        ],
        {
          version: 1,
          source: 'replacement-test'
        }
      );

      var replacementResult =
        await repository.replaceConversation(
          {
            id: 'replace-target',
            title: 'Updated title'
          },
          [
            {
              id: 'replace-new-one',
              conversationId: 'replace-target',
              sequence: 0,
              text: 'New message one'
            },
            {
              id: 'replace-new-two',
              conversationId: 'replace-target',
              sequence: 1,
              text: 'New message two'
            }
          ]
        );

      var archive = await repository.loadAll();
      var metadata = await repository.getMetadata();

      return {
        replacementResult: replacementResult,
        conversations: archive.conversations,
        messages: archive.messages,
        metadata: metadata
      };
    });

    assert.deepStrictEqual(
      result.replacementResult,
      {
        ok: true,
        id: 'replace-target',
        conversationCreated: false,
        messagesReplaced: 2,
        messagesSaved: 2
      }
    );

    assert.deepStrictEqual(
      result.conversations,
      [
        {
          id: 'replace-target',
          title: 'Updated title'
        },
        {
          id: 'replace-unrelated',
          title: 'Unrelated conversation'
        }
      ]
    );

    assert.deepStrictEqual(
      result.messages.map(function (message) {
        return message.id;
      }).sort(),
      [
        'replace-new-one',
        'replace-new-two',
        'replace-unrelated-message'
      ]
    );

    assert.deepStrictEqual(
      result.metadata,
      {
        version: 1,
        source: 'replacement-test'
      }
    );
  });

  await check('conversation replacement rejects message IDs owned by another conversation without changing records', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-archive-replace-conflict-test-' +
        Date.now() + '-' + Math.floor(Math.random() * 1000000);

      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          { databaseName: databaseName }
        );

      await repository.replaceAll(
        [
          {
            id: 'conflict-target',
            title: 'Target'
          },
          {
            id: 'conflict-owner',
            title: 'Other conversation'
          }
        ],
        [
          {
            id: 'conflict-existing',
            conversationId: 'conflict-target',
            text: 'Existing target message'
          },
          {
            id: 'conflict-owned-message',
            conversationId: 'conflict-owner',
            text: 'Message owned by another conversation'
          }
        ],
        {
          version: 1,
          source: 'conflict-test'
        }
      );

      var rejected = false;

      try {
        await repository.replaceConversation(
          {
            id: 'conflict-target',
            title: 'Must not be saved'
          },
          [
            {
              id: 'conflict-owned-message',
              conversationId: 'conflict-target',
              text: 'Must not overwrite another conversation'
            }
          ]
        );
      } catch (error) {
        rejected = true;
      }

      var archive = await repository.loadAll();

      return {
        rejected: rejected,
        conversations: archive.conversations,
        messages: archive.messages
      };
    });

    assert.strictEqual(result.rejected, true);

    assert.deepStrictEqual(
      result.conversations,
      [
        {
          id: 'conflict-owner',
          title: 'Other conversation'
        },
        {
          id: 'conflict-target',
          title: 'Target'
        }
      ]
    );

    assert.deepStrictEqual(
      result.messages.map(function (message) {
        return {
          id: message.id,
          conversationId: message.conversationId,
          text: message.text
        };
      }).sort(function (a, b) {
        return a.id.localeCompare(b.id);
      }),
      [
        {
          id: 'conflict-existing',
          conversationId: 'conflict-target',
          text: 'Existing target message'
        },
        {
          id: 'conflict-owned-message',
          conversationId: 'conflict-owner',
          text: 'Message owned by another conversation'
        }
      ]
    );
  });

  await check('conversation replacement rolls back conversation and messages when a replacement record cannot be cloned', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-archive-replace-rollback-test-' +
        Date.now() + '-' + Math.floor(Math.random() * 1000000);

      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          { databaseName: databaseName }
        );

      await repository.replaceAll(
        [
          {
            id: 'rollback-target',
            title: 'Original conversation'
          }
        ],
        [
          {
            id: 'rollback-original-message',
            conversationId: 'rollback-target',
            text: 'Original message'
          }
        ],
        {
          version: 1,
          source: 'rollback-test'
        }
      );

      var rejected = false;

      try {
        await repository.replaceConversation(
          {
            id: 'rollback-target',
            title: 'Replacement must roll back'
          },
          [
            {
              id: 'rollback-invalid-message',
              conversationId: 'rollback-target',
              text: 'Cannot be cloned',
              invalidValue: function () {}
            }
          ]
        );
      } catch (error) {
        rejected = true;
      }

      var archive = await repository.loadAll();
      var metadata = await repository.getMetadata();

      return {
        rejected: rejected,
        conversations: archive.conversations,
        messages: archive.messages,
        metadata: metadata
      };
    });

    assert.strictEqual(result.rejected, true);

    assert.deepStrictEqual(
      result.conversations,
      [
        {
          id: 'rollback-target',
          title: 'Original conversation'
        }
      ]
    );

    assert.deepStrictEqual(
      result.messages,
      [
        {
          id: 'rollback-original-message',
          conversationId: 'rollback-target',
          text: 'Original message'
        }
      ]
    );

    assert.deepStrictEqual(
      result.metadata,
      {
        version: 1,
        source: 'rollback-test'
      }
    );
  });

  await check('concurrent conversation replacements remain isolated and leave one complete final message set', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-archive-replace-concurrent-test-' +
        Date.now() + '-' + Math.floor(Math.random() * 1000000);

      var firstRepository =
        window.Gregoir.archiveRepository.create(
          window,
          { databaseName: databaseName }
        );

      var secondRepository =
        window.Gregoir.archiveRepository.create(
          window,
          { databaseName: databaseName }
        );

      await firstRepository.replaceAll(
        [
          {
            id: 'concurrent-replace-target',
            title: 'Original'
          }
        ],
        [
          {
            id: 'concurrent-replace-original-message',
            conversationId: 'concurrent-replace-target',
            text: 'Original message'
          }
        ],
        {
          version: 1,
          source: 'concurrent-replacement-test'
        }
      );

      var firstReplacement =
        firstRepository.replaceConversation(
          {
            id: 'concurrent-replace-target',
            title: 'First replacement'
          },
          [
            {
              id: 'concurrent-replace-first-message',
              conversationId: 'concurrent-replace-target',
              text: 'First replacement message'
            }
          ]
        );

      var secondReplacement =
        secondRepository.replaceConversation(
          {
            id: 'concurrent-replace-target',
            title: 'Second replacement'
          },
          [
            {
              id: 'concurrent-replace-second-message',
              conversationId: 'concurrent-replace-target',
              text: 'Second replacement message'
            }
          ]
        );

      var results = await Promise.all([
        firstReplacement,
        secondReplacement
      ]);

      var archive = await firstRepository.loadAll();

      return {
        results: results,
        conversations: archive.conversations,
        messages: archive.messages
      };
    });

    assert.deepStrictEqual(
      result.results.map(function (item) {
        return item.ok;
      }),
      [true, true]
    );

    assert.deepStrictEqual(
      result.conversations.length,
      1
    );

    assert.strictEqual(
      result.conversations[0].id,
      'concurrent-replace-target'
    );

    assert.ok(
      result.conversations[0].title === 'First replacement' ||
      result.conversations[0].title === 'Second replacement'
    );

    assert.strictEqual(result.messages.length, 1);

    assert.ok(
      result.messages[0].id === 'concurrent-replace-first-message' ||
      result.messages[0].id === 'concurrent-replace-second-message'
    );

    assert.strictEqual(
      result.messages[0].conversationId,
      'concurrent-replace-target'
    );
  });

  await check('concurrent deletion from separate archive instances deletes a conversation only once', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-archive-double-delete-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var firstRepository =
        window.Gregoir.archiveRepository.create(
          window,
          { databaseName: databaseName }
        );

      var secondRepository =
        window.Gregoir.archiveRepository.create(
          window,
          { databaseName: databaseName }
        );

      await firstRepository.replaceAll(
        [
          {
            id: 'double-delete-target',
            title: 'Target conversation'
          },
          {
            id: 'double-delete-preserved',
            title: 'Preserved conversation'
          }
        ],
        [
          {
            id: 'double-delete-message-one',
            conversationId: 'double-delete-target',
            text: 'Target message one'
          },
          {
            id: 'double-delete-message-two',
            conversationId: 'double-delete-target',
            text: 'Target message two'
          },
          {
            id: 'double-delete-preserved-message',
            conversationId: 'double-delete-preserved',
            text: 'Preserved message'
          }
        ],
        {
          version: 1,
          source: 'double-delete-test'
        }
      );

      await secondRepository.loadAll();

      var firstDeletion =
        firstRepository.deleteConversation(
          'double-delete-target'
        );

      var secondDeletion =
        secondRepository.deleteConversation(
          'double-delete-target'
        );

      var deletionResults = await Promise.all([
        firstDeletion,
        secondDeletion
      ]);

      var archive = await firstRepository.loadAll();

      return {
        deletionResults: deletionResults,
        conversationIds: archive.conversations.map(
          function (record) {
            return record.id;
          }
        ),
        messageIds: archive.messages.map(
          function (record) {
            return record.id;
          }
        )
      };
    });

    assert.deepStrictEqual(
      result.deletionResults,
      [
        {
          ok: true,
          id: 'double-delete-target',
          conversationDeleted: true,
          messagesDeleted: 2
        },
        {
          ok: true,
          id: 'double-delete-target',
          conversationDeleted: false,
          messagesDeleted: 0
        }
      ]
    );

    assert.deepStrictEqual(
      result.conversationIds,
      ['double-delete-preserved']
    );

    assert.deepStrictEqual(
      result.messageIds,
      ['double-delete-preserved-message']
    );
  });

  await check('archive deletion serialises message writes and permits deliberate conversation recreation', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-archive-delete-write-order-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          { databaseName: databaseName }
        );

      await repository.replaceAll(
        [
          {
            id: 'write-order-conversation',
            title: 'Original conversation'
          }
        ],
        [
          {
            id: 'write-order-original-message',
            conversationId: 'write-order-conversation',
            text: 'Original message'
          }
        ],
        {
          version: 1,
          source: 'write-order-test'
        }
      );

      var deletion = repository.deleteConversation(
        'write-order-conversation'
      );

      var staleMessageWrite = repository.putMessage({
        id: 'write-order-stale-message',
        conversationId: 'write-order-conversation',
        text: 'This message must not become orphaned'
      });

      var recreation = repository.putConversation({
        id: 'write-order-conversation',
        title: 'Deliberately recreated conversation'
      });

      var newMessageWrite = repository.putMessage({
        id: 'write-order-new-message',
        conversationId: 'write-order-conversation',
        text: 'Message after deliberate recreation'
      });

      var staleWriteRejected = false;

      var staleWriteOutcome = staleMessageWrite.then(
        function () {
          return false;
        },
        function () {
          return true;
        }
      );

      var deletionResult = await deletion;
      var staleWriteResult = await staleWriteOutcome;

      await recreation;
      await newMessageWrite;

      staleWriteRejected = staleWriteResult;

      var archive = await repository.loadAll();

      return {
        deletionResult: deletionResult,
        staleWriteRejected: staleWriteRejected,
        conversations: archive.conversations,
        messages: archive.messages
      };
    });

    assert.deepStrictEqual(
      result.deletionResult,
      {
        ok: true,
        id: 'write-order-conversation',
        conversationDeleted: true,
        messagesDeleted: 1
      }
    );

    assert.strictEqual(
      result.staleWriteRejected,
      true
    );

    assert.deepStrictEqual(
      result.conversations,
      [
        {
          id: 'write-order-conversation',
          title: 'Deliberately recreated conversation'
        }
      ]
    );

    assert.deepStrictEqual(
      result.messages,
      [
        {
          id: 'write-order-new-message',
          conversationId: 'write-order-conversation',
          text: 'Message after deliberate recreation'
        }
      ]
    );
  });

  await check('archive deletion cleans up orphan messages without claiming a conversation was deleted', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-archive-orphan-cleanup-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          { databaseName: databaseName }
        );

      await repository.replaceAll(
        [],
        [],
        {
          version: 1,
          source: 'orphan-cleanup-test'
        }
      );

      var database = await new Promise(function (resolve, reject) {
        var request = window.indexedDB.open(
          databaseName,
          1
        );

        request.onsuccess = function () {
          resolve(request.result);
        };

        request.onerror = function () {
          reject(
            request.error ||
            new Error('Test database could not be opened')
          );
        };

        request.onblocked = function () {
          reject(
            new Error('Test database opening was blocked')
          );
        };
      });

      await new Promise(function (resolve, reject) {
        var transaction = database.transaction(
          ['messages'],
          'readwrite'
        );

        transaction.objectStore('messages').put({
          id: 'legacy-orphan-message',
          conversationId: 'missing-legacy-conversation',
          text: 'Legacy orphan message'
        });

        transaction.oncomplete = resolve;

        transaction.onerror = function () {
          reject(
            transaction.error ||
            new Error('Legacy orphan could not be seeded')
          );
        };

        transaction.onabort = function () {
          reject(
            transaction.error ||
            new Error('Legacy orphan seed transaction aborted')
          );
        };
      });

      database.close();

      var deletionResult =
        await repository.deleteConversation(
          'missing-legacy-conversation'
        );

      var archive = await repository.loadAll();
      var metadata = await repository.getMetadata();

      return {
        deletionResult: deletionResult,
        conversationCount: archive.conversations.length,
        messages: archive.messages,
        metadata: metadata
      };
    });

    assert.deepStrictEqual(
      result.deletionResult,
      {
        ok: true,
        id: 'missing-legacy-conversation',
        conversationDeleted: false,
        messagesDeleted: 1
      }
    );

    assert.strictEqual(
      result.conversationCount,
      0
    );

    assert.deepStrictEqual(
      result.messages,
      []
    );

    assert.deepStrictEqual(
      result.metadata,
      {
        version: 1,
        source: 'orphan-cleanup-test'
      }
    );
  });

  await check('concurrent conversation deletion and replacement preserve complete transaction outcomes', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-archive-delete-replace-race-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var firstRepository =
        window.Gregoir.archiveRepository.create(
          window,
          { databaseName: databaseName }
        );

      var secondRepository =
        window.Gregoir.archiveRepository.create(
          window,
          { databaseName: databaseName }
        );

      await firstRepository.replaceAll(
        [
          {
            id: 'race-target',
            title: 'Original conversation'
          },
          {
            id: 'race-preserved',
            title: 'Unrelated conversation'
          }
        ],
        [
          {
            id: 'race-original-message',
            conversationId: 'race-target',
            text: 'Original message'
          },
          {
            id: 'race-preserved-message',
            conversationId: 'race-preserved',
            text: 'Preserved message'
          }
        ],
        {
          version: 1,
          source: 'delete-replace-race-test'
        }
      );

      await secondRepository.loadAll();

      var deletion =
        firstRepository.deleteConversation('race-target');

      var replacement =
        secondRepository.replaceConversation(
          {
            id: 'race-target',
            title: 'Replacement conversation'
          },
          [
            {
              id: 'race-replacement-message-one',
              conversationId: 'race-target',
              text: 'Replacement message one'
            },
            {
              id: 'race-replacement-message-two',
              conversationId: 'race-target',
              text: 'Replacement message two'
            }
          ]
        );

      var outcomes = await Promise.all([
        deletion,
        replacement
      ]);

      var archive = await firstRepository.loadAll();

      return {
        deletion: outcomes[0],
        replacement: outcomes[1],
        conversations: archive.conversations,
        messages: archive.messages
      };
    });

    assert.strictEqual(
      result.deletion.ok,
      true
    );

    assert.strictEqual(
      result.deletion.conversationDeleted,
      true
    );

    assert.strictEqual(
      result.replacement.ok,
      true
    );

    assert.strictEqual(
      result.replacement.id,
      'race-target'
    );

    assert.deepStrictEqual(
      result.conversations.filter(function (record) {
        return record.id === 'race-preserved';
      }),
      [
        {
          id: 'race-preserved',
          title: 'Unrelated conversation'
        }
      ]
    );

    assert.deepStrictEqual(
      result.messages.filter(function (record) {
        return record.conversationId === 'race-preserved';
      }),
      [
        {
          id: 'race-preserved-message',
          conversationId: 'race-preserved',
          text: 'Preserved message'
        }
      ]
    );

    var targetConversations =
      result.conversations.filter(function (record) {
        return record.id === 'race-target';
      });

    var targetMessages =
      result.messages.filter(function (record) {
        return record.conversationId === 'race-target';
      });

    if (result.replacement.conversationCreated) {
      assert.strictEqual(
        result.deletion.messagesDeleted,
        1
      );

      assert.strictEqual(
        result.replacement.messagesReplaced,
        0
      );

      assert.deepStrictEqual(
        targetConversations,
        [
          {
            id: 'race-target',
            title: 'Replacement conversation'
          }
        ]
      );

      assert.deepStrictEqual(
        targetMessages,
        [
          {
            id: 'race-replacement-message-one',
            conversationId: 'race-target',
            text: 'Replacement message one'
          },
          {
            id: 'race-replacement-message-two',
            conversationId: 'race-target',
            text: 'Replacement message two'
          }
        ]
      );
    } else {
      assert.strictEqual(
        result.deletion.messagesDeleted,
        2
      );

      assert.strictEqual(
        result.replacement.messagesReplaced,
        1
      );

      assert.deepStrictEqual(
        targetConversations,
        []
      );

      assert.deepStrictEqual(
        targetMessages,
        []
      );
    }
  });


  await check('independent archive migration coordinators safely race for the same IndexedDB destination', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-archive-migration-race-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var firstRepository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName: databaseName
          }
        );

      var secondRepository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName: databaseName
          }
        );

      var snapshot = {
        ok: true,
        formatVersion: 1,
        datasetId: '123e4567-e89b-42d3-a456-426614174000',
        conversationCount: 1,
        messageCount: 1,
        conversations: [
          {
            id: 'race_conversation',
            title: 'Concurrent migration source'
          }
        ],
        messages: [
          {
            id: 'race_message',
            conversationId: 'race_conversation',
            sequence: 1,
            text: 'This record must only be imported once'
          }
        ]
      };

      snapshot.sourceCanonicalJSON =
        window.Gregoir.archiveIntegrity.canonicalize({
          datasetId: snapshot.datasetId,
          conversations: snapshot.conversations,
          messages: snapshot.messages
        });

      var firstMigration =
        window.Gregoir.archiveMigration.create({
          getSnapshot: function () {
            return snapshot;
          },
          repository: firstRepository
        });

      var secondMigration =
        window.Gregoir.archiveMigration.create({
          getSnapshot: function () {
            return snapshot;
          },
          repository: secondRepository
        });

      var outcomes = await Promise.all([
        firstMigration.run(),
        secondMigration.run()
      ]);

      var archive = await firstRepository.loadAll();
      var metadata = await firstRepository.getMetadata();

      return {
        outcomes: outcomes,
        conversations: archive.conversations,
        messages: archive.messages,
        metadata: metadata
      };
    });

    assert.strictEqual(
      result.outcomes.length,
      2
    );

    assert.strictEqual(
      result.outcomes[0].ok,
      true
    );

    assert.strictEqual(
      result.outcomes[1].ok,
      true
    );

    assert.strictEqual(
      result.outcomes.filter(function (outcome) {
        return outcome.imported === true;
      }).length,
      1
    );

    assert.strictEqual(
      result.outcomes.filter(function (outcome) {
        return outcome.alreadyImported === true;
      }).length,
      1
    );

    assert.deepStrictEqual(
      result.conversations,
      [
        {
          id: 'race_conversation',
          title: 'Concurrent migration source'
        }
      ]
    );

    assert.deepStrictEqual(
      result.messages,
      [
        {
          id: 'race_message',
          conversationId: 'race_conversation',
          sequence: 1,
          text: 'This record must only be imported once'
        }
      ]
    );

    assert.strictEqual(
      result.metadata.datasetId,
      '123e4567-e89b-42d3-a456-426614174000'
    );

    assert.strictEqual(
      result.metadata.digest,
      result.outcomes[0].digest
    );

    assert.strictEqual(
      result.metadata.digest,
      result.outcomes[1].digest
    );
  });


  await check('archive migration rejects deleted and unexpected destination records', async function (page) {
    var result = await page.evaluate(async function () {
      var integrity = window.Gregoir.archiveIntegrity;

      var sourceConversations = [
        {
          id: 'integrity_conversation_one',
          title: 'First source conversation'
        },
        {
          id: 'integrity_conversation_two',
          title: 'Second source conversation'
        }
      ];

      var sourceMessages = [
        {
          id: 'integrity_message_one',
          conversationId: 'integrity_conversation_one',
          sequence: 1,
          text: 'First source message'
        },
        {
          id: 'integrity_message_two',
          conversationId: 'integrity_conversation_two',
          sequence: 1,
          text: 'Second source message'
        }
      ];

      var snapshot = {
        ok: true,
        formatVersion: 1,
        datasetId: '123e4567-e89b-42d3-a456-426614174000',
        conversationCount: sourceConversations.length,
        messageCount: sourceMessages.length,
        conversations: sourceConversations,
        messages: sourceMessages
      };

      snapshot.sourceCanonicalJSON = integrity.canonicalize({
        datasetId: snapshot.datasetId,
        conversations: snapshot.conversations,
        messages: snapshot.messages
      });

      async function runScenario(name) {
        var databaseName =
          'gregoir-archive-integrity-' +
          name + '-' +
          Date.now() + '-' +
          Math.floor(Math.random() * 1000000);

        var repository =
          window.Gregoir.archiveRepository.create(
            window,
            { databaseName: databaseName }
          );

        var migration =
          window.Gregoir.archiveMigration.create({
            getSnapshot: function () {
              return snapshot;
            },
            repository: repository
          });

        var initialResult = await migration.run();

        if (
          initialResult.ok !== true ||
          initialResult.imported !== true
        ) {
          throw new Error(
            'Initial import failed for scenario: ' + name
          );
        }

        if (name === 'deleted-conversation') {
          await repository.deleteConversation(
            'integrity_conversation_one'
          );
        } else if (name === 'deleted-message') {
          var originalMetadata =
            await repository.getMetadata();

          await repository.replaceAll(
            sourceConversations,
            [
              sourceMessages[1]
            ],
            originalMetadata
          );
        } else if (name === 'extra-conversation') {
          await repository.putConversation({
            id: 'integrity_unexpected_conversation',
            title: 'Unexpected destination conversation'
          });
        } else if (name === 'extra-message') {
          await repository.putMessage({
            id: 'integrity_unexpected_message',
            conversationId: 'integrity_conversation_one',
            sequence: 2,
            text: 'Unexpected destination message'
          });
        } else {
          throw new Error('Unknown integrity scenario: ' + name);
        }

        var beforeRetry = await repository.loadAll();
        var metadataBeforeRetry =
          await repository.getMetadata();

        var beforeCanonical = integrity.canonicalize({
          conversations: beforeRetry.conversations,
          messages: beforeRetry.messages,
          metadata: metadataBeforeRetry
        });

        var retryResult = await migration.run();

        var afterRetry = await repository.loadAll();
        var metadataAfterRetry =
          await repository.getMetadata();

        var afterCanonical = integrity.canonicalize({
          conversations: afterRetry.conversations,
          messages: afterRetry.messages,
          metadata: metadataAfterRetry
        });

        return {
          name: name,
          initialResult: initialResult,
          retryResult: retryResult,
          conversations: afterRetry.conversations,
          messages: afterRetry.messages,
          metadata: metadataAfterRetry,
          destinationUnchanged: beforeCanonical === afterCanonical
        };
      }

      var scenarios = [];

      scenarios.push(
        await runScenario('deleted-conversation')
      );

      scenarios.push(
        await runScenario('deleted-message')
      );

      scenarios.push(
        await runScenario('extra-conversation')
      );

      scenarios.push(
        await runScenario('extra-message')
      );

      return scenarios;
    });

    assert.strictEqual(result.length, 4);

    result.forEach(function (scenario) {
      assert.strictEqual(
        scenario.initialResult.ok,
        true,
        scenario.name + ': initial import must succeed'
      );

      assert.strictEqual(
        scenario.retryResult.ok,
        false,
        scenario.name + ': altered destination must be rejected'
      );

      assert.strictEqual(
        scenario.retryResult.reason,
        'destination-not-empty',
        scenario.name + ': destination mismatch reason'
      );

      assert.notStrictEqual(
        scenario.retryResult.alreadyImported,
        true,
        scenario.name + ': must not claim alreadyImported'
      );

      assert.strictEqual(
        scenario.retryResult.sourcePreserved,
        true,
        scenario.name + ': source must remain preserved'
      );

      assert.strictEqual(
        scenario.destinationUnchanged,
        true,
        scenario.name + ': retry must not alter destination'
      );

      assert.ok(
        scenario.metadata &&
        scenario.metadata.datasetId ===
          '123e4567-e89b-42d3-a456-426614174000',
        scenario.name + ': original migration metadata must remain'
      );
    });

    var deletedConversation = result[0];

    assert.deepStrictEqual(
      deletedConversation.conversations.map(function (record) {
        return record.id;
      }),
      ['integrity_conversation_two']
    );

    assert.deepStrictEqual(
      deletedConversation.messages.map(function (record) {
        return record.id;
      }),
      ['integrity_message_two']
    );

    var deletedMessage = result[1];

    assert.deepStrictEqual(
      deletedMessage.conversations.map(function (record) {
        return record.id;
      }),
      [
        'integrity_conversation_one',
        'integrity_conversation_two'
      ]
    );

    assert.deepStrictEqual(
      deletedMessage.messages.map(function (record) {
        return record.id;
      }),
      ['integrity_message_two']
    );

    var extraConversation = result[2];

    assert.deepStrictEqual(
      extraConversation.conversations.map(function (record) {
        return record.id;
      }).sort(),
      [
        'integrity_conversation_one',
        'integrity_conversation_two',
        'integrity_unexpected_conversation'
      ].sort()
    );

    var extraMessage = result[3];

    assert.deepStrictEqual(
      extraMessage.messages.map(function (record) {
        return record.id;
      }).sort(),
      [
        'integrity_message_one',
        'integrity_message_two',
        'integrity_unexpected_message'
      ].sort()
    );
  });

  await check('archive migration detects modified conversation and message records', async function (page) {
    var result = await page.evaluate(async function () {
      var integrity = window.Gregoir.archiveIntegrity;

      var conversations = [
        {
          id: 'content_conversation',
          title: 'Original conversation title'
        }
      ];

      var messages = [
        {
          id: 'content_message',
          conversationId: 'content_conversation',
          sequence: 1,
          text: 'Original message content'
        }
      ];

      var datasetId =
        '123e4567-e89b-42d3-a456-426614174001';

      var snapshot = {
        ok: true,
        formatVersion: 1,
        datasetId: datasetId,
        conversationCount: conversations.length,
        messageCount: messages.length,
        conversations: conversations,
        messages: messages,
        sourceCanonicalJSON: integrity.canonicalize({
          datasetId: datasetId,
          conversations: conversations,
          messages: messages
        })
      };

      async function runCase(name, changedRecord) {
        var databaseName =
          'gregoir-archive-content-' +
          name + '-' +
          Date.now() + '-' +
          Math.floor(Math.random() * 1000000);

        var repository =
          window.Gregoir.archiveRepository.create(
            window,
            {
              databaseName: databaseName
            }
          );

        var migration =
          window.Gregoir.archiveMigration.create({
            getSnapshot: function () {
              return snapshot;
            },
            repository: repository
          });

        var firstResult = await migration.run();

        var originalMetadata =
          await repository.getMetadata();

        if (changedRecord === 'conversation') {
          await repository.putConversation({
            id: 'content_conversation',
            title: 'Modified conversation title'
          });
        } else {
          await repository.putMessage({
            id: 'content_message',
            conversationId: 'content_conversation',
            sequence: 1,
            text: 'Modified message content'
          });
        }

        var metadataAfterChange =
          await repository.getMetadata();

        var retryResult = await migration.run();

        var stored = await repository.loadAll();

        return {
          firstResult: firstResult,
          originalMetadata: originalMetadata,
          metadataAfterChange: metadataAfterChange,
          retryResult: retryResult,
          conversations: stored.conversations,
          messages: stored.messages
        };
      }

      return {
        conversation: await runCase(
          'conversation',
          'conversation'
        ),
        message: await runCase(
          'message',
          'message'
        )
      };
    });

    [
      result.conversation,
      result.message
    ].forEach(function (scenario) {
      assert.strictEqual(
        scenario.firstResult.ok,
        true
      );

      assert.strictEqual(
        scenario.firstResult.imported,
        true
      );

      assert.strictEqual(
        scenario.retryResult.ok,
        false
      );

      assert.strictEqual(
        scenario.retryResult.reason,
        'destination-not-empty'
      );

      assert.strictEqual(
        scenario.retryResult.sourcePreserved,
        true
      );

      assert.deepStrictEqual(
        scenario.metadataAfterChange,
        scenario.originalMetadata
      );

      assert.strictEqual(
        scenario.conversations.length,
        1
      );

      assert.strictEqual(
        scenario.messages.length,
        1
      );
    });

    assert.strictEqual(
      result.conversation.conversations[0].title,
      'Modified conversation title'
    );

    assert.strictEqual(
      result.conversation.messages[0].text,
      'Original message content'
    );

    assert.strictEqual(
      result.message.conversations[0].title,
      'Original conversation title'
    );

    assert.strictEqual(
      result.message.messages[0].text,
      'Modified message content'
    );
  });


  await check('archive migration refuses destinations with altered or missing integrity metadata', async function (page) {
    var result = await page.evaluate(async function () {
      var integrity = window.Gregoir.archiveIntegrity;

      var conversations = [
        {
          id: 'integrity_conversation',
          title: 'Integrity verification source'
        }
      ];

      var messages = [
        {
          id: 'integrity_message',
          conversationId: 'integrity_conversation',
          sequence: 1,
          text: 'Original source content must survive'
        }
      ];

      var datasetId =
        '123e4567-e89b-42d3-a456-426614174000';

      var snapshot = {
        ok: true,
        formatVersion: 1,
        datasetId: datasetId,
        conversationCount: conversations.length,
        messageCount: messages.length,
        conversations: conversations,
        messages: messages,
        sourceCanonicalJSON: integrity.canonicalize({
          datasetId: datasetId,
          conversations: conversations,
          messages: messages
        })
      };

      async function runCase(name, metadataMode) {
        var databaseName =
          'gregoir-archive-integrity-' +
          name + '-' +
          Date.now() + '-' +
          Math.floor(Math.random() * 1000000);

        var repository =
          window.Gregoir.archiveRepository.create(
            window,
            {
              databaseName: databaseName
            }
          );

        var migration =
          window.Gregoir.archiveMigration.create({
            getSnapshot: function () {
              return snapshot;
            },
            repository: repository
          });

        var firstResult = await migration.run();

        var originalMetadata =
          await repository.getMetadata();

        var damagedMetadata = null;

        if (metadataMode === 'altered') {
          damagedMetadata = Object.assign(
            {},
            originalMetadata,
            {
              digest:
                originalMetadata.digest.slice(0, 63) +
                (
                  originalMetadata.digest.charAt(63) === '0'
                    ? '1'
                    : '0'
                )
            }
          );

          await repository.replaceAll(
            conversations,
            messages,
            damagedMetadata
          );
        } else {
          await repository.replaceAll(
            conversations,
            messages,
            null
          );
        }

        var retryResult = await migration.run();

        var stored = await repository.loadAll();
        var storedMetadata =
          await repository.getMetadata();

        return {
          firstResult: firstResult,
          retryResult: retryResult,
          conversations: stored.conversations,
          messages: stored.messages,
          metadata: storedMetadata,
          damagedMetadata: damagedMetadata
        };
      }

      return {
        altered: await runCase(
          'altered',
          'altered'
        ),
        missing: await runCase(
          'missing',
          'missing'
        )
      };
    });

    [
      result.altered,
      result.missing
    ].forEach(function (scenario) {
      assert.strictEqual(
        scenario.firstResult.ok,
        true
      );

      assert.strictEqual(
        scenario.firstResult.imported,
        true
      );

      assert.strictEqual(
        scenario.retryResult.ok,
        false
      );

      assert.strictEqual(
        scenario.retryResult.reason,
        'destination-not-empty'
      );

      assert.deepStrictEqual(
        scenario.conversations,
        [
          {
            id: 'integrity_conversation',
            title: 'Integrity verification source'
          }
        ]
      );

      assert.deepStrictEqual(
        scenario.messages,
        [
          {
            id: 'integrity_message',
            conversationId: 'integrity_conversation',
            sequence: 1,
            text: 'Original source content must survive'
          }
        ]
      );
    });

    assert.notStrictEqual(
      result.altered.metadata.digest,
      result.altered.firstResult.digest
    );

    assert.deepStrictEqual(
      result.altered.metadata,
      result.altered.damagedMetadata
    );

    assert.strictEqual(
      result.missing.metadata,
      null
    );

    assert.strictEqual(
      result.altered.retryResult.sourcePreserved,
      true
    );

    assert.strictEqual(
      result.missing.retryResult.sourcePreserved,
      true
    );
  });

  await check('archive import rolls back a partial IndexedDB transaction and permits retry', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-archive-import-rollback-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName: databaseName
          }
        );

      var invalidConversations = [
        {
          id: 'conversation_before_failure',
          title: 'Must be rolled back'
        },
        {
          id: 'conversation_causing_failure',
          title: 'Cannot be cloned',
          unsupportedValue: function () {
            return true;
          }
        }
      ];

      var invalidImportRejected = false;

      try {
        await repository.importSnapshot(
          invalidConversations,
          [],
          {
            source: 'rollback-test'
          }
        );
      } catch (error) {
        invalidImportRejected = true;
      }

      var afterFailure = await repository.loadAll();
      var metadataAfterFailure =
        await repository.getMetadata();

      var retryConversations = [
        {
          id: 'retry_conversation',
          title: 'Successful retry'
        }
      ];

      var retryMessages = [
        {
          id: 'retry_message',
          conversationId: 'retry_conversation',
          sequence: 1,
          text: 'Retry message'
        }
      ];

      var retryResult = await repository.importSnapshot(
        retryConversations,
        retryMessages,
        {
          source: 'successful-retry'
        }
      );

      var afterRetry = await repository.loadAll();
      var metadataAfterRetry =
        await repository.getMetadata();

      return {
        invalidImportRejected: invalidImportRejected,
        conversationsAfterFailure:
          afterFailure.conversations,
        messagesAfterFailure:
          afterFailure.messages,
        metadataAfterFailure:
          metadataAfterFailure,
        retryResult: retryResult,
        conversationsAfterRetry:
          afterRetry.conversations,
        messagesAfterRetry:
          afterRetry.messages,
        metadataAfterRetry:
          metadataAfterRetry
      };
    });

    assert.strictEqual(
      result.invalidImportRejected,
      true
    );

    assert.deepStrictEqual(
      result.conversationsAfterFailure,
      []
    );

    assert.deepStrictEqual(
      result.messagesAfterFailure,
      []
    );

    assert.strictEqual(
      result.metadataAfterFailure,
      null
    );

    assert.strictEqual(
      result.retryResult.ok,
      true
    );

    assert.strictEqual(
      result.retryResult.imported,
      true
    );

    assert.deepStrictEqual(
      result.conversationsAfterRetry,
      [
        {
          id: 'retry_conversation',
          title: 'Successful retry'
        }
      ]
    );

    assert.deepStrictEqual(
      result.messagesAfterRetry,
      [
        {
          id: 'retry_message',
          conversationId: 'retry_conversation',
          sequence: 1,
          text: 'Retry message'
        }
      ]
    );

    assert.deepStrictEqual(
      result.metadataAfterRetry,
      {
        source: 'successful-retry'
      }
    );
  });

  await check('archive migration rejects internally coherent metadata for a different source identity or order', async function (page) {
    var result = await page.evaluate(async function () {
      var integrity = window.Gregoir.archiveIntegrity;

      var conversations = [
        {
          id: 'provenance_conversation_z',
          title: 'First source conversation'
        },
        {
          id: 'provenance_conversation_a',
          title: 'Second source conversation'
        }
      ];

      var messages = [
        {
          id: 'provenance_message_z',
          conversationId: 'provenance_conversation_z',
          sequence: 1,
          text: 'First source message'
        },
        {
          id: 'provenance_message_a',
          conversationId: 'provenance_conversation_z',
          sequence: 2,
          text: 'Second source message'
        }
      ];

      var datasetId =
        '123e4567-e89b-42d3-a456-426614174000';

      var snapshot = {
        ok: true,
        formatVersion: 1,
        datasetId: datasetId,
        conversationCount: conversations.length,
        messageCount: messages.length,
        conversations: conversations,
        messages: messages,
        sourceCanonicalJSON: integrity.canonicalize({
          datasetId: datasetId,
          conversations: conversations,
          messages: messages
        })
      };

      async function runCase(name, mode) {
        var databaseName =
          'gregoir-archive-provenance-' +
          name + '-' +
          Date.now() + '-' +
          Math.floor(Math.random() * 1000000);

        var repository =
          window.Gregoir.archiveRepository.create(
            window,
            {
              databaseName: databaseName
            }
          );

        var migration =
          window.Gregoir.archiveMigration.create({
            getSnapshot: function () {
              return snapshot;
            },
            repository: repository
          });

        var firstResult = await migration.run();
        var originalMetadata = await repository.getMetadata();

        var alteredMetadata = Object.assign(
          {},
          originalMetadata
        );

        var digestDatasetId = datasetId;
        var digestConversations = conversations;
        var digestMessages = messages;

        if (mode === 'dataset-id') {
          alteredMetadata.datasetId =
            '123e4567-e89b-42d3-a456-426614174001';

          digestDatasetId = alteredMetadata.datasetId;
        } else {
          alteredMetadata.conversationOrder =
            originalMetadata.conversationOrder.slice().reverse();

          alteredMetadata.messageOrder =
            originalMetadata.messageOrder.slice().reverse();

          digestConversations =
            conversations.slice().reverse();

          digestMessages =
            messages.slice().reverse();
        }

        alteredMetadata.digest = await integrity.digest(
          {
            datasetId: digestDatasetId,
            conversations: digestConversations,
            messages: digestMessages
          },
          'sha256'
        );

        await repository.replaceAll(
          conversations,
          messages,
          alteredMetadata
        );

        var retryResult = await migration.run();
        var stored = await repository.loadAll();
        var storedMetadata = await repository.getMetadata();

        return {
          firstResult: firstResult,
          retryResult: retryResult,
          originalMetadata: originalMetadata,
          alteredMetadata: alteredMetadata,
          storedMetadata: storedMetadata,
          conversations: stored.conversations,
          messages: stored.messages
        };
      }

      return {
        datasetId: await runCase(
          'dataset-id',
          'dataset-id'
        ),
        sourceOrder: await runCase(
          'source-order',
          'source-order'
        )
      };
    });

    [
      result.datasetId,
      result.sourceOrder
    ].forEach(function (scenario) {
      assert.strictEqual(
        scenario.firstResult.ok,
        true
      );

      assert.strictEqual(
        scenario.firstResult.imported,
        true
      );

      assert.strictEqual(
        scenario.retryResult.ok,
        false
      );

      assert.strictEqual(
        scenario.retryResult.reason,
        'destination-not-empty'
      );

      assert.strictEqual(
        scenario.retryResult.sourcePreserved,
        true
      );

      assert.notDeepStrictEqual(
        scenario.alteredMetadata,
        scenario.originalMetadata
      );

      assert.deepStrictEqual(
        scenario.storedMetadata,
        scenario.alteredMetadata
      );

      assert.deepStrictEqual(
        scenario.conversations,
        [
          {
            id: 'provenance_conversation_a',
            title: 'Second source conversation'
          },
          {
            id: 'provenance_conversation_z',
            title: 'First source conversation'
          }
        ]
      );

      assert.deepStrictEqual(
        scenario.messages,
        [
          {
            id: 'provenance_message_a',
            conversationId: 'provenance_conversation_z',
            sequence: 2,
            text: 'Second source message'
          },
          {
            id: 'provenance_message_z',
            conversationId: 'provenance_conversation_z',
            sequence: 1,
            text: 'First source message'
          }
        ]
      );
    });

    assert.notStrictEqual(
      result.datasetId.storedMetadata.datasetId,
      result.datasetId.originalMetadata.datasetId
    );

    assert.deepStrictEqual(
      result.sourceOrder.storedMetadata.conversationOrder,
      [
        'provenance_conversation_a',
        'provenance_conversation_z'
      ]
    );

    assert.deepStrictEqual(
      result.sourceOrder.storedMetadata.messageOrder,
      [
        'provenance_message_a',
        'provenance_message_z'
      ]
    );
  });

  await check('archive migration refuses to overwrite an occupied real IndexedDB destination', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-archive-migration-occupied-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName: databaseName
          }
        );

      var existingConversations = [
        {
          id: 'existing_conversation',
          title: 'Existing archive must survive'
        }
      ];

      var existingMessages = [
        {
          id: 'existing_message',
          conversationId: 'existing_conversation',
          sequence: 1,
          text: 'Existing message must survive'
        }
      ];

      var existingMetadata = {
        version: 1,
        source: 'pre-existing-archive'
      };

      await repository.replaceAll(
        existingConversations,
        existingMessages,
        existingMetadata
      );

      var sourceConversations = [
        {
          id: 'new_conversation',
          title: 'Migration source'
        }
      ];

      var sourceMessages = [
        {
          id: 'new_message',
          conversationId: 'new_conversation',
          sequence: 1,
          text: 'New source message'
        }
      ];

      var datasetId =
        '123e4567-e89b-42d3-a456-426614174000';

      var integrity = window.Gregoir.archiveIntegrity;

      var sourcePayload = {
        datasetId: datasetId,
        conversations: sourceConversations,
        messages: sourceMessages
      };

      var snapshot = {
        ok: true,
        formatVersion: 1,
        datasetId: datasetId,
        conversationCount: sourceConversations.length,
        messageCount: sourceMessages.length,
        conversations: sourceConversations,
        messages: sourceMessages,
        sourceCanonicalJSON:
          integrity.canonicalize(sourcePayload)
      };

      var migration =
        window.Gregoir.archiveMigration.create({
          getSnapshot: function () {
            return snapshot;
          },
          repository: repository
        });

      var migrationResult = await migration.run();

      var after = await repository.loadAll();
      var afterMetadata = await repository.getMetadata();

      return {
        migrationResult: migrationResult,
        conversations: after.conversations,
        messages: after.messages,
        metadata: afterMetadata,
        sourceStillUnchanged:
          integrity.canonicalize({
            datasetId: snapshot.datasetId,
            conversations: snapshot.conversations,
            messages: snapshot.messages
          }) === snapshot.sourceCanonicalJSON
      };
    });

    assert.strictEqual(
      result.migrationResult.ok,
      false
    );

    assert.strictEqual(
      result.migrationResult.reason,
      'destination-not-empty'
    );

    assert.deepStrictEqual(
      result.conversations,
      [
        {
          id: 'existing_conversation',
          title: 'Existing archive must survive'
        }
      ]
    );

    assert.deepStrictEqual(
      result.messages,
      [
        {
          id: 'existing_message',
          conversationId: 'existing_conversation',
          sequence: 1,
          text: 'Existing message must survive'
        }
      ]
    );

    assert.deepStrictEqual(
      result.metadata,
      {
        version: 1,
        source: 'pre-existing-archive'
      }
    );

    assert.strictEqual(
      result.sourceStillUnchanged,
      true
    );
  });
  
  await check('archive migration preserves source order through the real IndexedDB repository', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-archive-migration-order-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var conversations = [
        {
          id: 'z_conversation',
          title: 'First in source'
        },
        {
          id: 'a_conversation',
          title: 'Second in source'
        }
      ];

      var messages = [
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

      var datasetId =
        '123e4567-e89b-42d3-a456-426614174000';

      var integrity = window.Gregoir.archiveIntegrity;

      var sourcePayload = {
        datasetId: datasetId,
        conversations: conversations,
        messages: messages
      };

      var snapshot = {
        ok: true,
        formatVersion: 1,
        datasetId: datasetId,
        conversationCount: conversations.length,
        messageCount: messages.length,
        conversations: conversations,
        messages: messages,
        sourceCanonicalJSON:
          integrity.canonicalize(sourcePayload)
      };

      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName: databaseName
          }
        );

      var migration =
        window.Gregoir.archiveMigration.create({
          getSnapshot: function () {
            return snapshot;
          },
          repository: repository
        });

      var firstResult = await migration.run();

      var stored = await repository.loadAll();
      var metadata = await repository.getMetadata();

      var secondResult = await migration.run();

      return {
        firstResult: firstResult,
        secondResult: secondResult,
        storedConversationIds: stored.conversations.map(
          function (record) {
            return record.id;
          }
        ),
        storedMessageIds: stored.messages.map(
          function (record) {
            return record.id;
          }
        ),
        conversationOrder: metadata.conversationOrder,
        messageOrder: metadata.messageOrder,
        metadataDigest: metadata.digest,
        sourceCanonicalJSON: snapshot.sourceCanonicalJSON,
        sourceStillUnchanged:
          integrity.canonicalize({
            datasetId: snapshot.datasetId,
            conversations: snapshot.conversations,
            messages: snapshot.messages
          }) === snapshot.sourceCanonicalJSON
      };
    });

    assert.strictEqual(
      result.firstResult.ok,
      true
    );

    assert.strictEqual(
      result.firstResult.imported,
      true
    );

    assert.deepStrictEqual(
      result.storedConversationIds,
      [
        'a_conversation',
        'z_conversation'
      ]
    );

    assert.deepStrictEqual(
      result.storedMessageIds,
      [
        'a_message',
        'z_message'
      ]
    );

    assert.deepStrictEqual(
      result.conversationOrder,
      [
        'z_conversation',
        'a_conversation'
      ]
    );

    assert.deepStrictEqual(
      result.messageOrder,
      [
        'z_message',
        'a_message'
      ]
    );

    assert.strictEqual(
      result.secondResult.ok,
      true
    );

    assert.strictEqual(
      result.secondResult.alreadyImported,
      true
    );

    assert.strictEqual(
      result.secondResult.imported,
      false
    );

    assert.strictEqual(
      result.sourceStillUnchanged,
      true
    );

    assert.match(
      result.metadataDigest,
      /^[0-9a-f]{64}$/
    );
  });
  
  await check('archive repository validates identifiers consistently and preserves records after failed individual writes', async function (page) {
    var result = await page.evaluate(async function () {
      var repository = window.Gregoir.archiveRepository.create(
        window,
        {
          databaseName:
            'gregoir-archive-write-validation-test-' +
            Date.now() +
            '-' +
            Math.floor(Math.random() * 1000000)
        }
      );

      await repository.replaceAll(
        [
          {
            id: 'validation-conversation',
            title: 'Original conversation'
          }
        ],
        [
          {
            id: 'validation-message',
            conversationId: 'validation-conversation',
            text: 'Original message'
          }
        ],
        {
          version: 1
        }
      );

      var invalidConversationWriteRejected = false;
      var invalidMessageWriteRejected = false;
      var invalidReadRejected = false;
      var invalidDeleteRejected = false;
      var invalidRecordContainerRejected = false;
      var invalidMetadataContainerRejected = false;

      var dateRecord = new Date();
      dateRecord.id = 'invalid-date-record';

      try {
        await repository.putConversation(dateRecord);
      } catch (error) {
        invalidRecordContainerRejected =
          error instanceof TypeError;
      }

      try {
        await repository.replaceAll(
          [],
          [],
          new Date()
        );
      } catch (error) {
        invalidMetadataContainerRejected =
          error instanceof TypeError;
      }
      
      try {
        await repository.putConversation({
          id: '   ',
          title: 'Invalid ID'
        });
      } catch (error) {
        invalidConversationWriteRejected =
          error instanceof TypeError;
      }

      try {
        await repository.putMessage({
          id: 'invalid-parent-message',
          conversationId: '   ',
          text: 'Invalid parent ID'
        });
      } catch (error) {
        invalidMessageWriteRejected =
          error instanceof TypeError;
      }

      try {
        await repository.loadConversation('   ');
      } catch (error) {
        invalidReadRejected =
          error instanceof TypeError;
      }

      try {
        await repository.deleteConversation('   ');
      } catch (error) {
        invalidDeleteRejected =
          error instanceof TypeError;
      }

      var finalData = await repository.loadAll();

      return {
        invalidConversationWriteRejected:
          invalidConversationWriteRejected,
        invalidRecordContainerRejected:
          invalidRecordContainerRejected,
        invalidMetadataContainerRejected:
          invalidMetadataContainerRejected,          
        invalidMessageWriteRejected:
          invalidMessageWriteRejected,
        invalidReadRejected:
          invalidReadRejected,
        invalidDeleteRejected:
          invalidDeleteRejected,
        conversationTitle:
          finalData.conversations[0].title,
        messageText:
          finalData.messages[0].text,
        conversationCount:
          finalData.conversations.length,
        messageCount:
          finalData.messages.length
      };
    });

    assert.strictEqual(
      result.invalidRecordContainerRejected,
      true
    );

    assert.strictEqual(
      result.invalidMetadataContainerRejected,
      true
    );
    
    assert.strictEqual(
      result.invalidConversationWriteRejected,
      true
    );

    assert.strictEqual(
      result.invalidMessageWriteRejected,
      true
    );

    assert.strictEqual(
      result.invalidReadRejected,
      true
    );

    assert.strictEqual(
      result.invalidDeleteRejected,
      true
    );

    assert.strictEqual(
      result.conversationTitle,
      'Original conversation'
    );

    assert.strictEqual(
      result.messageText,
      'Original message'
    );

    assert.strictEqual(
      result.conversationCount,
      1
    );

    assert.strictEqual(
      result.messageCount,
      1
    );
  });
  
  await check('archive repository loads one conversation with correctly ordered messages', async function (page) {
    var result = await page.evaluate(async function () {
      var repository = window.Gregoir.archiveRepository.create(
        window,
        {
          databaseName:
            'gregoir-archive-conversation-read-test-' +
            Date.now() +
            '-' +
            Math.floor(Math.random() * 1000000)
        }
      );

      await repository.replaceAll(
        [
          {
            id: 'read-conversation-one',
            title: 'First conversation'
          },
          {
            id: 'read-conversation-two',
            title: 'Second conversation'
          }
        ],
        [
          {
            id: 'read-message-three',
            conversationId: 'read-conversation-one',
            sequence: 3,
            text: 'Third message'
          },
          {
            id: 'read-message-one',
            conversationId: 'read-conversation-one',
            sequence: 1,
            text: 'First message'
          },
          {
            id: 'read-message-two',
            conversationId: 'read-conversation-one',
            sequence: 2,
            text: 'Second message'
          },
          {
            id: 'read-other-message',
            conversationId: 'read-conversation-two',
            sequence: 1,
            text: 'Other conversation message'
          }
        ]
      );

      var loaded = await repository.loadConversation(
        'read-conversation-one'
      );

      var missing = await repository.loadConversation(
        'missing-conversation'
      );

      return {
        conversation: loaded.conversation,
        messageIds: loaded.messages.map(function (message) {
          return message.id;
        }),
        messageTexts: loaded.messages.map(function (message) {
          return message.text;
        }),
        missingConversation: missing.conversation,
        missingMessageCount: missing.messages.length
      };
    });

    assert.strictEqual(
      result.conversation.id,
      'read-conversation-one'
    );

    assert.deepStrictEqual(
      result.messageIds,
      [
        'read-message-one',
        'read-message-two',
        'read-message-three'
      ]
    );

    assert.deepStrictEqual(
      result.messageTexts,
      [
        'First message',
        'Second message',
        'Third message'
      ]
    );

    assert.strictEqual(
      result.messageIds.indexOf('read-other-message'),
      -1
    );

    assert.strictEqual(
      result.missingConversation,
      null
    );

    assert.strictEqual(
      result.missingMessageCount,
      0
    );
  });

  await check('archive repository reports transactional conversation deletion and supports safe repetition', async function (page) {
    var result = await page.evaluate(async function () {
      var repository = window.Gregoir.archiveRepository.create(
        window,
        {
          databaseName:
            'gregoir-archive-delete-contract-test-' +
            Date.now() +
            '-' +
            Math.floor(Math.random() * 1000000)
        }
      );

      await repository.replaceAll(
        [
          {
            id: 'delete-conversation-one',
            title: 'Conversation to delete'
          },
          {
            id: 'delete-conversation-two',
            title: 'Conversation to preserve'
          }
        ],
        [
          {
            id: 'delete-message-one',
            conversationId: 'delete-conversation-one',
            text: 'First message to delete'
          },
          {
            id: 'delete-message-two',
            conversationId: 'delete-conversation-one',
            text: 'Second message to delete'
          },
          {
            id: 'delete-message-three',
            conversationId: 'delete-conversation-one',
            text: 'Third message to delete'
          },
          {
            id: 'preserved-message',
            conversationId: 'delete-conversation-two',
            text: 'This message must remain'
          }
        ]
      );

      var firstDeletion =
        await repository.deleteConversation(
          'delete-conversation-one'
        );

      var afterFirstDeletion =
        await repository.loadAll();

      var secondDeletion =
        await repository.deleteConversation(
          'delete-conversation-one'
        );

      var afterSecondDeletion =
        await repository.loadAll();

      return {
        firstDeletion: firstDeletion,
        firstConversationIds:
          afterFirstDeletion.conversations.map(function (item) {
            return item.id;
          }),
        firstMessageIds:
          afterFirstDeletion.messages.map(function (item) {
            return item.id;
          }),
        secondDeletion: secondDeletion,
        finalConversationIds:
          afterSecondDeletion.conversations.map(function (item) {
            return item.id;
          }),
        finalMessageIds:
          afterSecondDeletion.messages.map(function (item) {
            return item.id;
          })
      };
    });

    assert.deepStrictEqual(
      result.firstDeletion,
      {
        ok: true,
        id: 'delete-conversation-one',
        conversationDeleted: true,
        messagesDeleted: 3
      }
    );

    assert.deepStrictEqual(
      result.firstConversationIds,
      ['delete-conversation-two']
    );

    assert.deepStrictEqual(
      result.firstMessageIds,
      ['preserved-message']
    );

    assert.deepStrictEqual(
      result.secondDeletion,
      {
        ok: true,
        id: 'delete-conversation-one',
        conversationDeleted: false,
        messagesDeleted: 0
      }
    );

    assert.deepStrictEqual(
      result.finalConversationIds,
      ['delete-conversation-two']
    );

    assert.deepStrictEqual(
      result.finalMessageIds,
      ['preserved-message']
    );
  });
  
  await check('archive repository atomically replaces, reloads and deletes archive records', async function (page) {
    var result = await page.evaluate(async function () {
      var repository = window.Gregoir.archiveRepository.create(
        window,
        {
          databaseName:
            'gregoir-archive-repository-test-' +
            Date.now() +
            '-' +
            Math.floor(Math.random() * 1000000)
        }
      );

      var conversations = [
        {
          id: 'conversation-one',
          title: 'First conversation'
        },
        {
          id: 'conversation-two',
          title: 'Second conversation'
        }
      ];

      var messages = [
        {
          id: 'message-one',
          conversationId: 'conversation-one',
          text: 'Exact original message text'
        },
        {
          id: 'message-two',
          conversationId: 'conversation-two',
          text: 'Second exact message'
        }
      ];

      var replaced = await repository.replaceAll(
        conversations,
        messages,
        {
          migrationVersion: 1,
          source: 'repository-test'
        }
      );

      var loaded = await repository.loadAll();
      var metadata = await repository.getMetadata();

      await repository.putMessage({
        id: 'message-three',
        conversationId: 'conversation-one',
        text: 'Additional message'
      });

      var afterAdd = await repository.loadAll();

      await repository.deleteConversation('conversation-one');

      var afterDelete = await repository.loadAll();

      var invalidRejected = false;

      try {
        await repository.replaceAll(
          [{ id: 'duplicate' }, { id: 'duplicate' }],
          [],
          null
        );
      } catch (error) {
        invalidRejected =
          error instanceof TypeError;
      }

      var afterInvalid = await repository.loadAll();

      return {
        replaced: replaced,
        loadedConversationIds: loaded.conversations.map(function (item) {
          return item.id;
        }),
        loadedMessageText: loaded.messages[0].text,
        metadata: metadata,
        addedMessageCount: afterAdd.messages.length,
        remainingConversationIds: afterDelete.conversations.map(function (item) {
          return item.id;
        }),
        remainingMessageIds: afterDelete.messages.map(function (item) {
          return item.id;
        }),
        invalidRejected: invalidRejected,
        retainedConversationCount: afterInvalid.conversations.length,
        retainedMessageCount: afterInvalid.messages.length
      };
    });

    assert.deepStrictEqual(
      result.replaced,
      {
        conversations: 2,
        messages: 2
      }
    );

    assert.deepStrictEqual(
      result.loadedConversationIds,
      ['conversation-one', 'conversation-two']
    );

    assert.strictEqual(
      result.loadedMessageText,
      'Exact original message text'
    );

    assert.deepStrictEqual(
      result.metadata,
      {
        migrationVersion: 1,
        source: 'repository-test'
      }
    );

    assert.strictEqual(result.addedMessageCount, 3);

    assert.deepStrictEqual(
      result.remainingConversationIds,
      ['conversation-two']
    );

    assert.deepStrictEqual(
      result.remainingMessageIds,
      ['message-two']
    );

    assert.strictEqual(result.invalidRejected, true);

    assert.strictEqual(
      result.retainedConversationCount,
      1
    );

    assert.strictEqual(
      result.retainedMessageCount,
      1
    );
  });

  await check('schema-v3 archive repository validates every complete candidate state transactionally', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-schema-v3-repository-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName: databaseName,
            validationMode: 'schema-v3'
          }
        );

      function makeConversation(id, title) {
        return {
          id: id,
          title: title,
          status: 'active',
          participants: [
            {
              id: 'strict-participant-user',
              sourceParticipantId: null,
              kind: 'user',
              displayName: 'User',
              identityStatus: 'unresolved',
              identityKey: null,
              identityHistory: []
            }
          ],
          origin: {
            type: 'gregoir_native',
            sourceId: 'source-conversation-one',
            label: 'Imported conversation'
          },
          createdAt: null,
          updatedAt: null,
          receivedAt: '2026-12-07T00:00:00.000Z',
          governance: {}
        };
      }

      function makeMessage(id, conversationId, sequence, text) {
        return {
          id: id,
          conversationId: conversationId,
          sequence: sequence,
          role: null,
          text: text,
          originalTimestamp: null,
          timestamp: null,
          timestampPrecision: 'unknown',
          sourceTimezone: null,
          timestampStatus: 'unknown',
          receivedAt: '2026-12-07T00:00:00.000Z',
          origin: {
            type: 'gregoir_native',
            sourceConversationId: 'source-conversation-one',
            sourceMessageId: null
          },
          author: {
            kind: 'participant',
            participantId: 'strict-participant-user',
            attribution: 'user'
          },
          quotedSpeakers: [],
          governance: {}
        };
      }

      var originalConversation =
        makeConversation('strict-conversation', 'Original');

      var originalMessage =
        makeMessage(
          'strict-message',
          'strict-conversation',
          0,
          'Original message'
        );

      await repository.replaceAll(
        [originalConversation],
        [originalMessage]
      );

      var invalidReplaceAllRejected = false;

      try {
        await repository.replaceAll(
          [{
            id: 'bad-replacement',
            title: 'Missing required schema-v3 fields'
          }],
          []
        );
      } catch (error) {
        invalidReplaceAllRejected = error instanceof TypeError;
      }

      var invalidConversationUpdateRejected = false;

      try {
        var invalidConversation =
          makeConversation('strict-conversation', 'Invalid');

        invalidConversation.status = 'unknown';

        await repository.putConversation(invalidConversation);
      } catch (error) {
        invalidConversationUpdateRejected =
          error instanceof TypeError;
      }

      var invalidMessageWriteRejected = false;

      try {
        var invalidMessage =
          makeMessage(
            'invalid-strict-message',
            'strict-conversation',
            1,
            'Invalid timestamp'
          );

        invalidMessage.timestampStatus = 'normalised';
        invalidMessage.timestamp = null;

        await repository.putMessage(invalidMessage);
      } catch (error) {
        invalidMessageWriteRejected =
          error instanceof TypeError;
      }

      var invalidReplacementRejected = false;

      try {
        var invalidReplacement =
          makeMessage(
            'replacement-strict-message',
            'strict-conversation',
            0,
            'Replacement'
          );

        invalidReplacement.author = {
          kind: 'participant',
          participantId: 'missing-participant',
          attribution: 'user'
        };

        await repository.replaceConversation(
          makeConversation('strict-conversation', 'Replacement'),
          [invalidReplacement]
        );
      } catch (error) {
        invalidReplacementRejected =
          error instanceof TypeError;
      }

      var invalidSourceIdentityUpdateRejected = false;

      try {
        var invalidSourceIdentity =
          makeConversation('strict-conversation', 'Wrong source');

        invalidSourceIdentity.origin.sourceId =
          'different-source-conversation';

        await repository.putConversation(invalidSourceIdentity);
      } catch (error) {
        invalidSourceIdentityUpdateRejected =
          error instanceof TypeError;
      }

      var duplicateSequenceWriteRejected = false;

      try {
        await repository.putMessage(
          makeMessage(
            'duplicate-sequence-message',
            'strict-conversation',
            0,
            'Duplicate sequence'
          )
        );
      } catch (error) {
        duplicateSequenceWriteRejected =
          error instanceof TypeError;
      }

      var duplicateReplacementSequenceRejected = false;

      try {
        await repository.replaceConversation(
          makeConversation('strict-conversation', 'Duplicate sequences'),
          [
            makeMessage(
              'duplicate-replacement-one',
              'strict-conversation',
              0,
              'First message'
            ),
            makeMessage(
              'duplicate-replacement-two',
              'strict-conversation',
              0,
              'Second message'
            )
          ]
        );
      } catch (error) {
        duplicateReplacementSequenceRejected =
          error instanceof TypeError;
      }

      var referencedParticipantRemovalRejected = false;

      try {
        var conversationWithoutParticipant =
          makeConversation(
            'strict-conversation',
            'Remove referenced participant'
          );

        conversationWithoutParticipant.participants = [];

        await repository.putConversation(
          conversationWithoutParticipant
        );
      } catch (error) {
        referencedParticipantRemovalRejected =
          error instanceof TypeError;
      }

      var missingAuthorParticipantRejected = false;

      try {
        var messageWithMissingParticipant =
          makeMessage(
            'missing-author-participant',
            'strict-conversation',
            1,
            'Missing author participant'
          );

        messageWithMissingParticipant.author = {
          kind: 'participant',
          participantId: 'participant-that-does-not-exist',
          attribution: 'user'
        };

        await repository.putMessage(
          messageWithMissingParticipant
        );
      } catch (error) {
        missingAuthorParticipantRejected =
          error instanceof TypeError;
      }

      var replacementReferencedParticipantRemovalRejected = false;

      try {
        var replacementWithoutParticipant =
          makeConversation(
            'strict-conversation',
            'Replace without referenced participant'
          );

        replacementWithoutParticipant.participants = [];

        await repository.replaceConversation(
          replacementWithoutParticipant,
          [
            makeMessage(
              'replacement-missing-participant',
              'strict-conversation',
              0,
              'Replacement with missing participant'
            )
          ]
        );
      } catch (error) {
        replacementReferencedParticipantRemovalRejected =
          error instanceof TypeError;
      }
      
      var afterFailures = await repository.loadAll();

      await repository.putConversation(
        makeConversation('strict-conversation', 'Updated')
      );

      await repository.putMessage(
        makeMessage(
          'strict-message-two',
          'strict-conversation',
          1,
          'Second valid message'
        )
      );

      var afterValidWrites = await repository.loadAll();

      await repository.replaceConversation(
        makeConversation('strict-conversation', 'Final'),
        [
          makeMessage(
            'strict-message-three',
            'strict-conversation',
            0,
            'Final replacement message'
          )
        ]
      );

      var afterValidReplacement = await repository.loadAll();

      return {
        invalidReplaceAllRejected: invalidReplaceAllRejected,
        invalidConversationUpdateRejected:
          invalidConversationUpdateRejected,
        invalidMessageWriteRejected:
          invalidMessageWriteRejected,
        invalidReplacementRejected:
          invalidReplacementRejected,
        invalidSourceIdentityUpdateRejected:
          invalidSourceIdentityUpdateRejected,
        duplicateSequenceWriteRejected:
          duplicateSequenceWriteRejected,
        duplicateReplacementSequenceRejected:
          duplicateReplacementSequenceRejected, 
        referencedParticipantRemovalRejected:
          referencedParticipantRemovalRejected,
        missingAuthorParticipantRejected:
          missingAuthorParticipantRejected,
        replacementReferencedParticipantRemovalRejected:
          replacementReferencedParticipantRemovalRejected,          
        preservedTitle: afterFailures.conversations[0].title,
        preservedMessageIds: afterFailures.messages.map(function (item) {
          return item.id;
        }),
        updatedTitle: afterValidWrites.conversations[0].title,
        validWriteMessageCount: afterValidWrites.messages.length,
        finalTitle: afterValidReplacement.conversations[0].title,
        finalMessageIds: afterValidReplacement.messages.map(function (item) {
          return item.id;
        })
      };
    });

    assert.strictEqual(result.invalidReplaceAllRejected, true);
    assert.strictEqual(result.invalidConversationUpdateRejected, true);
    assert.strictEqual(result.invalidMessageWriteRejected, true);
    assert.strictEqual(result.invalidReplacementRejected, true);
    assert.strictEqual(
      result.invalidSourceIdentityUpdateRejected,
      true
    );

    assert.strictEqual(
      result.duplicateSequenceWriteRejected,
      true
    );

    assert.strictEqual(
      result.duplicateReplacementSequenceRejected,
      true
    );

    assert.strictEqual(
      result.referencedParticipantRemovalRejected,
      true
    );

    assert.strictEqual(
      result.missingAuthorParticipantRejected,
      true
    );

    assert.strictEqual(
      result.replacementReferencedParticipantRemovalRejected,
      true
    );
    
    assert.strictEqual(result.preservedTitle, 'Original');

    assert.deepStrictEqual(
      result.preservedMessageIds,
      ['strict-message']
    );

    assert.strictEqual(result.updatedTitle, 'Updated');
    assert.strictEqual(result.validWriteMessageCount, 2);

    assert.strictEqual(result.finalTitle, 'Final');

    assert.deepStrictEqual(
      result.finalMessageIds,
      ['strict-message-three']
    );
  });


  await check('schema-v3 archive record writes snapshot caller data before asynchronous storage', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-record-write-snapshot-boundary-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName: databaseName,
            validationMode: 'schema-v3'
          }
        );

      function makeConversation(title) {
        return {
          id: 'record-snapshot-conversation',
          title: title,
          status: 'active',
          participants: [{
            id: 'record-snapshot-user',
            sourceParticipantId: null,
            kind: 'user',
            displayName: 'User',
            identityStatus: 'unresolved',
            identityKey: null,
            identityHistory: []
          }],
          origin: {
            type: 'gregoir_native',
            sourceId: 'record-snapshot-source',
            label: 'Imported conversation'
          },
          createdAt: null,
          updatedAt: null,
          receivedAt: '2026-12-09T12:00:00.000Z',
          governance: {}
        };
      }

      function makeMessage(id, sequence, text) {
        return {
          id: id,
          conversationId: 'record-snapshot-conversation',
          sequence: sequence,
          role: null,
          text: text,
          originalTimestamp: null,
          timestamp: null,
          timestampPrecision: 'unknown',
          sourceTimezone: null,
          timestampStatus: 'unknown',
          receivedAt: '2026-12-09T12:00:00.000Z',
          origin: {
            type: 'gregoir_native',
            sourceConversationId: 'record-snapshot-source',
            sourceMessageId: null
          },
          author: {
            kind: 'participant',
            participantId: 'record-snapshot-user',
            attribution: 'user'
          },
          quotedSpeakers: [],
          governance: {}
        };
      }

      await repository.replaceAll(
        [makeConversation('Initial title')],
        [makeMessage(
          'record-snapshot-initial-message',
          0,
          'Initial message'
        )]
      );

      var conversationUpdate = makeConversation('Original put title');
      var putConversationPromise =
        repository.putConversation(conversationUpdate);

      conversationUpdate.title = 'Mutated put title';
      conversationUpdate.status = 'invalid';

      var putConversationResult = await putConversationPromise;

      var messageUpdate = makeMessage(
        'record-snapshot-put-message',
        1,
        'Original put message'
      );

      var putMessagePromise =
        repository.putMessage(messageUpdate);

      messageUpdate.text = 'Mutated put message';
      messageUpdate.sequence = 0;

      var putMessageResult = await putMessagePromise;

      var replacementConversation =
        makeConversation('Original replacement title');

      var replacementMessages = [
        makeMessage(
          'record-snapshot-replacement-message',
          0,
          'Original replacement message'
        )
      ];

      var replaceConversationPromise =
        repository.replaceConversation(
          replacementConversation,
          replacementMessages
        );

      replacementConversation.title =
        'Mutated replacement title';
      replacementConversation.status = 'invalid';
      replacementMessages[0].text =
        'Mutated replacement message';
      replacementMessages.push({
        id: 'invalid-appended-replacement',
        conversationId: 'missing-conversation',
        sequence: 1,
        text: 'Must not be stored'
      });

      var replaceConversationResult =
        await replaceConversationPromise;

      var state = await repository.loadAll();

      return {
        putConversationResult: putConversationResult,
        putMessageResult: putMessageResult,
        replaceConversationResult: replaceConversationResult,
        conversationCount: state.conversations.length,
        conversationTitle: state.conversations[0].title,
        conversationStatus: state.conversations[0].status,
        messageCount: state.messages.length,
        messageIds: state.messages.map(function (message) {
          return message.id;
        }),
        messageTexts: state.messages.map(function (message) {
          return message.text;
        })
      };
    });

    assert.deepStrictEqual(
      result.putConversationResult,
      {
        ok: true,
        id: 'record-snapshot-conversation'
      }
    );
    assert.deepStrictEqual(
      result.putMessageResult,
      {
        ok: true,
        id: 'record-snapshot-put-message'
      }
    );
    assert.strictEqual(
      result.replaceConversationResult.messagesSaved,
      1
    );
    assert.strictEqual(result.conversationCount, 1);
    assert.strictEqual(
      result.conversationTitle,
      'Original replacement title'
    );
    assert.strictEqual(result.conversationStatus, 'active');
    assert.strictEqual(result.messageCount, 1);
    assert.deepStrictEqual(
      result.messageIds,
      ['record-snapshot-replacement-message']
    );
    assert.deepStrictEqual(
      result.messageTexts,
      ['Original replacement message']
    );
  });

  await check('schema-v3 metadata writes snapshot nested caller data before asynchronous storage', async function (page) {
    var result = await page.evaluate(async function () {
      var repository =
        window.Gregoir.archiveRepository.create(
          window,
          {
            databaseName:
              'gregoir-metadata-snapshot-' +
              Date.now() +
              '-' +
              Math.floor(Math.random() * 1000000),
            validationMode: 'schema-v3'
          }
        );

      var metadata = {
        source: 'original source',
        settings: {
          enabled: true,
          labels: ['original label']
        }
      };

      var writePromise = repository.putMetadataRecord(
        'snapshot-test',
        metadata
      );

      metadata.source = 'mutated source';
      metadata.settings.enabled = false;
      metadata.settings.labels[0] = 'mutated label';
      metadata.settings.labels.push('unexpected label');

      var writeResult = await writePromise;
      var stored = await repository.getMetadataRecord(
        'snapshot-test'
      );

      return {
        writeResult: writeResult,
        stored: stored
      };
    });

    assert.deepStrictEqual(
      result.writeResult,
      {
        ok: true,
        key: 'snapshot-test'
      }
    );

    assert.deepStrictEqual(
      result.stored,
      {
        source: 'original source',
        settings: {
          enabled: true,
          labels: ['original label']
        }
      }
    );
  });

  await check('live application startup initialises the separate GREGOIR domain runtime', async function (page) {
    await page.waitForFunction(function () {
      return (
        window.Gregoir &&
        window.Gregoir.vaultRuntimeStatus &&
        window.Gregoir.vaultRuntimeStatus.ok === true
      );
    }, null, {
      timeout: 15000
    });

    var result = await page.evaluate(async function () {
      var M = window.Gregoir;

      if (!M.vaultRuntimeInstance) {
        throw new Error(
          'The live application did not retain its domain runtime'
        );
      }

      var manifest = await M.vaultRuntimeInstance.service.get(
        'system',
        'dataset-manifest'
      );

      if (
        !manifest.record ||
        manifest.record.kind !== 'dataset-manifest' ||
        manifest.record.format !== 'gregoir-domain-vault'
      ) {
        throw new Error(
          'The live domain runtime did not expose its persisted dataset manifest'
        );
      }

      return {
        runtimeReady: M.vaultRuntimeStatus.ok,
        providerId: M.vaultRuntimeStatus.providerId,
        datasetId: manifest.record.datasetId,
        domainDatabase: manifest.record.format,
        existingStoreStillAvailable:
          !!M.store &&
          typeof M.store.data === 'function',
        existingStoreSchemaVersion:
          M.store.data().schemaVersion
      };
    });

    assert.strictEqual(result.runtimeReady, true);

    assert.strictEqual(
      result.providerId,
      'indexeddb-domain-provider'
    );

    assert.strictEqual(
      typeof result.datasetId,
      'string'
    );

    assert.strictEqual(
      result.datasetId.length,
      36
    );

    assert.strictEqual(
      result.domainDatabase,
      'gregoir-domain-vault'
    );

    assert.strictEqual(
      result.existingStoreStillAvailable,
      true
    );

    assert.strictEqual(
      result.existingStoreSchemaVersion,
      3
    );
  });

  await check('conversation import commits atomically, survives reopen and rejects duplicate, invalid, stale and failed batches', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-conversation-atomic-import-' +
        Date.now() + '-' + Math.floor(Math.random() * 1000000);

      var runtime = window.Gregoir.vaultRuntime.create(
        window,
        { databaseName: databaseName }
      );

      await runtime.initialise();

      var service = runtime.service;
      var model = window.Gregoir.vaultRecordModel;
      var preparation = window.Gregoir.vaultConversationRecords;

      function makePrepared(id, messageCount) {
        var receivedAt = new Date().toISOString();
        var messages = [];

        for (var i = 0; i < messageCount; i++) {
          messages.push({
            id: id + '-message-' + i,
            conversationId: id,
            sequence: i,
            receivedAt: receivedAt,
            text: 'Imported message ' + i
          });
        }

        return preparation.create({
          conversation: {
            id: id,
            status: 'active',
            createdAt: receivedAt,
            updatedAt: receivedAt,
            receivedAt: receivedAt,
            title: 'Imported conversation ' + id,
            origin: {
              sourceId: 'chatgpt-export-' + id
            }
          },
          messages: messages
        }, model);
      }

      var prepared = makePrepared('atomic-import-success', 3);

      if (!prepared.ok) {
        throw new Error(
          'Valid conversation preparation failed: ' +
          prepared.reason
        );
      }

      var committed = await service.commitBatch({
        operations: prepared.operations
      });

      var storedConversation = await service.get(
        'conversations',
        'atomic-import-success'
      );

      var storedMessages = [];

      for (var i = 0; i < 3; i++) {
        storedMessages.push(
          await service.get(
            'messages',
            'atomic-import-success-message-' + i
          )
        );
      }

      var duplicate = await service.commitBatch({
        operations: prepared.operations
      });

      var duplicateAfter = await service.get(
        'conversations',
        'atomic-import-success'
      );

      var invalidPrepared = makePrepared(
        'atomic-import-invalid',
        1
      );

      invalidPrepared.operations[1].record.conversationId =
        'missing-import-parent';

      invalidPrepared.operations[1].record.payload.conversationId =
        'missing-import-parent';

      var invalidResult = await service.commitBatch({
        operations: invalidPrepared.operations
      });

      var invalidConversationAfter = await service.get(
        'conversations',
        'atomic-import-invalid'
      );

      var invalidMessageAfter = await service.get(
        'messages',
        'atomic-import-invalid-message-0'
      );

      var current = await service.get(
        'conversations',
        'atomic-import-success'
      );

      var competingRecord = JSON.parse(
        JSON.stringify(current.record)
      );

      competingRecord.updatedAt = new Date(
        Date.now() + 2000
      ).toISOString();

      competingRecord.payload.title =
        'Updated by competing writer';

      var competingUpdate = await service.commitBatch({
        operations: [{
          type: 'update',
          collection: 'conversations',
          id: 'atomic-import-success',
          expectedRevision: current.revision,
          record: competingRecord
        }]
      });

      var stalePrepared = makePrepared(
        'atomic-import-stale-source',
        1
      );

      var staleMessage = JSON.parse(
        JSON.stringify(stalePrepared.operations[1].record)
      );

      staleMessage.id = 'atomic-import-stale-message';
      staleMessage.payload.id = staleMessage.id;
      staleMessage.conversationId = 'atomic-import-success';
      staleMessage.payload.conversationId = 'atomic-import-success';
      staleMessage.sequence = 3;
      staleMessage.payload.sequence = 3;

      var staleRecord = JSON.parse(
        JSON.stringify(current.record)
      );

      staleRecord.updatedAt = new Date(
        Date.now() + 3000
      ).toISOString();

      staleRecord.payload.title = 'Stale competing update';

      var staleResult = await service.commitBatch({
        operations: [
          {
            type: 'update',
            collection: 'conversations',
            id: 'atomic-import-success',
            expectedRevision: current.revision,
            record: staleRecord
          },
          {
            type: 'create',
            collection: 'messages',
            id: staleMessage.id,
            expectedRevision: null,
            record: staleMessage
          }
        ]
      });

      var staleMessageAfter = await service.get(
        'messages',
        'atomic-import-stale-message'
      );

      var rollbackPrepared = makePrepared(
        'atomic-import-rollback',
        2
      );

      rollbackPrepared.operations[2].record.payload.forcedFailure =
        BigInt(1);

      var rollbackRejected = false;

      try {
        await service.commitBatch({
          operations: rollbackPrepared.operations
        });
      } catch (error) {
        rollbackRejected = true;
      }

      var rollbackConversationAfter = await service.get(
        'conversations',
        'atomic-import-rollback'
      );

      var rollbackMessageOneAfter = await service.get(
        'messages',
        'atomic-import-rollback-message-0'
      );

      var rollbackMessageTwoAfter = await service.get(
        'messages',
        'atomic-import-rollback-message-1'
      );

      await runtime.close();

      var reopenedRuntime = window.Gregoir.vaultRuntime.create(
        window,
        { databaseName: databaseName }
      );

      await reopenedRuntime.initialise();

      var reopenedConversation = await reopenedRuntime.service.get(
        'conversations',
        'atomic-import-success'
      );

      var reopenedMessages = [];

      for (var j = 0; j < 3; j++) {
        reopenedMessages.push(
          await reopenedRuntime.service.get(
            'messages',
            'atomic-import-success-message-' + j
          )
        );
      }

      await reopenedRuntime.close();

      return {
        committed: committed,
        storedConversation: storedConversation,
        storedMessages: storedMessages,
        duplicate: duplicate,
        duplicateTitle: duplicateAfter.record.payload.title,
        invalidResult: invalidResult,
        invalidConversation: invalidConversationAfter,
        invalidMessage: invalidMessageAfter,
        competingUpdate: competingUpdate,
        staleResult: staleResult,
        staleMessage: staleMessageAfter,
        rollbackRejected: rollbackRejected,
        rollbackConversation: rollbackConversationAfter,
        rollbackMessageOne: rollbackMessageOneAfter,
        rollbackMessageTwo: rollbackMessageTwoAfter,
        reopenedConversation: reopenedConversation,
        reopenedMessages: reopenedMessages
      };
    });

    assert.strictEqual(result.committed.ok, true);
    assert.strictEqual(result.committed.results.length, 4);
    assert.ok(result.storedConversation.record);
    assert.ok(result.storedConversation.revision);

    assert.strictEqual(result.storedMessages.length, 3);

    result.storedMessages.forEach(function (item) {
      assert.ok(item.record);
      assert.ok(item.revision);
    });

    assert.strictEqual(result.duplicate.ok, false);

    assert.strictEqual(
      result.duplicateTitle,
      'Imported conversation atomic-import-success'
    );

    assert.strictEqual(result.invalidResult.ok, false);
    assert.strictEqual(result.invalidConversation.record, null);
    assert.strictEqual(result.invalidMessage.record, null);

    assert.strictEqual(result.competingUpdate.ok, true);
    assert.strictEqual(result.staleResult.ok, false);
    assert.strictEqual(result.staleMessage.record, null);

    assert.strictEqual(result.rollbackRejected, true);
    assert.strictEqual(result.rollbackConversation.record, null);
    assert.strictEqual(result.rollbackMessageOne.record, null);
    assert.strictEqual(result.rollbackMessageTwo.record, null);

    assert.ok(result.reopenedConversation.record);
    assert.strictEqual(
      result.reopenedConversation.record.payload.title,
      'Updated by competing writer'
    );

    assert.strictEqual(result.reopenedMessages.length, 3);

    result.reopenedMessages.forEach(function (item) {
      assert.ok(item.record);
      assert.ok(item.revision);
    });
  });

  await check('conversation import verifies complete message integrity before recognising repeats', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-conversation-import-integrity-' +
        Date.now() + '-' + Math.floor(Math.random() * 1000000);
  
      var runtime = window.Gregoir.vaultRuntime.create(
        window,
        { databaseName: databaseName }
      );
  
      await runtime.initialise();
  
      var service = runtime.service;
      var importer = window.Gregoir.vaultConversationImport.create(
        service,
        window.Gregoir.vaultRecordModel
      );
  
      var timestamp = new Date().toISOString();
  
      function makeConversation(id) {
        return {
          conversation: {
            id: id,
            title: 'Integrity test ' + id,
            status: 'active',
            createdAt: timestamp,
            updatedAt: timestamp,
            receivedAt: timestamp,
            origin: {
              sourceId: 'integrity-source-' + id
            }
          },
          messages: [
            {
              id: id + '-message-0',
              conversationId: id,
              sequence: 0,
              receivedAt: timestamp,
              text: 'Original message zero'
            },
            {
              id: id + '-message-1',
              conversationId: id,
              sequence: 1,
              receivedAt: timestamp,
              text: 'Original message one'
            }
          ]
        };
      }
  
      var alteredInput = {
        ok: true,
        conversations: [
          makeConversation('integrity-altered')
        ]
      };
  
      var missingInput = {
        ok: true,
        conversations: [
          makeConversation('integrity-missing')
        ]
      };
  
      var first = await importer.import(alteredInput);
      var second = await importer.import(missingInput);
  
      var alteredMessage = await service.get(
        'messages',
        'integrity-altered-message-0'
      );
  
      var changedRecord = JSON.parse(
        JSON.stringify(alteredMessage.record)
      );
  
      changedRecord.payload.text = 'Modified stored message';
  
      var changed = await service.commitBatch({
        operations: [{
          type: 'update',
          collection: 'messages',
          id: changedRecord.id,
          expectedRevision: alteredMessage.revision,
          record: changedRecord
        }]
      });
  
      var missingMessage = await service.get(
        'messages',
        'integrity-missing-message-1'
      );
  
      var deleted = await service.commitBatch({
        operations: [{
          type: 'delete',
          collection: 'messages',
          id: 'integrity-missing-message-1',
          expectedRevision: missingMessage.revision
        }]
      });
  
      var alteredCheck = await importer.inspect(alteredInput);
      var missingCheck = await importer.inspect(missingInput);
  
      await runtime.close();
  
      return {
        first: first,
        second: second,
        changed: changed,
        deleted: deleted,
        alteredCheck: alteredCheck,
        missingCheck: missingCheck
      };
    });
  
    assert.strictEqual(result.first.ok, true);
    assert.strictEqual(result.second.ok, true);
    assert.strictEqual(result.changed.ok, true);
    assert.strictEqual(result.deleted.ok, true);
  
    assert.strictEqual(result.alteredCheck.ok, true);
    assert.strictEqual(result.alteredCheck.stats.conflicts, 1);
    assert.strictEqual(
      result.alteredCheck.items[0].reason,
      'message-records-mismatch'
    );
  
    assert.strictEqual(result.missingCheck.ok, true);
    assert.strictEqual(result.missingCheck.stats.conflicts, 1);
    assert.strictEqual(
      result.missingCheck.items[0].reason,
      'message-records-mismatch'
    );
  });
  await check('Vault Sources creates, lists, edits, detects conflicts, deletes and persists user notes', async function (page) {
    await page.waitForFunction(function () {
      var status = document.getElementById(
        'vault-sources-status'
      );

      return (
        status &&
        status.textContent.indexOf('Vault Sources is ready') !== -1
      );
    }, null, {
      timeout: 15000
    });

    await page.locator('#vault-source-title').fill(
      'Batch 28 test note'
    );

    await page.locator('#vault-source-content').fill(
      'Original note content'
    );

    await page.locator('#vault-source-save').click();

    await page.waitForFunction(function () {
      var list = document.getElementById('vault-source-list');

      return (
        list &&
        list.textContent.indexOf('Batch 28 test note') !== -1 &&
        list.textContent.indexOf('Original note content') !== -1
      );
    });

    var sourceId = await page.locator(
      '#vault-source-list li.vault-source-item'
    ).first().getAttribute('data-source-id');

    assert.ok(sourceId);

    await page.reload({ waitUntil: 'load' });

    await page.waitForFunction(function () {
      var status = document.getElementById(
        'vault-sources-status'
      );

      return (
        status &&
        status.textContent.indexOf('Vault Sources is ready') !== -1
      );
    }, null, {
      timeout: 15000
    });

    var persistedAfterReload = await page.locator(
      '#vault-source-list'
    ).textContent();

    assert.ok(
      persistedAfterReload.indexOf('Batch 28 test note') !== -1
    );

    assert.ok(
      persistedAfterReload.indexOf('Original note content') !== -1
    );

    await page.locator(
      '#vault-source-list li.vault-source-item'
    ).first().locator('.vault-source-edit').click();

    await page.waitForFunction(function () {
      return document.getElementById(
        'vault-source-cancel'
      ).hidden === false;
    });


    var competingUpdate = await page.evaluate(async function (id) {
      var conflictRuntime = null;

      try {
        conflictRuntime = window.Gregoir.vaultRuntime.create(
          window
        );

        var initialisation =
          await conflictRuntime.initialise();

        if (!initialisation || initialisation.ok !== true) {
          throw new Error(
            'A second domain connection could not initialise'
          );
        }

        var current = await conflictRuntime.service.get(
          'sources',
          id
        );

        if (!current.record || !current.revision) {
          throw new Error(
            'The second connection could not read the source record'
          );
        }

        var competingRecord = Object.assign(
          {},
          current.record,
          {
            content: 'Changed by a second connection',
            updatedAt: new Date(
              Math.max(
                Date.now(),
                Date.parse(current.record.updatedAt) + 1
              )
            ).toISOString()
          }
        );

        return await conflictRuntime.service.commitBatch({
          operations: [{
            type: 'update',
            collection: 'sources',
            id: id,
            expectedRevision: current.revision,
            record: competingRecord
          }]
        });
      } finally {
        if (conflictRuntime) {
          await conflictRuntime.close();
        }
      }
    }, sourceId);

    assert.strictEqual(competingUpdate.ok, true);


    await page.locator('#vault-source-content').fill(
      'Stale edit that must not overwrite the competing update'
    );

    await page.locator('#vault-source-save').click();

    await page.waitForFunction(function () {
      var status = document.getElementById(
        'vault-sources-status'
      );

      return (
        status &&
        status.textContent.indexOf('Conflict:') !== -1
      );
    });

    var afterConflict = await page.locator(
      '#vault-source-list'
    ).textContent();

    assert.ok(
      afterConflict.indexOf('Changed by a second connection') !== -1
    );

    await page.locator(
      '#vault-source-list li.vault-source-item'
    ).first().locator('.vault-source-edit').click();

    await page.waitForFunction(function () {
      return document.getElementById(
        'vault-source-cancel'
      ).hidden === false;
    });

    await page.locator('#vault-source-content').fill(
      'Final edited note content'
    );

    await page.locator('#vault-source-save').click();

    await page.waitForFunction(function () {
      var list = document.getElementById('vault-source-list');

      return (
        list &&
        list.textContent.indexOf('Final edited note content') !== -1
      );
    });

    await page.reload({ waitUntil: 'load' });

    await page.waitForFunction(function () {
      var status = document.getElementById(
        'vault-sources-status'
      );

      return (
        status &&
        status.textContent.indexOf('Vault Sources is ready') !== -1
      );
    }, null, {
      timeout: 15000
    });

    var finalPersisted = await page.locator(
      '#vault-source-list'
    ).textContent();

    assert.ok(
      finalPersisted.indexOf('Final edited note content') !== -1
    );

    await page.locator(
      '#vault-source-list li.vault-source-item'
    ).first().locator('.vault-source-delete').click();

    await page.waitForFunction(function () {
      return document.querySelectorAll(
        '#vault-source-list li.vault-source-item'
      ).length === 0;
    });

    var deletedRecord = await page.evaluate(async function (id) {
      return window.Gregoir.vaultRuntimeInstance.service.get(
        'sources',
        id
      );
    }, sourceId);

    assert.strictEqual(deletedRecord.record, null);
    assert.strictEqual(deletedRecord.revision, null);
  });

  await check('archive timestamp validation rejects impossible calendar and clock values', async function (page) {
    await page.locator('#startup-status').waitFor({
      state: 'hidden'
    });    
    var result = await page.evaluate(function () {
      var validation = window.Gregoir.archiveValidation;
      var valid = validation.validArchiveTimestamp;

      return {
        validLeapDay: valid(
          '2024-02-29T23:59:59.123Z',
          true
        ),

        validUtcTimestamp: valid(
          '2026-12-08T12:00:00Z',
          true
        ),

        validOffsetTimestamp: valid(
          '2026-12-08T12:00:00+05:30',
          false
        ),

        validNegativeOffset: valid(
          '2026-12-08T12:00:00-04:00',
          false
        ),

        invalidLeapDay: valid(
          '2025-02-29T12:00:00Z',
          false
        ),

        impossibleFebruaryDate: valid(
          '2026-02-30T12:00:00Z',
          false
        ),

        impossibleMonthDate: valid(
          '2026-13-01T12:00:00Z',
          false
        ),

        impossibleAprilDate: valid(
          '2026-04-31T12:00:00Z',
          false
        ),

        invalidHour: valid(
          '2026-12-08T24:00:00Z',
          false
        ),

        invalidMinute: valid(
          '2026-12-08T12:60:00Z',
          false
        ),

        invalidSecond: valid(
          '2026-12-08T12:00:60Z',
          false
        ),

        invalidOffsetHour: valid(
          '2026-12-08T12:00:00+24:00',
          false
        ),

        invalidOffsetMinute: valid(
          '2026-12-08T12:00:00+01:60',
          false
        ),

        nonUtcRejectedWhenRequired: valid(
          '2026-12-08T12:00:00+01:00',
          true
        ),

        missingTimezone: valid(
          '2026-12-08T12:00:00',
          false
        )
      };
    });

    assert.strictEqual(result.validLeapDay, true);
    assert.strictEqual(result.validUtcTimestamp, true);
    assert.strictEqual(result.validOffsetTimestamp, true);
    assert.strictEqual(result.validNegativeOffset, true);

    [
      'invalidLeapDay',
      'impossibleFebruaryDate',
      'impossibleMonthDate',
      'impossibleAprilDate',
      'invalidHour',
      'invalidMinute',
      'invalidSecond',
      'invalidOffsetHour',
      'invalidOffsetMinute',
      'nonUtcRejectedWhenRequired',
      'missingTimezone'
    ].forEach(function (name) {
      assert.strictEqual(
        result[name],
        false,
        name + ' must be rejected'
      );
    });
  });
  
  await check('IndexedDB backend commits, reads, enumerates and removes records safely', async function (page) {
    var result = await page.evaluate(async function () {
      var storage = window.Gregoir.indexedDBStorage.create(
        window,
        {
          databaseName: 'gregoir-indexeddb-backend-smoke-v1',
          storeName: 'records',
          version: 1
        }
      );

      await storage.setItem('roundtrip', 'original value');

      var saved = await storage.getItem('roundtrip');

      var keysAfterSave = await storage.keys();

      var invalidKeyRejected = false;

      try {
        await storage.getItem(42);
      } catch (error) {
        invalidKeyRejected =
          error instanceof TypeError &&
          /Storage keys must be strings/.test(error.message);
      }

      var abortedWriteRejected = false;

      try {
        await storage.setItem('abort-case', function () {});
      } catch (error) {
        abortedWriteRejected = true;
      }

      var abortedValue = await storage.getItem('abort-case');

      await storage.removeItem('roundtrip');

      var removedValue = await storage.getItem('roundtrip');
      var finalKeys = await storage.keys();

      return {
        saved: saved,
        keysAfterSave: keysAfterSave,
        invalidKeyRejected: invalidKeyRejected,
        abortedWriteRejected: abortedWriteRejected,
        abortedValue: abortedValue,
        removedValue: removedValue,
        finalKeys: finalKeys
      };
    });

    assert.strictEqual(result.saved, 'original value');

    assert.ok(
      result.keysAfterSave.includes('roundtrip')
    );

    assert.strictEqual(result.invalidKeyRejected, true);
    assert.strictEqual(result.abortedWriteRejected, true);
    assert.strictEqual(result.abortedValue, null);
    assert.strictEqual(result.removedValue, null);

    assert.ok(
      !result.finalKeys.includes('roundtrip')
    );

    assert.ok(
      !result.finalKeys.includes('abort-case')
    );
  });

  await check('IndexedDB domain repository passes production contract, atomicity, indexing and pagination checks', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-domain-provider-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      function testIndexFields(collection) {
        var policies = {
          legacy: ['label'],
          entries: ['id', 'category'],
          profiles: ['status'],
          ordering: ['category'],
          'long-index': ['marker']
        };

        if (collection === 'sources') {
          return window.Gregoir.vaultRecordModel.indexFields(
            collection
          );
        }

        return policies[collection] || [];
      }

      var repository = null;
      var reopenedRepository = null;

      function operation(type, collection, id, expectedRevision, record) {
        var item = {
          type: type,
          collection: collection,
          id: id,
          expectedRevision: expectedRevision
        };

        if (record !== undefined) {
          item.record = record;
        }

        return item;
      }

      async function deleteDatabase() {
        await new Promise(function (resolve, reject) {
          var request = window.indexedDB.deleteDatabase(
            databaseName
          );

          request.onsuccess = resolve;

          request.onerror = function () {
            reject(
              request.error ||
              new Error('Test database could not be deleted')
            );
          };

          request.onblocked = function () {
            reject(
              new Error('Test database deletion was blocked')
            );
          };
        });
      }

      async function seedLegacyDatabase() {
        await new Promise(function (resolve, reject) {
          var request = window.indexedDB.open(
            databaseName,
            1
          );

          request.onupgradeneeded = function () {
            var db = request.result;

            var records = db.createObjectStore('records', {
              keyPath: ['collection', 'id']
            });

            var indexes = db.createObjectStore('indexEntries', {
              keyPath: ['collection', 'index', 'valueKey', 'id']
            });

            indexes.createIndex(
              'byRecord',
              ['collection', 'id'],
              { unique: false }
            );

            db.createObjectStore('metadata', {
              keyPath: 'key'
            });

            var record = {
              id: 'legacy-a',
              label: 'Legacy record'
            };

            records.put({
              collection: 'legacy',
              id: 'legacy-a',
              record: record,
              revision: 'legacy-revision'
            });

            var sourceRecord = {
              id: 'source-a',
              kind: 'source-record',
              schemaVersion: 2,
              createdAt: '2026-12-18T10:00:00.000Z',
              updatedAt: '2026-12-18T10:00:00.000Z',
              provenance: {
                origin: 'user',
                capturedAt: '2026-12-18T10:00:00.000Z'
              },
              sourceType: 'note',
              content: 'Private legacy source content'
            };

            records.put({
              collection: 'sources',
              id: 'source-a',
              record: sourceRecord,
              revision: 'source-revision'
            });

            Object.keys(sourceRecord).forEach(function (field) {
              indexes.put({
                collection: 'sources',
                index: field,
                valueKey: JSON.stringify(sourceRecord[field]),
                id: 'source-a',
                revision: 'source-revision',
                record: sourceRecord
              });
            });

            indexes.put({
              collection: 'legacy',
              index: 'label',
              valueKey: JSON.stringify('Legacy record'),
              id: 'legacy-a',
              revision: 'legacy-revision',
              record: record
            });
          };

          request.onsuccess = function () {
            request.result.close();
            resolve();
          };

          request.onerror = function () {
            reject(request.error);
          };
        });
      }
      
      async function inspectIndexEntries() {
        return new Promise(function (resolve, reject) {
          var request = window.indexedDB.open(databaseName);

          request.onerror = function () {
            reject(request.error);
          };

          request.onsuccess = function () {
            var db = request.result;
            var tx = db.transaction(
              ['indexEntries'],
              'readonly'
            );

            var entries = null;
            var read = tx.objectStore('indexEntries').getAll();

            read.onerror = function () {
              reject(read.error);
            };

            read.onsuccess = function () {
              entries = read.result;
            };

            tx.oncomplete = function () {
              db.close();

              resolve({
                count: entries.length,

                containsRecordPayload: entries.some(
                  function (entry) {
                    return Object.prototype.hasOwnProperty.call(
                      entry,
                      'record'
                    );
                  }
                ),

                sourceIndexFields: entries.filter(
                  function (entry) {
                    return entry.collection === 'sources';
                  }
                ).map(function (entry) {
                  return entry.index;
                }).sort(),

                sourceSensitiveFieldsIndexed: entries.some(
                  function (entry) {
                    return (
                      entry.collection === 'sources' &&
                      [
                        'id',
                        'schemaVersion',
                        'provenance',
                        'content'
                      ].indexOf(entry.index) !== -1
                    );
                  }
                )
              });
            };

            tx.onabort = function () {
              db.close();
              reject(
                tx.error ||
                new Error('Index inspection transaction aborted')
              );
            };
          };
        });
      }

      await seedLegacyDatabase();

      try {
        var provider =
          window.Gregoir.indexedDBDomainRepository.create(
            window,
            {
              databaseName: databaseName,
              indexFields: testIndexFields,
              validateRecord: function () { return { ok: true }; }
            }
          );

        repository =
          window.Gregoir.vaultDomainRepository.create(provider);

        var opened = await repository.open();
        var longIndexValue = new Array(6002).join('x');

        var legacyQuery = await repository.query(
          'legacy',
          {
            index: 'label',
            equals: 'Legacy record',
            direction: 'next',
            limit: 10
          }
        );

        var migratedSourceQuery = await repository.query(
          'sources',
          {
            index: 'sourceType',
            equals: 'note',
            direction: 'next',
            limit: 10
          }
        );

        var disallowedSourceQueryRejected = false;

        try {
          await repository.query(
            'sources',
            {
              index: 'content',
              equals: 'Private legacy source content',
              direction: 'next',
              limit: 10
            }
          );
        } catch (error) {
          disallowedSourceQueryRejected = true;
        }
        
        var created = await repository.commitBatch({
          operations: [
            operation('create', 'entries', 'entry-a', null, {
              id: 'entry-a',
              category: 'shared',
              text: 'First record'
            }),
            operation('create', 'entries', 'entry-b', null, {
              id: 'entry-b',
              category: 'shared',
              text: 'Second record'
            }),
            operation('create', 'entries', 'entry-c', null, {
              id: 'entry-c',
              category: 'shared',
              text: 'Third record'
            }),
            operation('create', 'entries', 'entry-d', null, {
              id: 'entry-d',
              category: 'shared',
              text: 'Fourth record'
            }),
            operation('create', 'profiles', 'profile-a', null, {
              id: 'profile-a',
              status: 'active'
            }),
            operation('create', 'ordering', 'case-A', null, {
              id: 'case-A',
              category: 'case-order'
            }),
            operation('create', 'ordering', 'case-a', null, {
              id: 'case-a',
              category: 'case-order'
            }),
            operation('create', 'long-index', 'long-a', null, {
              id: 'long-a',
              marker: longIndexValue
            }),
            operation('create', 'long-index', 'long-b', null, {
              id: 'long-b',
              marker: longIndexValue
            }),
            operation('create', 'long-index', 'long-c', null, {
              id: 'long-c',
              marker: longIndexValue
            })
          ]
        });

        var indexInspection = await inspectIndexEntries();

        var first = await repository.get(
          'entries',
          'entry-a'
        );

        var duplicate = await repository.commitBatch({
          operations: [
            operation('create', 'entries', 'entry-a', null, {
              id: 'entry-a',
              category: 'shared',
              text: 'Must not replace the original'
            })
          ]
        });

        var afterDuplicate = await repository.get(
          'entries',
          'entry-a'
        );

        var profile = await repository.get(
          'profiles',
          'profile-a'
        );

        var atomicConflict = await repository.commitBatch({
          operations: [
            operation(
              'update',
              'entries',
              'entry-a',
              first.revision,
              {
                id: 'entry-a',
                category: 'changed',
                text: 'Must not partially commit'
              }
            ),
            operation(
              'update',
              'profiles',
              'profile-a',
              'stale-profile-revision',
              {
                id: 'profile-a',
                status: 'must-not-commit'
              }
            )
          ]
        });

        var afterAtomicConflict = await repository.get(
          'entries',
          'entry-a'
        );

        var profileAfterConflict = await repository.get(
          'profiles',
          'profile-a'
        );

        var firstPage = await repository.query(
          'entries',
          {
            index: 'category',
            equals: 'shared',
            direction: 'next',
            limit: 2
          }
        );

        var idQuery = await repository.query(
          'entries',
          {
            index: 'id',
            equals: 'entry-b',
            direction: 'next',
            limit: 10
          }
        );

        var caseOrder = await repository.query(
          'ordering',
          {
            index: 'category',
            equals: 'case-order',
            direction: 'next',
            limit: 10
          }
        );

        var longValueFirstPage = await repository.query(
          'long-index',
          {
            index: 'marker',
            equals: longIndexValue,
            direction: 'next',
            limit: 1
          }
        );

        var longValueSecondPage = await repository.query(
          'long-index',
          {
            index: 'marker',
            equals: longIndexValue,
            direction: 'next',
            limit: 1,
            cursor: longValueFirstPage.nextCursor
          }
        );

        var secondPage = await repository.query(
          'entries',
          {
            index: 'category',
            equals: 'shared',
            direction: 'next',
            limit: 2,
            cursor: firstPage.nextCursor
          }
        );

        var previousPage = await repository.query(
          'entries',
          {
            index: 'category',
            equals: 'shared',
            direction: 'previous',
            limit: 2
          }
        );

        var malformedCursorRejected = false;

        try {
          await repository.query(
            'entries',
            {
              index: 'category',
              equals: 'shared',
              direction: 'next',
              limit: 2,
              cursor: 'not-a-valid-provider-cursor'
            }
          );
        } catch (error) {
          malformedCursorRejected = true;
        }

        var mismatchedCursorRejected = false;

        try {
          await repository.query(
            'entries',
            {
              index: 'category',
              equals: 'different-value',
              direction: 'next',
              limit: 2,
              cursor: firstPage.nextCursor
            }
          );
        } catch (error) {
          mismatchedCursorRejected = true;
        }

        var updated = await repository.commitBatch({
          operations: [
            operation(
              'update',
              'entries',
              'entry-a',
              first.revision,
              {
                id: 'entry-a',
                category: 'changed',
                text: 'Updated first record'
              }
            )
          ]
        });

        var oldIndexAfterUpdate = await repository.query(
          'entries',
          {
            index: 'category',
            equals: 'shared',
            direction: 'next',
            limit: 10
          }
        );

        var newIndexAfterUpdate = await repository.query(
          'entries',
          {
            index: 'category',
            equals: 'changed',
            direction: 'next',
            limit: 10
          }
        );

        var entryD = await repository.get(
          'entries',
          'entry-d'
        );

        var deleted = await repository.commitBatch({
          operations: [
            operation(
              'delete',
              'entries',
              'entry-d',
              entryD.revision
            )
          ]
        });

        var oldIndexAfterDelete = await repository.query(
          'entries',
          {
            index: 'category',
            equals: 'shared',
            direction: 'next',
            limit: 10
          }
        );

        await repository.close();
        repository = null;

        reopenedRepository =
          window.Gregoir.vaultDomainRepository.create(
            window.Gregoir.indexedDBDomainRepository.create(
              window,
              {
                databaseName: databaseName,
                indexFields: testIndexFields,
              validateRecord: function () { return { ok: true }; }
              }
            )
          );

        await reopenedRepository.open();

        var persistedEntry = await reopenedRepository.get(
          'entries',
          'entry-a'
        );

        var persistedProfile = await reopenedRepository.get(
          'profiles',
          'profile-a'
        );

        await reopenedRepository.close();
        reopenedRepository = null;

        return {
          opened: opened.ok,
          created: created.ok,
          legacyRecordLabel:
            legacyQuery.records[0].record.label,
          legacyQueryCount: legacyQuery.records.length,

          migratedSourceCount: migratedSourceQuery.records.length,
          migratedSourceContent:
            migratedSourceQuery.records[0].record.content,
          disallowedSourceQueryRejected:
            disallowedSourceQueryRejected,

          sourceIndexFields:
            indexInspection.sourceIndexFields,
          sourceSensitiveFieldsIndexed:
            indexInspection.sourceSensitiveFieldsIndexed,

          indexEntryCount: indexInspection.count,
          indexEntriesContainRecord:
            indexInspection.containsRecordPayload,
          firstRecord: first.record,
          firstRevision: first.revision,
          duplicateOk: duplicate.ok,
          duplicateReason: duplicate.reason,
          duplicatePreservedText: afterDuplicate.record.text,
          atomicConflictOk: atomicConflict.ok,
          atomicConflictReason: atomicConflict.reason,
          atomicConflictPreservedText:
            afterAtomicConflict.record.text,
          profileStatusAfterConflict:
            profileAfterConflict.record.status,
          firstPageIds: firstPage.records.map(function (item) {
            return item.record.id;
          }),
          idQueryIds: idQuery.records.map(function (item) {
            return item.record.id;
          }),
          caseOrderIds: caseOrder.records.map(function (item) {
            return item.record.id;
          }),
          longValueFirstPageIds:
            longValueFirstPage.records.map(function (item) {
              return item.record.id;
            }),
          longValueSecondPageIds:
            longValueSecondPage.records.map(function (item) {
              return item.record.id;
            }),
          longValueCursorLength:
            longValueFirstPage.nextCursor.length,
          secondPageIds: secondPage.records.map(function (item) {
            return item.record.id;
          }),
          firstPageHasCursor: typeof firstPage.nextCursor === 'string',
          secondPageHasNoCursor: secondPage.nextCursor === null,
          previousPageIds: previousPage.records.map(function (item) {
            return item.record.id;
          }),
          malformedCursorRejected: malformedCursorRejected,
          mismatchedCursorRejected: mismatchedCursorRejected,
          updated: updated.ok,
          oldIndexIds: oldIndexAfterUpdate.records.map(function (item) {
            return item.record.id;
          }),
          newIndexIds: newIndexAfterUpdate.records.map(function (item) {
            return item.record.id;
          }),
          deleted: deleted.ok,
          oldIndexIdsAfterDelete:
            oldIndexAfterDelete.records.map(function (item) {
              return item.record.id;
            }),
          persistedText: persistedEntry.record.text,
          persistedCategory: persistedEntry.record.category,
          persistedProfileStatus: persistedProfile.record.status
        };
      } finally {
        if (repository) {
          await repository.close();
        }

        if (reopenedRepository) {
          await reopenedRepository.close();
        }

        await deleteDatabase();
      }
    });

    assert.strictEqual(result.opened, true);
    assert.strictEqual(result.created, true);

    assert.strictEqual(result.legacyQueryCount, 1);
    assert.strictEqual(
      result.legacyRecordLabel,
      'Legacy record'
    );

    assert.strictEqual(result.migratedSourceCount, 1);

    assert.strictEqual(
      result.migratedSourceContent,
      'Private legacy source content',
      'Rebuilding indexes must preserve the original record content'
    );

    assert.strictEqual(
      result.disallowedSourceQueryRejected,
      true,
      'The provider must reject queries against unapproved fields'
    );

    assert.deepStrictEqual(
      result.sourceIndexFields,
      ['createdAt', 'kind', 'sourceType', 'updatedAt']
    );

    assert.strictEqual(
      result.sourceSensitiveFieldsIndexed,
      false,
      'Sensitive and unnecessary source fields must not be indexed'
    );
    
    assert.strictEqual(
      result.indexEntryCount,
      19
    );

    assert.strictEqual(
      result.indexEntriesContainRecord,
      false,
      'Index entries must not contain duplicated record payloads'
    );

    assert.strictEqual(result.firstRecord.text, 'First record');
    assert.strictEqual(typeof result.firstRevision, 'string');

    assert.strictEqual(result.duplicateOk, false);
    assert.strictEqual(result.duplicateReason, 'record-exists');
    assert.strictEqual(
      result.duplicatePreservedText,
      'First record'
    );

    assert.strictEqual(result.atomicConflictOk, false);
    assert.strictEqual(
      result.atomicConflictReason,
      'revision-conflict'
    );
    assert.strictEqual(
      result.atomicConflictPreservedText,
      'First record'
    );
    assert.strictEqual(
      result.profileStatusAfterConflict,
      'active'
    );

    assert.deepStrictEqual(
      result.firstPageIds,
      ['entry-a', 'entry-b']
    );

    assert.deepStrictEqual(
      result.idQueryIds,
      ['entry-b']
    );

    assert.deepStrictEqual(
      result.caseOrderIds,
      ['case-A', 'case-a']
    );

    assert.deepStrictEqual(
      result.longValueFirstPageIds,
      ['long-a']
    );

    assert.deepStrictEqual(
      result.longValueSecondPageIds,
      ['long-b']
    );

    assert.ok(
      result.longValueCursorLength < 512,
      'Long indexed values must not produce oversized pagination cursors'
    );

    assert.deepStrictEqual(
      result.secondPageIds,
      ['entry-c', 'entry-d']
    );

    assert.strictEqual(result.firstPageHasCursor, true);
    assert.strictEqual(result.secondPageHasNoCursor, true);

    assert.deepStrictEqual(
      result.previousPageIds,
      ['entry-d', 'entry-c']
    );

    assert.strictEqual(result.malformedCursorRejected, true);
    assert.strictEqual(result.mismatchedCursorRejected, true);

    assert.strictEqual(result.updated, true);

    assert.deepStrictEqual(
      result.oldIndexIds,
      ['entry-b', 'entry-c', 'entry-d']
    );

    assert.deepStrictEqual(
      result.newIndexIds,
      ['entry-a']
    );

    assert.strictEqual(result.deleted, true);

    assert.deepStrictEqual(
      result.oldIndexIdsAfterDelete,
      ['entry-b', 'entry-c']
    );

    assert.strictEqual(
      result.persistedText,
      'Updated first record'
    );

    assert.strictEqual(
      result.persistedCategory,
      'changed'
    );

    assert.strictEqual(
      result.persistedProfileStatus,
      'active'
    );
  });


  await check('GREGOIR domain service enforces validation and index privacy against real IndexedDB', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-domain-service-integration-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var model = window.Gregoir.vaultRecordModel;
      var provider = null;
      var repository = null;
      var service = null;
      var initialization = null;

      var timestamp = '2026-12-18T10:00:00.000Z';

      function sourceRecord(id, extra) {
        return Object.assign({
          id: id,
          kind: 'source-record',
          schemaVersion: model.modelVersion(),
          createdAt: timestamp,
          updatedAt: timestamp,
          provenance: {
            origin: 'user',
            capturedAt: timestamp
          },
          sourceType: 'note',
          title: 'Private original source note',
          content: 'Private original source content'
        }, extra || {});
      }

      async function deleteDatabase() {
        await new Promise(function (resolve, reject) {
          var request = window.indexedDB.deleteDatabase(
            databaseName
          );

          request.onsuccess = resolve;

          request.onerror = function () {
            reject(
              request.error ||
              new Error('Integration test database deletion failed')
            );
          };

          request.onblocked = function () {
            reject(
              new Error('Integration test database deletion was blocked')
            );
          };
        });
      }

      async function inspectIndexes() {
        return new Promise(function (resolve, reject) {
          var request = window.indexedDB.open(databaseName);

          request.onerror = function () {
            reject(request.error);
          };

          request.onsuccess = function () {
            var db = request.result;
            var tx = db.transaction(
              ['indexEntries'],
              'readonly'
            );

            var read = tx.objectStore('indexEntries').getAll();

            read.onerror = function () {
              reject(read.error);
            };

            read.onsuccess = function () {
              var entries = read.result.filter(function (entry) {
                return (
                  entry.collection === 'sources' &&
                  entry.id === 'source-integration-1'
                );
              });

              tx.oncomplete = function () {
                db.close();

                resolve({
                  fields: entries.map(function (entry) {
                    return entry.index;
                  }).sort(),

                  containsRecordPayload: entries.some(
                    function (entry) {
                      return Object.prototype.hasOwnProperty.call(
                        entry,
                        'record'
                      );
                    }
                  )
                });
              };
            };

            tx.onabort = function () {
              db.close();
              reject(
                tx.error ||
                new Error('Index inspection transaction aborted')
              );
            };
          };
        });
      }

      try {
        provider =
          window.Gregoir.indexedDBDomainRepository.create(
            window,
            {
              databaseName: databaseName,
              indexFields: model.indexFields,
              validateRecord: model.validateRecord
            }
          );

        repository =
          window.Gregoir.vaultDomainRepository.create(provider);

        service =
          window.Gregoir.vaultDomainService.create(
            repository,
            model
          );

        initialization =
          window.Gregoir.vaultInitialization.create(
            service,
            window
          );

        var initialised = await initialization.initialise();

        if (
          !initialised ||
          initialised.ok !== true ||
          !initialised.dataset ||
          initialised.dataset.ok !== true ||
          initialised.dataset.created !== true
        ) {
          throw new Error(
            'Domain service dataset initialisation failed'
          );
        }

        var manifest = await service.get(
          'system',
          'dataset-manifest'
        );

        if (
          !manifest.record ||
          manifest.record.datasetId !==
            initialised.dataset.datasetId
        ) {
          throw new Error(
            'Domain service did not validate the persisted dataset manifest'
          );
        }

        var originalDatasetId = initialised.dataset.datasetId;

        var repeatedInitialisation =
          await initialization.initialise();

        if (
          repeatedInitialisation !== initialised ||
          repeatedInitialisation.dataset.datasetId !==
            originalDatasetId
        ) {
          throw new Error(
            'Repeated domain service initialisation did not reuse the ready dataset'
          );
        }

        await initialization.close();

        initialised = await initialization.initialise();

        if (
          !initialised ||
          initialised.ok !== true ||
          !initialised.dataset ||
          initialised.dataset.ok !== true ||
          initialised.dataset.created !== false ||
          initialised.dataset.datasetId !== originalDatasetId
        ) {
          throw new Error(
            'Domain service did not reopen the existing dataset correctly'
          );
        }

        var created = await service.commitBatch({
          operations: [{
            type: 'create',
            collection: 'sources',
            id: 'source-integration-1',
            expectedRevision: null,
            record: sourceRecord('source-integration-1')
          }]
        });

        var conversationPayload = {
          id: 'conversation-integration-1',
          title: 'Private conversation title',
          origin: {
            type: 'user_supplied',
            sourceId: null,
            label: null
          },
          status: 'active',
          participants: [
            {
              id: 'participant-user',
              sourceParticipantId: null,
              kind: 'user',
              displayName: 'User',
              identityStatus: 'unresolved',
              identityKey: null,
              identityHistory: []
            },
            {
              id: 'participant-assistant',
              sourceParticipantId: null,
              kind: 'assistant',
              displayName: 'Assistant',
              identityStatus: 'unresolved',
              identityKey: null,
              identityHistory: []
            }
          ],
          createdAt: null,
          updatedAt: null,
          receivedAt: timestamp,
          governance: {}
        };

        var messagePayload = {
          id: 'message-integration-1',
          conversationId: 'conversation-integration-1',
          sequence: 0,
          role: null,
          author: {
            kind: 'participant',
            participantId: 'participant-user',
            attribution: 'user'
          },
          text: 'Private message content',
          originalTimestamp: null,
          timestamp: null,
          timestampPrecision: 'unknown',
          sourceTimezone: null,
          timestampStatus: 'unknown',
          receivedAt: timestamp,
          origin: {
            type: 'user_supplied',
            sourceConversationId: null,
            sourceMessageId: null
          },
          quotedSpeakers: [],
          governance: {}
        };

        var originalArchiveValid =
          window.Gregoir.archiveValidation
            .validSchemaV3ArchiveRepositoryCollections(
              [conversationPayload],
              [messagePayload]
            );

        if (!originalArchiveValid) {
          throw new Error(
            'Integration fixtures do not satisfy the original archive schema'
          );
        }
        
        var archiveRecords = await service.commitBatch({
          operations: [
            {
              type: 'create',
              collection: 'conversations',
              id: conversationPayload.id,
              expectedRevision: null,
              record: {
                id: conversationPayload.id,
                kind: 'conversation-record',
                schemaVersion: model.modelVersion(),
                createdAt: timestamp,
                updatedAt: timestamp,
                provenance: {
                  origin: 'user',
                  capturedAt: timestamp
                },  
                status: conversationPayload.status,
                receivedAt: timestamp,
                payload: conversationPayload
              }
            },
            {
              type: 'create',
              collection: 'messages',
              id: messagePayload.id,
              expectedRevision: null,
              record: {
                id: messagePayload.id,
                kind: 'message-record',
                schemaVersion: model.modelVersion(),
                createdAt: timestamp,
                updatedAt: timestamp,
                provenance: {
                  origin: 'user',
                  capturedAt: timestamp
                },                
                conversationId: messagePayload.conversationId,
                sequence: messagePayload.sequence,
                receivedAt: timestamp,
                payload: messagePayload
              }
            }
          ]
        });

        if (!archiveRecords.ok) {
          throw new Error(
            'Conversation and message domain records could not be persisted'
          );
        }

        var conversationRead = await service.get(
          'conversations',
          'conversation-integration-1'
        );

        var messageRead = await service.get(
          'messages',
          'message-integration-1'
        );

        var conversationPayloadPreserved =
          !!conversationRead.record &&
          JSON.stringify(conversationRead.record.payload) ===
            JSON.stringify(conversationPayload);

        var messagePayloadPreserved =
          !!messageRead.record &&
          JSON.stringify(messageRead.record.payload) ===
            JSON.stringify(messagePayload);
            
        var conversationQuery = await service.query(
          'conversations',
          {
            index: 'status',
            equals: 'active',
            direction: 'next',
            limit: 10
          }
        );

        var messageQuery = await service.query(
          'messages',
          {
            index: 'conversationId',
            equals: 'conversation-integration-1',
            direction: 'next',
            limit: 10
          }
        );

        var conversationContentQueryRejected = false;
        var messageTextQueryRejected = false;

        try {
          await service.query('conversations', {
            index: 'title',
            equals: 'Private conversation title',
            direction: 'next',
            limit: 10
          });
        } catch (error) {
          conversationContentQueryRejected = true;
        }

        try {
          await service.query('messages', {
            index: 'text',
            equals: 'Private message content',
            direction: 'next',
            limit: 10
          });
        } catch (error) {
          messageTextQueryRejected = true;
        }
        
        if (!created.ok) {
          throw new Error('Valid source creation failed');
        }

        var firstRead = await service.get(
          'sources',
          'source-integration-1'
        );

        if (!firstRead.record) {
          throw new Error('Created source could not be read');
        }

        var initialQuery = await service.query(
          'sources',
          {
            index: 'sourceType',
            equals: 'note',
            direction: 'next',
            limit: 10
          }
        );

        var invalidWriteRejected = false;

        try {
          await service.commitBatch({
            operations: [{
              type: 'create',
              collection: 'sources',
              id: 'source-invalid',
              expectedRevision: null,
              record: sourceRecord('source-invalid', {
                content: '   '
              })
            }]
          });
        } catch (error) {
          invalidWriteRejected = true;
        }

        var invalidRecord = await service.get(
          'sources',
          'source-invalid'
        );

        var atomicConflict = await service.commitBatch({
          operations: [
            {
              type: 'update',
              collection: 'sources',
              id: 'source-integration-1',
              expectedRevision: firstRead.revision,
              record: Object.assign(
                {},
                firstRead.record,
                {
                  content: 'This partial update must not commit',
                  updatedAt: '2026-12-18T11:00:00.000Z'
                }
              )
            },
            {
              type: 'update',
              collection: 'sources',
              id: 'source-missing-integration',
              expectedRevision: 'deliberately-stale-revision',
              record: sourceRecord(
                'source-missing-integration'
              )
            }
          ]
        });

        var atomicExistingRead = await service.get(
          'sources',
          'source-integration-1'
        );

        var atomicMissingRead = await service.get(
          'sources',
          'source-missing-integration'
        );

        var atomicConflictRejected =
          atomicConflict.ok === false &&
          atomicConflict.reason === 'revision-conflict';

        var atomicExistingRecordUnchanged =
          atomicExistingRead.record.content ===
            'Private original source content' &&
          atomicExistingRead.revision === firstRead.revision;

        var atomicMissingRecordAbsent =
          atomicMissingRead.record === null;
          
        var updatedRecord = Object.assign(
          {},
          firstRead.record,
          {
            sourceType: 'event',
            content: 'Private updated source content',
            updatedAt: '2026-12-18T11:00:00.000Z'
          }
        );

        var updated = await service.commitBatch({
          operations: [{
            type: 'update',
            collection: 'sources',
            id: 'source-integration-1',
            expectedRevision: firstRead.revision,
            record: updatedRecord
          }]
        });

        if (!updated.ok) {
          throw new Error('Valid source update failed');
        }

        var oldTypeQuery = await service.query(
          'sources',
          {
            index: 'sourceType',
            equals: 'note',
            direction: 'next',
            limit: 10
          }
        );

        var newTypeQuery = await service.query(
          'sources',
          {
            index: 'sourceType',
            equals: 'event',
            direction: 'next',
            limit: 10
          }
        );

        var privateContentQueryRejected = false;

        try {
          await service.query(
            'sources',
            {
              index: 'content',
              equals: 'Private updated source content',
              direction: 'next',
              limit: 10
            }
          );
        } catch (error) {
          privateContentQueryRejected = true;
        }

        var indexes = await inspectIndexes();

        var finalRead = await service.get(
          'sources',
          'source-integration-1'
        );

        return {
          created: created.ok,
          archiveRecordsCreated: archiveRecords.ok,
          originalArchiveValid: originalArchiveValid,
          conversationPayloadPreserved:
            conversationPayloadPreserved,
          messagePayloadPreserved:
            messagePayloadPreserved,         
          conversationQueryCount: conversationQuery.records.length,
          messageQueryCount: messageQuery.records.length,
          conversationContentQueryRejected:
            conversationContentQueryRejected,
          messageTextQueryRejected:
            messageTextQueryRejected,
          initialRead: firstRead.record.content,
          initialQueryCount: initialQuery.records.length,
          invalidWriteRejected: invalidWriteRejected,
          invalidRecordAbsent: invalidRecord.record === null,
          atomicConflictRejected: atomicConflictRejected,
          atomicExistingRecordUnchanged:
            atomicExistingRecordUnchanged,
          atomicMissingRecordAbsent: atomicMissingRecordAbsent,
          updated: updated.ok,
          oldTypeQueryCount: oldTypeQuery.records.length,
          newTypeQueryCount: newTypeQuery.records.length,
          privateContentQueryRejected:
            privateContentQueryRejected,
          finalContent: finalRead.record.content,
          finalSourceType: finalRead.record.sourceType,
          indexFields: indexes.fields,
          indexContainsRecordPayload:
            indexes.containsRecordPayload
        };
      } finally {
        if (initialization) {
          await initialization.close();
        } else if (service) {
          await service.close();
        } else if (repository) {
          await repository.close();
        }

        await deleteDatabase();
      }
    });

    assert.strictEqual(result.created, true);
    assert.strictEqual(result.archiveRecordsCreated, true);
    assert.strictEqual(result.originalArchiveValid, true);
    assert.strictEqual(result.conversationPayloadPreserved, true);
    assert.strictEqual(result.messagePayloadPreserved, true);    
    assert.strictEqual(result.conversationQueryCount, 1);
    assert.strictEqual(result.messageQueryCount, 1);

    assert.strictEqual(
      result.conversationContentQueryRejected,
      true
    );

    assert.strictEqual(
      result.messageTextQueryRejected,
      true
    );
    
    assert.strictEqual(
      result.initialRead,
      'Private original source content'
    );

    assert.strictEqual(result.initialQueryCount, 1);
    assert.strictEqual(result.invalidWriteRejected, true);
    assert.strictEqual(result.invalidRecordAbsent, true);

    assert.strictEqual(result.atomicConflictRejected, true);
    assert.strictEqual(
      result.atomicExistingRecordUnchanged,
      true
    );
    assert.strictEqual(
      result.atomicMissingRecordAbsent,
      true
    );

    assert.strictEqual(result.updated, true);

    assert.strictEqual(result.oldTypeQueryCount, 0);
    assert.strictEqual(result.newTypeQueryCount, 1);

    assert.strictEqual(
      result.privateContentQueryRejected,
      true
    );

    assert.strictEqual(
      result.finalContent,
      'Private updated source content'
    );

    assert.strictEqual(result.finalSourceType, 'event');

    assert.deepStrictEqual(
      result.indexFields,
      ['createdAt', 'kind', 'sourceType', 'updatedAt']
    );

    assert.strictEqual(
      result.indexContainsRecordPayload,
      false
    );
  });

  await check('IndexedDB domain repository coalesces concurrent opens and drains active reads before close', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-domain-lifecycle-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var startedResolve;
      var releaseResolve;
      var openCalls = 0;
      var closeFinished = false;
      var started = new Promise(function (resolve) {
        startedResolve = resolve;
      });
      var gate = new Promise(function (resolve) {
        releaseResolve = resolve;
      });

      var rawProvider =
        window.Gregoir.indexedDBDomainRepository.create(
          window,
          {
            databaseName: databaseName,
            indexFields: function () {
              return [];
            },
            validateRecord: function () { return { ok: true }; }
          }
        );

      var wrappedProvider = {
        id: rawProvider.id,
        capabilities: rawProvider.capabilities,

        open: function () {
          openCalls++;
          return rawProvider.open();
        },

        close: function () {
          return rawProvider.close();
        },

        getRecord: function (collection, id) {
          startedResolve();

          return gate.then(function () {
            return rawProvider.getRecord(collection, id);
          });
        },

        queryRecords: rawProvider.queryRecords,
        commitBatch: rawProvider.commitBatch
      };

      var repository =
        window.Gregoir.vaultDomainRepository.create(
          wrappedProvider
        );

      try {
        var opened = await Promise.all([
          repository.open(),
          repository.open()
        ]);

        await repository.commitBatch({
          operations: [{
            type: 'create',
            collection: 'lifecycle',
            id: 'lifecycle-record',
            expectedRevision: null,
            record: {
              id: 'lifecycle-record',
              text: 'Lifecycle test record'
            }
          }]
        });

        var pendingRead = repository.get(
          'lifecycle',
          'lifecycle-record'
        );

        await started;

        var closing = repository.close().then(function () {
          closeFinished = true;
        });

        await Promise.resolve();

        var closeFinishedBeforeRelease = closeFinished;

        releaseResolve();

        var read = await pendingRead;
        await closing;

        var readAfterCloseRejected = false;

        try {
          await repository.get(
            'lifecycle',
            'lifecycle-record'
          );
        } catch (error) {
          readAfterCloseRejected =
            /not open/.test(error.message);
        }

        return {
          bothOpensSucceeded:
            opened.every(function (item) {
              return item.ok === true;
            }),
          openCalls: openCalls,
          readText: read.record.text,
          closeFinishedBeforeRelease:
            closeFinishedBeforeRelease,
          closeFinishedAfterRelease: closeFinished,
          readAfterCloseRejected:
            readAfterCloseRejected
        };
      } finally {
        releaseResolve();
        await repository.close();

        await new Promise(function (resolve, reject) {
          var request = window.indexedDB.deleteDatabase(
            databaseName
          );

          request.onsuccess = resolve;

          request.onerror = function () {
            reject(request.error);
          };

          request.onblocked = function () {
            reject(
              new Error('Lifecycle test database deletion was blocked')
            );
          };
        });
      }
    });

    assert.strictEqual(result.bothOpensSucceeded, true);
    assert.strictEqual(result.openCalls, 1);

    assert.strictEqual(
      result.readText,
      'Lifecycle test record'
    );

    assert.strictEqual(
      result.closeFinishedBeforeRelease,
      false,
      'Close must wait for the active read to finish'
    );

    assert.strictEqual(
      result.closeFinishedAfterRelease,
      true
    );

    assert.strictEqual(
      result.readAfterCloseRejected,
      true,
      'Reads must be rejected after close completes'
    );
  });

  await check('IndexedDB domain repository enforces revision conflicts across independent instances', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-domain-concurrency-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var firstProvider =
        window.Gregoir.indexedDBDomainRepository.create(
          window,
          {
            databaseName: databaseName,
            indexFields: function () {
              return [];
            },
            validateRecord: function () { return { ok: true }; }
          }
        );

      var secondProvider =
        window.Gregoir.indexedDBDomainRepository.create(
          window,
          {
            databaseName: databaseName,
            indexFields: function () {
              return [];
            },
            validateRecord: function () { return { ok: true }; }
          }
        );

      var firstRepository =
        window.Gregoir.vaultDomainRepository.create(
          firstProvider
        );

      var secondRepository =
        window.Gregoir.vaultDomainRepository.create(
          secondProvider
        );

      try {
        var opened = await Promise.all([
          firstRepository.open(),
          secondRepository.open()
        ]);

        var created = await firstRepository.commitBatch({
          operations: [{
            type: 'create',
            collection: 'concurrency',
            id: 'shared-record',
            expectedRevision: null,
            record: {
              id: 'shared-record',
              text: 'Original value'
            }
          }]
        });

        var originalRevision =
          created.results[0].revision;

        var competingWrites = await Promise.all([
          firstRepository.commitBatch({
            operations: [{
              type: 'update',
              collection: 'concurrency',
              id: 'shared-record',
              expectedRevision: originalRevision,
              record: {
                id: 'shared-record',
                text: 'Written by first instance'
              }
            }]
          }),

          secondRepository.commitBatch({
            operations: [{
              type: 'update',
              collection: 'concurrency',
              id: 'shared-record',
              expectedRevision: originalRevision,
              record: {
                id: 'shared-record',
                text: 'Written by second instance'
              }
            }]
          })
        ]);

        var firstRead = await firstRepository.get(
          'concurrency',
          'shared-record'
        );

        var secondRead = await secondRepository.get(
          'concurrency',
          'shared-record'
        );

        return {
          bothInstancesOpened:
            opened.every(function (item) {
              return item.ok === true;
            }),

          initialCreateSucceeded:
            created.ok === true,

          successfulWrites:
            competingWrites.filter(function (item) {
              return item.ok === true;
            }).length,

          failedWrites:
            competingWrites.filter(function (item) {
              return item.ok === false;
            }).length,

          failureReasons:
            competingWrites.filter(function (item) {
              return item.ok === false;
            }).map(function (item) {
              return item.reason;
            }),

          winningWrite:
            competingWrites.filter(function (item) {
              return item.ok === true;
            })[0],

          winningText:
            competingWrites[0].ok === true
              ? 'Written by first instance'
              : 'Written by second instance',

          finalFirstText: firstRead.record.text,
          finalSecondText: secondRead.record.text,
          finalFirstRevision: firstRead.revision,
          finalSecondRevision: secondRead.revision,
          originalRevision: originalRevision
        };
      } finally {
        await Promise.all([
          firstRepository.close(),
          secondRepository.close()
        ]);

        await new Promise(function (resolve, reject) {
          var request = window.indexedDB.deleteDatabase(
            databaseName
          );

          request.onsuccess = resolve;

          request.onerror = function () {
            reject(request.error);
          };

          request.onblocked = function () {
            reject(
              new Error(
                'Concurrency test database deletion was blocked'
              )
            );
          };
        });
      }
    });

    assert.strictEqual(result.bothInstancesOpened, true);
    assert.strictEqual(result.initialCreateSucceeded, true);

    assert.strictEqual(
      result.successfulWrites,
      1,
      'Exactly one competing write must succeed'
    );

    assert.strictEqual(
      result.failedWrites,
      1,
      'Exactly one competing write must be rejected'
    );

    assert.deepStrictEqual(
      result.failureReasons,
      ['revision-conflict']
    );

    assert.notStrictEqual(
      result.winningWrite.results[0].revision,
      result.originalRevision
    );

    assert.strictEqual(
      result.finalFirstText,
      result.finalSecondText,
      'Both instances must observe the same committed record'
    );

    assert.strictEqual(
      result.finalFirstRevision,
      result.finalSecondRevision,
      'Both instances must observe the same committed revision'
    );

    assert.strictEqual(
      result.finalFirstText,
      result.winningText,
      'The surviving record must match the successful write'
    );
  });

  await check('IndexedDB domain repository enforces revision conflicts across separate browser tabs', async function (page) {
    var secondPage = null;
    var secondPageErrors = [];

    var databaseName =
      'gregoir-domain-cross-tab-' +
      Date.now() +
      '-' +
      Math.floor(Math.random() * 1000000);

    async function closeRepository(targetPage) {
      await targetPage.evaluate(async function () {
        if (window.__gregoirCrossTabRepository) {
          await window.__gregoirCrossTabRepository.close();
          window.__gregoirCrossTabRepository = null;
        }
      });
    }

    async function deleteDatabase() {
      await page.evaluate(async function (name) {
        await new Promise(function (resolve, reject) {
          var request = window.indexedDB.deleteDatabase(name);

          request.onsuccess = resolve;

          request.onerror = function () {
            reject(request.error);
          };

          request.onblocked = function () {
            reject(new Error(
              'Cross-tab test database deletion was blocked'
            ));
          };
        });
      }, databaseName);
    }

    try {
      secondPage = await page.context().newPage();

      secondPage.on('pageerror', function (error) {
        secondPageErrors.push(error.message);
      });

      await secondPage.goto(baseUrl, {
        waitUntil: 'load'
      });

      async function openRepository(targetPage) {
        await targetPage.evaluate(async function (name) {
          var provider =
            window.Gregoir.indexedDBDomainRepository.create(
              window,
              {
                databaseName: name,
                indexFields: function () {
                  return ['kind'];
                },
                validateRecord: function () { return { ok: true }; }
              }
            );

          var repository =
            window.Gregoir.vaultDomainRepository.create(provider);

          await repository.open();

          window.__gregoirCrossTabRepository = repository;
        }, databaseName);
      }

      await Promise.all([
        openRepository(page),
        openRepository(secondPage)
      ]);

      var created = await page.evaluate(async function () {
        return window.__gregoirCrossTabRepository.commitBatch({
          operations: [{
            type: 'create',
            collection: 'cross-tab',
            id: 'shared-record',
            expectedRevision: null,
            record: {
              id: 'shared-record',
              kind: 'test-record',
              value: 'Original value'
            }
          }]
        });
      });

      if (!created.ok) {
        throw new Error('Initial cross-tab record creation failed');
      }

      var initialReads = await Promise.all([
        page.evaluate(async function () {
          return window.__gregoirCrossTabRepository.get(
            'cross-tab',
            'shared-record'
          );
        }),

        secondPage.evaluate(async function () {
          return window.__gregoirCrossTabRepository.get(
            'cross-tab',
            'shared-record'
          );
        })
      ]);

      var originalRevision = initialReads[0].revision;

      if (
        initialReads[1].revision !== originalRevision ||
        initialReads[0].record.value !== 'Original value' ||
        initialReads[1].record.value !== 'Original value'
      ) {
        throw new Error(
          'Both tabs did not read the same initial record revision'
        );
      }

      var competingWrites = await Promise.all([
        page.evaluate(async function (revision) {
          return window.__gregoirCrossTabRepository.commitBatch({
            operations: [{
              type: 'update',
              collection: 'cross-tab',
              id: 'shared-record',
              expectedRevision: revision,
              record: {
                id: 'shared-record',
                kind: 'test-record',
                value: 'Written by tab one'
              }
            }]
          });
        }, originalRevision),

        secondPage.evaluate(async function (revision) {
          return window.__gregoirCrossTabRepository.commitBatch({
            operations: [{
              type: 'update',
              collection: 'cross-tab',
              id: 'shared-record',
              expectedRevision: revision,
              record: {
                id: 'shared-record',
                kind: 'test-record',
                value: 'Written by tab two'
              }
            }]
          });
        }, originalRevision)
      ]);

      var successful = competingWrites.filter(function (result) {
        return result.ok === true;
      });

      var rejected = competingWrites.filter(function (result) {
        return result.ok === false;
      });

      var finalReads = await Promise.all([
        page.evaluate(async function () {
          return window.__gregoirCrossTabRepository.get(
            'cross-tab',
            'shared-record'
          );
        }),

        secondPage.evaluate(async function () {
          return window.__gregoirCrossTabRepository.get(
            'cross-tab',
            'shared-record'
          );
        })
      ]);


      var result = {
        successfulWrites: successful.length,
        rejectedWrites: rejected.length,
        rejectionReasons: rejected.map(function (item) {
          return item.reason;
        }),
        winningRevision: successful.length
          ? successful[0].results[0].revision
          : null,
        originalRevision: originalRevision,
        firstTabValue: finalReads[0].record.value,
        secondTabValue: finalReads[1].record.value,
        firstTabRevision: finalReads[0].revision,
        secondTabRevision: finalReads[1].revision,
        pageErrors: secondPageErrors
      };

      assert.strictEqual(result.successfulWrites, 1);
      assert.strictEqual(result.rejectedWrites, 1);

      assert.deepStrictEqual(
        result.rejectionReasons,
        ['revision-conflict']
      );

      assert.notStrictEqual(
        result.winningRevision,
        result.originalRevision
      );

      assert.strictEqual(
        result.firstTabValue,
        result.secondTabValue
      );

      assert.strictEqual(
        result.firstTabRevision,
        result.secondTabRevision
      );

      assert.ok(
        result.firstTabValue === 'Written by tab one' ||
        result.firstTabValue === 'Written by tab two'
      );

      assert.deepStrictEqual(result.pageErrors, []);

    } finally {
      if (secondPage) {
        await closeRepository(secondPage);
      }

      await closeRepository(page);

      if (secondPage) {
        await secondPage.close();
      }

      await deleteDatabase();
    }
  });

  
  await check('IndexedDB backend recovers after a blocked upgrade and shares records across instances', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-indexeddb-upgrade-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var heldDatabase = await new Promise(function (resolve, reject) {
        var request = window.indexedDB.open(databaseName, 1);

        request.onupgradeneeded = function () {
          request.result.createObjectStore('records');
        };

        request.onsuccess = function () {
          resolve(request.result);
        };

        request.onerror = function () {
          reject(
            request.error ||
            new Error('Initial database could not be opened')
          );
        };
      });

      await new Promise(function (resolve, reject) {
        var transaction = heldDatabase.transaction(
          ['records'],
          'readwrite'
        );

        transaction.objectStore('records').put(
          'preserved value',
          'seed'
        );

        transaction.oncomplete = resolve;

        transaction.onabort = function () {
          reject(
            transaction.error ||
            new Error('Initial database write was aborted')
          );
        };
      });

      var firstStorage = window.Gregoir.indexedDBStorage.create(
        window,
        {
          databaseName: databaseName,
          storeName: 'records',
          version: 2
        }
      );

      var blockedRejected = false;

      try {
        await firstStorage.getItem('seed');
      } catch (error) {
        blockedRejected =
          /opening was blocked/.test(error.message);
      }

      heldDatabase.close();

      var recoveredValue = await firstStorage.getItem('seed');

      var secondStorage = window.Gregoir.indexedDBStorage.create(
        window,
        {
          databaseName: databaseName,
          storeName: 'records',
          version: 2
        }
      );

      await firstStorage.setItem(
        'shared-record',
        'written by first instance'
      );

      var readBySecondInstance = await secondStorage.getItem(
        'shared-record'
      );

      await secondStorage.setItem(
        'second-record',
        'written by second instance'
      );

      var readByFirstInstance = await firstStorage.getItem(
        'second-record'
      );

      return {
        blockedRejected: blockedRejected,
        recoveredValue: recoveredValue,
        readBySecondInstance: readBySecondInstance,
        readByFirstInstance: readByFirstInstance
      };
    });

    assert.strictEqual(result.blockedRejected, true);

    assert.strictEqual(
      result.recoveredValue,
      'preserved value'
    );

    assert.strictEqual(
      result.readBySecondInstance,
      'written by first instance'
    );

    assert.strictEqual(
      result.readByFirstInstance,
      'written by second instance'
    );
  });
  
  await check('conversation archive remains opt-in and supports exact-text conversations', async function (page) {
    var enable = page.locator('#archive-enable');

    assert.strictEqual(await enable.isVisible(), true);
    assert.strictEqual(
      await page.locator('#archive-ready').isVisible(),
      false
    );

    await enable.click();

    await page.waitForFunction(function () {
      var element = document.getElementById('archive-ready');
      return element && !element.hidden;
    });

    await page.locator('#archive-new-title').fill('Archive browser test');
    await page.locator('#archive-new-submit').click();

    await page.locator('#archive-detail').waitFor({
      state: 'visible'
    });

    assert.strictEqual(
      await page.locator('#archive-detail').isVisible(),
      true
    );
    
    assert.strictEqual(
      (await page.locator('#archive-detail-title').textContent()).trim(),
      'Archive browser test'
    );

    assert.strictEqual(
      await page.locator('.archive-conversation-open').count(),
      1
    );    

    await page.locator('#archive-participant-name').fill('Alex');
    await page.locator('#archive-participant-kind').selectOption('third_party');
    await page.locator('#archive-participant-submit').click();

    await page.waitForFunction(function() {
      var data = JSON.parse(localStorage.getItem('gregoir.v1'));
      var select = document.getElementById('archive-author');
      
      return data &&
        data.conversations &&
        data.conversations[0] &&
        data.conversations[0].participants.length === 1 &&
        select &&
        Array.prototype.some.call(select.options, function(option) {
          return option.value.indexOf('participant:') === 0;
        });
    });
    
    assert.strictEqual(
      (await page.locator('.archive-participant').first().textContent()).trim(),
      'Alex · third party'
    );

    var participantId = await page.evaluate(function () {
      var data = JSON.parse(localStorage.getItem('gregoir.v1'));
      return data.conversations[0].participants[0].id;
    });

    assert.ok(participantId);

    await page.locator('#archive-author').selectOption(
      'participant:' + participantId
    );

    var exactText = '  Original message text\nwith a second line  ';

    await page.locator('#archive-message-text').fill(exactText);
    await page.locator('#archive-message-submit').click();

    await page.waitForFunction(function () {
      var data = JSON.parse(localStorage.getItem('gregoir.v1'));

      return data &&
        data.messages &&
        data.messages.length === 1;
    });

    assert.strictEqual(
      await page.locator('.archive-message-text').count(),
      1
    );

    assert.strictEqual(
      await page.locator('.archive-message-text').first().textContent(),
      exactText
    );

    var saved = await savedData(page);

    assert.strictEqual(saved.schemaVersion, 3);
    assert.strictEqual(saved.conversations.length, 1);
    assert.strictEqual(saved.conversations[0].participants.length, 1);
    assert.strictEqual(saved.messages.length, 1);
    assert.strictEqual(saved.messages[0].text, exactText);
    assert.strictEqual(
      saved.messages[0].author.participantId,
      participantId
    );
    assert.strictEqual(saved.messages[0].timestamp, null);
    assert.strictEqual(saved.messages[0].timestampStatus, 'unknown');

    assert.strictEqual(saved.memories.length, 0);
    assert.strictEqual(saved.memorySources.length, 0);
    assert.strictEqual(saved.memoryRelations.length, 0);
  });

  await check('conversation archive normalises supplied message times and preserves timezone metadata', async function (page) {
    await page.locator('#archive-enable').click();

    await page.waitForFunction(function () {
      var element = document.getElementById('archive-ready');
      return element && !element.hidden;
    });

    await page.locator('#archive-new-title').fill(
      'Timestamp normalisation test'
    );
    await page.locator('#archive-new-submit').click();

    await page.locator('#archive-detail').waitFor({
      state: 'visible'
    });

    await page.locator('#archive-author').selectOption('system');

    var originalTimestamp = '2026-12-15T14:30';

    await page.locator('#archive-message-time').fill(
      originalTimestamp
    );

    await page.locator('#archive-message-text').fill(
      'System message with a supplied local time'
    );

    var expected = await page.evaluate(function () {
      var input = document.getElementById('archive-message-time').value;
      var date = new Date(input);
      var minutes = -date.getTimezoneOffset();
      var sign = minutes >= 0 ? '+' : '-';
      var absolute = Math.abs(minutes);

      return {
        timestamp: date.toISOString(),
        timezone:
          sign +
          String(Math.floor(absolute / 60)).padStart(2, '0') +
          ':' +
          String(absolute % 60).padStart(2, '0')
      };
    });

    await page.locator('#archive-message-submit').click();

    await page.waitForFunction(function () {
      var data = JSON.parse(localStorage.getItem('gregoir.v1'));

      return data &&
        data.messages &&
        data.messages.length === 1;
    });

    var saved = await savedData(page);
    var message = saved.messages[0];

    assert.strictEqual(message.text,
      'System message with a supplied local time'
    );

    assert.strictEqual(message.author.kind, 'system');
    assert.strictEqual(message.author.participantId, null);
    assert.strictEqual(message.author.attribution, 'assistant');

    assert.strictEqual(
      message.originalTimestamp,
      originalTimestamp
    );

    assert.strictEqual(
      message.timestamp,
      expected.timestamp
    );

    assert.strictEqual(message.timestampPrecision, 'minute');

    assert.strictEqual(
      message.sourceTimezone,
      expected.timezone
    );

    assert.strictEqual(message.timestampStatus, 'normalised');

    assert.strictEqual(
      (await page.locator('.archive-message-author').first().textContent()).trim(),
      'System'
    );

    assert.ok(
      (await page.locator('.archive-message-meta').first().textContent())
        .indexOf('Recorded time:') !== -1
    );
  });
  
  await check('ChatGPT archive import previews, confirms and skips previously imported conversations', async function (page) {
    await page.locator('#archive-enable').click();

    await page.waitForFunction(function () {
      var element = document.getElementById('archive-ready');
      return element && !element.hidden;
    });

    var exportData = [{
      id: 'browser-import-conversation',
      title: 'Browser import test',
      mapping: {
        user_node: {
          id: 'user_node',
          parent: null,
          children: ['assistant_node'],
          message: {
            id: 'browser-import-user',
            author: { role: 'user' },
            create_time: 1760000001,
            content: {
              content_type: 'text',
              parts: ['Original imported user message']
            }
          }
        },
        assistant_node: {
          id: 'assistant_node',
          parent: 'user_node',
          children: [],
          message: {
            id: 'browser-import-assistant',
            author: { role: 'assistant' },
            create_time: 1760000002,
            content: {
              content_type: 'text',
              parts: ['Original imported assistant message']
            }
          }
        }
      }
    }];

    var file = {
      name: 'conversations.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(exportData))
    };

    var fileInput = page.locator('#archive-import-file');

    await fileInput.setInputFiles(file);

    await page.waitForFunction(function () {
      var preview = document.getElementById('archive-import-preview');
      var summary = document.getElementById('archive-import-summary');
      var confirm = document.getElementById('archive-import-confirm');

      return preview &&
        !preview.hidden &&
        summary &&
        summary.textContent.indexOf('Ready to import') !== -1 &&
        confirm &&
        !confirm.hidden;
    });

    var beforeConfirmation = await savedData(page);

    assert.strictEqual(beforeConfirmation.conversations.length, 0);
    assert.strictEqual(beforeConfirmation.messages.length, 0);

    await page.locator('#archive-import-confirm').click();

    await page.waitForFunction(function () {
      var data = JSON.parse(localStorage.getItem('gregoir.v1'));

      return data &&
        data.conversations &&
        data.conversations.length === 1 &&
        data.messages &&
        data.messages.length === 2;
    });

    var imported = await savedData(page);

    assert.strictEqual(imported.conversations[0].title, 'Browser import test');
    assert.strictEqual(imported.messages[0].text, 'Original imported user message');
    assert.strictEqual(imported.messages[1].text, 'Original imported assistant message');

    assert.strictEqual(imported.memories.length, 0);
    assert.strictEqual(imported.memorySources.length, 0);
    assert.strictEqual(imported.memoryRelations.length, 0);

    await fileInput.setInputFiles(file);

    await page.waitForFunction(function () {
      var summary = document.getElementById('archive-import-summary');

      return summary &&
        summary.textContent.indexOf('already been imported') !== -1;
    });

    var afterDuplicate = await savedData(page);

    assert.strictEqual(afterDuplicate.conversations.length, 1);
    assert.strictEqual(afterDuplicate.messages.length, 2);

    assert.strictEqual(
      await fileInput.evaluate(function (input) {
        return input.value;
      }),
      '',
      'A rejected duplicate import should clear the selected filename'
    );

    await fileInput.setInputFiles(file);

    await page.waitForFunction(function () {
      var summary = document.getElementById('archive-import-summary');

      return summary &&
        summary.textContent.indexOf('already been imported') !== -1;
    });

    var afterRetry = await savedData(page);

    assert.strictEqual(afterRetry.conversations.length, 1);
    assert.strictEqual(afterRetry.messages.length, 2);
  });

  await check('cancelling a pending ChatGPT archive import prevents a stale file read from reopening its preview', async function (page) {
    await page.locator('#archive-enable').click();

    await page.waitForFunction(function () {
      var element = document.getElementById('archive-ready');
      return element && !element.hidden;
    });

    await page.evaluate(function () {
      window.__pendingArchiveFileReader = null;

      window.FileReader = function () {
        window.__pendingArchiveFileReader = this;

        this.readAsText = function () {
          // Hold the read until the test explicitly completes it.
        };
      };
    });

    var file = {
      name: 'pending-conversations.json',
      mimeType: 'application/json',
      buffer: Buffer.from('[]')
    };

    await page.locator('#archive-import-file').setInputFiles(file);

    await page.waitForFunction(function () {
      return window.__pendingArchiveFileReader &&
        typeof window.__pendingArchiveFileReader.onload === 'function';
    });

    var duringRead = await page.evaluate(function () {
      return {
        previewVisible:
          !document.getElementById('archive-import-preview').hidden,
        confirmHidden:
          document.getElementById('archive-import-confirm').hidden
      };
    });

    assert.strictEqual(duringRead.previewVisible, true);
    assert.strictEqual(duringRead.confirmHidden, true);

    await page.locator('#archive-import-cancel').click();

    var afterCancel = await page.evaluate(function () {
      return {
        previewHidden:
          document.getElementById('archive-import-preview').hidden,
        summary:
          document.getElementById('archive-import-summary').textContent,
        status:
          document.getElementById('archive-status').textContent
      };
    });

    assert.strictEqual(afterCancel.previewHidden, true);
    assert.strictEqual(afterCancel.summary, '');
    assert.ok(afterCancel.status.indexOf('Import cancelled') !== -1);

    await page.evaluate(function () {
      var reader = window.__pendingArchiveFileReader;

      reader.result = '[]';
      reader.onload();
    });

    var afterStaleRead = await page.evaluate(function () {
      return {
        previewHidden:
          document.getElementById('archive-import-preview').hidden,
        summary:
          document.getElementById('archive-import-summary').textContent,
        status:
          document.getElementById('archive-status').textContent
      };
    });

    assert.strictEqual(afterStaleRead.previewHidden, true);
    assert.strictEqual(afterStaleRead.summary, '');
    assert.ok(afterStaleRead.status.indexOf('Import cancelled') !== -1);

    var saved = await savedData(page);

    assert.strictEqual(
      (saved.conversations || []).length,
      0
    );

    assert.strictEqual(
      (saved.messages || []).length,
      0
    );
  });

  await check('cancelling ChatGPT archive import during store validation prevents a stale validation result from reopening its preview', async function (page) {
    await page.locator('#archive-enable').click();

    await page.waitForFunction(function () {
      var element = document.getElementById('archive-ready');
      return element && !element.hidden;
    });

    await page.evaluate(function () {
      window.__pendingArchiveInspectionResolve = null;

      var archiveService = window.Gregoir.archiveService;

      archiveService.inspectConversationImport = function () {
        return new Promise(function (resolve) {
          window.__pendingArchiveInspectionResolve = resolve;
        });
      };
    });

    var exportData = [{
      id: 'pending-validation-conversation',
      title: 'Pending validation test',
      mapping: {
        user_node: {
          id: 'user_node',
          parent: null,
          children: ['assistant_node'],
          message: {
            id: 'pending-validation-user',
            author: { role: 'user' },
            create_time: 1760000001,
            content: {
              content_type: 'text',
              parts: ['Message awaiting store validation']
            }
          }
        },
        assistant_node: {
          id: 'assistant_node',
          parent: 'user_node',
          children: [],
          message: {
            id: 'pending-validation-assistant',
            author: { role: 'assistant' },
            create_time: 1760000002,
            content: {
              content_type: 'text',
              parts: ['Reply awaiting store validation']
            }
          }
        }
      }
    }];

    await page.locator('#archive-import-file').setInputFiles({
      name: 'pending-validation-conversations.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(exportData))
    });

    await page.waitForFunction(function () {
      return typeof window.__pendingArchiveInspectionResolve ===
        'function';
    });

    var duringValidation = await page.evaluate(function () {
      return {
        previewVisible:
          !document.getElementById('archive-import-preview').hidden,
        confirmHidden:
          document.getElementById('archive-import-confirm').hidden
      };
    });

    assert.strictEqual(duringValidation.previewVisible, true);
    assert.strictEqual(duringValidation.confirmHidden, true);

    await page.locator('#archive-import-cancel').click();

    var afterCancel = await page.evaluate(function () {
      return {
        previewHidden:
          document.getElementById('archive-import-preview').hidden,
        summary:
          document.getElementById('archive-import-summary').textContent,
        status:
          document.getElementById('archive-status').textContent
      };
    });

    assert.strictEqual(afterCancel.previewHidden, true);
    assert.strictEqual(afterCancel.summary, '');
    assert.ok(afterCancel.status.indexOf('Import cancelled') !== -1);

    await page.evaluate(function () {
      window.__pendingArchiveInspectionResolve({
        ok: true,
        stats: {
          estimatedStorageBytes: 1024
        }
      });

      return Promise.resolve().then(function () {
        return Promise.resolve();
      });
    });

    var afterStaleValidation = await page.evaluate(function () {
      return {
        previewHidden:
          document.getElementById('archive-import-preview').hidden,
        summary:
          document.getElementById('archive-import-summary').textContent,
        confirmHidden:
          document.getElementById('archive-import-confirm').hidden,
        status:
          document.getElementById('archive-status').textContent
      };
    });

    assert.strictEqual(afterStaleValidation.previewHidden, true);
    assert.strictEqual(afterStaleValidation.summary, '');
    assert.strictEqual(afterStaleValidation.confirmHidden, true);
    assert.ok(
      afterStaleValidation.status.indexOf('Import cancelled') !== -1
    );

    var saved = await savedData(page);

    assert.strictEqual(
      (saved.conversations || []).length,
      0
    );

    assert.strictEqual(
      (saved.messages || []).length,
      0
    );
  });


  await check('selecting no replacement file invalidates a pending ChatGPT archive read', async function (page) {
    await page.locator('#archive-enable').click();

    await page.waitForFunction(function () {
      var element = document.getElementById('archive-ready');
      return element && !element.hidden;
    });

    await page.evaluate(function () {
      window.__pendingArchiveFileReader = null;

      window.FileReader = function () {
        window.__pendingArchiveFileReader = this;

        this.readAsText = function () {};
      };
    });

    await page.locator('#archive-import-file').setInputFiles({
      name: 'first-pending-import.json',
      mimeType: 'application/json',
      buffer: Buffer.from('[]')
    });

    await page.waitForFunction(function () {
      return window.__pendingArchiveFileReader &&
        typeof window.__pendingArchiveFileReader.onload === 'function';
    });

    await page.evaluate(function () {
      var input = document.getElementById('archive-import-file');

      input.value = '';
      input.dispatchEvent(new Event('change', {
        bubbles: true
      }));
    });

    var afterEmptySelection = await page.evaluate(function () {
      return {
        previewHidden:
          document.getElementById('archive-import-preview').hidden,
        summary:
          document.getElementById('archive-import-summary').textContent
      };
    });

    assert.strictEqual(afterEmptySelection.previewHidden, true);
    assert.strictEqual(afterEmptySelection.summary, '');

    await page.evaluate(function () {
      var reader = window.__pendingArchiveFileReader;

      reader.result = '[]';
      reader.onload();
    });

    var afterStaleRead = await page.evaluate(function () {
      return {
        previewHidden:
          document.getElementById('archive-import-preview').hidden,
        summary:
          document.getElementById('archive-import-summary').textContent,
        status:
          document.getElementById('archive-status').textContent
      };
    });

    assert.strictEqual(afterStaleRead.previewHidden, true);
    assert.strictEqual(afterStaleRead.summary, '');

    var saved = await savedData(page);

    assert.strictEqual((saved.conversations || []).length, 0);
    assert.strictEqual((saved.messages || []).length, 0);
  });

  await check('synchronous archive import inspection errors are handled safely', async function (page) {
    await page.locator('#archive-enable').click();

    await page.waitForFunction(function () {
      var element = document.getElementById('archive-ready');
      return element && !element.hidden;
    });

    await page.evaluate(function () {
      window.Gregoir.archiveService.inspectConversationImport =
        function () {
          throw new Error('Simulated synchronous inspection failure');
        };
    });

    var exportData = [{
      id: 'sync-inspection-failure-conversation',
      title: 'Synchronous inspection failure test',
      mapping: {
        user_node: {
          id: 'user_node',
          parent: null,
          children: ['assistant_node'],
          message: {
            id: 'sync-inspection-user',
            author: { role: 'user' },
            create_time: 1760000001,
            content: {
              content_type: 'text',
              parts: ['Test user message']
            }
          }
        },
        assistant_node: {
          id: 'assistant_node',
          parent: 'user_node',
          children: [],
          message: {
            id: 'sync-inspection-assistant',
            author: { role: 'assistant' },
            create_time: 1760000002,
            content: {
              content_type: 'text',
              parts: ['Test assistant message']
            }
          }
        }
      }
    }];

    await page.locator('#archive-import-file').setInputFiles({
      name: 'sync-inspection-failure.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(exportData))
    });

    await page.waitForFunction(function () {
      var status = document.getElementById('archive-status');

      return status &&
        status.textContent.indexOf('Import validation failed') !== -1;
    });

    var result = await page.evaluate(function () {
      return {
        previewHidden:
          document.getElementById('archive-import-preview').hidden,
        summary:
          document.getElementById('archive-import-summary').textContent,
        confirmHidden:
          document.getElementById('archive-import-confirm').hidden,
        status:
          document.getElementById('archive-status').textContent
      };
    });

    assert.strictEqual(result.previewHidden, false);
    assert.ok(
      result.summary.indexOf('preview could not be verified') !== -1
    );
    assert.strictEqual(result.confirmHidden, true);
    assert.ok(
      result.status.indexOf('Import validation failed') !== -1
    );

    var saved = await savedData(page);

    assert.strictEqual((saved.conversations || []).length, 0);
    assert.strictEqual((saved.messages || []).length, 0);
  });

  await check('invalid schema v3 archive is rejected without replacing current data', async function (page) {
    await saveText(page, 'Existing data must survive invalid archive');

    var before = await page.evaluate(function () {
      return localStorage.getItem('gregoir.v1');
    });

    var invalidArchive = {
      schemaVersion: 3,
      entries: [],
      learned: {},
      customRooms: [],
      ask: {
        aliases: [],
        boosts: {},
        unanswered: []
      },
      conversations: [
        {
          id: 'con_invalid_test',
          title: null,
          origin: {
            type: 'gregoir_native',
            sourceId: null,
            label: null
          },
          status: 'active',
          participants: [],
          createdAt: null,
          updatedAt: null,
          receivedAt: '2026-11-28T12:00:00.000Z',
          governance: {}
        }
      ],
      messages: [
        {
          id: 'msg_invalid_test',
          conversationId: 'conversation_does_not_exist',
          sequence: 0,
          role: null,
          author: {
            kind: 'unknown',
            participantId: null,
            attribution: 'unknown'
          },
          text: 'This message has an invalid conversation reference',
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
        }
      ],
      memories: [],
      memorySources: [],
      memoryRelations: []
    };

    var result = await page.evaluate(function (payload) {
      return new Promise(function (resolve) {
        var file = new File(
          [JSON.stringify(payload)],
          'invalid-archive.json',
          { type: 'application/json' }
        );

        window.Gregoir.store.importJSON(file, function (ok) {
          resolve({
            ok: ok,
            raw: localStorage.getItem('gregoir.v1')
          });
        });
      });
    }, invalidArchive);

    assert.strictEqual(result.ok, false);
    assert.strictEqual(
      result.raw,
      before,
      'Rejected archive must not replace or alter the existing dataset'
    );
  });

  await check('downloaded recovery copy can restore the complete previous state', async function (page) {
    var original = {
      schemaVersion: 2,
      entries: [
        {
          id: 'drill-original',
          text: 'Original memory must return',
          room: 'notes',
          created: '2026-10-01T10:00:00.000Z',
          hasTime: false,
          done: false,
          pinned: false,
          tags: []
        }
      ],
      learned: {
        originalTerm: 4
      },
      customRooms: [
        {
          id: 'custom_drill',
          name: 'Drill room',
          icon: 'book'
        }
      ],
      ask: {
        aliases: [['gp', 'doctor']],
        boosts: {},
        unanswered: [
          {
            q: 'Where was the original appointment?',
            at: '2026-10-01'
          }
        ]
      },
      conversations: [],
      messages: [],
      memories: [],
      memorySources: [],
      memoryRelations: []
    };

    var originalRaw = JSON.stringify(original);

    await page.evaluate(function (raw) {
      localStorage.setItem('gregoir.v1', raw);
    }, originalRaw);

    await page.reload({ waitUntil: 'load' });

    var replacement = {
      schemaVersion: 1,
      entries: [
        {
          id: 'drill-replacement',
          text: 'Replacement memory',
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
    };

    await page.locator('#file-import').setInputFiles({
      name: 'replacement-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(replacement))
    });

    assert.strictEqual(
      await page.locator('.app-dialog').isVisible(),
      true
    );

    await page.locator('.app-dialog-ok').click();

    await page.waitForFunction(function () {
      var data = JSON.parse(localStorage.getItem('gregoir.v1') || '{}');

      return data.entries &&
        data.entries.length === 1 &&
        data.entries[0].id === 'drill-replacement';
    });

    assert.strictEqual(
      await page.locator('.recovery-copy-item').count(),
      1
    );

    var downloadPromise = page.waitForEvent('download');

    await page.locator('.recovery-copy-download').click();

    var download = await downloadPromise;
    var recoveryPath = await download.path();

    assert.ok(recoveryPath);

    assert.strictEqual(
      fs.readFileSync(recoveryPath, 'utf8'),
      originalRaw
    );

    await page.locator('#file-import').setInputFiles(recoveryPath);

    assert.strictEqual(
      await page.locator('.app-dialog').isVisible(),
      true
    );

    await page.locator('.app-dialog-ok').click();

    await page.waitForFunction(function () {
      var data = JSON.parse(localStorage.getItem('gregoir.v1') || '{}');

      return data.entries &&
        data.entries.length === 1 &&
        data.entries[0].id === 'drill-original';
    });

    var restored = await savedData(page);

    assert.strictEqual(restored.entries.length, 1);
    assert.strictEqual(
      restored.entries[0].text,
      'Original memory must return'
    );
    assert.strictEqual(restored.learned.originalTerm, 4);
    assert.strictEqual(restored.customRooms.length, 1);
    assert.strictEqual(restored.customRooms[0].name, 'Drill room');
    assert.strictEqual(restored.ask.aliases[0][0], 'gp');
    assert.strictEqual(restored.ask.unanswered.length, 1);
    assert.strictEqual(
      restored.ask.unanswered[0].q,
      'Where was the original appointment?'
    );
  });

  await check('malformed JSON browser restore preserves every existing data domain', async function (page) {
    await page.evaluate(function () {
      localStorage.setItem('gregoir.v1', JSON.stringify({
        schemaVersion: 1,
        entries: [
          {
            id: 'existing',
            text: 'Existing memory must survive invalid restore',
            room: 'notes'
          }
        ],
        learned: {
          example: 3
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
              existing: 2
            }
          },
          unanswered: [
            {
              q: 'Who was that?',
              at: '2026-01-01'
            }
          ]
        }
      }));
    });

    await page.reload({ waitUntil: 'load' });

    var beforeRaw = await page.evaluate(function () {
      return localStorage.getItem('gregoir.v1');
    });

    var beforeData = await savedData(page);

    await page.locator('#file-import').setInputFiles({
      name: 'malformed-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"schemaVersion":1,"entries":[')
    });

    assert.strictEqual(
      await page.locator('.app-dialog').isVisible(),
      true
    );

    await page.locator('.app-dialog-ok').click();

    await page.waitForFunction(function () {
      return !document.querySelector('.app-dialog').open;
    });

    await page.waitForFunction(function () {
      var bubble = document.getElementById('bubble');

      return bubble &&
        bubble.textContent.includes(
          'existing saved data has been kept'
        );
    });

    assert.strictEqual(
      await page.evaluate(function () {
        return localStorage.getItem('gregoir.v1');
      }),
      beforeRaw,
      'Malformed JSON must not change the original persisted record'
    );

    var persistedData = await savedData(page);

    assert.deepStrictEqual(
      persistedData,
      beforeData,
      'Every persisted data domain must remain unchanged'
    );

    var inMemoryData = await page.evaluate(function () {
      return JSON.parse(
        JSON.stringify(window.Gregoir.store.data())
      );
    });

    delete inMemoryData.roomRepairSaveFailed;

    assert.deepStrictEqual(
      inMemoryData,
      beforeData,
      'Every in-memory data domain must remain unchanged'
    );
  });
  
  await check('duplicate IDs in a browser restore preserve existing data', async function (page) {
    await saveText(page, 'Existing memory must survive');

    var before = await page.evaluate(function () {
      return localStorage.getItem('gregoir.v1');
    });

    var backup = {
      entries: [
        { id: 'duplicate', text: 'First entry', room: 'notes' },
        { id: 'duplicate', text: 'Second entry', room: 'notes' }
      ]
    };

    await page.locator('#file-import').setInputFiles({
      name: 'duplicate-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(backup))
    });

    await page.locator('.app-dialog-ok').click();

    await page.waitForFunction(function () {
      return !document.querySelector('.app-dialog').open;
    });

    assert.strictEqual(
      await page.evaluate(function () {
        return localStorage.getItem('gregoir.v1');
      }),
      before
    );

    var data = await savedData(page);

    assert.strictEqual(data.entries.length, 1);
    assert.strictEqual(
      data.entries[0].text,
      'Existing memory must survive'
    );
  });

  await check('unsupported schema version in browser restore preserves existing data', async function (page) {
    await saveText(page, 'Schema protection memory');

    var before = await page.evaluate(function () {
      return localStorage.getItem('gregoir.v1');
    });

    var backup = {
      schemaVersion: 999,
      entries: [
        { id: 'future', text: 'Future memory', room: 'notes' }
      ]
    };

    await page.locator('#file-import').setInputFiles({
      name: 'future-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(backup))
    });

    await page.locator('.app-dialog-ok').click();

    await page.waitForFunction(function () {
      return !document.querySelector('.app-dialog').open;
    });

    assert.strictEqual(
      await page.evaluate(function () {
        return localStorage.getItem('gregoir.v1');
      }),
      before
    );

    var data = await savedData(page);

    assert.strictEqual(data.entries.length, 1);
    assert.strictEqual(
      data.entries[0].text,
      'Schema protection memory'
    );
  });

  await check('cancelling browser restore leaves existing memories untouched', async function (page) {
    await saveText(page, 'Memory must remain after cancellation');

    var before = await page.evaluate(function () {
      return localStorage.getItem('gregoir.v1');
    });

    await page.locator('#file-import').setInputFiles({
      name: 'cancelled-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({
        entries: [
          { id: 'replacement', text: 'Must not be imported', room: 'notes' }
        ]
      }))
    });

    await page.locator('.app-dialog-cancel').click();

    assert.strictEqual(
      await page.evaluate(function () {
        return localStorage.getItem('gregoir.v1');
      }),
      before
    );
  });

  await check('browser restore refuses to overwrite data changed by another tab', async function (page) {
    await saveText(page, 'Original tab memory');

    var externalData = JSON.stringify({
      schemaVersion: 1,
      entries: [
        { id: 'external', text: 'Memory saved elsewhere', room: 'notes' }
      ],
      learned: {},
      customRooms: [],
      ask: { aliases: [], boosts: {}, unanswered: [] }
    });

    await page.locator('#file-import').setInputFiles({
      name: 'stale-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({
        entries: [
          { id: 'replacement', text: 'Stale replacement', room: 'notes' }
        ]
      }))
    });

    await page.evaluate(function (raw) {
      localStorage.setItem('gregoir.v1', raw);
    }, externalData);

    await page.locator('.app-dialog-ok').click();

    await page.waitForFunction(function () {
      return !document.querySelector('.app-dialog').open;
    });

    assert.strictEqual(
      await page.evaluate(function () {
        return localStorage.getItem('gregoir.v1');
      }),
      externalData
    );

    var data = await savedData(page);

    assert.strictEqual(data.entries[0].id, 'external');
    assert.strictEqual(data.entries[0].text, 'Memory saved elsewhere');
  });

  await check('browser restore rejects oversized files without changing existing data', async function (page) {
    await saveText(page, 'Oversized import protection memory');

    var before = await page.evaluate(function () {
      return localStorage.getItem('gregoir.v1');
    });

    await page.locator('#file-import').setInputFiles({
      name: 'oversized-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.alloc(5 * 1024 * 1024 + 1, 32)
    });

    assert.strictEqual(
      await page.locator('.app-dialog').isVisible(),
      false
    );

    assert.strictEqual(
      await page.evaluate(function () {
        return localStorage.getItem('gregoir.v1');
      }),
      before
    );

    assert.ok(
      (await page.locator('#bubble').textContent())
        .includes('larger than 5 MB')
    );
  });

  await check('corrupt startup data is preserved and downloadable without being overwritten', async function (page) {
    var originalRaw = '{"entries": [this is deliberately corrupt';

    await page.evaluate(function (raw) {
      localStorage.setItem('gregoir.v1', raw);
    }, originalRaw);

    await page.reload({ waitUntil: 'load' });

    assert.strictEqual(
      await page.locator('.app-dialog').isVisible(),
      true
    );

    await page.locator('.app-dialog-ok').click();

    assert.strictEqual(
      await page.locator('#recovery-panel').isVisible(),
      true
    );

    assert.strictEqual(
      await page.evaluate(function () {
        return localStorage.getItem('gregoir.v1');
      }),
      originalRaw
    );

    var downloadPromise = page.waitForEvent('download');

    await page.locator('#btn-recovery-export').click();

    var download = await downloadPromise;
    var downloadPath = await download.path();

    assert.ok(downloadPath);

    var recoveryMessage = await page.locator('#bubble').textContent();

    assert.ok(recoveryMessage.includes("can't confirm the file was saved"));
    assert.ok(recoveryMessage.includes('keep a copy outside this browser'));

    assert.strictEqual(
      require('node:fs').readFileSync(downloadPath, 'utf8'),
      originalRaw
    );

    assert.strictEqual(
      await page.evaluate(function () {
        return localStorage.getItem('gregoir.v1');
      }),
      originalRaw
    );
  });

  await check('protected recovery limit preserves original data and offers original download', async function (page) {
    var originalRaw = '{"entries": [this is deliberately corrupt';

    await page.evaluate(function (raw) {
      localStorage.setItem('gregoir.v1', raw);

      for (var i = 1; i <= 9; i++) {
        localStorage.setItem(
          'gregoir.v1.corrupt.' + (1000 + i),
          'existing-corrupt-' + i
        );
      }

      localStorage.setItem(
        'gregoir.v1.recovery.legacy',
        'legacy-protected-copy'
      );
    }, originalRaw);

    await page.reload({ waitUntil: 'load' });

    var notice = await page.locator('.app-dialog-text').textContent();

    assert.ok(notice.includes('protected recovery-copy limit'));
    assert.ok(notice.includes('Existing copies were not deleted'));
    assert.ok(notice.includes('Download original data'));

    await page.locator('.app-dialog-ok').click();

    assert.ok(
      (await page.locator('#bubble').textContent())
        .includes('protected recovery-copy limit')
    );

    assert.strictEqual(
      await page.locator('#btn-original-recovery-export').isVisible(),
      true
    );

    assert.strictEqual(
      await page.locator('.recovery-copy-item').count(),
      10
    );

    assert.strictEqual(
      await page.evaluate(function () {
        return localStorage.getItem('gregoir.v1');
      }),
      originalRaw
    );

    var downloadPromise = page.waitForEvent('download');

    await page.locator('#btn-original-recovery-export').click();

    var download = await downloadPromise;
    var downloadPath = await download.path();

    assert.ok(downloadPath);

    assert.strictEqual(
      require('node:fs').readFileSync(downloadPath, 'utf8'),
      originalRaw
    );

    assert.strictEqual(
      await page.evaluate(function () {
        return localStorage.getItem('gregoir.v1');
      }),
      originalRaw
    );
  });
  
  await check('partially rejected startup data preserves the exact original recovery copy', async function (page) {
    var originalRaw = JSON.stringify({
      entries: [
        { id: 'valid', text: 'Readable memory', room: 'notes' },
        null,
        { id: 'another-valid', text: 'Another memory', room: 'notes' }
      ],
      learned: {},
      customRooms: [],
      ask: { aliases: [], boosts: {}, unanswered: [] }
    });

    await page.evaluate(function (raw) {
      localStorage.setItem('gregoir.v1', raw);
    }, originalRaw);

    await page.reload({ waitUntil: 'load' });

    await page.locator('.app-dialog').waitFor({
      state: 'visible'
    });

    assert.strictEqual(
      await page.locator('.app-dialog').isVisible(),
      true
    );

    await page.locator('.app-dialog-ok').click();
    
    var data = await page.evaluate(function () {
      return window.Gregoir.store.data();
    });

    assert.strictEqual(data.entries.length, 2);
    assert.strictEqual(data.entries[0].id, 'valid');
    assert.strictEqual(data.entries[1].id, 'another-valid');

    assert.strictEqual(
      await page.locator('#recovery-panel').isVisible(),
      true
    );

    var downloadPromise = page.waitForEvent('download');

    await page.locator('#btn-recovery-export').click();

    var download = await downloadPromise;
    var downloadPath = await download.path();

    assert.ok(downloadPath);

    assert.strictEqual(
      require('node:fs').readFileSync(downloadPath, 'utf8'),
      originalRaw
    );
  });

  await check('storage access failure blocks saving and restoring without attempting writes', async function (page) {
    await page.addInitScript(function () {
      window.__gregoirWriteAttempts = 0;

      var originalGet = Storage.prototype.getItem;
      var originalSet = Storage.prototype.setItem;

      Storage.prototype.getItem = function (key) {
        if (key === 'gregoir.v1') {
          throw new Error('simulated storage access failure');
        }

        return originalGet.call(this, key);
      };

      Storage.prototype.setItem = function (key, value) {
        if (key === 'gregoir.v1') {
          window.__gregoirWriteAttempts++;
        }

        return originalSet.call(this, key, value);
      };
    });

    await page.reload({ waitUntil: 'load' });

    assert.strictEqual(
      await page.evaluate(function () {
        return window.Gregoir.store.data().storageUnavailable;
      }),
      true
    );

    assert.strictEqual(
      await page.locator('.app-dialog').isVisible(),
      true
    );

    await page.locator('.app-dialog-ok').click();

    await page.locator('#talk-input').fill(
      'This memory must not be saved'
    );

    await page.locator('#send').click();

    assert.strictEqual(
      await page.evaluate(function () {
        return window.Gregoir.store.data().storageUnavailable;
      }),
      true
    );

    assert.strictEqual(
      await page.evaluate(function () {
        return window.__gregoirWriteAttempts;
      }),
      0
    );

    await page.locator('#file-import').setInputFiles({
      name: 'storage-unavailable-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({
        entries: [
          { id: 'replacement', text: 'Must not overwrite', room: 'notes' }
        ]
      }))
    });

    await page.locator('.app-dialog-ok').click();

    await page.waitForFunction(function () {
      return !document.querySelector('.app-dialog').open;
    });

    assert.strictEqual(
      await page.evaluate(function () {
        return window.__gregoirWriteAttempts;
      }),
      0
    );

    assert.strictEqual(
      await page.evaluate(function () {
        return window.Gregoir.store.data().entries.length;
      }),
      0
    );
  });

  await check('quota-style save failure preserves existing data and keeps the composer text', async function (page) {
    await saveText(page, 'Original saved memory');

    var before = await page.evaluate(function () {
      return localStorage.getItem('gregoir.v1');
    });

    await page.evaluate(function () {
      var originalSetItem = Storage.prototype.setItem;

      Storage.prototype.setItem = function (key, value) {
        if (key === 'gregoir.v1') {
          throw new DOMException(
            'Simulated storage quota exceeded',
            'QuotaExceededError'
          );
        }

        return originalSetItem.call(this, key, value);
      };
    });

    var attemptedText = 'This memory must survive a failed save';

    await saveText(page, attemptedText);

    assert.strictEqual(
      await page.evaluate(function () {
        return localStorage.getItem('gregoir.v1');
      }),
      before
    );

    assert.strictEqual(
      await page.locator('#talk-input').inputValue(),
      attemptedText
    );

    var data = await savedData(page);

    assert.strictEqual(data.entries.length, 1);
    assert.strictEqual(
      data.entries[0].text,
      'Original saved memory'
    );

    var saveMessage = await page.locator('#bubble').textContent();

    assert.ok(
      saveMessage.includes('storage may be full'),
      'Quota failures should explain that browser storage may be full'
    );

    assert.ok(
      saveMessage.includes('Copy it somewhere safe'),
      'The user should be told to preserve their unsaved text before retrying'
    );
  });

  await check('quota-style entry edit failure preserves the original memory and explains the problem', async function (page) {
    await saveText(page, 'Original saved memory');

    var before = await page.evaluate(function () {
      return localStorage.getItem('gregoir.v1');
    });

    await page.evaluate(function () {
      var originalSetItem = Storage.prototype.setItem;

      Storage.prototype.setItem = function (key, value) {
        if (key === 'gregoir.v1') {
          throw new DOMException(
            'Simulated storage quota exceeded',
            'QuotaExceededError'
          );
        }

        return originalSetItem.call(this, key, value);
      };

      window.Gregoir.room.open('notes');
    });

    await page.locator('.edit-entry').click();

    await page.locator('#edit-text-' + await page.locator('#room-list li').first().getAttribute('id').then(function (id) {
      return id.replace('gregoir-entry-', '');
    })).fill('This edit must not be saved');

    await page.locator('.edit-save').click();

    var message = await page.locator('.edit-status').textContent();

    assert.ok(
      message.includes('storage may be full'),
      'Entry edits should explain quota failures'
    );

    assert.ok(
      message.includes('original data is unchanged'),
      'Entry edits should explain that the original data remains unchanged'
    );

    assert.strictEqual(
      await page.evaluate(function () {
        return localStorage.getItem('gregoir.v1');
      }),
      before
    );

    var data = await savedData(page);

    assert.strictEqual(data.entries.length, 1);
    assert.strictEqual(data.entries[0].text, 'Original saved memory');

    assert.strictEqual(
      await page.locator('#edit-text-' + await page.locator('#room-list li').first().getAttribute('id').then(function (id) {
        return id.replace('gregoir-entry-', '');
      })).inputValue(),
      'This edit must not be saved'
    );
  });


  await check('room entry tags can be added and cleared through the UI', async function (page) {
    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'ui-tag-entry',
        'Memory for tag testing',
        'notes',
        dateDaysAgo(12),
        false
      )
    ]);

    await page.evaluate(function () {
      window.Gregoir.room.open('notes', 'ui-tag-entry');
    });

    await page.locator('#gregoir-entry-ui-tag-entry .tag-entry').click();
    await page.locator('.app-dialog-field').fill('household, important');
    await page.locator('.app-dialog-ok').click();

    var data = await savedData(page);
    var entry = data.entries.filter(function (item) {
      return item.id === 'ui-tag-entry';
    })[0];

    assert.deepStrictEqual(
      entry.tags,
      ['household', 'important']
    );

    await page.locator('#gregoir-entry-ui-tag-entry .tag-entry').click();
    await page.locator('.app-dialog-field').fill('');
    await page.locator('.app-dialog-ok').click();

    data = await savedData(page);
    entry = data.entries.filter(function (item) {
      return item.id === 'ui-tag-entry';
    })[0];

    assert.deepStrictEqual(entry.tags, []);
  });

  await check('room entry pin controls persist pin and unpin actions', async function (page) {
    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'ui-pin-entry',
        'Memory for pin testing',
        'notes',
        dateDaysAgo(12),
        false
      )
    ]);

    await page.evaluate(function () {
      window.Gregoir.room.open('notes', 'ui-pin-entry');
    });

    var pin = page.locator('#gregoir-entry-ui-pin-entry .pin-entry');

    await pin.click();

    assert.strictEqual(
      await pin.getAttribute('aria-pressed'),
      'true'
    );

    var data = await savedData(page);
    var entry = data.entries.filter(function (item) {
      return item.id === 'ui-pin-entry';
    })[0];

    assert.strictEqual(entry.pinned, true);

    await pin.click();

    assert.strictEqual(
      await pin.getAttribute('aria-pressed'),
      'false'
    );

    data = await savedData(page);
    entry = data.entries.filter(function (item) {
      return item.id === 'ui-pin-entry';
    })[0];

    assert.strictEqual(entry.pinned, false);
  });

  await check('dated room completion controls persist completed state', async function (page) {
    await seedResurfaceEntries(page, [
      {
        id: 'ui-done-entry',
        text: 'Appointment for completion testing',
        room: 'appointments',
        when: new Date(Date.now() + 2 * 86400000).toISOString(),
        hasTime: true,
        amount: null,
        fact: null,
        amounts: null,
        created: dateDaysAgo(1),
        done: false
      }
    ]);

    await page.evaluate(function () {
      window.Gregoir.room.open('appointments', 'ui-done-entry');
    });

    var done = page.locator(
      '#gregoir-entry-ui-done-entry input[aria-label="Done"]'
    );

    await done.check();

    assert.strictEqual(await done.isChecked(), true);

    var data = await savedData(page);
    var entry = data.entries.filter(function (item) {
      return item.id === 'ui-done-entry';
    })[0];

    assert.strictEqual(entry.done, true);
  });

  await check('quota-style restore failure preserves existing saved and in-memory data', async function (page) {
    await saveText(page, 'Original memory before restore');

    var before = await page.evaluate(function () {
      return localStorage.getItem('gregoir.v1');
    });

    await page.evaluate(function () {
      var originalSetItem = Storage.prototype.setItem;

      Storage.prototype.setItem = function (key, value) {
        if (key === 'gregoir.v1') {
          throw new DOMException(
            'Simulated storage quota exceeded',
            'QuotaExceededError'
          );
        }

        return originalSetItem.call(this, key, value);
      };
    });

    await page.locator('#file-import').setInputFiles({
      name: 'replacement-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({
        schemaVersion: 1,
        entries: [{
          id: 'replacement',
          text: 'This replacement must not be saved',
          room: 'notes'
        }],
        learned: {},
        customRooms: [],
        ask: { aliases: [], boosts: {}, unanswered: [] }
      }))
    });

    assert.strictEqual(
      await page.locator('.app-dialog').isVisible(),
      true
    );

    await page.locator('.app-dialog-ok').click();

    await page.waitForFunction(function () {
      return !document.querySelector('.app-dialog').open;
    });

    await page.waitForFunction(function () {
      var bubble = document.getElementById('bubble');
      var toast = document.getElementById('toast');

      var message =
        (bubble ? bubble.textContent : '') + ' ' +
        (toast ? toast.textContent : '');

      return message.includes("couldn't restore");
    });

    assert.strictEqual(
      await page.evaluate(function () {
        return localStorage.getItem('gregoir.v1');
      }),
      before
    );

    var data = await savedData(page);

    assert.strictEqual(data.entries.length, 1);
    assert.strictEqual(
      data.entries[0].text,
      'Original memory before restore'
    );

    var inMemory = await page.evaluate(function () {
      return window.Gregoir.store.data().entries;
    });

    assert.strictEqual(inMemory.length, 1);
    assert.strictEqual(
      inMemory[0].text,
      'Original memory before restore'
    );

    var failureMessage = await page.evaluate(function () {
      return (
        (document.getElementById('bubble') || {}).textContent || ''
      ) + ' ' + (
        (document.getElementById('toast') || {}).textContent || ''
      );
    });

    assert.ok(
      failureMessage.includes("couldn't restore"),
      'Expected the pet bubble or toast to explain the failed restore'
    );

    assert.strictEqual(
      await page.locator('#recovery-panel').isVisible(),
      true,
      'The recovery panel must become visible after a failed restore'
    );

    assert.strictEqual(
      await page.locator('.recovery-copy-item').count(),
      1,
      'The recovery copy created before the failed restore must be listed'
    );

    var recoveryDownloadPromise = page.waitForEvent('download');

    await page.locator('.recovery-copy-download').click();

    var recoveryDownload = await recoveryDownloadPromise;
    var recoveryPath = await recoveryDownload.path();

    assert.ok(recoveryPath);

    assert.strictEqual(
      fs.readFileSync(recoveryPath, 'utf8'),
      before,
      'The exported recovery copy must exactly match the original pre-restore data'
    );
  });
  
  await check('valid browser restore can recover from corrupt startup data', async function (page) {
    var originalRaw = '{"entries": broken';

    await page.evaluate(function (raw) {
      localStorage.setItem('gregoir.v1', raw);
    }, originalRaw);

    await page.reload({ waitUntil: 'load' });

    await page.locator('.app-dialog-ok').click();

    assert.strictEqual(
      await page.locator('#recovery-panel').isVisible(),
      true
    );

    var backup = {
      schemaVersion: 1,
      entries: [
        { id: 'recovered', text: 'Recovered memory', room: 'notes' }
      ],
      learned: {},
      customRooms: [],
      ask: { aliases: [], boosts: {}, unanswered: [] }
    };

    await page.locator('#file-import').setInputFiles({
      name: 'recovery-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(backup))
    });

    await page.locator('.app-dialog-ok').click();

    await page.waitForFunction(function () {
      try {
        var data = JSON.parse(
          localStorage.getItem('gregoir.v1') || '{}'
        );

        return data.entries &&
          data.entries.length === 1 &&
          data.entries[0].id === 'recovered';
      } catch (error) {
        return false;
      }
    });

    var data = await savedData(page);

    assert.strictEqual(data.entries.length, 1);
    assert.strictEqual(data.entries[0].text, 'Recovered memory');

    assert.strictEqual(
      await page.evaluate(function () {
        return localStorage.getItem('gregoir.v1.corrupt.' + 
          Object.keys(localStorage)
            .filter(function (key) {
              return key.indexOf('gregoir.v1.corrupt.') === 0;
            })[0].slice('gregoir.v1.corrupt.'.length)
        );
      }),
      originalRaw
    );

    assert.strictEqual(
      await page.locator('#recovery-panel').isVisible(),
      true
    );
  });

  await check('memory shelf stays hidden when there are no eligible memories', async function (page) {
    assert.strictEqual(
      await page.locator('#memory-shelf').isVisible(),
      false
    );
  });

  await check('memory shelf displays an eligible saved memory and its metadata', async function (page) {
    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'shelf-display',
        'The spare keys are inside the blue cabinet',
        'notes',
        dateDaysAgo(12),
        false
      )
    ]);

    assert.strictEqual(
      await page.locator('#memory-shelf').isVisible(),
      true
    );

    assert.strictEqual(
      await page.locator('#memory-shelf-label').textContent(),
      'From your memory shelf'
    );

    assert.strictEqual(
      await page.locator('#memory-shelf-text').textContent(),
      'The spare keys are inside the blue cabinet'
    );

    assert.ok(
      (await page.locator('#memory-shelf-meta').textContent())
        .includes('Notes')
    );

    assert.ok(
      (await page.locator('#memory-shelf-meta').textContent())
        .includes('saved')
    );
  });

  await check('memory shelf respects the seven-calendar-day minimum age', async function (page) {
    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'too-recent',
        'This memory is only six days old',
        'notes',
        dateDaysAgo(6),
        false
      ),
      resurfaceEntry(
        'old-enough',
        'This memory is seven days old',
        'notes',
        dateDaysAgo(7),
        false
      )
    ]);

    assert.strictEqual(
      await page.locator('#memory-shelf').isVisible(),
      true
    );

    assert.strictEqual(
      await page.locator('#memory-shelf-text').textContent(),
      'This memory is seven days old'
    );
  });

  await check('memory shelf excludes feelings and completed memories', async function (page) {
    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'excluded-feelings',
        'This is a feelings entry',
        'feelings',
        dateDaysAgo(30),
        false
      ),
      resurfaceEntry(
        'completed-note',
        'This note has already been completed',
        'notes',
        dateDaysAgo(30),
        true
      )
    ]);

    assert.strictEqual(
      await page.locator('#memory-shelf').isVisible(),
      false
    );
  });

  await check('memory shelf puts anniversaries before ordinary memories', async function (page) {
    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'ordinary-memory',
        'An ordinary older memory',
        'notes',
        dateDaysAgo(20),
        false
      ),
      resurfaceEntry(
        'anniversary-memory',
        'A memory from this date last year',
        'ideas',
        dateLastYearToday(),
        false
      )
    ]);

    assert.strictEqual(
      await page.locator('#memory-shelf-label').textContent(),
      'On this day in ' + (new Date().getFullYear() - 1)
    );

    assert.strictEqual(
      await page.locator('#memory-shelf-text').textContent(),
      'A memory from this date last year'
    );
  });

  await check('memory shelf hides the another-memory button when only one memory qualifies', async function (page) {
    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'single-memory',
        'Only one eligible memory',
        'wishlist',
        dateDaysAgo(15),
        false
      )
    ]);

    assert.strictEqual(
      await page.locator('#memory-shelf-next').isVisible(),
      false
    );
  });

  await check('memory shelf cycles through memories and wraps back to the first', async function (page) {
    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'cycle-one',
        'First possible memory',
        'notes',
        dateDaysAgo(12),
        false
      ),
      resurfaceEntry(
        'cycle-two',
        'Second possible memory',
        'ideas',
        dateDaysAgo(13),
        false
      )
    ]);

    var firstText = await page.locator('#memory-shelf-text').textContent();

    var nextButton = page.locator('#memory-shelf-next');

    assert.strictEqual(await nextButton.isVisible(), true);

    assert.ok(
      (await nextButton.textContent()).includes('1/2')
    );

    await nextButton.click();

    var secondText = await page.locator('#memory-shelf-text').textContent();

    assert.notStrictEqual(secondText, firstText);

    assert.ok(
      (await nextButton.textContent()).includes('2/2')
    );

    await nextButton.click();

    assert.strictEqual(
      await page.locator('#memory-shelf-text').textContent(),
      firstText
    );

    assert.ok(
      (await nextButton.textContent()).includes('1/2')
    );
  });

  await check('opening a resurfaced memory navigates to that exact saved entry', async function (page) {
    var first = resurfaceEntry(
      'open-first',
      'First resurfaced entry',
      'notes',
      dateDaysAgo(12),
      false
    );

    var second = resurfaceEntry(
      'open-second',
      'Second resurfaced entry',
      'ideas',
      dateDaysAgo(13),
      false
    );

    await seedResurfaceEntries(page, [first, second]);

    await page.locator('#memory-shelf-next').click();

    var selectedText = await page.locator('#memory-shelf-text').textContent();

    var expectedId = selectedText === first.text
      ? first.id
      : second.id;

    await page.locator('#memory-shelf-open').click();

    assert.strictEqual(
      await page.locator('#screen-room').isVisible(),
      true
    );

    assert.strictEqual(
      await page.locator('#screen-home').isVisible(),
      false
    );

    var target = page.locator('#gregoir-entry-' + expectedId);

    assert.strictEqual(await target.count(), 1);
    assert.strictEqual(await target.isVisible(), true);

    assert.ok(
      await target.evaluate(function (element) {
        return element.classList.contains('entry-opened');
      })
    );
  });

  await check('memory shelf refresh preserves the currently selected memory', async function (page) {
    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'refresh-first',
        'First refresh memory',
        'notes',
        dateDaysAgo(12),
        false
      ),
      resurfaceEntry(
        'refresh-second',
        'Second refresh memory',
        'ideas',
        dateDaysAgo(13),
        false
      )
    ]);

    await page.locator('#memory-shelf-next').click();

    var selectedText = await page.locator('#memory-shelf-text').textContent();

    await page.evaluate(function () {
      window.Gregoir.resurfaceUI.refresh();
    });

    assert.strictEqual(
      await page.locator('#memory-shelf-text').textContent(),
      selectedText
    );
  });
  
  await check('memory shelf selects another valid memory when the current selection disappears', async function (page) {
    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'lifecycle-first',
        'First lifecycle memory',
        'notes',
        dateDaysAgo(12),
        false
      ),
      resurfaceEntry(
        'lifecycle-second',
        'Second lifecycle memory',
        'ideas',
        dateDaysAgo(13),
        false
      )
    ]);

    await page.locator('#memory-shelf-next').click();

    var selected = await page.locator('#memory-shelf-text').textContent();

    await page.evaluate(function (selectedText) {
      var entries = window.Gregoir.store.data().entries;
      window.Gregoir.store.data().entries = entries.filter(function (entry) {
        return entry.text !== selectedText;
      });
      window.Gregoir.resurfaceUI.refresh();
    }, selected);

    assert.strictEqual(
      await page.locator('#memory-shelf').isVisible(),
      true
    );

    assert.notStrictEqual(
      await page.locator('#memory-shelf-text').textContent(),
      selected
    );
  });

  await check('memory shelf hides when its last eligible memory is completed', async function (page) {
    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'lifecycle-complete',
        'Complete this resurfaced memory',
        'notes',
        dateDaysAgo(12),
        false
      )
    ]);

    await page.evaluate(function () {
      window.Gregoir.store.data().entries[0].done = true;
      window.Gregoir.resurfaceUI.refresh();
    });

    assert.strictEqual(
      await page.locator('#memory-shelf').isVisible(),
      false
    );
  });

  await check('memory shelf hides when its last eligible memory is removed', async function (page) {
    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'lifecycle-remove',
        'Remove this resurfaced memory',
        'notes',
        dateDaysAgo(12),
        false
      )
    ]);

    await page.evaluate(function () {
      window.Gregoir.store.data().entries = [];
      window.Gregoir.resurfaceUI.refresh();
    });

    assert.strictEqual(
      await page.locator('#memory-shelf').isVisible(),
      false
    );
  });

  await check('memory shelf displays a newly eligible memory after refresh', async function (page) {
    await seedResurfaceEntries(page, []);

    await page.evaluate(function (entry) {
      window.Gregoir.store.data().entries.push(entry);
      window.Gregoir.resurfaceUI.refresh();
    }, resurfaceEntry(
      'lifecycle-new',
      'A newly added eligible memory',
      'wishlist',
      dateDaysAgo(14),
      false
    ));

    assert.strictEqual(
      await page.locator('#memory-shelf').isVisible(),
      true
    );

    assert.strictEqual(
      await page.locator('#memory-shelf-text').textContent(),
      'A newly added eligible memory'
    );
  });

  await check('memory shelf Open button is keyboard accessible', async function (page) {
    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'keyboard-open',
        'Open this memory using the keyboard',
        'notes',
        dateDaysAgo(12),
        false
      )
    ]);

    var openButton = page.locator('#memory-shelf-open');

    await openButton.focus();

    assert.strictEqual(
      await openButton.evaluate(function (element) {
        return document.activeElement === element;
      }),
      true
    );

    await page.keyboard.press('Enter');

    assert.strictEqual(
      await page.locator('#screen-room').isVisible(),
      true
    );

    assert.strictEqual(
      await page.locator('#gregoir-entry-keyboard-open').count(),
      1
    );
  });

  await check('memory shelf next button is keyboard accessible', async function (page) {
    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'keyboard-next-one',
        'Keyboard first memory',
        'notes',
        dateDaysAgo(12),
        false
      ),
      resurfaceEntry(
        'keyboard-next-two',
        'Keyboard second memory',
        'ideas',
        dateDaysAgo(13),
        false
      )
    ]);

    var nextButton = page.locator('#memory-shelf-next');

    var before = await page.locator('#memory-shelf-text').textContent();

    await nextButton.focus();
    await page.keyboard.press('Enter');

    var after = await page.locator('#memory-shelf-text').textContent();

    assert.notStrictEqual(after, before);
  });

  await check('memory shelf controls retain minimum touch target heights', async function (page) {
    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'touch-controls-one',
        'First touch target memory',
        'notes',
        dateDaysAgo(12),
        false
      ),
      resurfaceEntry(
        'touch-controls-two',
        'Second touch target memory',
        'ideas',
        dateDaysAgo(13),
        false
      )
    ]);

    var dimensions = await page.evaluate(function () {
      return [
        document.getElementById('memory-shelf-open'),
        document.getElementById('memory-shelf-next')
      ].map(function (element) {
        return {
          height: element.getBoundingClientRect().height,
          width: element.getBoundingClientRect().width
        };
      });
    });

    dimensions.forEach(function (item) {
      assert.ok(item.height >= 44, 'Memory shelf button is shorter than 44px');
      assert.ok(item.width >= 44, 'Memory shelf button is narrower than 44px');
    });
  });

  await check('memory shelf updates its live region when another memory is selected', async function (page) {
    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'live-one',
        'First announced memory',
        'notes',
        dateDaysAgo(12),
        false
      ),
      resurfaceEntry(
        'live-two',
        'Second announced memory',
        'ideas',
        dateDaysAgo(13),
        false
      )
    ]);

    var article = page.locator('.memory-card');

    assert.strictEqual(
      await article.getAttribute('aria-live'),
      'polite'
    );

    var before = await page.locator('#memory-shelf-text').textContent();

    await page.locator('#memory-shelf-next').click();

    var after = await page.locator('#memory-shelf-text').textContent();

    assert.notStrictEqual(after, before);
    assert.strictEqual(
      await article.getAttribute('aria-live'),
      'polite'
    );
  });  

  await check('editing a resurfaced memory updates the shelf automatically', async function (page) {
    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'integration-edit',
        'Original resurfaced text',
        'notes',
        dateDaysAgo(12),
        false
      )
    ]);

    await page.evaluate(function () {
      window.Gregoir.room.open('notes', 'integration-edit');
    });

    await page.locator('#gregoir-entry-integration-edit .edit-entry').click();

    await page.locator('#edit-text-integration-edit').fill(
      'Updated resurfaced text'
    );

    await page.locator('#gregoir-entry-integration-edit .edit-save').click();

    assert.strictEqual(
      await page.locator('#memory-shelf-text').textContent(),
      'Updated resurfaced text'
    );

    await page.locator('#back').click();
    await page.locator('#screen-home').waitFor({ state: 'visible' });
    
    assert.strictEqual(
      await page.locator('#memory-shelf').isVisible(),
      true
    );
  });
  
  await check('deleting the last resurfaced memory hides the shelf automatically', async function (page) {
    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'integration-delete',
        'Memory to delete',
        'notes',
        dateDaysAgo(12),
        false
      )
    ]);

    await page.evaluate(function () {
      window.Gregoir.room.open('notes', 'integration-delete');
    });

    await page.locator('#gregoir-entry-integration-delete .del').click();

    assert.strictEqual(
      await page.locator('.app-dialog').isVisible(),
      true
    );

    await page.locator('.app-dialog-ok').click();

    await page.locator('#back').click();
    await page.locator('#screen-home').waitFor({ state: 'visible' });
    
    assert.strictEqual(
      await page.locator('#memory-shelf').isVisible(),
      false
    );

    var data = await savedData(page);

    assert.strictEqual(
      data.entries.some(function (entry) {
        return entry.id === 'integration-delete';
      }),
      false
    );
  });
  
  await check('moving a resurfaced memory to an excluded room removes it from the shelf', async function (page) {
    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'integration-move',
        'Memory to move',
        'notes',
        dateDaysAgo(12),
        false
      )
    ]);

    await page.evaluate(function () {
      window.Gregoir.room.open('notes', 'integration-move');
    });

    await page.locator(
      '#gregoir-entry-integration-move select[aria-label="Move to another room"]'
    ).selectOption('feelings');

    await page.locator('#back').click();
    await page.locator('#screen-home').waitFor({ state: 'visible' });
    
    assert.strictEqual(
      await page.locator('#memory-shelf').isVisible(),
      false
    );

    var data = await savedData(page);

    var moved = data.entries.filter(function (entry) {
      return entry.id === 'integration-move';
    })[0];

    assert.ok(moved);
    assert.strictEqual(moved.room, 'feelings');
  });
  
  await check('moving a resurfaced memory between eligible rooms keeps it visible', async function (page) {
    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'integration-eligible-move',
        'Memory moved between eligible rooms',
        'notes',
        dateDaysAgo(12),
        false
      )
    ]);

    await page.evaluate(function () {
      window.Gregoir.room.open('notes', 'integration-eligible-move');
    });

    await page.locator(
      '#gregoir-entry-integration-eligible-move select[aria-label="Move to another room"]'
    ).selectOption('ideas');

    await page.locator('#back').click();
    await page.locator('#screen-home').waitFor({ state: 'visible' });
    
    assert.strictEqual(
      await page.locator('#memory-shelf').isVisible(),
      true
    );

    assert.strictEqual(
      await page.locator('#memory-shelf-text').textContent(),
      'Memory moved between eligible rooms'
    );

    var data = await savedData(page);

    var moved = data.entries.filter(function (entry) {
      return entry.id === 'integration-eligible-move';
    })[0];

    assert.ok(moved);
    assert.strictEqual(moved.room, 'ideas');
  });
  
  await check('memory shelf displays saved text literally without creating HTML elements', async function (page) {
    var unsafeLookingText = '<img src=x onerror=alert(1)> Keep this text literally';

    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'literal-memory',
        unsafeLookingText,
        'notes',
        dateDaysAgo(15),
        false
      )
    ]);

    assert.strictEqual(
      await page.locator('#memory-shelf-text').textContent(),
      unsafeLookingText
    );

    assert.strictEqual(
      await page.locator('#memory-shelf-text img').count(),
      0
    );

    assert.strictEqual(
      await page.locator('img[src="x"]').count(),
      0
    );
  });

  await check('long resurfaced memories do not cause horizontal overflow on narrow screens', async function (page) {
    await page.setViewportSize({
      width: 320,
      height: 800
    });

    var longText = 'A resurfaced memory ' + new Array(950).join('x');

    await seedResurfaceEntries(page, [
      resurfaceEntry(
        'long-resurfaced',
        longText,
        'notes',
        dateDaysAgo(20),
        false
      )
    ]);

    var dimensions = await page.evaluate(function () {
      var textElement = document.querySelector('#memory-shelf-text');
      var shelf = document.querySelector('#memory-shelf');

      return {
        viewport: document.documentElement.clientWidth,
        page: document.documentElement.scrollWidth,
        shelf: shelf.scrollWidth,
        text: textElement.scrollWidth,
        textClient: textElement.clientWidth
      };
    });

    assert.ok(
      dimensions.page <= dimensions.viewport,
      'Page has horizontal overflow: ' + JSON.stringify(dimensions)
    );

    assert.ok(
      dimensions.text <= dimensions.textClient + 1,
      'Resurfaced text exceeds its container: ' + JSON.stringify(dimensions)
    );
  });
  
  await check('search ranks an exact phrase above separated word matches', async function (page) {
    await page.evaluate(function () {
      localStorage.setItem('gregoir.v1', JSON.stringify({
        schemaVersion: 1,
        entries: [
          {
            id: 'separated-match',
            text: 'Passport is stored in the safe',
            room: 'notes',
            created: '2026-10-02T10:00:00.000Z'
          },
          {
            id: 'exact-match',
            text: 'Passport safe location',
            room: 'notes',
            created: '2026-10-01T10:00:00.000Z'
          }
        ],
        learned: {},
        customRooms: [],
        ask: { aliases: [], boosts: {}, unanswered: [] }
      }));
    });

    await page.reload({ waitUntil: 'load' });

    await page.locator('#memory-search-input').fill('passport safe');
    await page.locator('.memory-search-submit').click();

    var results = page.locator('.memory-search-result');

    assert.strictEqual(await results.count(), 2);

    assert.ok(
      (await results.nth(0).textContent()).includes('Passport safe location'),
      'The exact phrase match should rank first'
    );

    assert.ok(
      (await results.nth(1).textContent()).includes('Passport is stored in the safe')
    );
  });

  await check('search displays at most ten results and reports the full total', async function (page) {
    var entries = [];

    for (var i = 0; i < 12; i++) {
      entries.push({
        id: 'search-limit-' + i,
        text: 'Blue lantern household memory ' + i,
        room: 'notes',
        created: new Date(Date.UTC(2026, 0, i + 1)).toISOString()
      });
    }

    await page.evaluate(function (savedEntries) {
      localStorage.setItem('gregoir.v1', JSON.stringify({
        schemaVersion: 1,
        entries: savedEntries,
        learned: {},
        customRooms: [],
        ask: { aliases: [], boosts: {}, unanswered: [] }
      }));
    }, entries);

    await page.reload({ waitUntil: 'load' });

    await page.locator('#memory-search-input').fill('blue lantern');
    await page.locator('.memory-search-submit').click();

    assert.strictEqual(
      await page.locator('.memory-search-result').count(),
      10
    );

    var status = await page.locator('#memory-search-status').textContent();

    assert.ok(status.includes('Found 12 saved entries.'));
    assert.ok(status.includes('Showing the best 10.'));
  });

  await check('clearing search removes results resets status and restores focus', async function (page) {
    await saveText(page, 'The blue lantern is in the hallway');

    await page.locator('#memory-search-input').fill('blue lantern');
    await page.locator('.memory-search-submit').click();

    assert.strictEqual(
      await page.locator('.memory-search-result').count(),
      1
    );

    await page.locator('#memory-search-clear').click();

    assert.strictEqual(
      await page.locator('#memory-search-input').inputValue(),
      ''
    );

    assert.strictEqual(
      await page.locator('#memory-search-results').isHidden(),
      true
    );

    assert.strictEqual(
      await page.locator('.memory-search-result').count(),
      0
    );

    assert.strictEqual(
      await page.locator('#memory-search-status').textContent(),
      'Search looks through every room on this device.'
    );

    assert.strictEqual(
      await page.evaluate(function () {
        return document.activeElement.id;
      }),
      'memory-search-input'
    );
  });

  await check('a no-match search removes previously displayed results', async function (page) {
    await saveText(page, 'The blue lantern is in the hallway');

    var input = page.locator('#memory-search-input');
    var submit = page.locator('.memory-search-submit');
    var results = page.locator('.memory-search-result');

    await input.fill('blue lantern');
    await submit.click();

    assert.strictEqual(await results.count(), 1);

    await input.fill('unrelated volcano');
    await submit.click();

    assert.strictEqual(await results.count(), 0);

    assert.strictEqual(
      await page.locator('#memory-search-results').isHidden(),
      true
    );

    assert.ok(
      (await page.locator('#memory-search-status').textContent())
        .includes('No saved entries matched.')
    );
  });

  await check('opening a search result navigates to the correct saved entry', async function (page) {
    await page.evaluate(function () {
      localStorage.setItem('gregoir.v1', JSON.stringify({
        schemaVersion: 1,
        entries: [
          {
            id: 'correct-search-target',
            text: 'The spare passport is inside the blue folder',
            room: 'notes',
            created: '2026-10-01T10:00:00.000Z'
          },
          {
            id: 'other-search-entry',
            text: 'Passport photographs are in the desk drawer',
            room: 'notes',
            created: '2026-10-02T10:00:00.000Z'
          }
        ],
        learned: {},
        customRooms: [],
        ask: { aliases: [], boosts: {}, unanswered: [] }
      }));
    });

    await page.reload({ waitUntil: 'load' });

    await page.locator('#memory-search-input').fill('spare passport');
    await page.locator('.memory-search-submit').click();

    await page.locator('.memory-search-result')
      .filter({ hasText: 'blue folder' })
      .locator('.memory-search-open')
      .click();

    assert.strictEqual(
      await page.locator('#screen-room').isVisible(),
      true
    );

    assert.strictEqual(
      await page.locator('#screen-home').isVisible(),
      false
    );

    var target = page.locator('#gregoir-entry-correct-search-target');

    assert.strictEqual(await target.count(), 1);
    assert.strictEqual(await target.isVisible(), true);

    assert.ok(
      await target.evaluate(function (element) {
        return element.classList.contains('entry-opened');
      })
    );
  });

  await check('opening a tag explorer result navigates to and focuses the correct saved entry', async function (page) {
    await page.evaluate(function () {
      localStorage.setItem('gregoir.v1', JSON.stringify({
        schemaVersion: 1,
        entries: [
          {
            id: 'tag-explorer-target',
            text: 'The spare house key is inside the blue kitchen drawer',
            room: 'notes',
            created: '2026-10-01T10:00:00.000Z',
            tags: ['household']
          },
          {
            id: 'tag-explorer-other',
            text: 'The spare garden key is inside the greenhouse',
            room: 'notes',
            created: '2026-10-02T10:00:00.000Z',
            tags: ['household']
          }
        ],
        learned: {},
        customRooms: [],
        ask: { aliases: [], boosts: {}, unanswered: [] }
      }));
    });

    await page.reload({ waitUntil: 'load' });

    assert.strictEqual(
      await page.locator('#tag-explorer-panel').isVisible(),
      true
    );

    await page.locator('.tag-explorer-chip')
      .filter({ hasText: 'household' })
      .click();

    var targetResult = page.locator('.tag-explorer-result')
      .filter({ hasText: 'blue kitchen drawer' });

    assert.strictEqual(await targetResult.count(), 1);

    await targetResult.locator('.tag-explorer-open').click();

    assert.strictEqual(
      await page.locator('#screen-room').isVisible(),
      true
    );

    assert.strictEqual(
      await page.locator('#screen-home').isVisible(),
      false
    );

    var target = page.locator('#gregoir-entry-tag-explorer-target');

    assert.strictEqual(await target.count(), 1);
    assert.strictEqual(await target.isVisible(), true);

    assert.ok(
      await target.evaluate(function (element) {
        return element.classList.contains('entry-opened');
      })
    );

    assert.strictEqual(
      await page.evaluate(function () {
        return document.activeElement.id;
      }),
      'gregoir-entry-tag-explorer-target'
    );
  });
  
  await check('long search results do not create horizontal overflow on narrow screens', async function (page) {
    await page.setViewportSize({ width: 320, height: 800 });

    var longText = 'Needle ' + new Array(994).join('x');

    await page.evaluate(function (text) {
      localStorage.setItem('gregoir.v1', JSON.stringify({
        schemaVersion: 1,
        entries: [{
          id: 'long-search-entry',
          text: text,
          room: 'notes',
          created: '2026-10-01T10:00:00.000Z'
        }],
        learned: {},
        customRooms: [],
        ask: { aliases: [], boosts: {}, unanswered: [] }
      }));
    }, longText);

    await page.reload({ waitUntil: 'load' });

    await page.locator('#memory-search-input').fill('needle');
    await page.locator('.memory-search-submit').click();

    assert.strictEqual(
      await page.locator('.memory-search-result').count(),
      1
    );

    var dimensions = await page.evaluate(function () {
      return {
        viewport: document.documentElement.clientWidth,
        page: document.documentElement.scrollWidth,
        result: document.querySelector('.memory-search-result').scrollWidth,
        resultBody: document.querySelector('.memory-search-result-body').clientWidth
      };
    });

    assert.ok(
      dimensions.page <= dimensions.viewport,
      'Page has horizontal overflow: ' + JSON.stringify(dimensions)
    );

    assert.ok(
      dimensions.result <= dimensions.resultBody + 1,
      'Search result content exceeds its body width: ' + JSON.stringify(dimensions)
    );
  });

  await check('search controls and results expose accessible labels and status', async function (page) {
    await saveText(page, 'The blue lantern is in the hallway');

    var input = page.locator('#memory-search-input');

    assert.strictEqual(await input.count(), 1);
  
    assert.strictEqual(
      await page.locator('label[for="memory-search-input"]').count(),
      1
    );

    assert.strictEqual(
      await page.locator('#memory-search-status').getAttribute('aria-live'),
      'polite'
    );

    await input.fill('blue lantern');
    await page.locator('.memory-search-submit').click();

    assert.strictEqual(
      await page.locator('#memory-search-results').getAttribute('hidden'),
      null
    );

    var searchResults = page.locator('#memory-search-results');

    assert.strictEqual(
      await searchResults.getByRole('button', { name: 'Open' }).count(),
      1
    );

    assert.strictEqual(
      await page.locator('#memory-search-clear').count(),
      1
    );

    assert.strictEqual(
      await page.locator('#memory-search-clear').getAttribute('type'),
      'button'
    );
  });

  await check('search can be submitted repeatedly with the Enter key', async function (page) {
    await saveText(page, 'The blue lantern is in the hallway');

    var input = page.locator('#memory-search-input');

    await input.fill('blue lantern');
    await input.press('Enter');

    assert.strictEqual(
      await page.locator('.memory-search-result').count(),
      1
    );

    await input.fill('hallway');
    await input.press('Enter');

    assert.strictEqual(
      await page.locator('.memory-search-result').count(),
      1
    );

    assert.ok(
      (await page.locator('.memory-search-result').first().textContent())
        .includes('blue lantern')
    );

    assert.ok(
      (await page.locator('#memory-search-status').textContent())
        .includes('Found 1 saved entry.')
    );
  });

  var noLockTest = await openPage();

  try {
    await noLockTest.page.addInitScript(function () {
      Object.defineProperty(navigator, 'locks', {
        configurable: true,
        value: undefined
      });
    });

    await noLockTest.page.reload({ waitUntil: 'load' });

    assert.strictEqual(
      await noLockTest.page.locator('#write-status').isVisible(),
      true
    );

    assert.ok(
      (await noLockTest.page.locator('#write-status').textContent())
        .includes('read-only')
    );

    await saveText(
      noLockTest.page,
      'This must not be saved without write protection'
    );

    var noLockData = await savedData(noLockTest.page);

    assert.ok(
      !noLockData.entries ||
      noLockData.entries.length === 0,
      'A browser without Web Locks must not persist entries'
    );

    assert.deepStrictEqual(
      noLockTest.pageErrors,
      [],
      'No-Web-Locks browser JavaScript errors'
    );

    passed++;
    console.log(
      'PASS',
      'browsers without Web Locks remain read-only'
    );
  } catch (error) {
    failures++;
    console.error(
      'FAIL',
      'browsers without Web Locks remain read-only'
    );
    console.error(error.stack || error.message);
  } finally {
    await noLockTest.context.close();
  }  
  var lockTest = await openPage();
  var secondPage = null;
  var secondPageErrors = [];

  try {
    secondPage = await lockTest.context.newPage();

    secondPage.on('pageerror', function (error) {
      secondPageErrors.push(error.message);
    });

    await secondPage.route(
      /^https:\/\/fonts\.(googleapis|gstatic)\.com\//,
      function (route) {
        return route.abort();
      }
    );

    await secondPage.goto(baseUrl, { waitUntil: 'load' });

    assert.strictEqual(
      await lockTest.page.locator('#write-status').isVisible(),
      false,
      'The first tab should own the write lock'
    );

    assert.strictEqual(
      await secondPage.locator('#write-status').isVisible(),
      true,
      'The second tab should be read-only'
    );

    assert.ok(
      (await secondPage.locator('#write-status').textContent())
        .includes('read-only')
    );

    await saveText(
      lockTest.page,
      'Saved by the writable tab'
    );

    await secondPage.locator('#talk-input').fill(
      'Attempted edit from the read-only tab'
    );

    await secondPage.locator('#send').click();

    var protectedData = await savedData(secondPage);

    assert.strictEqual(protectedData.entries.length, 1);

    assert.strictEqual(
      protectedData.entries[0].text,
      'Saved by the writable tab'
    );

    assert.strictEqual(
      await secondPage.locator('#talk-input').inputValue(),
      'Attempted edit from the read-only tab'
    );

    assert.ok(
      (await secondPage.locator('#bubble').textContent())
        .includes('read-only')
    );

    await lockTest.page.close();

    await secondPage.reload({ waitUntil: 'load' });

    assert.strictEqual(
      await secondPage.locator('#write-status').isVisible(),
      false,
      'The remaining tab should acquire the lock after reload'
    );

    await saveText(
      secondPage,
      'Saved after the original tab closed'
    );

    var releasedData = await savedData(secondPage);

    assert.strictEqual(releasedData.entries.length, 2);

    assert.ok(
      releasedData.entries.some(function (entry) {
        return entry.text === 'Saved after the original tab closed';
      })
    );

    assert.deepStrictEqual(
      lockTest.pageErrors,
      [],
      'First-tab JavaScript errors'
    );

    assert.deepStrictEqual(
      secondPageErrors,
      [],
      'Second-tab JavaScript errors'
    );

    passed++;
    console.log('PASS', 'two tabs enforce exclusive write ownership and release the lock correctly');
  } catch (error) {
    failures++;
    console.error('FAIL', 'two tabs enforce exclusive write ownership and release the lock correctly');
    console.error(error.stack || error.message);
  } finally {
    await lockTest.context.close();
  }

  await check('GREGOIR IndexedDB enforces final-state references and explicit dependency deletion', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-reference-integrity-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);
  
      var timestamp = '2026-12-18T10:00:00.000Z';
      var repository = null;
      var service = null;
  
      function envelope(id, kind, extra) {
        return Object.assign({
          id: id,
          kind: kind,
          schemaVersion: 2,
          createdAt: timestamp,
          updatedAt: timestamp,
          provenance: {
            origin: 'user',
            capturedAt: timestamp
          }
        }, extra || {});
      }
  
      function source(id) {
        return envelope(id, 'source-record', {
          sourceType: 'note',
          title: 'Original source note',
          content: 'Original source content'
        });
      }
  
      function knowledge(id, extra) {
        return envelope(
          id,
          'knowledge-record',
          Object.assign({
            statement: 'A test knowledge statement',
            status: 'candidate'
          }, extra || {})
        );
      }
  
      function evidence(id) {
        return envelope(id, 'evidence-link', {
          relationship: 'supports',
          leftCollection: 'sources',
          leftId: 'source-1',
          rightCollection: 'knowledge',
          rightId: 'knowledge-1'
        });
      }
  
      function conversation(id) {
        var payload = {
          id: id,
          status: 'active',
          receivedAt: timestamp,
          title: 'Test conversation',
          participants: [],
          governance: {}
        };
  
        return envelope(id, 'conversation-record', {
          status: payload.status,
          receivedAt: payload.receivedAt,
          payload: payload
        });
      }
  
      function message(id, conversationId) {
        var payload = {
          id: id,
          conversationId: conversationId,
          sequence: 0,
          receivedAt: timestamp,
          text: 'Test message',
          governance: {}
        };
  
        return envelope(id, 'message-record', {
          conversationId: conversationId,
          sequence: 0,
          receivedAt: timestamp,
          payload: payload
        });
      }
  
      function operation(type, collection, id, revision, record) {
        var item = {
          type: type,
          collection: collection,
          id: id,
          expectedRevision: revision
        };
  
        if (type !== 'delete') {
          item.record = record;
        }
  
        return item;
      }
  
      async function deleteDatabase() {
        await new Promise(function (resolve, reject) {
          var request = window.indexedDB.deleteDatabase(
            databaseName
          );
  
          request.onsuccess = resolve;
  
          request.onerror = function () {
            reject(
              request.error ||
              new Error('Test database deletion failed')
            );
          };
  
          request.onblocked = function () {
            reject(new Error('Test database deletion was blocked'));
          };
        });
      }
  
      try {
        repository = window.Gregoir.vaultDomainRepository.create(
          window.Gregoir.indexedDBDomainRepository.create(
            window,
            {
              databaseName: databaseName,
              indexFields: window.Gregoir.vaultRecordModel.indexFields,
              validateRecord: window.Gregoir.vaultRecordModel.validateRecord
            }
          )
        );
  
        service = window.Gregoir.vaultDomainService.create(
          repository,
          window.Gregoir.vaultRecordModel
        );
  
        await repository.open();
  
        var initial = await service.commitBatch({
          operations: [
            operation('create', 'sources', 'source-1', null, source('source-1')),
  
            operation(
              'create',
              'knowledge',
              'knowledge-1',
              null,
              knowledge('knowledge-1')
            ),
  
            operation(
              'create',
              'knowledge',
              'knowledge-2',
              null,
              knowledge('knowledge-2', {
                supersedesId: 'knowledge-1'
              })
            ),
  
            operation(
              'create',
              'evidence',
              'evidence-1',
              null,
              evidence('evidence-1')
            ),
  
            operation(
              'create',
              'conversations',
              'conversation-1',
              null,
              conversation('conversation-1')
            ),
  
            operation(
              'create',
              'messages',
              'message-1',
              null,
              message('message-1', 'conversation-1')
            )
          ]
        });
  
        if (!initial.ok) {
          throw new Error(
            'A valid parent-and-dependent creation batch failed: ' +
            initial.reason
          );
        }
  
        var evidenceQuery = await repository.query(
          'evidence',
          {
            index: 'leftId',
            equals: 'source-1',
            direction: 'next',
            limit: 10
          }
        );
  
        var supersessionQuery = await repository.query(
          'knowledge',
          {
            index: 'supersedesId',
            equals: 'knowledge-1',
            direction: 'next',
            limit: 10
          }
        );
  
        var messageQuery = await repository.query(
          'messages',
          {
            index: 'conversationId',
            equals: 'conversation-1',
            direction: 'next',
            limit: 10
          }
        );
  
        var sourceStored = await repository.get(
          'sources',
          'source-1'
        );
  
        var evidenceStored = await repository.get(
          'evidence',
          'evidence-1'
        );
  
        var parentStored = await repository.get(
          'knowledge',
          'knowledge-1'
        );
  
        var childStored = await repository.get(
          'knowledge',
          'knowledge-2'
        );
  
        var conversationStored = await repository.get(
          'conversations',
          'conversation-1'
        );
  
        var messageStored = await repository.get(
          'messages',
          'message-1'
        );
  
        var sourceDelete = await service.commitBatch({
          operations: [
            operation(
              'delete',
              'sources',
              'source-1',
              sourceStored.revision
            )
          ]
        });
  
        var knowledgeDelete = await service.commitBatch({
          operations: [
            operation(
              'delete',
              'knowledge',
              'knowledge-1',
              parentStored.revision
            )
          ]
        });
  
        var conversationDelete = await service.commitBatch({
          operations: [
            operation(
              'delete',
              'conversations',
              'conversation-1',
              conversationStored.revision
            )
          ]
        });
  
        var orphanEvidence = await service.commitBatch({
          operations: [
            operation(
              'create',
              'evidence',
              'orphan-evidence',
              null,
              envelope('orphan-evidence', 'evidence-link', {
                relationship: 'supports',
                leftCollection: 'sources',
                leftId: 'missing-source',
                rightCollection: 'knowledge',
                rightId: 'knowledge-1'
              })
            )
          ]
        });
  
        var orphanMessage = await service.commitBatch({
          operations: [
            operation(
              'create',
              'messages',
              'orphan-message',
              null,
              message('orphan-message', 'missing-conversation')
            )
          ]
        });
  
        var sourceAndEvidenceDelete = await service.commitBatch({
          operations: [
            operation(
              'delete',
              'sources',
              'source-1',
              sourceStored.revision
            ),
            operation(
              'delete',
              'evidence',
              'evidence-1',
              evidenceStored.revision
            )
          ]
        });
  
        var knowledgePairDelete = await service.commitBatch({
          operations: [
            operation(
              'delete',
              'knowledge',
              'knowledge-1',
              parentStored.revision
            ),
            operation(
              'delete',
              'knowledge',
              'knowledge-2',
              childStored.revision
            )
          ]
        });
  
        var conversationPairDelete = await service.commitBatch({
          operations: [
            operation(
              'delete',
              'conversations',
              'conversation-1',
              conversationStored.revision
            ),
            operation(
              'delete',
              'messages',
              'message-1',
              messageStored.revision
            )
          ]
        });
  
        return {
          initialBatchSucceeded: initial.ok === true,
          evidenceIndexFound: evidenceQuery.records.length === 1,
          supersessionIndexFound: supersessionQuery.records.length === 1,
          messageIndexFound: messageQuery.records.length === 1,
  
          sourceDeletionBlocked:
            sourceDelete.ok === false &&
            sourceDelete.reason === 'referential-integrity-violation',
  
          knowledgeDeletionBlocked:
            knowledgeDelete.ok === false &&
            knowledgeDelete.reason === 'referential-integrity-violation',
  
          conversationDeletionBlocked:
            conversationDelete.ok === false &&
            conversationDelete.reason === 'referential-integrity-violation',
  
          missingEvidenceEndpointRejected:
            orphanEvidence.ok === false &&
            orphanEvidence.reason === 'referential-integrity-violation',
  
          missingConversationRejected:
            orphanMessage.ok === false &&
            orphanMessage.reason === 'referential-integrity-violation',
  
          sourceAndEvidenceDeletedTogether:
            sourceAndEvidenceDelete.ok === true,
  
          knowledgeDependencyDeletedTogether:
            knowledgePairDelete.ok === true,
  
          conversationAndMessageDeletedTogether:
            conversationPairDelete.ok === true
        };
      } finally {
        if (repository) {
          await repository.close();
        }
  
        await deleteDatabase();
      }
    });
  
    Object.keys(result).forEach(function (key) {
      assert.strictEqual(
        result[key],
        true,
        'Referential-integrity check failed: ' + key
      );
    });
  });

  await check('IndexedDB domain repository rebuilds relationship indexes when upgrading version 3 databases', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-index-upgrade-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);
  
      var database = null;
      var repository = null;
  
      async function deleteDatabase() {
        await new Promise(function (resolve, reject) {
          var request = window.indexedDB.deleteDatabase(
            databaseName
          );
  
          request.onsuccess = resolve;
  
          request.onerror = function () {
            reject(
              request.error ||
              new Error('Test database deletion failed')
            );
          };
  
          request.onblocked = function () {
            reject(new Error('Test database deletion was blocked'));
          };
        });
      }
  
      try {
        await new Promise(function (resolve, reject) {
          var request = window.indexedDB.open(
            databaseName,
            3
          );
  
          request.onupgradeneeded = function () {
            var db = request.result;
  
            db.createObjectStore('records', {
              keyPath: ['collection', 'id']
            });
  
            var indexes = db.createObjectStore('indexEntries', {
              keyPath: ['collection', 'index', 'valueKey', 'id']
            });
  
            indexes.createIndex(
              'byRecord',
              ['collection', 'id'],
              { unique: false }
            );
  
            db.createObjectStore('metadata', {
              keyPath: 'key'
            });
          };
  
          request.onerror = function () {
            reject(request.error);
          };
  
          request.onsuccess = function () {
            database = request.result;
  
            var tx = database.transaction(
              ['records', 'indexEntries'],
              'readwrite'
            );
  
            var records = tx.objectStore('records');
            var indexes = tx.objectStore('indexEntries');
  
            var record = {
              id: 'knowledge-child',
              kind: 'knowledge-record',
              schemaVersion: 2,
              createdAt: '2026-12-18T10:00:00.000Z',
              updatedAt: '2026-12-18T10:00:00.000Z',
              provenance: {
                origin: 'user',
                capturedAt: '2026-12-18T10:00:00.000Z'
              },
              statement: 'A child knowledge record',
              status: 'candidate',
              supersedesId: 'knowledge-parent'
            };
  
            records.put({
              collection: 'knowledge',
              id: record.id,
              record: record,
              revision: 'version-3-revision'
            });
  
            indexes.put({
              collection: 'knowledge',
              index: 'kind',
              valueKey: JSON.stringify('knowledge-record'),
              id: record.id,
              revision: 'version-3-revision'
            });
  
            indexes.put({
              collection: 'knowledge',
              index: 'status',
              valueKey: JSON.stringify('candidate'),
              id: record.id,
              revision: 'version-3-revision'
            });
  
            tx.oncomplete = function () {
              database.close();
              database = null;
              resolve();
            };
  
            tx.onerror = function () {
              reject(tx.error);
            };
  
            tx.onabort = function () {
              reject(tx.error);
            };
          };
        });
  
        repository = window.Gregoir.vaultDomainRepository.create(
          window.Gregoir.indexedDBDomainRepository.create(
            window,
            {
              databaseName: databaseName,
              indexFields: window.Gregoir.vaultRecordModel.indexFields,
              validateRecord: window.Gregoir.vaultRecordModel.validateRecord
            }
          )
        );
  
        await repository.open();
  
        var query = await repository.query(
          'knowledge',
          {
            index: 'supersedesId',
            equals: 'knowledge-parent',
            direction: 'next',
            limit: 10
          }
        );
  
        return {
          rebuiltIndexFoundRecord:
            query.records.length === 1 &&
            query.records[0].record.id === 'knowledge-child'
        };
      } finally {
        if (database) {
          database.close();
        }
  
        if (repository) {
          await repository.close();
        }
  
        await deleteDatabase();
      }
    });
  
    assert.strictEqual(
      result.rebuiltIndexFoundRecord,
      true
    );
  });

  await check('GREGOIR dataset bootstrap persists across reopening and resolves concurrent initialisation', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-dataset-bootstrap-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var firstRepository = null;
      var secondRepository = null;
      var reopenedRepository = null;
      var outcome = null;

      async function deleteDatabase() {
        await new Promise(function (resolve, reject) {
          var request = window.indexedDB.deleteDatabase(
            databaseName
          );

          request.onsuccess = resolve;

          request.onerror = function () {
            reject(
              request.error ||
              new Error('Test database deletion failed')
            );
          };

          request.onblocked = function () {
            reject(
              new Error('Test database deletion was blocked')
            );
          };
        });
      }

      function createRepository() {
        return window.Gregoir.vaultDomainRepository.create(
          window.Gregoir.indexedDBDomainRepository.create(
            window,
            {
              databaseName: databaseName,
              indexFields: window.Gregoir.vaultRecordModel.indexFields,
              validateRecord: window.Gregoir.vaultRecordModel.validateRecord
            }
          )
        );
      }

      try {
        firstRepository = createRepository();
        secondRepository = createRepository();

        await Promise.all([
          firstRepository.open(),
          secondRepository.open()
        ]);

        var firstBootstrap =
          window.Gregoir.vaultDatasetBootstrap.create(
            firstRepository
          );

        var secondBootstrap =
          window.Gregoir.vaultDatasetBootstrap.create(
            secondRepository
          );

        var concurrentResults = await Promise.all([
          firstBootstrap.initialise(),
          secondBootstrap.initialise()
        ]);

        if (
          !concurrentResults[0].ok ||
          !concurrentResults[1].ok
        ) {
          throw new Error(
            'Concurrent dataset initialisation did not succeed'
          );
        }

        if (
          concurrentResults[0].datasetId !==
          concurrentResults[1].datasetId
        ) {
          throw new Error(
            'Concurrent initialisation produced different dataset IDs'
          );
        }

        if (
          concurrentResults.filter(function (item) {
            return item.created === true;
          }).length !== 1
        ) {
          throw new Error(
            'Concurrent initialisation did not create exactly one manifest'
          );
        }

        var manifest = await firstRepository.get(
          'system',
          'dataset-manifest'
        );

        if (
          !manifest.record ||
          manifest.record.datasetId !==
            concurrentResults[0].datasetId
        ) {
          throw new Error(
            'The persisted dataset manifest is incorrect'
          );
        }

        var datasetId = manifest.record.datasetId;

        await Promise.all([
          firstRepository.close(),
          secondRepository.close()
        ]);

        firstRepository = null;
        secondRepository = null;

        reopenedRepository = createRepository();

        await reopenedRepository.open();

        var reopenedBootstrap =
          window.Gregoir.vaultDatasetBootstrap.create(
            reopenedRepository
          );

        var reopenedResult =
          await reopenedBootstrap.initialise();

        if (
          !reopenedResult.ok ||
          reopenedResult.created !== false ||
          reopenedResult.datasetId !== datasetId
        ) {
          throw new Error(
            'Dataset identity did not persist across reopening'
          );
        }

        var currentManifest = await reopenedRepository.get(
          'system',
          'dataset-manifest'
        );

        var unsupportedVersion = Object.assign(
          {},
          currentManifest.record,
          {
            dataModelVersion: 3
          }
        );

        var updated = await reopenedRepository.commitBatch({
          operations: [{
            type: 'update',
            collection: 'system',
            id: 'dataset-manifest',
            expectedRevision: currentManifest.revision,
            record: unsupportedVersion
          }]
        });

        if (!updated.ok) {
          throw new Error(
            'Could not prepare the unsupported-version test'
          );
        }

        var unsupportedResult =
          await reopenedBootstrap.initialise();

        if (
          unsupportedResult.ok !== false ||
          unsupportedResult.reason !==
            'unsupported-data-model-version'
        ) {
          throw new Error(
            'Unsupported data-model version was not rejected'
          );
        }

        outcome = {
          concurrentInitialisation: true,
          exactlyOneManifestCreated: true,
          matchingDatasetIds: true,
          persistedAcrossReopen: true,
          unsupportedVersionRejected: true,
          datasetId: datasetId
        };
      } finally {
        if (firstRepository) {
          await firstRepository.close();
        }

        if (secondRepository) {
          await secondRepository.close();
        }

        if (reopenedRepository) {
          await reopenedRepository.close();
        }

        await deleteDatabase();
      }

      return outcome;
    });

    assert.strictEqual(
      result.concurrentInitialisation,
      true
    );

    assert.strictEqual(
      result.exactlyOneManifestCreated,
      true
    );

    assert.strictEqual(
      result.matchingDatasetIds,
      true
    );

    assert.strictEqual(
      result.persistedAcrossReopen,
      true
    );

    assert.strictEqual(
      result.unsupportedVersionRejected,
      true
    );

    assert.strictEqual(
      typeof result.datasetId,
      'string'
    );

    assert.strictEqual(
      result.datasetId.length,
      36
    );
  });


  await check('GREGOIR vault runtime initialises and reopens its real IndexedDB dataset', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-vault-runtime-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var runtime = null;

      async function deleteDatabase() {
        await new Promise(function (resolve, reject) {
          var request = window.indexedDB.deleteDatabase(
            databaseName
          );

          request.onsuccess = resolve;

          request.onerror = function () {
            reject(
              request.error ||
              new Error('Runtime test database deletion failed')
            );
          };

          request.onblocked = function () {
            reject(
              new Error('Runtime test database deletion was blocked')
            );
          };
        });
      }

      try {
        runtime = window.Gregoir.vaultRuntime.create(
          window,
          {
            databaseName: databaseName
          }
        );

        var first = await runtime.initialise();

        if (
          !first ||
          first.ok !== true ||
          !first.dataset ||
          first.dataset.ok !== true ||
          first.dataset.created !== true
        ) {
          throw new Error(
            'The application runtime did not initialise a new dataset'
          );
        }

        var manifest = await runtime.service.get(
          'system',
          'dataset-manifest'
        );

        if (
          !manifest.record ||
          manifest.record.datasetId !== first.dataset.datasetId
        ) {
          throw new Error(
            'The runtime service could not read its persisted dataset'
          );
        }

        var originalDatasetId = first.dataset.datasetId;

        var repeated = await runtime.initialise();

        if (repeated !== first) {
          throw new Error(
            'Repeated initialisation did not reuse the ready runtime'
          );
        }

        await runtime.close();

        var reopened = await runtime.initialise();

        if (
          !reopened ||
          reopened.ok !== true ||
          reopened.dataset.created !== false ||
          reopened.dataset.datasetId !== originalDatasetId
        ) {
          throw new Error(
            'The runtime did not reopen its existing dataset'
          );
        }

        var finalManifest = await runtime.service.get(
          'system',
          'dataset-manifest'
        );

        if (
          !finalManifest.record ||
          finalManifest.record.datasetId !== originalDatasetId
        ) {
          throw new Error(
            'The reopened runtime did not retain its dataset identity'
          );
        }

        return {
          initialCreation: true,
          repeatedInitialisation: true,
          cleanClose: true,
          successfulReopen: true,
          stableDatasetIdentity: true
        };
      } finally {
        if (runtime) {
          await runtime.close();
        }

        await deleteDatabase();
      }
    });

    assert.strictEqual(result.initialCreation, true);
    assert.strictEqual(result.repeatedInitialisation, true);
    assert.strictEqual(result.cleanClose, true);
    assert.strictEqual(result.successfulReopen, true);
    assert.strictEqual(result.stableDatasetIdentity, true);
  });


  await check('GREGOIR vault initialisation manages a real IndexedDB repository lifecycle', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-vault-initialization-test-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var repository = null;
      var service = null;
      var outcome = null;

      async function deleteDatabase() {
        await new Promise(function (resolve, reject) {
          var request = window.indexedDB.deleteDatabase(
            databaseName
          );

          request.onsuccess = resolve;

          request.onerror = function () {
            reject(
              request.error ||
              new Error('Test database deletion failed')
            );
          };

          request.onblocked = function () {
            reject(
              new Error('Test database deletion was blocked')
            );
          };
        });
      }

      try {
        repository =
          window.Gregoir.vaultDomainRepository.create(
            window.Gregoir.indexedDBDomainRepository.create(
              window,
              {
                databaseName: databaseName,
                indexFields: window.Gregoir.vaultRecordModel.indexFields,
              validateRecord: window.Gregoir.vaultRecordModel.validateRecord
              }
            )
          );

        service =
          window.Gregoir.vaultInitialization.create(
            repository,
            window
          );

        var first = await service.initialise();

        if (
          !first.ok ||
          !first.dataset.ok ||
          first.dataset.created !== true
        ) {
          throw new Error(
            'Initialisation did not create the dataset'
          );
        }

        var manifest = await repository.get(
          'system',
          'dataset-manifest'
        );

        if (
          !manifest.record ||
          manifest.record.datasetId !== first.dataset.datasetId
        ) {
          throw new Error(
            'The dataset manifest was not persisted'
          );
        }

        var repeated = await service.initialise();

        if (
          repeated !== first ||
          repeated.dataset.datasetId !== first.dataset.datasetId
        ) {
          throw new Error(
            'Repeated initialisation did not reuse the ready result'
          );
        }

        await service.close();

        var closedOperationRejected = false;

        try {
          await repository.get(
            'system',
            'dataset-manifest'
          );
        } catch (error) {
          closedOperationRejected = /not open/.test(
            error.message
          );
        }

        if (!closedOperationRejected) {
          throw new Error(
            'Repository operations remained available after closure'
          );
        }

        var reopened = await service.initialise();

        if (
          !reopened.ok ||
          reopened.dataset.created !== false ||
          reopened.dataset.datasetId !== first.dataset.datasetId
        ) {
          throw new Error(
            'Reopening did not reuse the persisted dataset'
          );
        }

        manifest = await repository.get(
          'system',
          'dataset-manifest'
        );

        var unsupported = Object.assign(
          {},
          manifest.record,
          {
            dataModelVersion: 3
          }
        );

        var updated = await repository.commitBatch({
          operations: [{
            type: 'update',
            collection: 'system',
            id: 'dataset-manifest',
            expectedRevision: manifest.revision,
            record: unsupported
          }]
        });

        if (!updated.ok) {
          throw new Error(
            'Could not prepare unsupported-version verification'
          );
        }

        await service.close();

        var rejected = await service.initialise();

        if (
          rejected.ok !== false ||
          rejected.reason !== 'unsupported-data-model-version'
        ) {
          throw new Error(
            'Unsupported data-model version was not rejected'
          );
        }

        var failureClosedRepository = false;

        try {
          await repository.get(
            'system',
            'dataset-manifest'
          );
        } catch (error) {
          failureClosedRepository = /not open/.test(
            error.message
          );
        }

        if (!failureClosedRepository) {
          throw new Error(
            'Repository was not closed after failed initialisation'
          );
        }

        outcome = {
          created: true,
          repeatedInitialisation: true,
          explicitClose: true,
          reopenedExistingDataset: true,
          unsupportedVersionRejected: true,
          failureClosedRepository: true
        };
      } finally {
        if (service) {
          await service.close();
        }

        await deleteDatabase();
      }

      return outcome;
    });

    assert.strictEqual(result.created, true);
    assert.strictEqual(result.repeatedInitialisation, true);
    assert.strictEqual(result.explicitClose, true);
    assert.strictEqual(result.reopenedExistingDataset, true);
    assert.strictEqual(result.unsupportedVersionRejected, true);
    assert.strictEqual(result.failureClosedRepository, true);
  });

  await check('GREGOIR domain service enforces real IndexedDB persistence and revision behaviour', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-domain-service-integration-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var runtime = null;

      async function deleteDatabase() {
        await new Promise(function (resolve, reject) {
          var request = window.indexedDB.deleteDatabase(
            databaseName
          );

          request.onsuccess = resolve;

          request.onerror = function () {
            reject(
              request.error ||
              new Error('Domain service test database deletion failed')
            );
          };

          request.onblocked = function () {
            reject(
              new Error('Domain service test database deletion was blocked')
            );
          };
        });
      }

      function sourceRecord(id, content, timestamp) {
        return {
          id: id,
          kind: 'source-record',
          schemaVersion: 2,
          createdAt: timestamp,
          updatedAt: timestamp,
          provenance: {
            origin: 'user',
            capturedAt: timestamp
          },
          sourceType: 'note',
          title: 'Original source note',
          content: content
        };
      }

      function operation(type, id, expectedRevision, record) {
        var item = {
          type: type,
          collection: 'sources',
          id: id,
          expectedRevision: expectedRevision
        };

        if (record !== undefined) {
          item.record = record;
        }

        return item;
      }

      try {
        runtime = window.Gregoir.vaultRuntime.create(
          window,
          {
            databaseName: databaseName
          }
        );

        var initialised = await runtime.initialise();

        if (
          !initialised ||
          initialised.ok !== true ||
          !initialised.dataset ||
          initialised.dataset.ok !== true
        ) {
          throw new Error(
            'Domain service integration could not initialise the vault'
          );
        }

        var timestamp = new Date().toISOString();

        var original = sourceRecord(
          'integration-source-1',
          'Original source content',
          timestamp
        );

        var created = await runtime.service.commitBatch({
          operations: [
            operation(
              'create',
              original.id,
              null,
              original
            )
          ]
        });

        if (
          !created ||
          created.ok !== true ||
          !created.results ||
          created.results.length !== 1 ||
          typeof created.results[0].revision !== 'string'
        ) {
          throw new Error(
            'Domain service could not create a source record'
          );
        }

        var firstRevision = created.results[0].revision;

        var read = await runtime.service.get(
          'sources',
          original.id
        );

        if (
          !read.record ||
          read.record.content !== 'Original source content' ||
          read.revision !== firstRevision
        ) {
          throw new Error(
            'Domain service could not read the committed source and revision'
          );
        }

        var pageResult = await runtime.service.query(
          'sources',
          {
            index: 'sourceType',
            equals: 'note',
            direction: 'next',
            limit: 10,
            cursor: null
          }
        );

        if (
          pageResult.records.length !== 1 ||
          pageResult.records[0].record.id !== original.id
        ) {
          throw new Error(
            'Domain service indexed query returned an unexpected result'
          );
        }

        var staleRecord = sourceRecord(
          original.id,
          'This stale update must not be saved',
          new Date(Date.now() + 1000).toISOString()
        );

        var staleUpdate = await runtime.service.commitBatch({
          operations: [
            operation(
              'update',
              original.id,
              'stale-revision',
              staleRecord
            )
          ]
        });

        if (
          staleUpdate.ok !== false ||
          staleUpdate.reason !== 'revision-conflict'
        ) {
          throw new Error(
            'Domain service did not reject a stale revision'
          );
        }

        var afterConflict = await runtime.service.get(
          'sources',
          original.id
        );

        if (
          afterConflict.record.content !== 'Original source content' ||
          afterConflict.revision !== firstRevision
        ) {
          throw new Error(
            'A rejected stale update changed the stored source'
          );
        }

        var second = sourceRecord(
          'integration-source-2',
          'This record must not be partially committed',
          timestamp
        );

        var atomicFailure = await runtime.service.commitBatch({
          operations: [
            operation(
              'create',
              second.id,
              null,
              second
            ),
            operation(
              'create',
              original.id,
              null,
              original
            )
          ]
        });

        if (
          atomicFailure.ok !== false ||
          atomicFailure.reason !== 'record-exists'
        ) {
          throw new Error(
            'Domain service did not report the expected atomic batch failure'
          );
        }

        var partialRecord = await runtime.service.get(
          'sources',
          second.id
        );

        if (
          partialRecord.record !== null ||
          partialRecord.revision !== null
        ) {
          throw new Error(
            'A failed batch partially committed its first operation'
          );
        }

        var updatedRecord = sourceRecord(
          original.id,
          'Updated source content',
          new Date(Date.now() + 2000).toISOString()
        );

        var updated = await runtime.service.commitBatch({
          operations: [
            operation(
              'update',
              original.id,
              firstRevision,
              updatedRecord
            )
          ]
        });

        if (
          updated.ok !== true ||
          typeof updated.results[0].revision !== 'string' ||
          updated.results[0].revision === firstRevision
        ) {
          throw new Error(
            'Domain service could not commit a valid revision update'
          );
        }

        var afterUpdate = await runtime.service.get(
          'sources',
          original.id
        );

        if (
          afterUpdate.record.content !== 'Updated source content' ||
          afterUpdate.revision !== updated.results[0].revision
        ) {
          throw new Error(
            'Updated source content or revision was not persisted'
          );
        }

        var deleted = await runtime.service.commitBatch({
          operations: [
            operation(
              'delete',
              original.id,
              afterUpdate.revision
            )
          ]
        });

        if (
          deleted.ok !== true ||
          deleted.results[0].revision !== null
        ) {
          throw new Error(
            'Domain service could not delete the source using its current revision'
          );
        }

        var afterDelete = await runtime.service.get(
          'sources',
          original.id
        );

        if (
          afterDelete.record !== null ||
          afterDelete.revision !== null
        ) {
          throw new Error(
            'Deleted source remained available through the domain service'
          );
        }

        var finalQuery = await runtime.service.query(
          'sources',
          {
            index: 'sourceType',
            equals: 'note',
            direction: 'next',
            limit: 10,
            cursor: null
          }
        );

        if (finalQuery.records.length !== 0) {
          throw new Error(
            'Deleted source remained in the indexed query results'
          );
        }

        return {
          initialisation: true,
          createAndRead: true,
          indexedQuery: true,
          staleRevisionRejected: true,
          staleWritePreservedOriginal: true,
          atomicBatchFailure: true,
          noPartialCommit: true,
          revisionUpdate: true,
          delete: true,
          deletedRecordAbsentFromQuery: true
        };
      } finally {
        if (runtime) {
          await runtime.close();
        }

        await deleteDatabase();
      }
    });

    assert.strictEqual(result.initialisation, true);
    assert.strictEqual(result.createAndRead, true);
    assert.strictEqual(result.indexedQuery, true);
    assert.strictEqual(result.staleRevisionRejected, true);
    assert.strictEqual(result.staleWritePreservedOriginal, true);
    assert.strictEqual(result.atomicBatchFailure, true);
    assert.strictEqual(result.noPartialCommit, true);
    assert.strictEqual(result.revisionUpdate, true);
    assert.strictEqual(result.delete, true);
    assert.strictEqual(result.deletedRecordAbsentFromQuery, true);
  });

  await check('Approved knowledge requires evidence in the final atomic state', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-evidence-integrity-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var runtime = null;

      function envelope(id, kind, timestamp, extra) {
        return Object.assign({
          id: id,
          kind: kind,
          schemaVersion: 2,
          createdAt: timestamp,
          updatedAt: timestamp,
          provenance: {
            origin: 'user',
            capturedAt: timestamp
          }
        }, extra || {});
      }

      function sourceRecord(id, timestamp) {
        return envelope(id, 'source-record', timestamp, {
          sourceType: 'note',
          title: 'Evidence source note',
          content: 'Evidence source content'
        });
      }

      function knowledgeRecord(id, timestamp, status) {
        return envelope(id, 'knowledge-record', timestamp, {
          statement: 'A supported knowledge statement.',
          status: status
        });
      }

      function evidenceRecord(id, timestamp, knowledgeId, sourceId) {
        return envelope(id, 'evidence-link', timestamp, {
          relationship: 'supports',
          leftCollection: 'sources',
          leftId: sourceId,
          rightCollection: 'knowledge',
          rightId: knowledgeId
        });
      }

      try {
        runtime = window.Gregoir.vaultRuntime.create(
          window,
          { databaseName: databaseName }
        );

        var initialised = await runtime.initialise();

        if (!initialised || initialised.ok !== true) {
          throw new Error('Evidence test vault failed to initialise');
        }

        var timestamp = new Date().toISOString();

        var source = sourceRecord(
          'evidence-test-source',
          timestamp
        );

        var candidate = knowledgeRecord(
          'evidence-test-knowledge',
          timestamp,
          'candidate'
        );

        var created = await runtime.service.commitBatch({
          operations: [
            {
              type: 'create',
              collection: 'sources',
              id: source.id,
              expectedRevision: null,
              record: source
            },
            {
              type: 'create',
              collection: 'knowledge',
              id: candidate.id,
              expectedRevision: null,
              record: candidate
            }
          ]
        });

        if (!created || created.ok !== true) {
          throw new Error('Could not create candidate knowledge');
        }

        var knowledgeRevision = created.results.filter(
          function (item) {
            return item.collection === 'knowledge';
          }
        )[0].revision;

        var approved = knowledgeRecord(
          candidate.id,
          new Date(Date.now() + 1000).toISOString(),
          'approved'
        );

        var evidence = evidenceRecord(
          'evidence-test-link',
          new Date(Date.now() + 1000).toISOString(),
          candidate.id,
          source.id
        );

        var approval = await runtime.service.commitBatch({
          operations: [
            {
              type: 'update',
              collection: 'knowledge',
              id: candidate.id,
              expectedRevision: knowledgeRevision,
              record: approved
            },
            {
              type: 'create',
              collection: 'evidence',
              id: evidence.id,
              expectedRevision: null,
              record: evidence
            }
          ]
        });

        if (!approval || approval.ok !== true) {
          throw new Error(
            'Approval with evidence in the same batch failed: ' +
            (approval && approval.reason)
          );
        }

        var evidenceRevision = approval.results.filter(
          function (item) {
            return item.collection === 'evidence';
          }
        )[0].revision;

        var evidenceRemoval = await runtime.service.commitBatch({
          operations: [{
            type: 'delete',
            collection: 'evidence',
            id: evidence.id,
            expectedRevision: evidenceRevision
          }]
        });

        if (
          evidenceRemoval.ok !== false ||
          evidenceRemoval.reason !==
            'approved-knowledge-requires-evidence'
        ) {
          throw new Error(
            'Removing the only evidence from approved knowledge was not rejected'
          );
        }

        var evidenceAfter = await runtime.service.get(
          'evidence',
          evidence.id
        );

        if (!evidenceAfter.record) {
          throw new Error(
            'Rejected evidence removal changed stored data'
          );
        }

        var unsupported = knowledgeRecord(
          'evidence-test-unsupported',
          new Date(Date.now() + 2000).toISOString(),
          'approved'
        );

        var unsupportedCreate = await runtime.service.commitBatch({
          operations: [{
            type: 'create',
            collection: 'knowledge',
            id: unsupported.id,
            expectedRevision: null,
            record: unsupported
          }]
        });

        if (
          unsupportedCreate.ok !== false ||
          unsupportedCreate.reason !==
            'approved-knowledge-requires-evidence'
        ) {
          throw new Error(
            'Approved knowledge without evidence was not rejected'
          );
        }

        var unsupportedAfter = await runtime.service.get(
          'knowledge',
          unsupported.id
        );

        if (unsupportedAfter.record !== null) {
          throw new Error(
            'Rejected unsupported knowledge was persisted'
          );
        }

        var contradictoryCandidate = knowledgeRecord(
          'evidence-test-contradictory',
          new Date(Date.now() + 3000).toISOString(),
          'candidate'
        );

        var contradictoryCandidateCreate =
          await runtime.service.commitBatch({
            operations: [{
              type: 'create',
              collection: 'knowledge',
              id: contradictoryCandidate.id,
              expectedRevision: null,
              record: contradictoryCandidate
            }]
          });

        if (
          !contradictoryCandidateCreate ||
          contradictoryCandidateCreate.ok !== true
        ) {
          throw new Error(
            'Could not create contradictory-evidence test candidate'
          );
        }

        var contradictoryRevision =
          contradictoryCandidateCreate.results.filter(
            function (item) {
              return item.collection === 'knowledge';
            }
          )[0].revision;

        var contradictoryApproval = knowledgeRecord(
          contradictoryCandidate.id,
          new Date(Date.now() + 4000).toISOString(),
          'approved'
        );

        var contradictoryEvidence = evidenceRecord(
          'evidence-test-contradicts',
          new Date(Date.now() + 4000).toISOString(),
          contradictoryCandidate.id,
          source.id
        );

        contradictoryEvidence.relationship = 'contradicts';

        var contradictoryResult =
          await runtime.service.commitBatch({
            operations: [
              {
                type: 'update',
                collection: 'knowledge',
                id: contradictoryCandidate.id,
                expectedRevision: contradictoryRevision,
                record: contradictoryApproval
              },
              {
                type: 'create',
                collection: 'evidence',
                id: contradictoryEvidence.id,
                expectedRevision: null,
                record: contradictoryEvidence
              }
            ]
          });

        if (
          contradictoryResult.ok !== false ||
          contradictoryResult.reason !==
            'approved-knowledge-requires-evidence'
        ) {
          throw new Error(
            'Contradictory evidence incorrectly satisfied approval requirements'
          );
        }

        var contradictoryKnowledgeAfter =
          await runtime.service.get(
            'knowledge',
            contradictoryCandidate.id
          );

        var contradictoryEvidenceAfter =
          await runtime.service.get(
            'evidence',
            contradictoryEvidence.id
          );

        if (
          !contradictoryKnowledgeAfter.record ||
          contradictoryKnowledgeAfter.record.status !== 'candidate' ||
          contradictoryEvidenceAfter.record !== null
        ) {
          throw new Error(
            'Rejected contradictory-evidence batch changed stored data'
          );
        }
        
        return {
          approvalWithSameBatchEvidence: true,
          contradictoryEvidenceRejected: true,          unsupportedApprovalRejected: true,
          evidenceRemovalRejected: true,
          rejectedChangesNotPersisted: true
        };
      } finally {
        if (runtime) {
          await runtime.close();
        }

        await new Promise(function (resolve, reject) {
          var request = window.indexedDB.deleteDatabase(
            databaseName
          );

          request.onsuccess = resolve;

          request.onerror = function () {
            reject(request.error);
          };

          request.onblocked = function () {
            reject(new Error('Evidence test database deletion blocked'));
          };
        });
      }
    });

    assert.strictEqual(result.approvalWithSameBatchEvidence, true);
    assert.strictEqual(result.unsupportedApprovalRejected, true);
    assert.strictEqual(result.evidenceRemovalRejected, true);
    assert.strictEqual(result.rejectedChangesNotPersisted, true);
    assert.strictEqual(result.contradictoryEvidenceRejected, true);    
  });

  await check('Independent IndexedDB repositories reject competing stale updates', async function (page) {
    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-cross-context-conflict-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var firstRuntime = null;
      var secondRuntime = null;

      function sourceRecord(id, content, timestamp) {
        return {
          id: id,
          kind: 'source-record',
          schemaVersion: 2,
          createdAt: timestamp,
          updatedAt: timestamp,
          provenance: {
            origin: 'user',
            capturedAt: timestamp
          },
          sourceType: 'note',
          title: 'Cross-context source note',
          content: content
        };
      }

      try {
        firstRuntime = window.Gregoir.vaultRuntime.create(
          window,
          { databaseName: databaseName }
        );

        secondRuntime = window.Gregoir.vaultRuntime.create(
          window,
          { databaseName: databaseName }
        );

        var firstInitialisation = await firstRuntime.initialise();
        var secondInitialisation = await secondRuntime.initialise();

        if (
          !firstInitialisation ||
          firstInitialisation.ok !== true ||
          !secondInitialisation ||
          secondInitialisation.ok !== true
        ) {
          throw new Error(
            'Independent runtimes could not open the shared vault'
          );
        }

        var timestamp = new Date().toISOString();

        var original = sourceRecord(
          'cross-context-source',
          'Original content',
          timestamp
        );

        var created = await firstRuntime.service.commitBatch({
          operations: [{
            type: 'create',
            collection: 'sources',
            id: original.id,
            expectedRevision: null,
            record: original
          }]
        });

        if (!created || created.ok !== true) {
          throw new Error('Could not create concurrency test record');
        }

        var firstRead = await firstRuntime.service.get(
          'sources',
          original.id
        );

        var secondRead = await secondRuntime.service.get(
          'sources',
          original.id
        );

        if (
          firstRead.revision !== secondRead.revision ||
          !firstRead.revision
        ) {
          throw new Error(
            'Independent connections did not observe the same initial revision'
          );
        }

        var updateA = sourceRecord(
          original.id,
          'Update from connection A',
          new Date(Date.now() + 1000).toISOString()
        );

        var updateB = sourceRecord(
          original.id,
          'Update from connection B',
          new Date(Date.now() + 2000).toISOString()
        );

        var outcomes = await Promise.all([
          firstRuntime.service.commitBatch({
            operations: [{
              type: 'update',
              collection: 'sources',
              id: original.id,
              expectedRevision: firstRead.revision,
              record: updateA
            }]
          }),

          secondRuntime.service.commitBatch({
            operations: [{
              type: 'update',
              collection: 'sources',
              id: original.id,
              expectedRevision: secondRead.revision,
              record: updateB
            }]
          })
        ]);

        var successes = outcomes.filter(function (item) {
          return item.ok === true;
        });

        var conflicts = outcomes.filter(function (item) {
          return (
            item.ok === false &&
            item.reason === 'revision-conflict'
          );
        });

        if (successes.length !== 1 || conflicts.length !== 1) {
          throw new Error(
            'Expected exactly one successful update and one revision conflict'
          );
        }

        var finalRecord = await firstRuntime.service.get(
          'sources',
          original.id
        );

        if (
          !finalRecord.record ||
          (
            finalRecord.record.content !== 'Update from connection A' &&
            finalRecord.record.content !== 'Update from connection B'
          ) ||
          finalRecord.revision === firstRead.revision
        ) {
          throw new Error(
            'Final record does not reflect exactly one successful update'
          );
        }

        return {
          independentConnections: true,
          sharedInitialRevision: true,
          exactlyOneSuccessfulUpdate: true,
          exactlyOneRevisionConflict: true,
          finalRevisionAdvanced: true
        };
      } finally {
        if (firstRuntime) {
          await firstRuntime.close();
        }

        if (secondRuntime) {
          await secondRuntime.close();
        }

        await new Promise(function (resolve, reject) {
          var request = window.indexedDB.deleteDatabase(
            databaseName
          );

          request.onsuccess = resolve;

          request.onerror = function () {
            reject(request.error);
          };

          request.onblocked = function () {
            reject(new Error('Concurrency test database deletion blocked'));
          };
        });
      }
    });

    assert.strictEqual(result.independentConnections, true);
    assert.strictEqual(result.sharedInitialRevision, true);
    assert.strictEqual(result.exactlyOneSuccessfulUpdate, true);
    assert.strictEqual(result.exactlyOneRevisionConflict, true);
    assert.strictEqual(result.finalRevisionAdvanced, true);
  });
  
  await check('IndexedDB domain provider passes the shared repository conformance suite', async function (page) {
    var conformanceSource = fs.readFileSync(
      path.join(
        __dirname,
        'vault-domain-repository-conformance.js'
      ),
      'utf8'
    );

    await page.addScriptTag({
      content:
        '(function () {' +
        'var module = { exports: {} };' +
        conformanceSource +
        'window.__gregoirDomainRepositoryConformance = module.exports;' +
        '})();'
    });

    var result = await page.evaluate(async function () {
      var databaseName =
        'gregoir-provider-conformance-' +
        Date.now() +
        '-' +
        Math.floor(Math.random() * 1000000);

      var rawProvider = null;
      var repository = null;

      var assertion = {
        strictEqual: function (actual, expected) {
          if (actual !== expected) {
            throw new Error(
              'Strict equality assertion failed: ' +
              String(actual) + ' !== ' + String(expected)
            );
          }
        },

        notStrictEqual: function (actual, expected) {
          if (actual === expected) {
            throw new Error(
              'Expected values to be different'
            );
          }
        },

        deepStrictEqual: function (actual, expected) {
          if (
            JSON.stringify(actual) !==
            JSON.stringify(expected)
          ) {
            throw new Error(
              'Deep equality assertion failed: ' +
              JSON.stringify(actual) + ' !== ' +
              JSON.stringify(expected)
            );
          }
        },

        rejects: async function (promise, pattern) {
          try {
            await promise;
          } catch (error) {
            if (
              pattern &&
              !pattern.test(error.message)
            ) {
              throw new Error(
                'Rejected with an unexpected error: ' +
                error.message
              );
            }

            return;
          }

          throw new Error(
            'Expected the operation to reject'
          );
        }
      };

      function createProvider() {
        rawProvider =
          window.Gregoir.indexedDBDomainRepository.create(
            window,
            {
              databaseName: databaseName,

              indexFields: function (collection) {
                if (collection === 'entries') {
                  return ['room', 'id'];
                }

                if (collection === 'ordering') {
                  return ['category'];
                }

                return [];
              },
              validateRecord: function () { return { ok: true }; }
            }
          );

        repository =
          window.Gregoir.vaultDomainRepository.create(
            rawProvider
          );

        return {
          id: repository.id(),

          capabilities: repository.capabilities(),

          open: function () {
            return repository.open();
          },

          close: function () {
            return repository.close();
          },

          getRecord: function (collection, id) {
            return repository.get(collection, id)
              .then(function (result) {
                return {
                  ok: true,
                  record: result.record,
                  revision: result.revision
                };
              });
          },

          queryRecords: function (collection, options) {
            return repository.query(collection, options)
              .then(function (result) {
                return {
                  ok: true,
                  records: result.records,
                  nextCursor: result.nextCursor
                };
              });
          },

          commitBatch: function (batch) {
            return repository.commitBatch(batch);
          }
        };
      }

      async function deleteDatabase() {
        await new Promise(function (resolve, reject) {
          var request = window.indexedDB.deleteDatabase(
            databaseName
          );

          request.onsuccess = resolve;

          request.onerror = function () {
            reject(
              request.error ||
              new Error('Test database deletion failed')
            );
          };

          request.onblocked = function () {
            reject(
              new Error('Test database deletion was blocked')
            );
          };
        });
      }

      try {
        return await window
          .__gregoirDomainRepositoryConformance
          .run(
            createProvider,
            assertion
          );
      } finally {
        if (repository) {
          await repository.close();
        } else if (rawProvider) {
          await rawProvider.close();
        }

        await deleteDatabase();
      }
    });

    assert.strictEqual(result.lifecycle, 1);
    assert.strictEqual(result.closedLifecycle, 1);
    assert.strictEqual(result.missingRecord, 1);
    assert.strictEqual(result.createAndRead, 1);
    assert.strictEqual(result.detachedRecords, 1);
    assert.strictEqual(result.duplicateCreate, 1);
    assert.strictEqual(result.revisionConflict, 1);
    assert.strictEqual(result.atomicRevisionConflict, 1);
    assert.strictEqual(result.crossCollectionBatch, 1);
    assert.strictEqual(result.updateAndDelete, 1);
    assert.strictEqual(result.exactQuery, 1);
    assert.strictEqual(result.idQuery, 1);
    assert.strictEqual(result.caseSensitiveOrdering, 1);
    assert.strictEqual(result.queryDirection, 1);
    assert.strictEqual(result.boundedQuery, 1);
    assert.strictEqual(result.cursorPagination, 1);
  });

  await check('ChatGPT conversation import UI selects, inspects, persists and recognises repeated exports', async function (page) {
    var conversationId =
      'chatgpt:conversation:browser-import-regression';

    var messageId =
      'chatgpt:message:browser-import-regression:message-one';

    var exportData = [{
      id: 'browser-import-regression',
      title: 'GREGOIR browser import regression',
      create_time: 1700000000,
      update_time: 1700000000,
      current_node: 'node-one',
      mapping: {
        'node-one': {
          id: 'node-one',
          parent: null,
          children: [],
          message: {
            id: 'message-one',
            author: {
              role: 'user'
            },
            content: {
              content_type: 'text',
              parts: [
                'A real browser file-selection regression test.'
              ]
            },
            create_time: 1700000000
          }
        }
      }
    }];

    var file = {
      name: 'conversations.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(exportData))
    };

    await page.waitForFunction(function () {
      return window.Gregoir &&
        window.Gregoir.vaultRuntimeStatus &&
        window.Gregoir.vaultRuntimeStatus.ok === true &&
        window.Gregoir.vaultConversationImportUI &&
        document.getElementById(
          'vault-conversation-import-panel'
        ).hidden === false;
    });

    await page.locator(
      '#vault-conversation-import-file'
    ).setInputFiles(file);

    await page.waitForFunction(function () {
      return document.getElementById(
        'vault-conversation-import-status'
      ).textContent.indexOf('Preview ready') !== -1;
    });

    var preview = await page.locator(
      '#vault-conversation-import-summary'
    ).textContent();

    assert.ok(preview.includes('Conversations in export: 1'));
    assert.ok(preview.includes('New conversations: 1'));
    assert.ok(preview.includes('Messages to import: 1'));

    var beforeImport = await page.evaluate(async function (ids) {
      var service =
        window.Gregoir.vaultRuntimeInstance.service;

      var conversation = await service.get(
        'conversations',
        ids.conversationId
      );

      var message = await service.get(
        'messages',
        ids.messageId
      );

      return {
        conversation: conversation.record,
        message: message.record
      };
    }, {
      conversationId: conversationId,
      messageId: messageId
    });

    assert.strictEqual(beforeImport.conversation, null);
    assert.strictEqual(beforeImport.message, null);

    await page.locator(
      '#vault-conversation-import-confirm'
    ).click();

    await page.waitForFunction(function () {
      return document.getElementById(
        'vault-conversation-import-status'
      ).textContent.indexOf('Import complete') !== -1;
    });

    var afterImport = await page.evaluate(async function (ids) {
      var service =
        window.Gregoir.vaultRuntimeInstance.service;

      var conversation = await service.get(
        'conversations',
        ids.conversationId
      );

      var message = await service.get(
        'messages',
        ids.messageId
      );

      return {
        conversation: conversation.record,
        message: message.record
      };
    }, {
      conversationId: conversationId,
      messageId: messageId
    });

    assert.strictEqual(
      afterImport.conversation.kind,
      'conversation-record'
    );

    assert.strictEqual(
      afterImport.message.kind,
      'message-record'
    );

    assert.strictEqual(
      afterImport.message.conversationId,
      conversationId
    );

    await page.reload({ waitUntil: 'load' });

    await page.waitForFunction(function () {
      return window.Gregoir &&
        window.Gregoir.vaultRuntimeStatus &&
        window.Gregoir.vaultRuntimeStatus.ok === true &&
        document.getElementById(
          'vault-conversation-import-panel'
        ).hidden === false;
    });

    await page.locator(
      '#vault-conversation-import-file'
    ).setInputFiles(file);

    await page.waitForFunction(function () {
      return document.getElementById(
        'vault-conversation-import-status'
      ).textContent.indexOf(
        'All conversations are already present and verified.'
      ) !== -1;
    });

    var repeatedPreview = await page.locator(
      '#vault-conversation-import-summary'
    ).textContent();

    assert.ok(
      repeatedPreview.includes(
        'Already present and verified: 1'
      )
    );

    assert.strictEqual(
      await page.locator(
        '#vault-conversation-import-confirm'
      ).isHidden(),
      true
    );

    var finalRecords = await page.evaluate(async function (ids) {
      var service =
        window.Gregoir.vaultRuntimeInstance.service;

      var conversation = await service.get(
        'conversations',
        ids.conversationId
      );

      var message = await service.get(
        'messages',
        ids.messageId
      );

      return {
        conversation: conversation.record,
        message: message.record
      };
    }, {
      conversationId: conversationId,
      messageId: messageId
    });

    assert.strictEqual(
      finalRecords.conversation.kind,
      'conversation-record'
    );

    assert.strictEqual(
      finalRecords.message.kind,
      'message-record'
    );
  });
  
  try {
    await runStorageBenchmark();
    await runArchiveBenchmark();
    await registryBenchmark.run(openPage);
  } catch (error) {
    failures++;
    console.error('FAIL benchmark diagnostics');
    console.error(error.stack || error.message);
  }

  console.log('');
  console.log(passed + '/' + (passed + failures) + ' browser tests passed');

  await browser.close();
  await new Promise(function (resolve) {
    server.close(resolve);
  });

  if (failures) {
    process.exitCode = 1;
  }
}

run().catch(async function (error) {
  console.error(error.stack || error.message);

  if (browser) await browser.close();

  if (server) {
    await new Promise(function (resolve) {
      server.close(resolve);
    });
  }

  process.exitCode = 1;
});

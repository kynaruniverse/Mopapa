'use strict';

var registryWorkload = require('./schema-v4-registry-workload');

var WARMUP_RUNS = 3;
var MEASURED_RUNS = 30;

function makeSchemaV3Projection(workload) {
  return {
    schemaVersion: 3,
    entries: [],
    learned: {},
    customRooms: [],
    ask: {
      aliases: [],
      boosts: {},
      unanswered: []
    },
    conversations: workload.conversations,
    messages: workload.messages,
    memories: [],
    memorySources: [],
    memoryRelations: []
  };
}

async function run(openPage) {
  var rows = [];

  for (
    var sizeIndex = 0;
    sizeIndex < registryWorkload.WORKLOAD_SIZES.length;
    sizeIndex++
  ) {
    var registrySize =
      registryWorkload.WORKLOAD_SIZES[sizeIndex];

    var workload =
      registryWorkload.buildWorkload(registrySize);

    var projection = makeSchemaV3Projection(workload);

    var fixture = {
      registryEntries: workload.importedRecordIdentities.length,
      sourceConversations: workload.conversations.length,
      sourceMessages:
        workload.importedRecordIdentities.filter(function (identity) {
          return identity.sourceRecordType === 'message';
        }).length,
      activeMessages: workload.messages.length,
      suppressedMessages:
        workload.importedRecordIdentities.filter(function (identity) {
          return (
            identity.sourceRecordType === 'message' &&
            identity.status === 'suppressed'
          );
        }).length
    };

    var opened = await openPage();

    try {
      var result = await opened.page.evaluate(function (input) {
        var KEY = 'gregoir.v1';
        var store = window.Gregoir.store;
        var raw = JSON.stringify(input.projection);
        var expected = {
          conversations: input.projection.conversations.length,
          messages: input.projection.messages.length
        };

        function validLoadedData(data) {
          if (
            !data ||
            data.corrupt === true ||
            data.schemaVersion !== 3 ||
            data.conversations.length !== expected.conversations ||
            data.messages.length !== expected.messages
          ) {
            return false;
          }

          if (expected.messages > 0) {
            if (
              data.messages[0].text !==
                input.projection.messages[0].text ||
              data.messages[data.messages.length - 1].text !==
                input.projection.messages[
                  input.projection.messages.length - 1
                ].text
            ) {
              return false;
            }
          }

          return true;
        }

        function statistics(values) {
          if (!values.length) return null;

          var sorted = values.slice().sort(function (a, b) {
            return a - b;
          });

          var middle = Math.floor(sorted.length / 2);
          var median = sorted.length % 2
            ? sorted[middle]
            : (sorted[middle - 1] + sorted[middle]) / 2;

          var p95Index = Math.ceil(sorted.length * 0.95) - 1;

          function rounded(value) {
            return Number(value.toFixed(2));
          }

          return {
            samples: sorted.length,
            medianMs: rounded(median),
            p95Ms: rounded(sorted[p95Index]),
            minMs: rounded(sorted[0]),
            maxMs: rounded(sorted[sorted.length - 1])
          };
        }

        function measureStage(prepare, operation) {
          var values = [];
          var failures = 0;
          var failureMessage = null;

          function runOnce(measured) {
            try {
              if (prepare && prepare() === false) {
                failures++;
                failureMessage = 'Preparation failed';
                return false;
              }

              var start = performance.now();
              var result = operation();
              var elapsed = performance.now() - start;

              if (result === false) {
                failures++;
                failureMessage = 'Operation returned false';
                return false;
              }

              if (measured) values.push(elapsed);

              return true;
            } catch (error) {
              failures++;
              failureMessage = error.message || String(error);
              return false;
            }
          }

          for (var warmup = 0; warmup < input.warmupRuns; warmup++) {
            if (!runOnce(false)) {
              return {
                status: 'warmup_failed',
                warmupRuns: warmup + 1,
                measuredRuns: 0,
                failures: failures,
                failure: failureMessage,
                statistics: null
              };
            }
          }

          for (var sample = 0; sample < input.measuredRuns; sample++) {
            if (!runOnce(true)) break;
          }

          return {
            status: failures
              ? 'failed'
              : values.length === input.measuredRuns
                ? 'complete'
                : 'incomplete',
            warmupRuns: input.warmupRuns,
            measuredRuns: values.length,
            failures: failures,
            failure: failureMessage,
            statistics: statistics(values)
          };
        }

        var seedStorageError = null;

        try {
          localStorage.setItem(KEY, raw);
        } catch (error) {
          seedStorageError = error;
        }

        if (seedStorageError) {
          var failedParseStage = measureStage(
            null,
            function () {
              return JSON.parse(raw);
            }
          );

          var failedSerializationStage = measureStage(
            null,
            function () {
              return JSON.stringify(input.projection);
            }
          );

          var seedFailure =
            seedStorageError.name + ': ' +
            (seedStorageError.message || String(seedStorageError));

          function blockedStage() {
            return {
              status: 'not_run',
              warmupRuns: 0,
              measuredRuns: 0,
              failures: 0,
              failure: 'Initial fixture storage write failed: ' + seedFailure,
              statistics: null
            };
          }

          return {
            seedStorageStatus:
              seedStorageError.name === 'QuotaExceededError'
                ? 'quota_exceeded'
                : 'seed_write_failed',
            seedStorageFailure: seedFailure,
            initialLoadValid: null,
            rawJsonCharacters: raw.length,
            approximateUtf16Bytes: raw.length * 2,
            loadedConversations: expected.conversations,
            loadedMessages: expected.messages,
            stages: {
              jsonParse: failedParseStage,
              jsonSerialization: failedSerializationStage,
              applicationLoadAndSchemaV3Validation: blockedStage(),
              applicationSaveTransaction: blockedStage(),
              exactPersistedReadBack: blockedStage(),
              postWriteLoadAndSchemaV3Validation: blockedStage()
            },
            unavailableStages: {
              schemaV4MetadataStructuralValidation:
                'No production schema-v4 structural validator exists',
              schemaV4RegistrySemanticValidation:
                'No production schema-v4 registry validator exists',
              schemaV4CrossReferenceValidation:
                'No production schema-v4 cross-reference validator exists',
              isolatedPrimaryStorageWrite:
                'The current application exposes save as a combined serialization, write and read-back transaction',
              schemaV4RecoveryCopy:
                'The current application has no schema-v4 registry state to preserve',
              schemaV4BackupRestore:
                'The current backup format does not contain schema-v4 registry metadata'
            },
            environment: {
              userAgent: navigator.userAgent,
              hardwareConcurrency:
                navigator.hardwareConcurrency || null,
              deviceMemory:
                navigator.deviceMemory || null,
              deviceMemoryAvailability:
                typeof navigator.deviceMemory === 'number'
                  ? 'reported'
                  : 'not exposed by browser'
            }
          };
        }

        var initialData = store.load();

        var initialValid = validLoadedData(initialData);

        var parseStage = measureStage(
          null,
          function () {
            return JSON.parse(raw);
          }
        );

        var serializationStage = measureStage(
          null,
          function () {
            return JSON.stringify(input.projection);
          }
        );

        var applicationLoadStage = measureStage(
          function () {
            localStorage.setItem(KEY, raw);
            return true;
          },
          function () {
            return validLoadedData(store.load());
          }
        );

        var applicationSaveStage = measureStage(
          function () {
            localStorage.setItem(KEY, raw);

            return validLoadedData(store.load());
          },
          function () {
            return store.save();
          }
        );

        var savedRaw = localStorage.getItem(KEY);

        var readBackStage = {
          status: 'not_run',
          warmupRuns: 0,
          measuredRuns: 0,
          failures: 0,
          failure: 'Application save transaction did not complete',
          statistics: null
        };

        var postWriteLoadStage = {
          status: 'not_run',
          warmupRuns: 0,
          measuredRuns: 0,
          failures: 0,
          failure: 'Application save transaction did not complete',
          statistics: null
        };

        if (applicationSaveStage.status === 'complete') {
          readBackStage = measureStage(
            null,
            function () {
              return localStorage.getItem(KEY) === savedRaw;
            }
          );

          postWriteLoadStage = measureStage(
            null,
            function () {
              return validLoadedData(store.load());
            }
          );
        }

        return {
          seedStorageStatus: 'complete',
          seedStorageFailure: null,
          initialLoadValid: initialValid,
          rawJsonCharacters: raw.length,
          approximateUtf16Bytes: raw.length * 2,
          loadedConversations: expected.conversations,
          loadedMessages: expected.messages,
          stages: {
            jsonParse: parseStage,
            jsonSerialization: serializationStage,
            applicationLoadAndSchemaV3Validation:
              applicationLoadStage,
            applicationSaveTransaction:
              applicationSaveStage,
            exactPersistedReadBack:
              readBackStage,
            postWriteLoadAndSchemaV3Validation:
              postWriteLoadStage
          },
          unavailableStages: {
            schemaV4MetadataStructuralValidation:
              'No production schema-v4 structural validator exists',
            schemaV4RegistrySemanticValidation:
              'No production schema-v4 registry validator exists',
            schemaV4CrossReferenceValidation:
              'No production schema-v4 cross-reference validator exists',
            isolatedPrimaryStorageWrite:
              'The current application exposes save as a combined serialization, write and read-back transaction',
            schemaV4RecoveryCopy:
              'The current application has no schema-v4 registry state to preserve',
            schemaV4BackupRestore:
              'The current backup format does not contain schema-v4 registry metadata'
          },
          environment: {
            userAgent: navigator.userAgent,
            hardwareConcurrency:
              navigator.hardwareConcurrency || null,
            deviceMemory:
              navigator.deviceMemory || null,
            deviceMemoryAvailability:
              typeof navigator.deviceMemory === 'number'
                ? 'reported'
                : 'not exposed by browser'
          }
        };
      }, {
        projection: projection,
        warmupRuns: WARMUP_RUNS,
        measuredRuns: MEASURED_RUNS
      });

      var row = {
        registryEntries: fixture.registryEntries,
        sourceConversations: fixture.sourceConversations,
        sourceMessages: fixture.sourceMessages,
        activeMessages: fixture.activeMessages,
        suppressedMessages: fixture.suppressedMessages,
        loadedConversations: result.loadedConversations,
        loadedMessages: result.loadedMessages,
        seedStorageStatus: result.seedStorageStatus,
        seedStorageFailure: result.seedStorageFailure,
        initialLoadValid: result.initialLoadValid,
        rawJsonCharacters: result.rawJsonCharacters,
        approximateUtf16Bytes: result.approximateUtf16Bytes,
        stages: result.stages,
        unavailableStages: result.unavailableStages,
        environment: result.environment,
        fixtureDigestCaveat:
          'Fixture digests use the restricted test canonicalizer; this benchmark does not claim RFC 8785 conformance or measure v4 digest validation'
      };

      rows.push(row);

      console.log(
        'SCHEMA-V4 REGISTRY BENCHMARK: ' +
        registrySize + ' identity entries'
      );

      console.table([
        {
          stage: 'JSON parse',
          status: result.stages.jsonParse.status,
          medianMs:
            result.stages.jsonParse.statistics &&
            result.stages.jsonParse.statistics.medianMs,
          p95Ms:
            result.stages.jsonParse.statistics &&
            result.stages.jsonParse.statistics.p95Ms
        },
        {
          stage: 'JSON serialization',
          status: result.stages.jsonSerialization.status,
          medianMs:
            result.stages.jsonSerialization.statistics &&
            result.stages.jsonSerialization.statistics.medianMs,
          p95Ms:
            result.stages.jsonSerialization.statistics &&
            result.stages.jsonSerialization.statistics.p95Ms
        },
        {
          stage: 'Application load + schema-v3 validation',
          status:
            result.stages.applicationLoadAndSchemaV3Validation.status,
          medianMs:
            result.stages.applicationLoadAndSchemaV3Validation.statistics &&
            result.stages.applicationLoadAndSchemaV3Validation.statistics.medianMs,
          p95Ms:
            result.stages.applicationLoadAndSchemaV3Validation.statistics &&
            result.stages.applicationLoadAndSchemaV3Validation.statistics.p95Ms
        },
        {
          stage: 'Application save transaction',
          status: result.stages.applicationSaveTransaction.status,
          medianMs:
            result.stages.applicationSaveTransaction.statistics &&
            result.stages.applicationSaveTransaction.statistics.medianMs,
          p95Ms:
            result.stages.applicationSaveTransaction.statistics &&
            result.stages.applicationSaveTransaction.statistics.p95Ms
        },
        {
          stage: 'Exact persisted read-back',
          status: result.stages.exactPersistedReadBack.status,
          medianMs:
            result.stages.exactPersistedReadBack.statistics &&
            result.stages.exactPersistedReadBack.statistics.medianMs,
          p95Ms:
            result.stages.exactPersistedReadBack.statistics &&
            result.stages.exactPersistedReadBack.statistics.p95Ms
        },
        {
          stage: 'Post-write load + schema-v3 validation',
          status:
            result.stages.postWriteLoadAndSchemaV3Validation.status,
          medianMs:
            result.stages.postWriteLoadAndSchemaV3Validation.statistics &&
            result.stages.postWriteLoadAndSchemaV3Validation.statistics.medianMs,
          p95Ms:
            result.stages.postWriteLoadAndSchemaV3Validation.statistics &&
            result.stages.postWriteLoadAndSchemaV3Validation.statistics.p95Ms
        }
      ]);

      console.log(
        'Unavailable v4-specific measurements:',
        result.unavailableStages
      );

      console.log('Benchmark environment:', result.environment);
      
      assertBenchmarkCorrectness(row);
    } finally {
      await opened.context.close();
    }
  }

  console.log('SCHEMA-V4 REGISTRY BENCHMARK SUMMARY');
  console.table(rows.map(function (row) {
    return {
      registryEntries: row.registryEntries,
      activeMessagesLoaded: row.loadedMessages,
      seedStorageStatus: row.seedStorageStatus,      
      initialLoadValid: row.initialLoadValid,
      saveStatus: row.stages.applicationSaveTransaction.status,
      saveMedianMs:
        row.stages.applicationSaveTransaction.statistics &&
        row.stages.applicationSaveTransaction.statistics.medianMs
    };
  }));

  console.log(
    'Important: these are CI Chromium measurements of the schema-v3 ' +
    'record projection, not physical Android results or schema-v4 ' +
    'registry validation results.'
  );
}

function assertBenchmarkCorrectness(row) {
  if (row.seedStorageStatus === 'quota_exceeded') {
    console.warn(
      'BENCHMARK STORAGE QUOTA BOUNDARY:',
      row.registryEntries,
      row.seedStorageFailure
    );
    return;
  }

  if (row.seedStorageStatus !== 'complete') {
    throw new Error(
      'Initial benchmark fixture storage failed at registry size ' +
      row.registryEntries + ': ' + row.seedStorageFailure
    );
  }  
  if (!row.initialLoadValid) {
    throw new Error(
      'Schema-v3 projection failed initial validation at registry size ' +
      row.registryEntries
    );
  }

  if (
    row.stages.jsonParse.status !== 'complete' ||
    row.stages.jsonSerialization.status !== 'complete' ||
    row.stages.applicationLoadAndSchemaV3Validation.status !== 'complete'
  ) {
    throw new Error(
      'A required schema-v3 benchmark stage did not complete at registry size ' +
      row.registryEntries
    );
  }

  if (
    row.stages.applicationSaveTransaction.status === 'complete'
  ) {
    if (
      row.stages.exactPersistedReadBack.status !== 'complete' ||
      row.stages.postWriteLoadAndSchemaV3Validation.status !== 'complete'
    ) {
      throw new Error(
        'Post-write correctness checks did not complete at registry size ' +
        row.registryEntries
      );
    }
  } else {
    console.warn(
      'BENCHMARK SAVE FAILURE BOUNDARY:',
      row.registryEntries,
      row.stages.applicationSaveTransaction
    );
  }
}

module.exports = {
  run: run
};
'use strict';

var Mopapa = window.Mopapa = window.Mopapa || {};

Mopapa.archiveMigration = (function () {
  function create(options) {
    options = options || {};

    var getSnapshot = options.getSnapshot;
    var repository = options.repository;
    var integrity = options.integrity ||
      Mopapa.archiveIntegrity;
    var validation = options.validation ||
      Mopapa.archiveValidation;
    var inFlight = null;

    if (
      typeof getSnapshot !== 'function' ||
      !repository ||
      typeof repository.loadAll !== 'function' ||
      typeof repository.getMetadata !== 'function' ||
      typeof repository.importSnapshot !== 'function' ||
      !integrity ||
      typeof integrity.canonicalize !== 'function' ||
      typeof integrity.digest !== 'function' ||
      !validation ||
      typeof validation.validDatasetId !== 'function'
    ) {
      throw new TypeError(
        'Archive migration dependencies are incomplete'
      );
    }

    function fail(reason, extra) {
      var result = {
        ok: false,
        reason: reason,
        sourcePreserved: true
      };

      if (extra && typeof extra === 'object') {
        Object.keys(extra).forEach(function (key) {
          result[key] = extra[key];
        });
      }

      return result;
    }

    function sortedRecords(records) {
      if (!Array.isArray(records)) {
        throw new TypeError(
          'Archive collections must be arrays'
        );
      }

      var result = records.slice();

      result.forEach(function (record) {
        if (
          !record ||
          typeof record !== 'object' ||
          Array.isArray(record) ||
          typeof record.id !== 'string' ||
          !record.id
        ) {
          throw new TypeError(
            'Archive records must have valid identifiers'
          );
        }
      });

      result.sort(function (a, b) {
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      });

      return result;
    }

    function canonicalArchive(datasetId, conversations, messages) {
      return integrity.canonicalize({
        datasetId: datasetId,
        conversations: sortedRecords(conversations),
        messages: sortedRecords(messages)
      });
    }

    function destinationMatches(destination, expectedMetadata, snapshot) {
      if (
        !destination ||
        !Array.isArray(destination.conversations) ||
        !Array.isArray(destination.messages)
      ) {
        return false;
      }

      if (
        integrity.canonicalize(destination.metadata) !==
        integrity.canonicalize(expectedMetadata)
      ) {
        return false;
      }

      return canonicalArchive(
        snapshot.datasetId,
        destination.conversations,
        destination.messages
      ) === canonicalArchive(
        snapshot.datasetId,
        snapshot.conversations,
        snapshot.messages
      );
    }

    function readDestination() {
      return Promise.all([
        repository.loadAll(),
        repository.getMetadata()
      ]).then(function (results) {
        var collections = results[0];

        if (
          !collections ||
          !Array.isArray(collections.conversations) ||
          !Array.isArray(collections.messages)
        ) {
          throw new TypeError(
            'Archive repository returned invalid collections'
          );
        }

        return {
          conversations: collections.conversations,
          messages: collections.messages,
          metadata: results[1]
        };
      });
    }

    function isEmpty(destination) {
      return (
        destination.conversations.length === 0 &&
        destination.messages.length === 0 &&
        destination.metadata === null
      );
    }

    function runOnce() {
      var snapshot;

      try {
        snapshot = getSnapshot();
      } catch (error) {
        return Promise.resolve(
          fail('source-snapshot-error')
        );
      }

      if (!snapshot || snapshot.ok !== true) {
        return Promise.resolve(
          fail(
            'source-snapshot-unavailable',
            {
              sourceReason: snapshot && snapshot.reason
                ? snapshot.reason
                : 'unknown'
            }
          )
        );
      }

      if (
        snapshot.formatVersion !== 1 ||
        !validation.validDatasetId(snapshot.datasetId) ||
        !Array.isArray(snapshot.conversations) ||
        !Array.isArray(snapshot.messages) ||
        snapshot.conversationCount !==
          snapshot.conversations.length ||
        snapshot.messageCount !== snapshot.messages.length ||
        typeof snapshot.sourceCanonicalJSON !== 'string'
      ) {
        return Promise.resolve(
          fail('source-snapshot-invalid')
        );
      }

      var sourcePayload = {
        datasetId: snapshot.datasetId,
        conversations: snapshot.conversations,
        messages: snapshot.messages
      };

      try {
        if (
          integrity.canonicalize(sourcePayload) !==
          snapshot.sourceCanonicalJSON
        ) {
          return Promise.resolve(
            fail('source-canonical-mismatch')
          );
        }
      } catch (error) {
        return Promise.resolve(
          fail('source-canonical-invalid')
        );
      }

      return integrity.digest(
        sourcePayload,
        'sha256'
      ).then(function (digest) {
        var metadata = {
          migrationType: 'mopapa-schema-v3-indexeddb-copy',
          formatVersion: 1,
          sourceSchemaVersion: 3,
          datasetId: snapshot.datasetId,
          conversationCount: snapshot.conversationCount,
          messageCount: snapshot.messageCount,
          digestAlgorithm: 'sha256',
          digest: digest
        };

        return readDestination().then(function (destination) {
          if (!isEmpty(destination)) {
            if (
              destinationMatches(
                destination,
                metadata,
                snapshot
              )
            ) {
              return {
                ok: true,
                imported: false,
                alreadyImported: true,
                conversationCount: snapshot.conversationCount,
                messageCount: snapshot.messageCount,
                digestAlgorithm: 'sha256',
                digest: digest,
                sourcePreserved: true
              };
            }

            return fail('destination-not-empty');
          }

          return repository.importSnapshot(
            snapshot.conversations,
            snapshot.messages,
            metadata
          ).then(function (importResult) {
            if (
              !importResult ||
              importResult.ok !== true ||
              importResult.imported !== true
            ) {
              return readDestination().then(function (afterRace) {
                if (
                  destinationMatches(
                    afterRace,
                    metadata,
                    snapshot
                  )
                ) {
                  return {
                    ok: true,
                    imported: false,
                    alreadyImported: true,
                    conversationCount: snapshot.conversationCount,
                    messageCount: snapshot.messageCount,
                    digestAlgorithm: 'sha256',
                    digest: digest,
                    sourcePreserved: true
                  };
                }

                return fail(
                  importResult &&
                  importResult.reason === 'destination-not-empty'
                    ? 'destination-not-empty'
                    : 'import-not-completed'
                );
              });
            }

            return readDestination().then(function (afterImport) {
              if (
                !destinationMatches(
                  afterImport,
                  metadata,
                  snapshot
                )
              ) {
                return fail(
                  'readback-verification-failed',
                  {
                    imported: true
                  }
                );
              }

              return {
                ok: true,
                imported: true,
                alreadyImported: false,
                conversationCount: snapshot.conversationCount,
                messageCount: snapshot.messageCount,
                digestAlgorithm: 'sha256',
                digest: digest,
                sourcePreserved: true
              };
            });
          });
        });
      }).catch(function () {
        return fail('migration-operation-failed');
      });
    }

    function run() {
      if (inFlight) {
        return inFlight;
      }

      inFlight = runOnce().then(
        function (result) {
          inFlight = null;
          return result;
        },
        function () {
          inFlight = null;
          return fail('migration-operation-failed');
        }
      );

      return inFlight;
    }

    return {
      run: run
    };
  }

  return {
    create: create
  };
})();
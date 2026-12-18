'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.archiveMigration = (function () {
  function create(options) {
    options = options || {};

    var getSnapshot = options.getSnapshot;
    var repository = options.repository;
    var integrity = options.integrity ||
      Gregoir.archiveIntegrity;
    var validation = options.validation ||
      Gregoir.archiveValidation;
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

    function orderedRecords(records, order) {
      if (
        !Array.isArray(records) ||
        !Array.isArray(order) ||
        records.length !== order.length
      ) {
        return null;
      }

      var byId = Object.create(null);

      for (var i = 0; i < records.length; i++) {
        var record = records[i];

        if (
          !record ||
          typeof record !== 'object' ||
          Array.isArray(record) ||
          typeof record.id !== 'string' ||
          !record.id ||
          Object.prototype.hasOwnProperty.call(
            byId,
            record.id
          )
        ) {
          return null;
        }

        byId[record.id] = record;
      }

      var result = [];

      for (var j = 0; j < order.length; j++) {
        var id = order[j];

        if (
          typeof id !== 'string' ||
          !Object.prototype.hasOwnProperty.call(byId, id)
        ) {
          return null;
        }

        result.push(byId[id]);
        delete byId[id];
      }

      if (Object.keys(byId).length !== 0) {
        return null;
      }

      return result;
    }

    function canonicalArchive(
      datasetId,
      conversations,
      messages,
      conversationOrder,
      messageOrder
    ) {
      var orderedConversations = orderedRecords(
        conversations,
        conversationOrder
      );

      var orderedMessages = orderedRecords(
        messages,
        messageOrder
      );

      if (
        orderedConversations === null ||
        orderedMessages === null
      ) {
        return null;
      }

      return integrity.canonicalize({
        datasetId: datasetId,
        conversations: orderedConversations,
        messages: orderedMessages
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
        Array.isArray(destination.metadataEntries) &&
        (
          destination.metadataEntries.length !== 1 ||
          destination.metadataEntries[0].key !== 'archive'
        )
      ) {
        return false;
      }

      if (
        integrity.canonicalize(destination.metadata) !==
        integrity.canonicalize(expectedMetadata)
      ) {
        return false;
      }

      var destinationCanonical = canonicalArchive(
        snapshot.datasetId,
        destination.conversations,
        destination.messages,
        expectedMetadata.conversationOrder,
        expectedMetadata.messageOrder
      );

      var sourceCanonical = canonicalArchive(
        snapshot.datasetId,
        snapshot.conversations,
        snapshot.messages,
        expectedMetadata.conversationOrder,
        expectedMetadata.messageOrder
      );

      return (
        destinationCanonical !== null &&
        sourceCanonical !== null &&
        destinationCanonical === sourceCanonical
      );
    }

    function readDestination() {
      if (typeof repository.loadState === 'function') {
        return repository.loadState().then(function (state) {
          if (
            !state ||
            !Array.isArray(state.conversations) ||
            !Array.isArray(state.messages) ||
            !Array.isArray(state.metadata)
          ) {
            throw new TypeError(
              'Archive repository returned invalid state'
            );
          }

          var archiveRecords = state.metadata.filter(
            function (record) {
              return record && record.key === 'archive';
            }
          );

          if (archiveRecords.length > 1) {
            throw new TypeError(
              'Archive repository returned duplicate migration metadata'
            );
          }

          return {
            conversations: state.conversations,
            messages: state.messages,
            metadata: archiveRecords.length
              ? archiveRecords[0].value
              : null,
            metadataEntries: state.metadata
          };
        });
      }

      return Promise.all([
        repository.loadAll(),
        repository.getMetadata()
      ]).then(function (results) {
        var collections = results[0];
        var metadata = results[1];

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
          metadata: metadata,
          metadataEntries: metadata === null
            ? []
            : [{
              key: 'archive',
              value: metadata
            }]
        };
      });
    }

    function isEmpty(destination) {
      var metadataEmpty = Array.isArray(destination.metadataEntries)
        ? destination.metadataEntries.length === 0
        : destination.metadata === null;

      return (
        destination.conversations.length === 0 &&
        destination.messages.length === 0 &&
        metadataEmpty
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
          migrationType: 'gregoir-schema-v3-indexeddb-copy',
          formatVersion: 1,
          sourceSchemaVersion: 3,
          datasetId: snapshot.datasetId,
          conversationCount: snapshot.conversationCount,
          messageCount: snapshot.messageCount,
          conversationOrder: snapshot.conversations.map(
            function (record) {
              return record.id;
            }
          ),
          messageOrder: snapshot.messages.map(
            function (record) {
              return record.id;
            }
          ),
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
      }).catch(function (error) {
        return fail(
          'migration-operation-failed',
          {
            detail: error && error.message
              ? error.message
              : String(error)
          }
        );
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
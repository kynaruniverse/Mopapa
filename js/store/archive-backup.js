
'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.archiveBackup = (function () {
    var FORMAT = 'gregoir-portable-backup';
  var FORMAT_VERSION = 1;

  function isPlainObject(value) {
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value)
    ) {
      return false;
    }

    var prototype = Object.getPrototypeOf(value);

    return prototype === Object.prototype ||
      prototype === null;
  }

  function hasExactKeys(value, expected) {
    if (!isPlainObject(value)) {
      return false;
    }

    var actual = Object.keys(value);

    if (actual.length !== expected.length) {
      return false;
    }

    for (var i = 0; i < expected.length; i++) {
      if (
        !Object.prototype.hasOwnProperty.call(
          value,
          expected[i]
        )
      ) {
        return false;
      }
    }

    return true;
  }

  function clone(value, integrity) {
    return JSON.parse(integrity.canonicalize(value));
  }

  function validateMetadata(metadata, validation, datasetId) {
    if (!Array.isArray(metadata)) return false;

    var keys = Object.create(null);
    var archiveFound = false;
    var runtimeFound = false;
    var runtimeMetadata = null;
    var archiveMetadata = null;

    for (var i = 0; i < metadata.length; i++) {
      var record = metadata[i];

      if (
        !hasExactKeys(record, ['key', 'value']) ||
        typeof record.key !== 'string' ||
        !record.key.trim() ||
        keys[record.key] ||
        !isPlainObject(record.value)
      ) {
        return false;
      }

      keys[record.key] = true;

      if (record.key === 'archive') {
        archiveFound = true;
        archiveMetadata = record.value;

        if (
          !validation.validMigrationProof(record.value) ||
          record.value.datasetId !== datasetId
        ) {
          return false;
        }
      }

      if (record.key === 'runtime') {
        runtimeFound = true;
        runtimeMetadata = record.value;
      }
    }

    if (runtimeFound && !archiveFound) return false;

    return {
      ok: true,
      archiveFound: archiveFound,
      runtimeFound: runtimeFound,
      archiveMetadata: archiveMetadata,
      runtimeMetadata: runtimeMetadata
    };
  }

  function runtimePayload(backup) {
    var runtime = backup.archive.metadata.filter(
      function (record) {
        return record.key === 'runtime';
      }
    )[0];

    if (!runtime) return null;

    var value = runtime.value;

    return {
      formatVersion: value.formatVersion,
      datasetId: value.datasetId,
      revision: value.revision,
      conversationOrder: value.conversationOrder,
      messageOrder: value.messageOrder,
      migrationProof: value.migrationProof,
      conversations: backup.archive.conversations,
      messages: backup.archive.messages
    };
  }

  function validateStructure(backup, validation, integrity) {
    if (
      !hasExactKeys(backup, [
        'format',
        'formatVersion',
        'createdAt',
        'datasetId',
        'application',
        'archive',
        'integrity'
      ]) ||
      backup.format !== FORMAT ||
      backup.formatVersion !== FORMAT_VERSION ||
      !validation.validDatasetId(backup.datasetId) ||
      !validation.validArchiveTimestamp(backup.createdAt, true) ||
      !isPlainObject(backup.application) ||
      !hasExactKeys(backup.archive, [
        'conversations',
        'messages',
        'metadata'
      ]) ||
      !Array.isArray(backup.archive.conversations) ||
      !Array.isArray(backup.archive.messages) ||
      !Array.isArray(backup.archive.metadata) ||
      !hasExactKeys(backup.integrity, [
        'algorithm',
        'digest'
      ]) ||
      backup.integrity.algorithm !== 'sha512' ||
      typeof backup.integrity.digest !== 'string' ||
      !/^[0-9a-f]{128}$/i.test(backup.integrity.digest)
    ) {
      return {
        ok: false,
        reason: 'invalid-backup-envelope'
      };
    }

    if (
      backup.application.schemaVersion !== 3 ||
      backup.application.datasetId !== backup.datasetId ||
      !validation.validSchemaV3ArchiveCollections(
        backup.application
      ) ||
      !validation.validSchemaV3ArchiveRepositoryCollections(
        backup.archive.conversations,
        backup.archive.messages
      )
    ) {
      return {
        ok: false,
        reason: 'backup-data-validation'
      };
    }

    var metadataResult = validateMetadata(
      backup.archive.metadata,
      validation,
      backup.datasetId
    );

    if (!metadataResult || metadataResult.ok !== true) {
      return {
        ok: false,
        reason: 'backup-metadata-validation'
      };
    }

    if (metadataResult.runtimeFound) {
      var runtime = metadataResult.runtimeMetadata;

      if (
        runtime.formatVersion !== 1 ||
        runtime.datasetId !== backup.datasetId ||
        typeof runtime.revision !== 'number' ||
        !isFinite(runtime.revision) ||
        runtime.revision < 0 ||
        Math.floor(runtime.revision) !== runtime.revision ||
        runtime.conversationCount !==
          backup.archive.conversations.length ||
        runtime.messageCount !==
          backup.archive.messages.length ||
        !Array.isArray(runtime.conversationOrder) ||
        !Array.isArray(runtime.messageOrder) ||
        !validation.validMigrationProof(runtime.migrationProof) ||
        runtime.migrationProof.datasetId !== backup.datasetId ||
        runtime.digestAlgorithm !== 'sha512' ||
        typeof runtime.digest !== 'string' ||
        !/^[0-9a-f]{128}$/i.test(runtime.digest) ||
        runtime.conversationOrder.length !==
          backup.archive.conversations.length ||
        runtime.messageOrder.length !==
          backup.archive.messages.length
      ) {
        return {
          ok: false,
          reason: 'runtime-metadata-validation'
        };
      }

      for (
        var c = 0;
        c < backup.archive.conversations.length;
        c++
      ) {
        if (
          runtime.conversationOrder[c] !==
          backup.archive.conversations[c].id
        ) {
          return {
            ok: false,
            reason: 'runtime-conversation-order'
          };
        }
      }

      for (
        var m = 0;
        m < backup.archive.messages.length;
        m++
      ) {
        if (
          runtime.messageOrder[m] !==
          backup.archive.messages[m].id
        ) {
          return {
            ok: false,
            reason: 'runtime-message-order'
          };
        }
      }

      try {
        if (
          integrity.canonicalize(runtime.migrationProof) !==
          integrity.canonicalize(metadataResult.archiveMetadata)
        ) {
          return {
            ok: false,
            reason: 'runtime-migration-proof-mismatch'
          };
        }
      } catch (error) {
        return {
          ok: false,
          reason: 'runtime-migration-proof-invalid'
        };
      }
    }

    return {
      ok: true,
      metadata: metadataResult
    };
  }

  function payloadWithoutIntegrity(backup) {
    return {
      format: backup.format,
      formatVersion: backup.formatVersion,
      createdAt: backup.createdAt,
      datasetId: backup.datasetId,
      application: backup.application,
      archive: backup.archive
    };
  }

  function validate(backup) {
    var validation = Gregoir.archiveValidation;
    var integrity = Gregoir.archiveIntegrity;

    if (
      !validation ||
      !integrity ||
      typeof integrity.verify !== 'function'
    ) {
      return Promise.resolve({
        ok: false,
        reason: 'backup-validation-dependencies-unavailable'
      });
    }

    var structure;

    try {
      structure = validateStructure(
        backup,
        validation,
        integrity
      );
    } catch (error) {
      return Promise.resolve({
        ok: false,
        reason: 'backup-structure-invalid'
      });
    }

    if (!structure.ok) {
      return Promise.resolve(structure);
    }

    var payload;

    try {
      payload = payloadWithoutIntegrity(backup);
    } catch (error) {
      return Promise.resolve({
        ok: false,
        reason: 'backup-payload-invalid'
      });
    }

    return integrity.verify(
      payload,
      'sha512',
      backup.integrity.digest
    ).then(function (valid) {
      if (!valid) {
        return {
          ok: false,
          reason: 'backup-digest-mismatch'
        };
      }

      if (structure.metadata.runtimeFound) {
        var runtime = structure.metadata.runtimeMetadata;
        var runtimeData = runtimePayload(backup);

        return integrity.verify(
          runtimeData,
          'sha512',
          runtime.digest
        ).then(function (runtimeValid) {
          return runtimeValid
            ? {
                ok: true,
                datasetId: backup.datasetId,
                formatVersion: FORMAT_VERSION
              }
            : {
                ok: false,
                reason: 'runtime-digest-mismatch'
              };
        });
      }

      return {
        ok: true,
        datasetId: backup.datasetId,
        formatVersion: FORMAT_VERSION
      };
    }).catch(function () {
      return {
        ok: false,
        reason: 'backup-verification-failed'
      };
    });
  }

  function serialize(backup) {
    return validate(backup).then(function (result) {
      if (!result.ok) {
        return result;
      }

      try {
        return {
          ok: true,
          text: Gregoir.archiveIntegrity.canonicalize(backup),
          datasetId: backup.datasetId,
          formatVersion: FORMAT_VERSION
        };
      } catch (error) {
        return {
          ok: false,
          reason: 'backup-serialization-failed'
        };
      }
    }).catch(function () {
      return {
        ok: false,
        reason: 'backup-serialization-failed'
      };
    });
  }

  function parse(text) {
    if (
      typeof text !== 'string' ||
      !text.trim()
    ) {
      return Promise.resolve({
        ok: false,
        reason: 'backup-text-invalid'
      });
    }

    var backup;

    try {
      backup = JSON.parse(text);
    } catch (error) {
      return Promise.resolve({
        ok: false,
        reason: 'backup-json-invalid'
      });
    }

    return validate(backup).then(function (result) {
      if (!result.ok) {
        return result;
      }

      return {
        ok: true,
        backup: backup,
        datasetId: backup.datasetId,
        formatVersion: FORMAT_VERSION
      };
    }).catch(function () {
      return {
        ok: false,
        reason: 'backup-parse-validation-failed'
      };
    });
  }
  
  function create(options) {
    options = options || {};

    var legacyStore = options.legacyStore;
    var repository = options.indexedDBRepository;

    if (
      !legacyStore ||
      typeof legacyStore.getPortableBackupSnapshot !== 'function' ||
      !repository ||
      typeof repository.loadState !== 'function'
    ) {
      throw new TypeError(
        'A compatible application store and archive repository are required'
      );
    }

    function createBackup() {
      var source;

      try {
        source = legacyStore.getPortableBackupSnapshot();
      } catch (error) {
        return Promise.resolve({
          ok: false,
          reason: 'application-snapshot-error'
        });
      }

      if (!source || source.ok !== true) {
        return Promise.resolve({
          ok: false,
          reason: source && source.reason
            ? source.reason
            : 'application-snapshot-unavailable'
        });
      }

      return repository.loadState().then(function (state) {
        var validation = Gregoir.archiveValidation;
        var integrity = Gregoir.archiveIntegrity;

        if (
          !state ||
          !Array.isArray(state.conversations) ||
          !Array.isArray(state.messages) ||
          !Array.isArray(state.metadata)
        ) {
          throw new Error('Archive repository returned invalid state');
        }

        if (
          !validation.validDatasetId(source.datasetId) ||
          source.application.datasetId !== source.datasetId ||
          !Array.isArray(source.application.conversations) ||
          !Array.isArray(source.application.messages) ||
          !validation.validSchemaV3ArchiveRepositoryCollections(
            state.conversations,
            state.messages
          ) ||
          integrity.canonicalize(state.conversations) !==
            integrity.canonicalize(source.application.conversations) ||
          integrity.canonicalize(state.messages) !==
            integrity.canonicalize(source.application.messages)
        ) {
          throw new Error('Backup source validation failed');
        }

        var metadataResult = validateMetadata(
          state.metadata,
          validation,
          source.datasetId
        );

        if (!metadataResult || metadataResult.ok !== true) {
          throw new Error('Archive metadata validation failed');
        }

        var backup = {
          format: FORMAT,
          formatVersion: FORMAT_VERSION,
          createdAt: new Date().toISOString(),
          datasetId: source.datasetId,
          application: clone(source.application, integrity),
          archive: {
            conversations: clone(state.conversations, integrity),
            messages: clone(state.messages, integrity),
            metadata: clone(state.metadata, integrity)
          }
        };

        var payload = payloadWithoutIntegrity(backup);

        return integrity.digest(payload, 'sha512').then(
          function (digest) {
            backup.integrity = {
              algorithm: 'sha512',
              digest: digest
            };

            return validate(backup).then(function (result) {
              if (!result.ok) {
                return result;
              }

              return {
                ok: true,
                backup: backup,
                datasetId: backup.datasetId,
                conversationCount:
                  backup.archive.conversations.length,
                messageCount:
                  backup.archive.messages.length,
                metadataCount:
                  backup.archive.metadata.length
              };
            });
          }
        );
      }).catch(function (error) {
        return {
          ok: false,
          reason: 'backup-creation-failed',
          detail: error && error.message
            ? error.message
            : String(error)
        };
      });
    }

    return {
      create: createBackup,
      validate: validate
    };
  }

  return {
    create: create,
    validate: validate,
    serialize: serialize,
    parse: parse
  };
})();

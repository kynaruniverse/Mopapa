'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.portableBackup = (function () {
  function create(options) {
    options = options || {};

    var legacyStore = options.legacyStore;
    var createRepository = options.createRepository;
    var sharedRepository = options.indexedDBRepository;

    if (
      !legacyStore ||
      typeof legacyStore.getArchiveSnapshot !== 'function' ||
      typeof legacyStore.getPortableBackupSnapshot !== 'function' ||
      (
        typeof createRepository !== 'function' &&
        !sharedRepository
      ) ||
      !Gregoir.archiveMigration ||
      !Gregoir.archiveBackup
    ) {
      throw new TypeError(
        'Portable backup dependencies are incomplete'
      );
    }

    var inFlight = null;

    function cleanup(repository, result) {
      if (
        !repository ||
        typeof repository.destroy !== 'function'
      ) {
        return Promise.resolve(result);
      }

      return Promise.resolve().then(function () {
        return repository.destroy();
      }).then(
        function () {
          return result;
        },
        function () {
          result.cleanupWarning = true;
          return result;
        }
      );
    }

    function createPortableBackup() {
      if (inFlight) {
        return inFlight;
      }

      var repository;

      try {
        repository = typeof createRepository === 'function'
          ? createRepository()
          : sharedRepository;
      } catch (error) {
        return Promise.resolve({
          ok: false,
          reason: 'portable-backup-repository-unavailable'
        });
      }

      if (
        !repository ||
        typeof repository.loadAll !== 'function' ||
        typeof repository.loadState !== 'function' ||
        typeof repository.getMetadata !== 'function' ||
        typeof repository.importSnapshot !== 'function' ||
        (
          typeof createRepository === 'function' &&
          typeof repository.destroy !== 'function'
        )
      ) {
        return cleanup(repository, {
          ok: false,
          reason: 'portable-backup-repository-unavailable'
        });
      }

      var migration;
      var backup;

      try {
        migration = Gregoir.archiveMigration.create({
          getSnapshot: function () {
            return legacyStore.getArchiveSnapshot();
          },
          repository: repository
        });

        backup = Gregoir.archiveBackup.create({
          legacyStore: legacyStore,
          indexedDBRepository: repository
        });
      } catch (error) {
        return cleanup(repository, {
          ok: false,
          reason: 'portable-backup-initialisation-failed'
        });
      }

      var operation = migration.run().then(
        function (migrationResult) {
          if (!migrationResult || migrationResult.ok !== true) {
            return {
              ok: false,
              reason: 'archive-migration-failed',
              migrationReason: migrationResult &&
                migrationResult.reason
                  ? migrationResult.reason
                  : 'unknown',
              migrationDetail: migrationResult &&
                migrationResult.detail
                  ? migrationResult.detail
                  : null
            };
          }

          return backup.create().then(function (created) {
            if (!created || created.ok !== true) {
              return created || {
                ok: false,
                reason: 'backup-creation-failed'
              };
            }

            return Gregoir.archiveBackup.serialize(
              created.backup
            ).then(function (serialized) {
              if (!serialized.ok) {
                return serialized;
              }

              return {
                ok: true,
                text: serialized.text,
                datasetId: serialized.datasetId,
                formatVersion: serialized.formatVersion,
                conversationCount: created.conversationCount,
                messageCount: created.messageCount,
                metadataCount: created.metadataCount,
                migration: {
                  imported: migrationResult.imported === true,
                  alreadyImported:
                    migrationResult.alreadyImported === true
                }
              };
            });
          });
        }
      ).catch(function () {
        return {
          ok: false,
          reason: 'portable-backup-failed'
        };
      });

      inFlight = operation.then(
        function (result) {
          return cleanup(repository, result);
        },
        function () {
          return cleanup(repository, {
            ok: false,
            reason: 'portable-backup-failed'
          });
        }
      ).then(
        function (result) {
          inFlight = null;
          return result;
        },
        function () {
          inFlight = null;

          return {
            ok: false,
            reason: 'portable-backup-failed'
          };
        }
      );

      return inFlight;
    }

    return {
      create: createPortableBackup
    };
  }

  return {
    create: create
  };
})();
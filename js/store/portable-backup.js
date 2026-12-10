
'use strict';

var Mopapa = window.Mopapa = window.Mopapa || {};

Mopapa.portableBackup = (function () {
  function create(options) {
    options = options || {};

    var legacyStore = options.legacyStore;
    var repository = options.indexedDBRepository;

    if (
      !legacyStore ||
      typeof legacyStore.getArchiveSnapshot !== 'function' ||
      typeof legacyStore.getPortableBackupSnapshot !== 'function' ||
      !repository ||
      typeof repository.loadAll !== 'function' ||
      typeof repository.loadState !== 'function' ||
      typeof repository.getMetadata !== 'function' ||
      typeof repository.importSnapshot !== 'function' ||
      !Mopapa.archiveMigration ||
      !Mopapa.archiveBackup
    ) {
      throw new TypeError(
        'Portable backup dependencies are incomplete'
      );
    }

    var migration = Mopapa.archiveMigration.create({
      getSnapshot: function () {
        return legacyStore.getArchiveSnapshot();
      },
      repository: repository
    });

    var backup = Mopapa.archiveBackup.create({
      legacyStore: legacyStore,
      indexedDBRepository: repository
    });

    var inFlight = null;

    function createPortableBackup() {
      if (inFlight) return inFlight;

      inFlight = migration.run().then(function (migrationResult) {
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

          return Mopapa.archiveBackup.serialize(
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
      }).then(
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

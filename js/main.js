(function () {
  function lockForDatabaseChange(event) {
    var app = document.getElementById('app');
    var status = document.getElementById('startup-status');
    var message = document.getElementById('startup-status-message');
    var retry = document.getElementById('startup-retry');

    if (!app || !status || !message || !retry) {
      return;
    }

    var detail = event && event.detail
      ? event.detail
      : {};

    app.setAttribute('inert', '');
    app.setAttribute('aria-busy', 'true');

    status.hidden = false;
    message.textContent = detail.message ||
      'GREGOIR needs to reload before continuing.';

    retry.textContent = 'Reload GREGOIR';
    retry.hidden = false;

    if (!retry.__gregoirDatabaseReloadHandler) {
      retry.__gregoirDatabaseReloadHandler = true;

      retry.addEventListener('click', function () {
        window.location.reload();
      });
    }
  }

  document.addEventListener(
    'gregoir:database-upgrade-blocked',
    lockForDatabaseChange
  );

  document.addEventListener(
    'gregoir:database-versionchange',
    lockForDatabaseChange
  );
})();

(function () {
  var M = window.Gregoir;
  var started = false;

  function activate(writeMode) {
    var indexedDBRepository = null;

    if (
      window.indexedDB &&
      typeof window.indexedDB.open === 'function'
    ) {
      try {
        indexedDBRepository =
          M.archiveRepository.create(
            window,
            {
              validationMode: 'schema-v3'
            }
          );
      } catch (repositoryError) {
        indexedDBRepository = null;
      }
    }

    M.archivePersistence =
      M.archivePersistenceBoundary.create({
        legacyStore: M.store,
        indexedDBRepository: indexedDBRepository
      });

    M.archiveService = M.archiveService.create({
      persistenceBoundary: M.archivePersistence
    });

    var portableBackupService = null;

    if (indexedDBRepository) {
      var portableBackupDatabaseSequence = 0;

      function createPortableBackupRepository() {
        portableBackupDatabaseSequence++;

        var databaseName =
          'gregoir-portable-export-' +
          Date.now().toString(36) + '-' +
          portableBackupDatabaseSequence.toString(36) + '-' +
          Math.random().toString(36).slice(2);

        return M.archiveRepository.create(
          window,
          {
            databaseName: databaseName,
            validationMode: 'schema-v3'
          }
        );
      }

      try {
        portableBackupService = M.portableBackup.create({
          legacyStore: M.store,
          createRepository: createPortableBackupRepository
        });
      } catch (portableBackupError) {
        portableBackupService = null;
      }
    }

    var writeStatus = document.getElementById('write-status');

    if (writeStatus && writeMode === 'readonly') {
      writeStatus.textContent =
        'This tab is read-only because GREGOIR could not obtain exclusive write protection. Close other GREGOIR tabs, or use a browser that supports Web Locks, then reload to make changes.';
      writeStatus.hidden = false;
    } else if (writeStatus && writeMode === 'unprotected') {
      writeStatus.textContent =
        'This browser does not support Gregoir’s single-tab write protection. Avoid editing Gregoir in more than one tab at a time.';
      writeStatus.hidden = false;
    }

    var storageProtectionStatus = document.getElementById(
      'storage-protection-status'
    );

    var storageProtectionButton = document.getElementById(
      'storage-protection-request'
    );

    function renderStorageProtection(result) {
      if (!storageProtectionStatus || !storageProtectionButton) {
        return;
      }

      if (!result.supported) {
        storageProtectionStatus.textContent =
          'This browser does not offer persistent-storage protection. Keep a separate backup of your memories.';
        storageProtectionButton.hidden = true;
        return;
      }

      if (result.persisted) {
        storageProtectionStatus.textContent =
          'This browser has granted persistent storage. This reduces automatic cleanup risk, but it is not a backup.';
        storageProtectionButton.hidden = true;
        return;
      }

      storageProtectionStatus.textContent = result.failed
        ? 'Gregoir could not check storage protection. You can still request it, and should keep a separate backup.'
        : 'Persistent storage has not been granted. You can ask the browser to protect Gregoir from automatic cleanup.';

      storageProtectionButton.hidden = false;
    }

    M.store.storagePersistenceStatus()
      .then(renderStorageProtection)
      .catch(function () {
        renderStorageProtection({
          supported: true,
          persisted: false,
          failed: true
        });
      });

    storageProtectionButton.addEventListener('click', function () {
      storageProtectionButton.disabled = true;
      storageProtectionStatus.textContent =
        'Requesting storage protection…';

      M.store.requestStoragePersistence()
        .then(function (result) {
          if (result.granted) {
            storageProtectionStatus.textContent =
              'The browser granted persistent storage. This reduces automatic cleanup risk, but it is not a backup.';
            storageProtectionButton.hidden = true;
          } else if (!result.supported) {
            storageProtectionStatus.textContent =
              'This browser does not offer persistent-storage protection. Keep a separate backup of your memories.';
            storageProtectionButton.hidden = true;
          } else {
            storageProtectionStatus.textContent = result.failed
              ? 'The browser could not complete the request. Keep a separate backup of your memories.'
              : 'The browser did not grant persistent storage. Gregoir will continue to work, but automatic cleanup remains possible.';
            storageProtectionButton.disabled = false;
          }
        })
        .catch(function () {
          storageProtectionStatus.textContent =
            'The request failed. Gregoir will continue to work, but automatic cleanup remains possible.';
          storageProtectionButton.disabled = false;
        });
    });

  M.customRooms.init();
  M.pet.init();
  M.talk.init();
  M.room.init();
  M.keepsakesUI.init();
  M.tagExplorerUI.init();
  M.agendaUI.init();
  M.searchUI.init();
  M.resurfaceUI.init();
  M.customRoomsUI.init();
  M.askLearningUI.init();
  M.archiveUI.init();

  if (M.store.data().storageUnavailable) {
    M.dialog.notice(
      'Gregoir could not access this browser’s saved data. Your existing memories have not been loaded. Do not add or restore anything yet. Check browser storage permissions and reload Gregoir.'
    );
    
} else if (M.store.migrationBlocked()) {
    M.dialog.notice(
    'Gregoir could not safely complete its data upgrade. Do not continue editing in this tab. Your original saved data has not been intentionally replaced. Check the recovery copies and reload Gregoir before trying again.'
    );
  } else if (M.store.data().corrupt) {
    M.dialog.notice(
      M.store.data().corruptCopyLimitReached
        ? 'Gregoir reached its protected recovery-copy limit. Existing copies were not deleted. The original saved data remains in this browser. Use Download original data to save it outside this browser before restoring a valid backup.'
        : M.store.data().corruptCopySaved
          ? 'Your saved data could not be read. A copy was preserved in this browser. Use Download recovery copy to save it to a file.'
          : 'Your saved data could not be read, and the browser could not preserve a recovery copy. Use Download original data to save the exact original record before restoring a valid backup.'
    );

  } else if (
    M.store.data().rejectedEntries ||
    M.store.data().rejectedCustomRooms ||
    M.store.data().rejectedAsk ||
    M.store.data().rejectedLearned
  ) {
    var rejectedCount = M.store.data().rejectedEntries || 0;
    var rejectedRooms = M.store.data().rejectedCustomRooms;
    var rejectedAsk = M.store.data().rejectedAsk;
    var rejectedLearned = M.store.data().rejectedLearned;
    var recoverySaved = M.store.data().recoveryCopySaved;
    var rejectedSummary = [];

    if (rejectedCount) {
      rejectedSummary.push(
        rejectedCount +
        (rejectedCount === 1 ? ' saved entry' : ' saved entries')
      );
    }

    if (rejectedRooms) {
      rejectedSummary.push('your custom rooms');
    }

    if (rejectedAsk) {
      rejectedSummary.push('Ask learning data');
    }

    if (rejectedLearned) {
      rejectedSummary.push('room-learning data');
    }

    M.dialog.notice(
      'Invalid saved data was found in ' +
      rejectedSummary.join(' and ') +
      '. ' +
      (recoverySaved
        ? 'A copy of the exact original saved data was preserved in this browser. Use Download recovery copy to save it to a file before making further changes.'
        : 'Gregoir could not preserve the original data in a separate browser copy. Changes have been locked to protect it. Use Download original data to save the exact original record before restoring a valid backup.')
    );
  }

  var n = M.store.data().entries.length;

  if (M.store.data().storageUnavailable) {
    M.pet.say("I can't access your saved memories right now. Please reload me after checking browser storage. Don't enter new memories until then.");
  } else if (M.store.data().corrupt) {
    M.pet.say(
      M.store.data().corruptCopyLimitReached
        ? "I've reached the protected recovery-copy limit. I haven't deleted existing copies, and I've locked changes to protect the original data. Download the original data before restoring a valid backup."
        : "I couldn't read your saved memories, so I've locked normal changes to protect the original data. Download a recovery copy if available, or restore a valid backup."
    );
  } else if (M.store.data().recoveryBlocked) {
    M.pet.say("Some saved data was invalid, and I couldn't preserve the original record separately. I've locked changes to protect it. Download the original data before restoring a valid backup.");
  } else {
    M.pet.say(n
      ? "Welcome back. I'm keeping " + n + ' thing' + (n === 1 ? '' : 's') + ' in this browser.'
      : "Hi, I'm Gregoir. Tell me anything and I'll file it in the right room. Everything stays in this browser only. Use Back up data to start a download you can keep separately.");
  }
    
  if (M.store.data().roomRepairSaveFailed) {
    M.pet.say(
      "I found an entry assigned to a missing room, but couldn't safely preserve and save the repair. The entry has been left unchanged. Back up your data and check available browser storage."
    );
  }
    
    document.getElementById('btn-export').addEventListener('click', function () {
    try {
      M.store.exportJSON();
      M.pet.say("Download started. I can't confirm the file was saved. Check your Downloads folder, open the file, and keep a copy outside this browser.");
    } catch (e) {
      if (M.store.saveError() === 'conflict') {
        M.pet.say("Your saved data changed in another tab. I didn't create an outdated backup. Reload Gregoir, check your memories, then try again.");
      } else if (M.store.saveError() === 'corrupt') {
        M.pet.say("Your saved data is unreadable. I didn't create a misleading backup. Use Download recovery copy if available, or restore a valid backup.");
      } else {
        M.pet.say("I couldn't start the backup download. Your saved data is still in this browser.");
      }
    }
  });

  var portableExportButton = document.getElementById(
    'btn-portable-export'
  );

  var portableExportStatus = document.getElementById(
    'portable-backup-status'
  );

  if (!portableBackupService) {
    portableExportButton.disabled = true;
    portableExportStatus.textContent =
      'Portable export is unavailable because this browser could not initialise the IndexedDB conversation archive.';
  } else {
    portableExportButton.addEventListener('click', function () {
      portableExportButton.disabled = true;
      portableExportStatus.textContent =
        'Verifying the conversation archive and preparing a portable export. Gregoir cannot currently restore the resulting file…';

      portableBackupService.create().then(function (result) {
        if (!result || result.ok !== true) {
          portableExportStatus.textContent =
            'The portable export could not be created. No export file was produced. No existing data was deliberately replaced. (' +
            (result && result.reason
              ? result.reason
              : 'unknown error') +
            ')';

          M.pet.say(
            'The portable export was not created. No export file is available. Your original saved data remains in its existing storage. Check the export status before trying again.'
          );
          return;
        }

        try {
          var blob = new Blob(
            [result.text],
            { type: 'application/json' }
          );

          var url = URL.createObjectURL(blob);
          var link = document.createElement('a');

          link.href = url;
          link.download =
            'gregoir-portable-backup-' +
            new Date().toISOString().slice(0, 10) +
            '.json';

          document.body.appendChild(link);
          link.click();
          link.remove();

          setTimeout(function () {
            URL.revokeObjectURL(url);
          }, 1000);

          portableExportStatus.textContent =
            'Portable export prepared. It contains ' +
            result.conversationCount +
            ' conversations and ' +
            result.messageCount +
            ' messages alongside your saved application data. Gregoir cannot currently restore this file. Check Downloads and verify the file.' +
            (
              result.cleanupWarning
                ? ' Warning: temporary browser storage could not be removed automatically.'
                : ''
            );
            
          M.pet.say(
            'The portable export download has started. Gregoir cannot currently restore this file. I cannot confirm that it was saved; open it and keep a verified copy outside this browser.'
          );
        } catch (downloadError) {
          portableExportStatus.textContent =
            'The portable export was prepared, but the browser could not start its download. No downloaded file is available. Your saved data remains unchanged.';

          M.pet.say(
            'The portable export was prepared, but I could not start the download. No file was downloaded. Check browser download permissions and try again.'
          );
        }
      }).catch(function () {
        portableExportStatus.textContent =
          'The portable export operation failed. No export file was produced. Your original saved data remains in its existing storage.';

        M.pet.say(
          'The portable export operation failed. No export file was produced. No existing data was deliberately replaced.'
        );
      }).then(function () {
        portableExportButton.disabled = false;
      });
    });
  }
  var recoveryButton = document.getElementById('btn-recovery-export');
  var originalRecoveryButton = document.getElementById('btn-original-recovery-export');
  var recoveryPanel = document.getElementById('recovery-panel');
  var recoveryInventoryStatus = document.getElementById(
    'recovery-inventory-status'
  );
  var recoveryProtectionSummary = document.getElementById(
    'recovery-protection-summary'
  );
  var recoveryProtectionWarning = document.getElementById(
    'recovery-protection-warning'
  );

  originalRecoveryButton.hidden = !(
    M.store.data().recoveryBlocked ||
    (
      M.store.data().corrupt &&
      !M.store.data().corruptCopySaved
    )
  );
  
  var recoveryList = document.getElementById('recovery-copy-list');

  function renderRecoveryCopies() {
    var copies = M.store.recoveryCopies();

    recoveryList.innerHTML = '';

    if (copies === null) {
      recoveryButton.hidden = true;
      recoveryPanel.hidden = false;
      recoveryInventoryStatus.hidden = false;
      recoveryInventoryStatus.textContent =
        'Gregoir could not inspect the recovery-copy inventory. Existing copies may still be stored in this browser. No copies have been deleted. Keep browser storage intact and try again later.';
      recoveryProtectionSummary.hidden = true;
      recoveryProtectionWarning.hidden = true;
      return;
    }

    recoveryInventoryStatus.hidden = true;
    recoveryInventoryStatus.textContent = '';

    var protectedCopies = copies.filter(function (copy) {
      return copy.protected;
    });

    var protectedBytes = protectedCopies.reduce(function (total, copy) {
      return total + copy.estimatedBytes;
    }, 0);

    var protectedSize = protectedBytes >= 1048576
      ? (protectedBytes / 1048576).toFixed(1) + ' MB'
      : protectedBytes >= 1024
        ? (protectedBytes / 1024).toFixed(1) + ' KB'
        : protectedBytes + ' bytes';

    var protectionWarning =
      protectedCopies.length >= 3 ||
      protectedBytes >= 8 * 1048576;
      
    recoveryProtectionSummary.hidden = copies.length === 0;
    recoveryProtectionSummary.textContent =
      'Protected copies: ' + protectedCopies.length +
      ' · estimated ' + protectedSize +
      '. This includes corrupt-data and undated legacy copies. New protected copies stop at 10 copies or an estimated 10 MiB. Existing copies are never automatically deleted.';

    recoveryProtectionWarning.hidden =
      copies.length === 0 || !protectionWarning;

    recoveryProtectionWarning.textContent = protectionWarning
      ? 'Protected recovery storage is accumulating. Download and verify copies outside this browser, then consider deleting copies you no longer need. Gregoir will not create more protected copies after 10 copies or an estimated 10 MiB. Existing copies are not automatically deleted. This estimate does not reveal the browser storage quota.'
      : '';

    recoveryButton.hidden = copies.length === 0;
    recoveryPanel.hidden = copies.length === 0;

    copies.forEach(function (copy) {
      var item = document.createElement('li');
      var details = document.createElement('div');
      var label = document.createElement('p');
      var date = document.createElement('p');
      var actions = document.createElement('div');
      var button = document.createElement('button');
      var deleteButton = document.createElement('button');

      item.className = 'recovery-copy-item';
      details.className = 'recovery-copy-details';
      label.className = 'recovery-copy-label';
      date.className = 'recovery-copy-date';
      actions.className = 'recovery-copy-actions';

      label.textContent = copy.kind === 'corrupt'
        ? 'Corrupt-data copy'
        : 'Saved-data recovery copy';

      if (
        copy.timestamp !== null &&
        isFinite(new Date(copy.timestamp).getTime())
      ) {
        date.textContent = new Date(copy.timestamp).toLocaleString();
      } else {
        date.textContent = 'Date unavailable';
      }

      if (copy.sequence > 0) {
        date.textContent += ' · Copy ' + (copy.sequence + 1);
      }

      button.type = 'button';
      button.className = 'recovery-copy-download';
      button.textContent = 'Download copy';

      button.addEventListener('click', function () {
        if (M.store.exportRecoveryCopy(copy.key)) {
          M.pet.say("Download started. I can't confirm the file was saved. Check your Downloads folder, open the file, and keep a copy outside this browser.");
        } else {
          renderRecoveryCopies();
          M.pet.say("I couldn't export that recovery copy. The inventory has been refreshed because the copy may no longer be available.");
        }
      });

      deleteButton.type = 'button';
      deleteButton.className = 'recovery-copy-delete';
      deleteButton.textContent = 'Delete copy';

      deleteButton.addEventListener('click', function () {
        var warning = copy.kind === 'corrupt'
          ? 'This is a corrupt-data copy. It may be the only preserved version of data Gregoir could not read. '
          : 'This recovery copy may contain memories no longer present in your current saved data. ';

        warning +=
          'Download it, open the file and verify its contents outside Gregoir first. ' +
          'Gregoir cannot confirm that a downloaded file was retained or is usable. ' +
          'Deleting this copy removes it permanently from this browser. ' +
          'If you have verified an external copy, type exactly: VERIFIED EXTERNAL COPY. Otherwise cancel.';

        M.dialog.prompt(
          warning,
          '',
          'Delete copy',
          function (confirmation) {
            if (confirmation !== 'VERIFIED EXTERNAL COPY') {
              M.pet.say('Nothing was deleted. The confirmation phrase did not match.');
              return;
            }

            if (M.store.deleteRecoveryCopy(copy.key, confirmation)) {
              renderRecoveryCopies();
              M.pet.say('Recovery copy deleted from this browser. Gregoir cannot restore it from this browser.');
            } else {
              renderRecoveryCopies();
              M.pet.say("I couldn't confirm that the recovery copy was deleted. Keep browser storage intact and check the recovery inventory again.");
            }
          }
        );
      });

      details.appendChild(label);
      details.appendChild(date);
      actions.appendChild(button);
      actions.appendChild(deleteButton);
      item.appendChild(details);
      item.appendChild(actions);
      recoveryList.appendChild(item);
    });
  }

  recoveryButton.addEventListener('click', function () {
    try {
      if (M.store.exportRecoveryCopy()) {
        M.pet.say("Download started. I can't confirm the file was saved. Check your Downloads folder, open the file, and keep a copy outside this browser.");
      } else {
        renderRecoveryCopies();
        M.pet.say("I couldn't export a recovery copy. The original saved data may still be in this browser.");
      }
    } catch (e) {
      M.pet.say("I couldn't start the recovery download. Check whether browser downloads are available.");
    }
  });

  originalRecoveryButton.addEventListener('click', function () {
    if (M.store.exportOriginalRecoveryCopy()) {
      M.pet.say("Original-data download started. I can't confirm the file was saved. Check your Downloads folder, open the file, and keep it somewhere outside this browser.");
    } else {
      M.pet.say("I couldn't download the original data. It remains unchanged in this browser. Do not clear browser storage.");
    }
  });

  renderRecoveryCopies();

  var importButton = document.getElementById('btn-import');
  var importInput = document.getElementById('file-import');

  importButton.addEventListener('click', function () {
    importInput.value = '';
    importInput.click();
  });

  importInput.addEventListener('change', function () {
    var file = importInput.files && importInput.files[0];
    if (!file) return;

    importInput.value = '';

    if (file.size > 5 * 1024 * 1024) {
      M.pet.say('That backup is larger than 5 MB. Choose a smaller backup file.');
      return;
    }

    M.dialog.confirm(
      'This will replace the saved application data currently stored in this browser. It does not restore the separate IndexedDB conversation archive or domain-vault records and assets. Back up your current data first. If Gregoir cannot create a recovery copy of your current application data, the restore will be cancelled.',
      'Restore backup',
      function () {
        M.store.importJSON(file, function (ok) {
          if (!ok) {
            if (M.store.saveError() === 'readonly') {
              M.pet.say(
                "I couldn't restore that backup because another Gregoir tab currently has editing access. Close the other tab and reload this one before restoring."
              );
            } else if (M.store.saveError() === 'conflict') {
              M.pet.say(
                "Your saved data changed in another tab. I cancelled the restore to avoid overwriting newer memories. Reload Gregoir before trying again."
              );
            } else if (M.store.saveError() === 'recovery') {
              M.pet.say(
                "I couldn't secure a recovery copy of your current data, so I cancelled the restore. Your existing saved data has not been replaced."
              );
            } else if (M.store.saveError() === 'storage') {
              M.pet.say(
                "I couldn't restore that backup because I couldn't access browser storage. I cancelled the restore. Your existing saved data has not been deliberately replaced."
              );
            } else {
              M.pet.say(
                "I couldn't restore that backup. The existing saved data has been kept."
              );
            }

            renderRecoveryCopies();

            return;
          }

          originalRecoveryButton.hidden = true;
          renderRecoveryCopies();
          M.customRooms.reload();
          M.room.renderRooms();
          M.refreshPanels();
          M.askLearningUI.render();
          
          if (M.store.data().roomRepairSaveFailed) {
            M.pet.say(
              "Saved application data was restored, but I couldn't save a room repair. The separate IndexedDB conversation archive and domain-vault data were not changed. Check browser storage before making further changes."
            );
          } else {
            M.pet.say('Saved application data restored successfully. The separate IndexedDB conversation archive and domain-vault data were not changed by this restore.');
          }
        });
      },
      true
    );
  });
  }

  function start(writeMode) {
    if (started) return;
    started = true;

    var app = document.getElementById('app');
    var startupStatus = document.getElementById(
      'startup-status'
    );
    var startupMessage = document.getElementById(
      'startup-status-message'
    );
    var retryButton = document.getElementById(
      'startup-retry'
    );

    function renderStartupStatus(current) {
      var finalState =
        current.state === 'ready' ||
        current.state === 'readonly' ||
        current.state === 'degraded';

      if (app) {
        if (finalState) {
          app.removeAttribute('inert');
          app.setAttribute('aria-busy', 'false');
        } else {
          app.setAttribute('inert', '');
          app.setAttribute('aria-busy', 'true');
        }
      }

      if (!startupStatus || !startupMessage) {
        return;
      }

      startupStatus.hidden =
        current.state === 'ready' ||
        current.state === 'readonly';

      if (current.state === 'preparing') {
        startupMessage.textContent =
          'Preparing local storage access…';
      } else if (current.state === 'hydrating') {
        startupMessage.textContent =
          'Loading and checking your saved data…';
      } else if (current.state === 'activating') {
        startupMessage.textContent =
          'Preparing GREGOIR features…';
      } else if (current.state === 'degraded') {
        startupMessage.textContent =
          'GREGOIR opened in restricted recovery mode. Review the recovery notice before editing.';
      } else if (current.state === 'failed') {
        startupMessage.textContent =
          'GREGOIR could not complete startup safely. Your saved data has not been deliberately replaced. Reload to try again.';
      }

      if (retryButton) {
        retryButton.hidden = current.state !== 'failed';
      }
    }

    if (retryButton) {
      retryButton.addEventListener('click', function () {
        window.location.reload();
      });
    }

    var lifecycle = M.applicationLifecycle.create({
      onStateChange: renderStartupStatus,

      prepare: function () {
        M.store.setWriteMode(writeMode);
      },

      hydrate: function () {
        M.store.load();
        M.store.migrate();

        return M.vaultRepositoryBootstrap
          .verifyLegacySnapshot(M.store)
          .then(function (result) {
            M.legacyVaultRepositoryStatus = result;

            return M.store.data();
          });
      },

      activate: function () {
        activate(writeMode);
      },

      classify: function () {
        var current = M.store.data();

        if (
          !M.legacyVaultRepositoryStatus ||
          !M.legacyVaultRepositoryStatus.ok ||
          M.store.migrationBlocked() ||
          current.storageUnavailable ||
          current.corrupt ||
          current.recoveryBlocked ||
          current.rejectedEntries ||
          current.rejectedCustomRooms ||
          current.rejectedAsk ||
          current.rejectedLearned ||
          current.roomRepairSaveFailed
        ) {
          return 'degraded';
        }

        return writeMode === 'readonly'
          ? 'readonly'
          : 'ready';
      }
    });

    M.applicationLifecycleInstance = lifecycle;

    renderStartupStatus(lifecycle.status());

    function initialiseDomainRuntime() {
      if (writeMode !== 'owner') {
        M.vaultRuntimeStatus = {
          ok: false,
          skipped: true,
          reason: 'read-only-session'
        };

        return;
      }

      try {
        M.vaultRuntimeInstance =
          M.vaultRuntime.create(window);
      } catch (error) {
        M.vaultRuntimeStatus = {
          ok: false,
          reason: 'runtime-unavailable'
        };

        return;
      }

      M.vaultRuntimeStatus = {
        ok: false,
        pending: true,
        reason: 'initialising'
      };

      M.vaultRuntimeInstance.initialise()
        .then(function (result) {
          if (result && result.ok === true) {
            M.vaultRuntimeStatus = {
              ok: true,
              providerId: 'indexeddb-domain-provider',
              dataset: result.dataset
            };

            if (M.vaultEntries) {
              var syncEntries = M.vaultEntries
                .create(M.vaultRuntimeInstance.service)
                .mirror(
                  function () { return M.store.data().entries; },
                  function (message) {
                    var status = document.getElementById('vault-backup-status');
                    if (status) status.textContent = message;
                  },
                  function () {
                    var data = M.store.data();
                    return {
                      customRooms: data.customRooms,
                      ask: data.ask,
                      learned: data.learned,
                      /* One record, so the two lists stay consistent. */
                      archive: {
                        conversations: data.conversations,
                        messages: data.messages
                      }
                    };
                  }
                );
              var saveStore = M.store.save;

              M.store.save = function () {
                var saved = saveStore.apply(this, arguments);
                if (saved) syncEntries();
                return saved;
              };
              syncEntries();

              window.addEventListener('beforeunload', function (event) {
                if (!syncEntries.unconfirmed()) return;
                event.preventDefault();
                event.returnValue = '';
              });
            }

            if (M.knowledgeReviewUI) {
              M.knowledgeReviewUI.init(M.vaultRuntimeInstance.service);
            }

            if (M.vaultSearchUI) {
              M.vaultSearchUI.init(M.vaultRuntimeInstance.service);
            }

            if (M.textImportUI) {
              M.textImportUI.init(M.vaultRuntimeInstance.service);
            }

            if (M.vaultBackupUI) {
              M.vaultBackupUI.init(
                M.vaultRuntimeInstance.service,
                M.vaultRecordModel
              );
            }

            if (M.vaultSourcesUI) {
              M.vaultSourcesUI.init(
                M.vaultRuntimeInstance.service
              );
            }

            if (M.vaultConversationImportUI) {
              M.vaultConversationImportUI.init(
                M.vaultRuntimeInstance.service,
                M.vaultRecordModel
              );
            }

            return;
          }

          M.vaultRuntimeStatus = {
            ok: false,
            reason: result && result.reason
              ? result.reason
              : 'initialisation-failed'
          };
        })
        .catch(function () {
          M.vaultRuntimeStatus = {
            ok: false,
            reason: 'initialisation-failed'
          };

          return M.vaultRuntimeInstance.close()
            .catch(function () {
              return null;
            });
        });
    }

    return lifecycle.start({
      writeMode: writeMode
    }).then(function (status) {
      initialiseDomainRuntime();
      return status;
    }).catch(function () {
      return null;
    });
  }

  if (
    navigator.locks &&
    typeof navigator.locks.request === 'function'
  ) {
    navigator.locks.request(
      'gregoir-active-tab',
      {
        mode: 'exclusive',
        ifAvailable: true
      },
      function (lock) {
        if (!lock) {
          start('readonly');
          return;
        }

        start('owner');

        // Keep the exclusive lock for the lifetime of this page.
        return new Promise(function () {});
      }
    ).catch(function () {
      if (!started) {
        start('readonly');
      }
    });
  } else {
    start('readonly');
  }
})();

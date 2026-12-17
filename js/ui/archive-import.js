
var Mopapa = window.Mopapa = window.Mopapa || {};

Mopapa.archiveImportUI = (function () {
  function create(options) {
    options = options || {};

    if (
      typeof options.getElement !== 'function' ||
      typeof options.setStatus !== 'function' ||
      typeof options.isWritable !== 'function' ||
      typeof options.conversations !== 'function' ||
      typeof options.nowISO !== 'function' ||
      typeof options.getArchiveService !== 'function' ||
      typeof options.completeArchiveWrite !== 'function' ||
      typeof options.onImported !== 'function'
    ) {
      throw new TypeError(
        'Archive import UI requires its archive dependencies'
      );
    }

    var pendingImport = null;
    var importReadToken = 0;

    function $(id) {
      return options.getElement(id);
    }

    function setStatus(message) {
      options.setStatus(message);
    }

    function isWritable() {
      return options.isWritable();
    }

    function hideImportPreview() {
      pendingImport = null;
      $('archive-import-preview').hidden = true;
      $('archive-import-summary').textContent = '';
      $('archive-import-warning').textContent = '';
      $('archive-import-warning').hidden = true;
      $('archive-import-confirm').disabled = false;
    }

    function cancelImport() {
      importReadToken++;
      hideImportPreview();
      $('archive-import-file').value = '';
      setStatus('Import cancelled. No archive data was changed.');
    }

    function showImportFailure(message) {
      pendingImport = null;
      $('archive-import-preview').hidden = false;
      $('archive-import-summary').textContent = message;
      $('archive-import-warning').hidden = true;
      $('archive-import-confirm').hidden = true;
    }

    function selectImportFile() {
      if (!isWritable()) {
        setStatus(
          'The archive is read-only or needs recovery. Import is unavailable.'
        );
        return;
      }

      $('archive-import-file').click();
    }

    function readImportFile(event) {
      var token = ++importReadToken;
      var file = event.target.files && event.target.files[0];

      hideImportPreview();

      if (!file) return;

      if (!isWritable()) {
        setStatus(
          'The archive is read-only or needs recovery. Import is unavailable.'
        );
        event.target.value = '';
        return;
      }

      if (file.size > 100 * 1024 * 1024) {
        showImportFailure(
          'This file is larger than the 100 MB import limit. No data was changed.'
        );
        $('archive-import-confirm').hidden = true;
        event.target.value = '';
        return;
      }

      var reader;

      setStatus('Reading the export locally…');

      $('archive-import-preview').hidden = false;
      $('archive-import-summary').textContent =
        'Reading the selected export locally…';
      $('archive-import-confirm').hidden = true;

      try {
        reader = new FileReader();
      } catch (error) {
        showImportFailure(
          'This browser could not open the selected file.'
        );
        $('archive-import-confirm').hidden = true;
        return;
      }

      reader.onload = function () {
        if (token !== importReadToken) return;

        var parsed = Mopapa.chatgptImport.parse(
          reader.result,
          options.nowISO()
        );

        if (!parsed.ok) {
          showImportFailure(
            'The file could not be imported. The ChatGPT export parser rejected it (' +
            parsed.reason +
            '). No archive data was changed.'
          );
          $('archive-import-confirm').hidden = true;
          setStatus('Import rejected. No archive data was changed.');
          return;
        }

        var existingSourceIds = Object.create(null);

        options.conversations().forEach(function (conversation) {
          var origin = conversation.origin || {};

          if (
            origin.type === 'user_supplied' &&
            typeof origin.sourceId === 'string'
          ) {
            existingSourceIds[origin.sourceId] = true;
          }
        });

        var newConversations = [];
        var duplicateCount = 0;
        var newMessageCount = 0;
        var newParticipantCount = 0;
        var newNonTextCount = 0;

        parsed.conversations.forEach(function (item) {
          var sourceId = item.conversation.origin.sourceId;

          if (existingSourceIds[sourceId]) {
            duplicateCount++;
            return;
          }

          existingSourceIds[sourceId] = true;
          newConversations.push(item);
          newMessageCount += item.messages.length;
          newParticipantCount += item.conversation.participants.length;
          newNonTextCount += item.messages.filter(function (message) {
            return message.origin.containsNonTextContent;
          }).length;
        });

        if (!newConversations.length) {
          showImportFailure(
            'This export contains ' + duplicateCount +
            ' conversation' + (duplicateCount === 1 ? '' : 's') +
            ', but all of them have already been imported. Nothing was changed.'
          );
          $('archive-import-confirm').hidden = true;
          setStatus('No new conversations to import.');
          return;
        }

        var batch = {
          ok: true,
          source: 'chatgpt',
          conversations: newConversations,
          stats: {
            conversations: newConversations.length,
            messages: newMessageCount,
            participants: newParticipantCount
          }
        };

        Promise.resolve()
          .then(function () {
            return options.getArchiveService()
              .inspectConversationImport(batch);
          })
          .then(function (inspection) {
            if (token !== importReadToken) return;

            if (!inspection || inspection.ok !== true) {
              showImportFailure(
                'The import preview failed store validation (' +
                (inspection && inspection.reason
                  ? inspection.reason
                  : 'inspection-failed') +
                '). No archive data was changed.'
              );
              $('archive-import-confirm').hidden = true;
              setStatus('Import validation failed.');
              return;
            }

            pendingImport = batch;

            var estimatedStorageKB = Math.ceil(
              inspection.stats.estimatedStorageBytes / 1024
            );

            $('archive-import-summary').textContent =
              'File: ' + file.name + '. ' +
              'Ready to import ' + newConversations.length +
              ' new conversation' +
              (newConversations.length === 1 ? '' : 's') +
              ', ' + newMessageCount +
              ' messages and ' + newParticipantCount +
              ' participants. ' +
              'Estimated saved-data size after import: approximately ' +
              estimatedStorageKB + ' KB.';

            var warning = $('archive-import-warning');

            if (duplicateCount || newNonTextCount) {
              var warnings = [];

              if (duplicateCount) {
                warnings.push(
                  duplicateCount + ' existing conversation' +
                  (duplicateCount === 1 ? ' will' : 's will') +
                  ' be skipped.'
                );
              }

              if (newNonTextCount) {
                warnings.push(
                  newNonTextCount +
                  (newNonTextCount === 1
                    ? ' message contains'
                    : ' messages contain') +
                  ' non-text content. Original source payloads will be preserved.'
                );
              }

              warning.textContent = warnings.join(' ');
              warning.hidden = false;
            } else {
              warning.textContent = '';
              warning.hidden = true;
            }

            $('archive-import-confirm').hidden = false;
            $('archive-import-confirm').disabled = false;
            $('archive-import-preview').hidden = false;

            setStatus(
              'Preview ready. Nothing has been imported yet. Confirm to save the new conversations.'
            );
          })
          .catch(function () {
            if (token !== importReadToken) return;

            showImportFailure(
              'The import preview could not be verified. ' +
              'No archive data was changed.'
            );
            $('archive-import-confirm').hidden = true;
            setStatus('Import validation failed.');
          });
      };

      reader.onerror = function () {
        if (token !== importReadToken) return;

        showImportFailure(
          'The selected file could not be read. No archive data was changed.'
        );
        $('archive-import-confirm').hidden = true;
        setStatus('File reading failed.');
      };

      try {
        reader.readAsText(file);
      } catch (error) {
        showImportFailure(
          'The selected file could not be read. No archive data was changed.'
        );
        $('archive-import-confirm').hidden = true;
        setStatus('File reading failed.');
      }
    }

    function confirmImport() {
      if (!pendingImport) {
        setStatus(
          'Choose and preview an export before confirming an import.'
        );
        return;
      }

      if (!isWritable()) {
        hideImportPreview();
        setStatus(
          'The archive is no longer writable. No import was performed.'
        );
        return;
      }

      var importBatch = pendingImport;

      setStatus('Validating and saving the complete import…');

      return options.completeArchiveWrite(
        options.getArchiveService().importConversations(importBatch),
        'The import was not saved. The archive was left unchanged',
        function (result) {
          var imported = result.stats.conversations;
          var messages = result.stats.messages;

          return (
            'Import complete. Saved ' + imported +
            ' conversation' + (imported === 1 ? '' : 's') +
            ' and ' + messages +
            ' messages on this device. Imported conversations remain ' +
            'source material and were not added to Keep, approved memories or Ask learning.'
          );
        },
        function () {
          options.onImported(importBatch);
          hideImportPreview();
          $('archive-import-file').value = '';
        }
      );
    }

    function init() {
      $('archive-import-select').addEventListener(
        'click',
        selectImportFile
      );

      $('archive-import-file').addEventListener(
        'change',
        readImportFile
      );

      $('archive-import-confirm').addEventListener(
        'click',
        confirmImport
      );

      $('archive-import-cancel').addEventListener(
        'click',
        cancelImport
      );
    }

    return {
      init: init
    };
  }

  return {
    create: create
  };
})();

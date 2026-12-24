
'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.vaultConversationImportUI = (function () {
  var importer = null;
  var parsedImport = null;
  var readToken = 0;
  var busy = false;

  function $(id) {
    return document.getElementById(id);
  }

  function status(message) {
    $('vault-conversation-import-status').textContent = message;
  }

  function clearPreview() {
    parsedImport = null;
    $('vault-conversation-import-preview').hidden = true;
    $('vault-conversation-import-summary').textContent = '';
    $('vault-conversation-import-warning').textContent = '';
    $('vault-conversation-import-warning').hidden = true;
    $('vault-conversation-import-confirm').hidden = true;
  }

  function cancel() {
    if (busy) return;

    readToken++;
    clearPreview();
    $('vault-conversation-import-file').value = '';
    status('Import cancelled. No vault records were changed.');
  }

  function failure(message) {
    parsedImport = null;
    $('vault-conversation-import-preview').hidden = false;
    $('vault-conversation-import-summary').textContent = message;
    $('vault-conversation-import-confirm').hidden = true;
    $('vault-conversation-import-warning').hidden = true;
  }

  function renderInspection(result, fileName, parsed) {
    if (
      !result ||
      result.ok !== true ||
      !result.stats ||
      !Array.isArray(result.items)
    ) {
      failure(
        'The vault could not verify this import. No records were changed.'
      );
      status('Import inspection failed.');
      return;
    }

    var stats = result.stats;

    $('vault-conversation-import-summary').textContent = [
      'File: ' + fileName,
      'Conversations in export: ' + stats.total,
      'New conversations: ' + stats.newConversations,
      'Messages to import: ' + stats.newMessages,
      'Already present and verified: ' + stats.alreadyPresent,
      'Conflicts: ' + stats.conflicts,
      'Invalid records: ' + stats.invalid
    ].join('\n');

    var warnings = [];

    if (stats.conflicts > 0) {
      warnings.push(
        'Conflicting records were found. They will not be overwritten.'
      );
    }

    if (stats.invalid > 0) {
      warnings.push(
        'Invalid records were found. Import is blocked.'
      );
    }

    var warning = $('vault-conversation-import-warning');
    warning.textContent = warnings.join(' ');
    warning.hidden = warnings.length === 0;

    var canImport =
      stats.conflicts === 0 &&
      stats.invalid === 0 &&
      stats.newConversations > 0;

    parsedImport = canImport ? parsed : null;

    $('vault-conversation-import-confirm').hidden = !canImport;
    $('vault-conversation-import-preview').hidden = false;

    status(
      canImport
        ? 'Preview ready. Nothing has been imported yet.'
        : stats.newConversations === 0 &&
          stats.conflicts === 0 &&
          stats.invalid === 0
          ? 'All conversations are already present and verified.'
          : 'Import blocked. Resolve the inspection issues first.'
    );
  }

  function readFile(event) {
    if (busy) return;

    var token = ++readToken;
    var file = event.target.files && event.target.files[0];

    clearPreview();

    if (!file) return;

    if (file.size > 100 * 1024 * 1024) {
      failure('The selected file exceeds the 100 MB limit.');
      status('File too large.');
      return;
    }

    status('Reading and validating the ChatGPT export…');

    $('vault-conversation-import-preview').hidden = false;
    $('vault-conversation-import-summary').textContent =
      'Reading selected file…';

    var reader = new FileReader();

    reader.onload = function () {
      if (token !== readToken) return;

      var parsed;

      try {
        parsed = window.Gregoir.chatgptImport.parse(
          reader.result,
          new Date().toISOString()
        );
      } catch (error) {
        failure('The ChatGPT export could not be parsed.');
        status('Export rejected.');
        return;
      }

      if (
        !parsed ||
        parsed.ok !== true ||
        !Array.isArray(parsed.conversations)
      ) {
        failure(
          'The selected file is not a valid ChatGPT conversations export. ' +
          (parsed && parsed.reason ? parsed.reason : '')
        );
        status('Export rejected.');
        return;
      }

      if (parsed.conversations.length === 0) {
        failure('The export contains no conversations.');
        status('Nothing to import.');
        return;
      }

      status('Checking existing vault records and message integrity…');

      importer.inspect(parsed).then(function (inspection) {
        if (token !== readToken) return;

        renderInspection(inspection, file.name, parsed);
      }).catch(function () {
        if (token !== readToken) return;

        failure(
          'The vault could not inspect this export. No records were changed.'
        );
        status('Import inspection failed.');
      });
    };

    reader.onerror = function () {
      if (token !== readToken) return;

      failure('The selected file could not be read.');
      status('File reading failed.');
    };

    try {
      reader.readAsText(file);
    } catch (error) {
      failure('The selected file could not be read.');
      status('File reading failed.');
    }
  }

  function confirmImport() {
    if (busy || !parsedImport) return;

    var pending = parsedImport;

    busy = true;

    $('vault-conversation-import-confirm').disabled = true;
    $('vault-conversation-import-select').disabled = true;
    $('vault-conversation-import-cancel').disabled = true;

    status('Rechecking integrity and importing conversations…');

    importer.import(pending).then(function (result) {
      if (!result || result.ok !== true) {
        failure(
          'Import not completed. ' +
          (result && result.reason ? result.reason : 'The vault rejected the operation.')
        );
        status('Import did not complete.');
        return;
      }

      var stats = result.stats;

      $('vault-conversation-import-summary').textContent = [
        'Import complete.',
        'Conversations imported: ' + stats.imported,
        'Messages imported: ' + stats.importedMessages,
        'Already present and verified: ' + stats.alreadyPresent
      ].join('\n');

      $('vault-conversation-import-warning').hidden = true;
      $('vault-conversation-import-confirm').hidden = true;
      $('vault-conversation-import-preview').hidden = false;

      parsedImport = null;
      $('vault-conversation-import-file').value = '';

      status(
        'Import complete. These records are stored as source material, ' +
        'not approved memories or Ask learning.'
      );
    }).catch(function () {
      failure(
        'The import operation failed. Inspect the file again before retrying.'
      );
      status('Import failed.');
    }).then(function () {
      busy = false;

      $('vault-conversation-import-select').disabled = false;
      $('vault-conversation-import-cancel').disabled = false;
      $('vault-conversation-import-confirm').disabled = false;
    });
  }

  function init(service, model) {
    if (
      !service ||
      !model ||
      !window.Gregoir.vaultConversationImport ||
      !window.Gregoir.chatgptImport
    ) {
      status('The domain vault import service is unavailable.');
      return;
    }

    try {
      importer = window.Gregoir.vaultConversationImport.create(
        service,
        model
      );
    } catch (error) {
      status('The domain vault import service could not start.');
      return;
    }

    $('vault-conversation-import-select').addEventListener(
      'click',
      function () {
        if (!busy) {
          $('vault-conversation-import-file').click();
        }
      }
    );

    $('vault-conversation-import-file').addEventListener(
      'change',
      readFile
    );

    $('vault-conversation-import-confirm').addEventListener(
      'click',
      confirmImport
    );

    $('vault-conversation-import-cancel').addEventListener(
      'click',
      cancel
    );

    $('vault-conversation-import-panel').hidden = false;

    status('Ready to import a ChatGPT conversations.json export.');
  }

  return {
    init: init
  };
})();

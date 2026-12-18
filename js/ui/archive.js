
var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.archiveUI = (function () {
  var selectedConversationId = null;
  var initialised = false;
  var archiveState = null;
  var operationPending = false;
  var renderToken = 0;
  var archiveRenderer = null;
  var archiveEditor = null;

  function $(id) {
    return document.getElementById(id);
  }

  function el(tag, className, text) {
    var element = document.createElement(tag);

    if (className) element.className = className;
    if (text !== undefined && text !== null) {
      element.textContent = text;
    }

    return element;
  }

  function nowISO() {
    return new Date().toISOString();
  }

  function makeId(prefix, records) {
    var candidate;
    var attempts = 0;

    do {
      candidate =
        prefix +
        Date.now().toString(36) +
        Math.random().toString(36).slice(2, 8);

      attempts++;

      if (attempts > 100) {
        throw new Error('Could not generate a unique archive ID.');
      }
    } while (
      records.some(function (record) {
        return record.id === candidate;
      })
    );

    return candidate;
  }

  function setStatus(message) {
    $('archive-status').textContent = message;
  }

  function isWritable() {
    return !!(
      archiveState &&
      archiveState.writable === true &&
      archiveState.unsafe !== true &&
      !operationPending
    );
  }

  function showUpgrade() {
    $('archive-upgrade').hidden = false;
    $('archive-ready').hidden = true;
  }

  function showReady() {
    $('archive-upgrade').hidden = true;
    $('archive-ready').hidden = false;
  }

  function showBlocked(message) {
    $('archive-upgrade').hidden = true;
    $('archive-ready').hidden = true;
    setStatus(message);
  }

  function render() {
    var token = ++renderToken;

    setStatus('Loading the conversation archive…');

    return refreshArchiveState().then(function (result) {
      if (token !== renderToken) return;

      if (!result.ok) {
        showBlocked(
          'The conversation archive could not load safely (' +
          result.reason +
          '). No archive changes were made.'
        );
        setFormAvailability();
        return;
      }

      var state = result.state;
      var preflight = state.migrationPreflight;

      if (state.unsafe) {
        showBlocked(
          'The archive is unavailable because the saved data needs recovery. ' +
          'Resolve the storage or recovery warning before enabling it.'
        );
        setFormAvailability();
        return;
      }

      if (
        state.schemaVersion === 3 &&
        !(preflight.ok && preflight.emptyStore)
      ) {
        if (!state.datasetId && state.writable) {
          return Gregoir.archiveService.ensureDatasetIdentity()
            .then(function (identityResult) {
              if (!identityResult || identityResult.ok !== true) {
                showBlocked(
                  'The archive could not establish its persistent dataset identity. ' +
                  'No archive changes were made (' +
                  (identityResult && identityResult.reason
                    ? identityResult.reason
                    : 'identity-failed') +
                  ').'
                );
                setFormAvailability();
                return;
              }

              return refreshAndRender();
            });
        }

        showReady();
        archiveRenderer.renderConversations();
        archiveRenderer.renderDetail();

        setStatus(
          state.writable
            ? 'Conversation archive is enabled on this device.'
            : 'Conversation archive is available in read-only mode.'
        );

        setFormAvailability();
        return;
      }

      if (preflight && preflight.ok) {
        showUpgrade();

        setStatus(
          'The conversation archive is not enabled yet. ' +
          'Your existing memories will be preserved.'
        );

        setFormAvailability();
        return;
      }

      if (preflight && preflight.reason === 'readonly') {
        showBlocked(
          'This tab is read-only. Close the other GREGOIR tab and reload ' +
          'before enabling the conversation archive.'
        );
      } else if (preflight && preflight.reason === 'conflict') {
        showBlocked(
          'Saved data changed in another tab. Reload before enabling the archive.'
        );
      } else {
        showBlocked(
          'GREGOIR cannot safely enable the conversation archive yet. ' +
          'Your existing data has not been intentionally replaced. ' +
          'Resolve the storage or migration warning first.'
        );
      }

      setFormAvailability();
    }).catch(function () {
      if (token !== renderToken) return;

      archiveState = null;

      showBlocked(
        'The conversation archive could not be loaded safely. ' +
        'No archive changes were made.'
      );

      setFormAvailability();
    });
  }

  function setFormAvailability() {
    var disabled = !isWritable();

    [
      'archive-enable',
      'archive-import-select',
      'archive-import-confirm',
      'archive-new-title',
      'archive-new-submit',
      'archive-participant-name',
      'archive-participant-kind',
      'archive-participant-submit',
      'archive-author',
      'archive-message-time',
      'archive-message-text',
      'archive-message-submit'
    ].forEach(function (id) {
      var element = $(id);

      if (element) {
        element.disabled = disabled;
      }
    });
  }

  function conversations() {
    return archiveState
      ? archiveState.conversations
      : [];
  }

  function messagesFor(conversationId) {
    return (archiveState ? archiveState.messages : [])
      .filter(function (message) {
        return message.conversationId === conversationId;
      })
      .sort(function (a, b) {
        return a.sequence - b.sequence;
      });
  }

  function selectedConversation() {
    return conversations().filter(function (conversation) {
      return conversation.id === selectedConversationId;
    })[0] || null;
  }

  function refreshArchiveState() {
    return Gregoir.archiveService.read().then(function (result) {
      if (!result || result.ok !== true) {
        archiveState = null;

        return {
          ok: false,
          reason: result && result.reason
            ? result.reason
            : 'archive-read-failed'
        };
      }

      archiveState = result.state;

      if (
        selectedConversationId &&
        !conversations().some(function (conversation) {
          return conversation.id === selectedConversationId;
        })
      ) {
        selectedConversationId = null;
      }

      return {
        ok: true,
        state: archiveState
      };
    });
  }

  function setOperationPending(pending) {
    operationPending = pending === true;
    setFormAvailability();
  }

  function refreshAndRender() {
    var token = ++renderToken;

    return refreshArchiveState().then(function (result) {
      if (token !== renderToken) return result;

      if (!result.ok) {
        showBlocked(
          'The conversation archive could not load a verified snapshot. ' +
          'No new archive changes were made (' +
          result.reason +
          ').'
        );

        return result;
      }

      archiveRenderer.renderConversations();
      archiveRenderer.renderDetail();
      setFormAvailability();

      return result;
    }).catch(function () {
      if (token === renderToken) {
        archiveState = null;

        showBlocked(
          'The conversation archive could not be read. ' +
          'No new archive changes were made.'
        );
      }

      return {
        ok: false,
        reason: 'archive-read-failed'
      };
    });
  }

  function completeArchiveWrite(
    operation,
    failureMessage,
    successMessage,
    afterWrite
  ) {
    setOperationPending(true);

    return Promise.resolve(operation).then(function (result) {
      if (!result || result.ok !== true) {
        setOperationPending(false);

        setStatus(
          failureMessage +
          ' (' +
          (result && result.reason ? result.reason : 'write-failed') +
          ').'
        );

        return false;
      }

      if (typeof afterWrite === 'function') {
        afterWrite(result);
      }

      return refreshAndRender().then(function (refreshResult) {
        setOperationPending(false);

        if (!refreshResult || refreshResult.ok !== true) {
          setStatus(
            'The change was saved, but the updated archive snapshot ' +
            'could not be verified. Reload the application before ' +
            'making another archive change.'
          );

          return false;
        }

        setStatus(
          typeof successMessage === 'function'
            ? successMessage(result)
            : successMessage
        );

        return true;
      });
    }).catch(function () {
      setOperationPending(false);

      setStatus(
        failureMessage +
        ' The operation could not be completed safely.'
      );

      return false;
    });
  }
  
  function enableArchive() {
    if (!isWritable()) {
      setStatus(
        'The archive cannot be enabled while storage is read-only ' +
        'or requires recovery.'
      );
      return;
    }

    setOperationPending(true);

    setStatus(
      'Checking the existing data and enabling the archive…'
    );

    return Gregoir.archiveService.enable().then(function (result) {
      if (!result || result.ok !== true) {
        setOperationPending(false);

        return render().then(function () {
          setStatus(
            'The archive was not enabled. The migration was rejected (' +
            (result && result.reason
              ? result.reason
              : 'migration-failed') +
            '). Your existing data has not been intentionally replaced.'
          );
        });
      }

      selectedConversationId = null;
      setOperationPending(false);

      return render().then(function () {
        if (
          archiveState &&
          archiveState.schemaVersion === 3 &&
          archiveState.datasetId
        ) {
          setStatus(
            'Conversation archive enabled. Your existing memories were preserved.'
          );
        }
      });
    }).catch(function () {
      setOperationPending(false);

      return render().then(function () {
        setStatus(
          'The archive could not be enabled safely. ' +
          'Check the storage and recovery status before retrying.'
        );
      });
    });
  }
  
  function init() {
    if (initialised) return;
    initialised = true;

    archiveRenderer = Gregoir.archiveRenderUI.create({
      getElement: $,
      createElement: el,
      conversations: conversations,
      messagesFor: messagesFor,
      selectedConversation: selectedConversation,
      getSelectedConversationId: function () {
        return selectedConversationId;
      },
      onSelectConversation: function (conversationId) {
        selectedConversationId = conversationId;
      },
      setFormAvailability: setFormAvailability
    });

    archiveEditor = Gregoir.archiveEditUI.create({
      getElement: $,
      isWritable: isWritable,
      selectedConversation: selectedConversation,
      messagesFor: messagesFor,
      getArchiveState: function () {
        return archiveState;
      },
      makeId: makeId,
      nowISO: nowISO,
      completeArchiveWrite: completeArchiveWrite,
      getArchiveService: function () {
        return Gregoir.archiveService;
      },
      setStatus: setStatus,
      setSelectedConversationId: function (conversationId) {
        selectedConversationId = conversationId;
      }
    });
    
    $('archive-enable').addEventListener('click', enableArchive);
    Gregoir.archiveImportUI.create({
      getElement: $,
      setStatus: setStatus,
      isWritable: isWritable,
      conversations: conversations,
      nowISO: nowISO,
      getArchiveService: function () {
        return Gregoir.archiveService;
      },
      completeArchiveWrite: completeArchiveWrite,
      onImported: function (importBatch) {
        selectedConversationId =
          importBatch.conversations.length
            ? importBatch.conversations[0].conversation.id
            : null;
      }
    }).init();
    $('archive-new-conversation').addEventListener(
      'submit',
      archiveEditor.createConversation
    );
    $('archive-participant-form').addEventListener(
      'submit',
      archiveEditor.addParticipant
    );
    $('archive-message-form').addEventListener(
      'submit',
      archiveEditor.addMessage
    );

    render();
  }

  return {
    init: init,
    render: render
  };
})();

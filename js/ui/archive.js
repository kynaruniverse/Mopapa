
var Mopapa = window.Mopapa = window.Mopapa || {};

Mopapa.archiveUI = (function () {
  var selectedConversationId = null;
  var initialised = false;
  var pendingImport = null;
  var importReadToken = 0;
  var archiveState = null;
  var operationPending = false;
  var renderToken = 0;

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

  function isUnsafe(data) {
    return !!(
      data.storageUnavailable ||
      data.corrupt ||
      data.recoveryBlocked ||
      data.corruptCopySaved ||
      data.recoveryCopySaved ||
      data.rejectedEntries ||
      data.rejectedCustomRooms ||
      data.rejectedAsk ||
      data.rejectedLearned
    );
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
          return Mopapa.archiveService.ensureDatasetIdentity()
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
        renderConversations();
        renderDetail();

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
    return Mopapa.archiveService.read().then(function (result) {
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

      renderConversations();
      renderDetail();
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
  
  function renderConversations() {
    var list = $('archive-list');
    var records = conversations();

    list.textContent = '';

    if (!records.length) {
      list.appendChild(
        el('li', 'archive-empty', 'No conversations have been created yet.')
      );
      return;
    }

    records.forEach(function (conversation) {
      var item = el('li', 'archive-conversation');
      var button = el(
        'button',
        'archive-conversation-open',
        conversation.title || 'Untitled conversation'
      );

      button.type = 'button';
      button.setAttribute(
        'aria-pressed',
        conversation.id === selectedConversationId ? 'true' : 'false'
      );

      var count = messagesFor(conversation.id).length;

      item.appendChild(button);
      item.appendChild(
        el(
          'p',
          'archive-conversation-meta',
          count + (count === 1 ? ' message' : ' messages')
        )
      );

      button.addEventListener('click', function () {
        selectedConversationId = conversation.id;
        renderConversations();
        renderDetail();
      });

      list.appendChild(item);
    });
  }

  function renderParticipants(conversation) {
    var list = $('archive-participants');

    list.textContent = '';

    if (!conversation.participants.length) {
      list.appendChild(
        el('li', 'archive-empty', 'No participants have been added.')
      );
      return;
    }

    conversation.participants.forEach(function (participant) {
      list.appendChild(
        el(
          'li',
          'archive-participant',
          (participant.displayName || 'Unnamed participant') +
          ' · ' +
          participant.kind.replace('_', ' ')
        )
      );
    });
  }

  function renderAuthorOptions(conversation) {
    var select = $('archive-author');
    var previous = select.value;

    select.textContent = '';

    select.appendChild(
      new Option('Unknown author', 'unknown')
    );

    select.appendChild(
      new Option('System', 'system')
    );

    conversation.participants.forEach(function (participant) {
      if (
        participant.kind === 'user' ||
        participant.kind === 'assistant' ||
        participant.kind === 'third_party'
      ) {
        select.appendChild(
          new Option(
            (participant.displayName || 'Unnamed participant') +
            ' (' + participant.kind.replace('_', ' ') + ')',
            'participant:' + participant.id
          )
        );
      }
    });

    if (
      Array.prototype.some.call(select.options, function (option) {
        return option.value === previous;
      })
    ) {
      select.value = previous;
    } else {
      select.value = 'unknown';
    }
  }

  function renderMessages(conversation) {
    var list = $('archive-messages');
    var records = messagesFor(conversation.id);

    list.textContent = '';

    if (!records.length) {
      list.appendChild(
        el('li', 'archive-empty', 'No messages have been recorded.')
      );
      return;
    }

    records.forEach(function (message) {
      var item = el('li', 'archive-message');
      var author = 'Unknown author';

      if (message.author.kind === 'system') {
        author = 'System';
      } else if (message.author.kind === 'participant') {
        var participant = conversation.participants.filter(
          function (candidate) {
            return candidate.id === message.author.participantId;
          }
        )[0];

        author = participant
          ? participant.displayName || 'Unnamed participant'
          : 'Unknown author';
      }

      item.appendChild(el('p', 'archive-message-author', author));

      var body = el('div', 'archive-message-text', message.text);
      body.style.whiteSpace = 'pre-wrap';
      body.style.overflowWrap = 'anywhere';
      item.appendChild(body);

      var timestamp = message.timestamp
        ? 'Recorded time: ' + message.timestamp
        : 'Original time unknown';

      item.appendChild(
        el('p', 'archive-message-meta', timestamp)
      );

      list.appendChild(item);
    });
  }

  function renderDetail() {
    var conversation = selectedConversation();
    var detail = $('archive-detail');

    if (!conversation) {
      detail.hidden = true;
      return;
    }

    detail.hidden = false;
    $('archive-detail-title').textContent =
      conversation.title || 'Untitled conversation';

    renderParticipants(conversation);
    renderAuthorOptions(conversation);
    renderMessages(conversation);
    setFormAvailability();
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

    return Mopapa.archiveService.enable().then(function (result) {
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
  
  function createConversation(event) {
    event.preventDefault();

    if (!isWritable()) return;

    var title = $('archive-new-title').value.trim();

    if (!title) title = 'Untitled conversation';

    if (title.length > 200) {
      setStatus('Conversation titles must be 200 characters or fewer.');
      return;
    }

    var records = conversations();

    var record = {
      id: makeId('con_', records),
      title: title,
      origin: {
        type: 'mopapa_native',
        sourceId: null,
        label: 'Created in Mopapa'
      },
      status: 'active',
      participants: [],
      createdAt: null,
      updatedAt: null,
      receivedAt: nowISO(),
      governance: {}
    };

    return completeArchiveWrite(
      Mopapa.archiveService.createConversation(record),
      'The conversation was not saved. Check storage protection and try again',
      'Conversation created and saved on this device.',
      function () {
        $('archive-new-title').value = '';
        selectedConversationId = record.id;
      }
    );
  }

  function addParticipant(event) {
    event.preventDefault();

    if (!isWritable()) return;

    var conversation = selectedConversation();

    if (!conversation) return;

    var name = $('archive-participant-name').value.trim();
    var kind = $('archive-participant-kind').value;

    if (!name) {
      setStatus('Enter a participant name.');
      return;
    }

    if (name.length > 200) {
      setStatus('Participant names must be 200 characters or fewer.');
      return;
    }

    if (
      kind !== 'user' &&
      kind !== 'assistant' &&
      kind !== 'third_party'
    ) {
      setStatus('Choose a valid participant type.');
      return;
    }

    var updated = JSON.parse(JSON.stringify(conversation));

    updated.participants.push({
      id: makeId('par_', updated.participants),
      sourceParticipantId: null,
      kind: kind,
      displayName: name,
      identityStatus: 'unresolved',
      identityKey: null,
      identityHistory: []
    });

    return completeArchiveWrite(
      Mopapa.archiveService.updateConversation(updated),
      'The participant was not saved',
      'Participant added to this conversation.',
      function () {
        $('archive-participant-name').value = '';
      }
    );
  }

  function timezoneOffset(date) {
    var minutes = -date.getTimezoneOffset();
    var sign = minutes >= 0 ? '+' : '-';
    var absolute = Math.abs(minutes);
    var hours = String(Math.floor(absolute / 60)).padStart(2, '0');
    var remainder = String(absolute % 60).padStart(2, '0');

    return sign + hours + ':' + remainder;
  }

  function messageAuthor(value) {
    if (value === 'system') {
      return {
        kind: 'system',
        participantId: null,
        attribution: 'assistant'
      };
    }

    if (value.indexOf('participant:') === 0) {
      var id = value.slice('participant:'.length);
      var conversation = selectedConversation();

      var participant = conversation.participants.filter(
        function (candidate) {
          return candidate.id === id;
        }
      )[0];

      if (
        !participant ||
        (
          participant.kind !== 'user' &&
          participant.kind !== 'assistant' &&
          participant.kind !== 'third_party'
        )
      ) {
        return null;
      }

      return {
        kind: 'participant',
        participantId: participant.id,
        attribution: participant.kind
      };
    }

    return {
      kind: 'unknown',
      participantId: null,
      attribution: 'unknown'
    };
  }

  function addMessage(event) {
    event.preventDefault();

    if (!isWritable()) return;

    var conversation = selectedConversation();

    if (!conversation) return;

    var text = $('archive-message-text').value;

    if (!text.trim()) {
      setStatus('Enter some message text before saving.');
      return;
    }

    var author = messageAuthor($('archive-author').value);

    if (!author) {
      setStatus('The selected author is no longer available.');
      return;
    }

    var timestampInput = $('archive-message-time').value;
    var originalTimestamp = null;
    var timestamp = null;
    var timestampPrecision = 'unknown';
    var sourceTimezone = null;
    var timestampStatus = 'unknown';

    if (timestampInput) {
      var date = new Date(timestampInput);

      if (
        !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 16) !== timestampInput
      ) {
        setStatus('The supplied message time is invalid.');
        return;
      }

      originalTimestamp = timestampInput;
      timestamp = date.toISOString();
      timestampPrecision = 'minute';
      sourceTimezone = timezoneOffset(date);
      timestampStatus = 'normalised';
    }

    var existingMessages = messagesFor(conversation.id);
    var sequence = -1;

    existingMessages.forEach(function (message) {
      sequence = Math.max(sequence, message.sequence);
    });

    var record = {
      id: makeId(
        'msg_',
        archiveState ? archiveState.messages : []
      ),
      conversationId: conversation.id,
      sequence: sequence + 1,
      role: null,
      author: author,
      text: text,
      originalTimestamp: originalTimestamp,
      timestamp: timestamp,
      timestampPrecision: timestampPrecision,
      sourceTimezone: sourceTimezone,
      timestampStatus: timestampStatus,
      receivedAt: nowISO(),
      origin: {
        type: 'mopapa_native',
        sourceConversationId: null,
        sourceMessageId: null
      },
      quotedSpeakers: [],
      governance: {}
    };

    return completeArchiveWrite(
      Mopapa.archiveService.addMessage(record),
      'The message was not saved',
      'Message saved without changing its original text.',
      function () {
        $('archive-message-text').value = '';
        $('archive-message-time').value = '';
      }
    );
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
      setStatus('The archive is read-only or needs recovery. Import is unavailable.');
      return;
    }

    $('archive-import-file').click();
  }

  function readImportFile(event) {
    var file = event.target.files && event.target.files[0];

    hideImportPreview();

    if (!file) return;

    if (!isWritable()) {
      setStatus('The archive is read-only or needs recovery. Import is unavailable.');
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

    var token = ++importReadToken;
    var reader;

    setStatus('Reading the export locally…');

    try {
      reader = new FileReader();
    } catch (error) {
      showImportFailure('This browser could not open the selected file.');
      $('archive-import-confirm').hidden = true;
      return;
    }

    reader.onload = function () {
      if (token !== importReadToken) return;

      var parsed = Mopapa.chatgptImport.parse(
        reader.result,
        nowISO()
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

      conversations().forEach(function (conversation) {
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

      Mopapa.archiveService.inspectConversationImport(batch)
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

      pendingImport = batch;

      var estimatedStorageKB = Math.ceil(
        inspection.stats.estimatedStorageBytes / 1024
      );

      $('archive-import-summary').textContent =
        'File: ' + file.name + '. ' +
        'Ready to import ' + newConversations.length +
        ' new conversation' + (newConversations.length === 1 ? '' : 's') +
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
      setStatus('Choose and preview an export before confirming an import.');
      return;
    }

    if (!isWritable()) {
      hideImportPreview();
      setStatus('The archive is no longer writable. No import was performed.');
      return;
    }

    var importBatch = pendingImport;

    setStatus('Validating and saving the complete import…');

    return completeArchiveWrite(
      Mopapa.archiveService.importConversations(importBatch),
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
        selectedConversationId =
          importBatch.conversations.length
            ? importBatch.conversations[0].conversation.id
            : null;

        hideImportPreview();
        $('archive-import-file').value = '';
      }
    );
  }

  function init() {
    if (initialised) return;
    initialised = true;

    $('archive-enable').addEventListener('click', enableArchive);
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
    $('archive-new-conversation').addEventListener(
      'submit',
      createConversation
    );
    $('archive-participant-form').addEventListener(
      'submit',
      addParticipant
    );
    $('archive-message-form').addEventListener(
      'submit',
      addMessage
    );

    render();
  }

  return {
    init: init,
    render: render
  };
})();

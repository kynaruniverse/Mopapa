
var Mopapa = window.Mopapa = window.Mopapa || {};

Mopapa.archiveUI = (function () {
  var selectedConversationId = null;
  var initialised = false;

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
    return (
      Mopapa.store.writeMode() !== 'readonly' &&
      !isUnsafe(Mopapa.store.data())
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
    var data = Mopapa.store.data();
    var preflight = Mopapa.store.schemaV3MigrationPreflight();

    if (isUnsafe(data)) {
      showBlocked(
        'The archive is unavailable because the saved data needs recovery. ' +
        'Resolve the storage or recovery warning before enabling it.'
      );
      return;
    }

    if (
      data.schemaVersion === 3 &&
      !(preflight.ok && preflight.emptyStore)
    ) {
      if (isWritable()) {
        var identityResult = Mopapa.store.ensureDatasetId();

        if (!identityResult.ok) {
          showBlocked(
            'The archive could not establish its persistent dataset identity. ' +
            'No archive changes were made (' +
            identityResult.reason +
            ').'
          );
          return;
        }

        data = Mopapa.store.data();
      }

      showReady();
      renderConversations();
      renderDetail();
      setStatus(
        isWritable()
          ? 'Conversation archive is enabled on this device.'
          : 'Conversation archive is available in read-only mode.'
      );
      setFormAvailability();
      return;
    }

    if (preflight.ok) {
      showUpgrade();
      setStatus(
        'The conversation archive is not enabled yet. ' +
        'Your existing memories will be preserved.'
      );
      $('archive-enable').disabled = !isWritable();
      return;
    }

    if (preflight.reason === 'readonly') {
      showBlocked(
        'This tab is read-only. Close the other Mopapa tab and reload ' +
        'before enabling the conversation archive.'
      );
    } else if (preflight.reason === 'conflict') {
      showBlocked(
        'Saved data changed in another tab. Reload Mopapa before enabling the archive.'
      );
    } else {
      showBlocked(
        'Mopapa cannot safely enable the conversation archive yet. ' +
        'Your existing data has not been intentionally replaced. ' +
        'Resolve the storage or migration warning first.'
      );
    }
  }

  function setFormAvailability() {
    var disabled = !isWritable();

    [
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
      if (element) element.disabled = disabled;
    });
  }

  function conversations() {
    return Mopapa.store.data().conversations;
  }

  function messagesFor(conversationId) {
    return Mopapa.store.data().messages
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
    var button = $('archive-enable');

    button.disabled = true;
    setStatus('Checking the existing data and enabling the archive…');

    var result = Mopapa.store.migrateSchemaV3();

    if (!result.ok) {
      button.disabled = false;
      render();

      setStatus(
        'The archive was not enabled. The migration was rejected (' +
        result.reason +
        '). Your existing data has not been intentionally replaced.'
      );
      return;
    }

    selectedConversationId = null;
    render();
    setStatus(
      'Conversation archive enabled. Your existing memories were preserved.'
    );
  }

  function createConversation(event) {
    event.preventDefault();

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

    var result = Mopapa.store.createConversation(record);

    if (!result.ok) {
      setStatus(
        'The conversation was not saved. ' +
        'Check storage protection and try again. (' +
        result.reason +
        ')'
      );
      return;
    }

    $('archive-new-title').value = '';
    selectedConversationId = record.id;

    renderConversations();
    renderDetail();
    setStatus('Conversation created and saved on this device.');
  }

  function addParticipant(event) {
    event.preventDefault();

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

    var result = Mopapa.store.updateConversation(updated);

    if (!result.ok) {
      setStatus(
        'The participant was not saved. (' + result.reason + ')'
      );
      return;
    }

    $('archive-participant-name').value = '';
    renderConversations();
    renderDetail();
    setStatus('Participant added to this conversation.');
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
      id: makeId('msg_', Mopapa.store.data().messages),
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

    var result = Mopapa.store.addMessage(record);

    if (!result.ok) {
      setStatus(
        'The message was not saved. (' + result.reason + ')'
      );
      return;
    }

    $('archive-message-text').value = '';
    $('archive-message-time').value = '';

    renderConversations();
    renderDetail();
    setStatus('Message saved without changing its original text.');
  }

  function init() {
    if (initialised) return;
    initialised = true;

    $('archive-enable').addEventListener('click', enableArchive);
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

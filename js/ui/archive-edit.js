
var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.archiveEditUI = (function () {
  function create(options) {
    options = options || {};

    var required = [
      'getElement',
      'isWritable',
      'selectedConversation',
      'messagesFor',
      'getArchiveState',
      'makeId',
      'nowISO',
      'completeArchiveWrite',
      'getArchiveService',
      'setStatus',
      'setSelectedConversationId'
    ];

    required.forEach(function (name) {
      if (typeof options[name] !== 'function') {
        throw new TypeError(
          'Archive editing UI requires ' + name
        );
      }
    });

    function $(id) {
      return options.getElement(id);
    }

    function setStatus(message) {
      options.setStatus(message);
    }

    function isWritable() {
      return options.isWritable();
    }

    function selectedConversation() {
      return options.selectedConversation();
    }

    function makeId(prefix, records) {
      return options.makeId(prefix, records);
    }

    function nowISO() {
      return options.nowISO();
    }

    function completeArchiveWrite(
      operation,
      failureMessage,
      successMessage,
      afterWrite
    ) {
      return options.completeArchiveWrite(
        operation,
        failureMessage,
        successMessage,
        afterWrite
      );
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

      var records = options.getArchiveState()
        ? options.getArchiveState().conversations
        : [];

      var record = {
        id: makeId('con_', records),
        title: title,
        origin: {
          type: 'gregoir_native',
          sourceId: null,
          label: 'Created in Gregoir'
        },
        status: 'active',
        participants: [],
        createdAt: null,
        updatedAt: null,
        receivedAt: nowISO(),
        governance: {}
      };

      return completeArchiveWrite(
        options.getArchiveService().createConversation(record),
        'The conversation was not saved. Check storage protection and try again',
        'Conversation created and saved on this device.',
        function () {
          $('archive-new-title').value = '';
          options.setSelectedConversationId(record.id);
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
        options.getArchiveService().updateConversation(updated),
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

      var existingMessages = options.messagesFor(conversation.id);
      var sequence = -1;

      existingMessages.forEach(function (message) {
        sequence = Math.max(sequence, message.sequence);
      });

      var archiveState = options.getArchiveState();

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
          type: 'gregoir_native',
          sourceConversationId: null,
          sourceMessageId: null
        },
        quotedSpeakers: [],
        governance: {}
      };

      return completeArchiveWrite(
        options.getArchiveService().addMessage(record),
        'The message was not saved',
        'Message saved without changing its original text.',
        function () {
          $('archive-message-text').value = '';
          $('archive-message-time').value = '';
        }
      );
    }

    return {
      createConversation: createConversation,
      addParticipant: addParticipant,
      addMessage: addMessage
    };
  }

  return {
    create: create
  };
})();

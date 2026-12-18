
var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.archiveRenderUI = (function () {
  function create(options) {
    options = options || {};

    var required = [
      'getElement',
      'createElement',
      'conversations',
      'messagesFor',
      'selectedConversation',
      'getSelectedConversationId',
      'onSelectConversation',
      'setFormAvailability'
    ];

    required.forEach(function (name) {
      if (typeof options[name] !== 'function') {
        throw new TypeError(
          'Archive renderer requires ' + name
        );
      }
    });

    function $(id) {
      return options.getElement(id);
    }

    function el(tag, className, text) {
      return options.createElement(tag, className, text);
    }

    function renderConversations() {
      var list = $('archive-list');
      var records = options.conversations();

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
          conversation.id === options.getSelectedConversationId()
            ? 'true'
            : 'false'
        );

        var count = options.messagesFor(conversation.id).length;

        item.appendChild(button);
        item.appendChild(
          el(
            'p',
            'archive-conversation-meta',
            count + (count === 1 ? ' message' : ' messages')
          )
        );

        button.addEventListener('click', function () {
          options.onSelectConversation(conversation.id);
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
      var records = options.messagesFor(conversation.id);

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
      var conversation = options.selectedConversation();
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
      options.setFormAvailability();
    }

    return {
      renderConversations: renderConversations,
      renderDetail: renderDetail
    };
  }

  return {
    create: create
  };
})();


var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.askSourcesUI = (function () {
  function render(result, onSelect) {
    var box = document.getElementById('answer-sources');
    if (!box) return;

    box.innerHTML = '';

    result = result || {};

    var entries = Array.isArray(result.sources)
      ? result.sources
      : [];

    var answer = String(result.answer || '');
    var status = document.createElement('div');

    status.className = 'source-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');

    if (answer.indexOf('Which occurrence do you mean?') !== -1) {
      status.textContent =
        'Clarification needed. More than one occurrence could fit. Check the entries below.';
    } else if (
      answer.indexOf('I could not find an exact match') !== -1
    ) {
      status.textContent =
        'Closest matches only. These are related saved entries, not an exact match.';
    } else if (result.missed) {
      status.textContent =
        'No reliable match found. Try different words or check your rooms.';
    } else if (entries.length) {
      status.textContent =
        'Saved evidence attached: ' + entries.length +
        ' ' + (entries.length === 1 ? 'memory.' : 'memories.');
    } else {
      status.textContent =
        'No saved evidence attached. This response is not linked to a saved entry.';
    }

    box.appendChild(status);

    if (!entries.length) {
      box.hidden = false;
      return;
    }

    var heading = document.createElement('div');
    heading.className = 'source-heading';
    heading.textContent = entries.length > 1
      ? 'Possible evidence. Select an entry to improve future answers, or open it to inspect the original:'
      : 'Evidence from your saved entries. Select it to improve future answers, or open it to inspect the original:';

    box.appendChild(heading);

    entries.forEach(function (entry) {
      var item = document.createElement('div');
      item.className = 'source-item';

      var card = document.createElement('div');
      card.className = 'source-entry tappable';
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute(
        'aria-label',
        'Select this saved source to improve future answers: ' +
          entry.text
      );

      var choose = function () {
        if (typeof onSelect === 'function') {
          onSelect(entry, card);
        }
      };

      card.addEventListener('click', choose);

      card.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          choose();
        }
      });

      var text = document.createElement('div');
      text.textContent = entry.text;
      card.appendChild(text);

      var meta = document.createElement('div');
      meta.className = 'source-meta';

      var room = Gregoir.roomById(entry.room);
      var parts = [room ? room.name : 'Saved entry'];

      if (entry.when) {
        parts.push(Gregoir.rules.describe(
          Gregoir.rules.dateForEntry(entry.when, entry.hasTime),
          entry.hasTime
        ));
      }

      if (entry.created) {
        var created = new Date(entry.created);

        if (!isNaN(created.getTime())) {
          parts.push('logged ' + created.toLocaleDateString());
        }
      }

      meta.textContent = parts.join(', ');
      card.appendChild(meta);

      var openButton = document.createElement('button');
      openButton.type = 'button';
      openButton.className = 'source-open';
      openButton.textContent = 'Open memory';

      openButton.setAttribute(
        'aria-label',
        'Open saved memory: ' + entry.text
      );

      openButton.addEventListener('click', function () {
        if (Gregoir.room && Gregoir.room.open) {
          Gregoir.room.open(entry.room, entry.id);
        }
      });

      item.appendChild(card);
      item.appendChild(openButton);
      box.appendChild(item);
    });

    box.hidden = false;
  }

  return {
    render: render
  };
})();

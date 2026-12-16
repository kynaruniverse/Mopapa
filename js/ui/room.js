
var Mopapa = window.Mopapa = window.Mopapa || {};

Mopapa.room = (function () {
  var current = null;
  var entryRenderer = null;
  var homeY = 0;

  function $(id) { return document.getElementById(id); }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function entrySaveFailure(action, fallback) {
    var error = Mopapa.store.saveError();

    if (error === 'conflict') {
      return 'Saved data changed in another tab. Reload Mopapa before ' +
        action + '. Your change was not applied.';
    }

    if (error === 'readonly') {
      return 'This tab is read-only. Close the other Mopapa tab and reload before ' +
        action + '.';
    }

    if (error === 'recovery') {
      return "I couldn't safely protect the saved data. Your change was not applied.";
    }

    if (error === 'corrupt') {
      return 'The saved data is unreadable. Recover it before making changes.';
    }

    if (error === 'quota') {
      return 'Your browser storage may be full. Mopapa could not save this change. ' +
        'Your original data is unchanged. Free storage space and try again.';
    }

    return fallback;
  }

  function init() {
    entryRenderer = Mopapa.roomEntriesUI.create({
      currentRoom: function () {
        return current;
      },
      entrySaveFailure: entrySaveFailure
    });

    $('back').addEventListener('click', function () {
      if (history.state && history.state.room) history.back();
      else close();
    });

    window.addEventListener('popstate', function () {
      if (current !== null) close();
    });

    renderRooms();
  }

  function renderRooms() {
    var grid = $('rooms');
    grid.innerHTML = '';

    Mopapa.rooms.forEach(function (r) {
      var row = el('div', 'room-row');
      var b = el('button', 'room-card');
      b.type = 'button';

      var ic = el('span', 'room-icon');
      ic.innerHTML = Mopapa.icon(r.icon);

      b.appendChild(ic);
      b.appendChild(el('span', 'room-name', r.name));
      b.appendChild(el(
        'span',
        'room-count',
        String(Mopapa.entries.count(r.id))
      ));

      b.addEventListener('click', function () {
        open(r.id);
      });

      row.appendChild(b);

      if (r.id.indexOf('custom_') === 0) {
        var actions = el('div', 'room-management');

        var renameButton = el('button', 'link', 'Rename');
        renameButton.type = 'button';
        renameButton.setAttribute('aria-label', 'Rename ' + r.name);

        renameButton.addEventListener('click', function () {
          Mopapa.dialog.prompt(
            'Choose a new name for ' + r.name + '.',
            r.name,
            'Save name',
            function (name) {
              var result = Mopapa.customRooms.rename(r.id, name);

              if (!result.ok) {
                Mopapa.dialog.notice(result.message);
                return;
              }

              renderRooms();

              if (current === r.id) {
                $('room-title').textContent = result.room.name;
              }

              Mopapa.pet.say('Room renamed to ' + result.room.name + '.');
            }
          );
        });

        var deleteButton = el('button', 'link del', 'Delete');
        deleteButton.type = 'button';
        deleteButton.setAttribute('aria-label', 'Delete ' + r.name);

        deleteButton.addEventListener('click', function () {
          var count = Mopapa.store.data().entries.filter(function (entry) {
            return entry.room === r.id;
          }).length;

          var message = count
            ? 'Delete ' + r.name + '? ' + count +
              ' saved ' + (count === 1 ? 'entry will' : 'entries will') +
              ' be moved to Notes. No saved entries will be deleted.'
            : 'Delete the empty room ' + r.name + '?';

          Mopapa.dialog.confirm(message, 'Delete room', function () {
            var result = Mopapa.customRooms.remove(r.id);

            if (!result.ok) {
              Mopapa.dialog.notice(result.message);
              return;
            }

            if (current === r.id) {
              close();
            }

            renderRooms();
            Mopapa.refreshPanels();

            Mopapa.pet.say(result.moved
              ? 'Room deleted. ' + result.moved +
                ' saved ' + (result.moved === 1 ? 'entry was' : 'entries were') +
                ' moved to Notes.'
              : 'Empty room deleted.');
          }, true);
        });

        actions.appendChild(renameButton);
        actions.appendChild(deleteButton);
        row.appendChild(actions);
      }

      grid.appendChild(row);
    });
  }

  function open(id, entryId) {
    homeY = window.scrollY;
    current = id;

    try {
      history.pushState({ room: id }, '');
    } catch (err) {}

    var r = Mopapa.roomById(id);

    if (!r) {
      current = null;
      return;
    }

    $('room-title').textContent = r.name;
    $('screen-home').hidden = true;
    $('screen-room').hidden = false;

    entryRenderer.render();
    window.scrollTo(0, 0);

    if (entryId) {
      var target = $('mopapa-entry-' + entryId);

      if (target) {
        target.classList.add('entry-opened');
        target.focus();

        if (target.scrollIntoView) {
          target.scrollIntoView({ block: 'center' });
        }
      }
    }
  }

  function close() {
    current = null;
    $('screen-room').hidden = true;
    $('screen-home').hidden = false;
    renderRooms();
    window.scrollTo(0, homeY);
  }

  return {
    init: init,
    open: open,
    renderRooms: renderRooms,
    entrySaveFailure: entrySaveFailure
  };
})();

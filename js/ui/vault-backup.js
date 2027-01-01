'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.vaultBackupUI = (function () {
  function init(service, model) {
    var save = document.getElementById('vault-backup-export');
    var pick = document.getElementById('vault-backup-restore');
    var input = document.getElementById('vault-backup-file');
    var status = document.getElementById('vault-backup-status');
    if (!save || !pick || !input || !status) return;

    var backup = Gregoir.vaultBackup.create(service, model, window);

    function fail(error) { status.textContent = error.message; }

    var secret = document.getElementById('vault-backup-passphrase');
    function passphrase() { return secret ? secret.value : ''; }

    save.onclick = function () {
      backup.exportVault(passphrase()).then(function (text) {
        var link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        link.download = 'gregoir-vault-' + new Date().toISOString().slice(0, 10) + '.json';
        link.click();
        setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
        status.textContent = 'Domain-vault record backup created. Stored assets are not included. Check your Downloads folder.';
      }).catch(fail);
    };

    pick.onclick = function () { input.value = ''; input.click(); };

    var recover = document.getElementById('vault-entries-recover');
    function offerRecovery() {
      var store = Gregoir.store;
      Gregoir.vaultEntries.create(service).recovery(store.data())
        .then(function (result) {
          var copy = result.data;
          var rooms = copy.customRooms.map(function (r) { return r.id; });
          /* Skip unknown rooms so no entry is moved or changed. */
          var usable = result.found.filter(function (e) {
            return rooms.indexOf(e.room) !== -1 ||
              Gregoir.roomById(e.room).id === e.room;
          });
          var skipped = result.found.length - usable.length;
          var summary = usable.length + ' entries, ' + result.added.rooms +
            ' custom rooms, ' + result.added.conversations + ' conversations' +
            (result.added.learning ? ', Ask learning' : '') +
            ' to recover.' + (skipped ? ' ' + skipped + ' skipped: unknown room.' : '');

          status.textContent = summary;
          if (!usable.length && !result.added.rooms && !result.added.learning &&
              !result.added.conversations) return;

          var preview = usable.slice(0, 5).map(function (e) {
            return '- ' + String(e.text).slice(0, 60);
          }).join('\n');
          if (!window.confirm(summary + '\n' + preview)) return;

          copy.entries = copy.entries.concat(usable);
          store.importJSON(new Blob([JSON.stringify(copy)]), function (ok) {
            if (ok) window.location.reload();
            else status.textContent = 'Recovery failed. Nothing was changed.';
          });
        }).catch(fail);
    }

    if (recover) recover.onclick = offerRecovery;

    /* An empty or unreadable app copy: offer what the vault holds. */
    var current = Gregoir.store && Gregoir.store.data();
    if (current && !current.entries.length && !current.customRooms.length &&
        !(current.conversations || []).length) {
      offerRecovery();
    }

    input.onchange = function () {
      if (!input.files[0]) return;
      input.files[0].text().then(function (text) {
        return backup.inspect(text, passphrase());
      }).then(function (plan) {
        var summary = plan.add.length + ' to add, ' + plan.same +
          ' already present, ' + plan.conflicts.length + ' different (kept as they are).';
        status.textContent = summary;
        if (!plan.add.length || !window.confirm(summary + ' Restore now?')) return;
        return backup.restore(plan).then(function () { window.location.reload(); });
      }).catch(fail);
    };
  }

  return { init: init };
})();

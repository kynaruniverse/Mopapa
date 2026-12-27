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

    save.onclick = function () {
      backup.exportVault().then(function (text) {
        var link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        link.download = 'gregoir-vault-' + new Date().toISOString().slice(0, 10) + '.json';
        link.click();
        setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
        status.textContent = 'Vault backup created. Check your downloads.';
      }).catch(fail);
    };

    pick.onclick = function () { input.value = ''; input.click(); };

    input.onchange = function () {
      if (!input.files[0]) return;
      input.files[0].text().then(backup.inspect).then(function (plan) {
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

'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.textImportUI = (function () {
  function init(service) {
    var pick = document.getElementById('text-import-button');
    var input = document.getElementById('text-import-file');
    var status = document.getElementById('text-import-status');
    if (!pick || !input || !status) return;

    var importer = Gregoir.textImport.create(service, window);

    pick.onclick = function () { input.value = ''; input.click(); };

    input.onchange = function () {
      var chosen = Array.prototype.slice.call(input.files);
      if (!chosen.length) return;
      Promise.all(chosen.map(function (file) {
        if (file.size > 1024 * 1024) {
          return Promise.reject(new Error(file.name + ' is over 1 MB.'));
        }
        return file.text().then(function (text) {
          return { name: file.name, text: text };
        });
      })).then(importer.inspect).then(function (plan) {
        var summary = plan.add.length + ' notes to add, ' + plan.same + ' already saved.' +
          (plan.skipped.length ? ' Left out: ' + plan.skipped.join(', ') + '.' : '');
        status.textContent = summary;
        if (!plan.add.length) {
          window.alert(summary);
          return;
        }
        if (!window.confirm(summary + ' Import now?')) return;
        return importer.commit(plan).then(function () { window.location.reload(); });
      }).catch(function (error) { status.textContent = error.message; });
    };
  }

  return { init: init };
})();

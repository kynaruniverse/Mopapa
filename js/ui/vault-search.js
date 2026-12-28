'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.vaultSearchUI = (function () {
  var search = null;
  var latest = 0;

  function clear() {
    latest++;
    var box = document.getElementById('vault-answers');
    if (box) { box.textContent = ''; box.hidden = true; }
  }

  function line(box, tag, text) {
    var element = document.createElement(tag);
    element.textContent = text;
    box.appendChild(element);
  }

  function show(question) {
    clear();
    var box = document.getElementById('vault-answers');
    var ticket = latest;
    if (!box || !search) return;

    search.search(question).then(function (hits) {
      /* A newer question replaces this one. */
      if (ticket !== latest || !hits.length) return;
      line(box, 'h3', 'Also in your vault');
      hits.forEach(function (hit) {
        line(box, 'h4', hit.title);
        line(box, 'p', hit.snippet);
      });
      box.hidden = false;
    }).catch(function () {
      if (ticket !== latest) return;
      line(box, 'p', 'Your vault could not be searched.');
      box.hidden = false;
    });
  }

  function init(service) {
    search = Gregoir.vaultSearch.create(service);
  }

  return { init: init, show: show, clear: clear };
})();

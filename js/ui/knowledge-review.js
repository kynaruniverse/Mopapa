'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.knowledgeReviewUI = (function () {
  function init(service) {
    var find = document.getElementById('review-find');
    var status = document.getElementById('review-status');
    var pending = document.getElementById('review-pending');
    var approved = document.getElementById('review-approved');
    if (!find || !status || !pending || !approved) return;

    var review = Gregoir.knowledgeReview.create(service, window);

    function fail(error) { status.textContent = error.message; }

    function button(li, label, action) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'memory-button';
      b.textContent = label;
      b.onclick = function () { action().then(render).catch(fail); };
      li.appendChild(b);
    }

    function fill(list, items, isPending) {
      list.textContent = '';
      items.forEach(function (item) {
        var r = item.record;
        var li = document.createElement('li');
        var text = document.createElement('p');
        var why = document.createElement('p');
        text.textContent = r.statement;
        why.textContent = r.reason +
          (r.excerpt !== r.statement ? ' (original: ' + r.excerpt + ')' : '');
        li.appendChild(text);
        li.appendChild(why);
        if (isPending) {
          button(li, 'Approve', function () { return review.decide(r.id, 'approved'); });
          button(li, 'Edit and approve', function () {
            var changed = window.prompt('Correct this memory', r.statement);
            return changed && changed.trim()
              ? review.decide(r.id, 'approved', changed.trim()) : Promise.resolve();
          });
        }
        if (!isPending) {
          button(li, 'Correct', function () {
            var changed = window.prompt('Correct this memory', r.statement);
            return changed && changed.trim() && changed.trim() !== r.statement
              ? review.correct(r.id, changed.trim()) : Promise.resolve();
          });
        }

        var shown = document.createElement('p');
        shown.hidden = true;
        var view = document.createElement('button');
        view.type = 'button';
        view.className = 'memory-button';
        view.textContent = 'View source';
        view.onclick = function () {
          if (!shown.hidden) { shown.hidden = true; return; }
          review.sourceText(r).then(function (source) {
            shown.textContent = source || 'The source no longer exists.';
            shown.style.whiteSpace = 'pre-wrap';
            shown.hidden = false;
          }).catch(fail);
        };
        li.appendChild(view);
        li.appendChild(shown);

        button(li, isPending ? 'Reject' : 'Remove', function () {
          return review.decide(r.id, 'rejected');
        });
        list.appendChild(li);
      });
    }

    function render() {
      return Promise.all([review.list('candidate'), review.list('approved')])
        .then(function (lists) {
          fill(pending, lists[0], true);
          fill(approved, lists[1], false);
          status.textContent = lists[0].length + ' to review, ' +
            lists[1].length + ' approved.';
        });
    }

    find.onclick = function () {
      find.disabled = true;
      review.suggest().then(render).catch(fail).then(function () { find.disabled = false; });
    };

    review.linkApproved().then(render).catch(fail);
  }

  return { init: init };
})();

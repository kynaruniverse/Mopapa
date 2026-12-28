
'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.vaultSourcesUI = (function () {
  var service = null;
  var records = [];
  var nextCursor = null;
  var editingId = null;
  var editingRevision = null;
  var busy = false;

  function element(id) {
    return document.getElementById(id);
  }

  function setStatus(message) {
    var status = element('vault-sources-status');

    if (status) {
      status.textContent = message;
    }
  }

  function createId() {
    if (
      !window.crypto ||
      typeof window.crypto.getRandomValues !== 'function'
    ) {
      throw new Error('Secure random generation is unavailable.');
    }

    var bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);

    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;

    var hex = [];

    for (var i = 0; i < bytes.length; i++) {
      hex.push(('0' + bytes[i].toString(16)).slice(-2));
    }

    return (
      hex.slice(0, 4).join('') + '-' +
      hex.slice(4, 6).join('') + '-' +
      hex.slice(6, 8).join('') + '-' +
      hex.slice(8, 10).join('') + '-' +
      hex.slice(10, 16).join('')
    );
  }

  function timestampAfter(previous) {
    var previousTime = Date.parse(previous);
    var nextTime = Date.now();

    if (isFinite(previousTime)) {
      nextTime = Math.max(nextTime, previousTime + 1);
    }

    return new Date(nextTime).toISOString();
  }

  function setBusy(value) {
    busy = value;

    var save = element('vault-source-save');
    var cancel = element('vault-source-cancel');
    var title = element('vault-source-title');
    var content = element('vault-source-content');
    var more = element('vault-sources-more');

    if (save) save.disabled = value;
    if (cancel) cancel.disabled = value;
    if (title) title.disabled = value;
    if (content) content.disabled = value;
    if (more) more.disabled = value || !nextCursor;
  }

  function resetEditor() {
    editingId = null;
    editingRevision = null;

    var form = element('vault-source-form');

    if (form) {
      form.reset();
    }

    var save = element('vault-source-save');

    if (save) {
      save.textContent = 'Save note';
    }

    var cancel = element('vault-source-cancel');

    if (cancel) {
      cancel.hidden = true;
    }
  }

  function render() {
    var list = element('vault-source-list');
    var more = element('vault-sources-more');

    if (!list) return;

    list.textContent = '';

    if (!records.length) {
      var empty = document.createElement('li');
      empty.className = 'vault-sources-empty';
      empty.textContent = 'No notes have been saved in this vault yet.';
      list.appendChild(empty);
    }

    /* Newest first; files imported together stay in name and part order. */
    records.sort(function (a, b) {
      return String(b.record.updatedAt).localeCompare(String(a.record.updatedAt)) ||
        String(a.record.title || '').localeCompare(
          String(b.record.title || ''), undefined, { numeric: true });
    });

    records.forEach(function (item) {
      var record = item.record;
      var li = document.createElement('li');
      li.className = 'vault-source-item';
      li.setAttribute('data-source-id', record.id);

      var heading = document.createElement('h3');
      heading.textContent = record.title || 'Untitled note';

      var content = document.createElement('p');
      content.className = 'vault-source-content';
      content.textContent = record.content;

      var meta = document.createElement('p');
      meta.className = 'vault-source-meta';

      var date = new Date(record.updatedAt);

      meta.textContent = isNaN(date.getTime())
        ? 'User-authored note'
        : 'User-authored note · Updated ' + date.toLocaleString();

      var actions = document.createElement('div');
      actions.className = 'vault-source-actions';

      var edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'vault-source-edit';
      edit.textContent = 'Edit';

      edit.addEventListener('click', function () {
        beginEdit(record.id);
      });

      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'vault-source-delete';
      remove.textContent = 'Delete';

      remove.addEventListener('click', function () {
        deleteRecord(record.id, item.revision);
      });

      actions.appendChild(edit);
      actions.appendChild(remove);

      li.appendChild(heading);
      li.appendChild(content);
      li.appendChild(meta);
      li.appendChild(actions);

      list.appendChild(li);
    });

    if (more) {
      more.hidden = !nextCursor;
      more.disabled = busy || !nextCursor;
    }
  }

  function refresh(reset) {
    if (!service) {
      return Promise.reject(
        new Error('The GREGOIR domain service is unavailable.')
      );
    }

    if (reset) {
      records = [];
      nextCursor = null;
    }

    var options = {
      index: 'kind',
      equals: 'source-record',
      direction: 'previous',
      limit: 100
    };

    if (nextCursor) {
      options.cursor = nextCursor;
    }

    return service.query('sources', options).then(function (result) {
      if (!result || !Array.isArray(result.records)) {
        throw new Error('The vault returned an invalid source list.');
      }

      var notes = result.records.filter(function (item) {
        var content = item.record.content;
        return !content || (content.type !== 'gregoir-entry' &&
          content.type !== 'gregoir-section');
      });

      records = records.concat(notes);
      nextCursor = result.nextCursor || null;

      /* A page can hold only app entries: read on. */
      if (!notes.length && nextCursor) return refresh(false);

      render();

      return result;
    });
  }

  function beginEdit(id) {
    if (busy) return;

    setBusy(true);
    setStatus('Loading note…');

    service.get('sources', id).then(function (result) {
      if (!result || !result.record) {
        setStatus('That note is no longer available. The list has been refreshed.');
        return refresh(true);
      }

      editingId = id;
      editingRevision = result.revision;

      element('vault-source-title').value =
        result.record.title || '';

      element('vault-source-content').value =
        result.record.content;

      element('vault-source-save').textContent = 'Save changes';
      element('vault-source-cancel').hidden = false;

      setStatus('Editing note. Changes are protected by its current revision.');
    }).catch(function () {
      setStatus('The note could not be loaded. Refresh the list and try again.');
    }).then(function () {
      setBusy(false);
    });
  }

  function saveRecord(event) {
    event.preventDefault();

    if (busy) return;

    var title = element('vault-source-title').value.trim();
    var content = element('vault-source-content').value.trim();

    if (!title) {
      setStatus('Enter a title for this note.');
      element('vault-source-title').focus();
      return;
    }

    if (!content) {
      setStatus('Enter some content for this note.');
      element('vault-source-content').focus();
      return;
    }

    if (title.length > 160 || content.length > 10000) {
      setStatus('The title must be 160 characters or fewer and the note 10,000 characters or fewer.');
      return;
    }

    var wasEditing = Boolean(editingId);

    setBusy(true);
    setStatus(wasEditing ? 'Saving changes…' : 'Saving note…');

    var operation;
    var record;
    var id;

    if (editingId) {
      id = editingId;

      operation = service.get('sources', id).then(function (current) {
        if (!current.record) {
          return {
            ok: false,
            reason: 'record-missing'
          };
        }

        record = {
          id: id,
          kind: 'source-record',
          schemaVersion: 2,
          createdAt: current.record.createdAt,
          updatedAt: timestampAfter(current.record.updatedAt),
          provenance: current.record.provenance,
          sourceType: 'note',
          title: title,
          content: content
        };

        return service.commitBatch({
          operations: [{
            type: 'update',
            collection: 'sources',
            id: id,
            expectedRevision: editingRevision,
            record: record
          }]
        });
      });
    } else {
      id = createId();

      var now = new Date().toISOString();

      record = {
        id: id,
        kind: 'source-record',
        schemaVersion: 2,
        createdAt: now,
        updatedAt: now,
        provenance: {
          origin: 'user',
          capturedAt: now
        },
        sourceType: 'note',
        title: title,
        content: content
      };

      operation = service.commitBatch({
        operations: [{
          type: 'create',
          collection: 'sources',
          id: id,
          expectedRevision: null,
          record: record
        }]
      });
    }

    operation.then(function (result) {
      if (!result || result.ok !== true) {
        if (result && result.reason === 'revision-conflict') {
          setStatus('Conflict: this note changed elsewhere. The latest version has been loaded; review it before editing again.');
          resetEditor();
          return refresh(true);
        }

        if (result && result.reason === 'record-missing') {
          setStatus('This note no longer exists. The list has been refreshed.');
          resetEditor();
          return refresh(true);
        }

        setStatus(
          'The note could not be saved' +
          (result && result.reason ? ': ' + result.reason : '.') 
        );

        return;
      }

      resetEditor();

      return refresh(true).then(function () {
        setStatus(
          wasEditing
            ? 'Note saved.'
            : 'Note saved to Vault Sources.'
        );
      });
    }).catch(function (error) {
      setStatus(
        'The save failed. No successful save was confirmed. ' +
        (error && error.message ? error.message : '')
      );
    }).then(function () {
      setBusy(false);
    });
  }

  function deleteRecord(id, revision) {
    if (busy) return;

    setBusy(true);
    setStatus('Deleting note…');

    service.commitBatch({
      operations: [{
        type: 'delete',
        collection: 'sources',
        id: id,
        expectedRevision: revision
      }]
    }).then(function (result) {
      if (!result || result.ok !== true) {
        if (result && result.reason === 'revision-conflict') {
          setStatus('Conflict: this note changed elsewhere. The latest version has been loaded.');
          return refresh(true);
        }

        setStatus(
          'The note could not be deleted' +
          (result && result.reason ? ': ' + result.reason : '.')
        );

        return;
      }

      if (editingId === id) {
        resetEditor();
      }

      return refresh(true).then(function () {
        setStatus('Note deleted from Vault Sources.');
      });
    }).catch(function (error) {
      setStatus(
        'The delete failed. ' +
        (error && error.message ? error.message : '')
      );
    }).then(function () {
      setBusy(false);
    });
  }

  function init(domainService) {
    service = domainService;

    var panel = element('vault-sources-panel');
    var form = element('vault-source-form');
    var cancel = element('vault-source-cancel');
    var more = element('vault-sources-more');

    if (
      !panel ||
      !form ||
      !element('vault-source-list') ||
      !element('vault-sources-status') ||
      !service ||
      typeof service.query !== 'function' ||
      typeof service.get !== 'function' ||
      typeof service.commitBatch !== 'function'
    ) {
      return;
    }

    panel.hidden = false;

    form.addEventListener('submit', saveRecord);

    cancel.addEventListener('click', function () {
      if (busy) return;

      resetEditor();
      setStatus('Editing cancelled.');
    });

    more.addEventListener('click', function () {
      if (busy || !nextCursor) return;

      setBusy(true);
      setStatus('Loading more notes…');

      refresh(false).then(function () {
        setStatus('More notes loaded.');
      }).catch(function () {
        setStatus('More notes could not be loaded. Try again.');
      }).then(function () {
        setBusy(false);
      });
    });

    setBusy(true);
    setStatus('Opening Vault Sources…');

    refresh(true).then(function () {
      setStatus('Vault Sources is ready. Notes are stored in the GREGOIR domain vault.');
    }).catch(function () {
      setStatus('Vault Sources could not be loaded. Your existing Keep entries have not been changed.');
    }).then(function () {
      setBusy(false);
    });
  }

  return {
    init: init,
    refresh: refresh
  };
})();

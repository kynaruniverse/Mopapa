'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.vaultBackup = (function () {
  var FORMAT = 'gregoir-vault-backup';

  function create(service, model, host) {
    host = host || window;

    function digest(records) {
      var bytes = new host.TextEncoder().encode(JSON.stringify(records));
      return host.crypto.subtle.digest('SHA-256', bytes).then(function (hash) {
        return Array.prototype.map.call(new Uint8Array(hash), function (b) {
          return ('0' + b.toString(16)).slice(-2);
        }).join('');
      });
    }

    function readAll(collection, kind, cursor, out) {
      return service.query(collection, {
        index: 'kind', equals: kind, limit: 100, cursor: cursor
      }).then(function (page) {
        page.records.forEach(function (item) {
          out.push({ collection: collection, record: item.record });
        });
        return page.nextCursor
          ? readAll(collection, kind, page.nextCursor, out)
          : out;
      });
    }

    var ITERATIONS = 310000;

    function toBase64(buffer) {
      var bytes = new Uint8Array(buffer), out = '';
      for (var i = 0; i < bytes.length; i += 32768) {
        out += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
      }
      return host.btoa(out);
    }

    function fromBase64(text) {
      return Uint8Array.from(host.atob(text), function (c) { return c.charCodeAt(0); });
    }

    function deriveKey(passphrase, salt, use) {
      var subtle = host.crypto.subtle;
      return subtle.importKey('raw', new host.TextEncoder().encode(passphrase),
        'PBKDF2', false, ['deriveKey']).then(function (material) {
        return subtle.deriveKey(
          { name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: ITERATIONS },
          material, { name: 'AES-GCM', length: 256 }, false, [use]);
      });
    }

    function encrypt(text, passphrase) {
      var salt = host.crypto.getRandomValues(new Uint8Array(16));
      var iv = host.crypto.getRandomValues(new Uint8Array(12));
      return deriveKey(passphrase, salt, 'encrypt').then(function (key) {
        return host.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key,
          new host.TextEncoder().encode(text));
      }).then(function (data) {
        return JSON.stringify({ format: FORMAT + '-encrypted', version: 1,
          salt: toBase64(salt), iv: toBase64(iv), data: toBase64(data) });
      });
    }

    /* Plain backups pass through unchanged. */
    function open(text, passphrase) {
      var file = JSON.parse(text);
      if (!file || file.format !== FORMAT + '-encrypted') return Promise.resolve(file);
      if (!passphrase) {
        return Promise.reject(new Error('Enter the passphrase, then choose the file again.'));
      }
      return deriveKey(passphrase, fromBase64(file.salt), 'decrypt').then(function (key) {
        return host.crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(file.iv) },
          key, fromBase64(file.data));
      }).then(function (data) {
        return JSON.parse(new host.TextDecoder().decode(data));
      }, function () {
        throw new Error('Wrong passphrase, or the file is damaged.');
      });
    }

    function exportVault(passphrase) {
      if (passphrase && passphrase.length < 8) {
        return Promise.reject(new Error('Use at least 8 characters for the passphrase.'));
      }
      var records = [];
      var chain = Promise.resolve();
      model.collectionNames().forEach(function (collection) {
        model.kinds(collection).forEach(function (kind) {
          chain = chain.then(function () {
            return readAll(collection, kind, null, records);
          });
        });
      });
      return chain.then(function () {
        return digest(records);
      }).then(function (sha256) {
        var text = JSON.stringify({
          format: FORMAT, version: 1, exportedAt: new Date().toISOString(),
          count: records.length, sha256: sha256, records: records
        });
        return passphrase ? encrypt(text, passphrase) : text;
      });
    }

    /* Reads only. Reports what a restore would do. */
    function inspect(text, passphrase) {
      return Promise.resolve().then(function () {
        return open(text, passphrase);
      }).then(function (file) {
        if (!file || file.format !== FORMAT || file.version !== 1 ||
            !Array.isArray(file.records) || file.count !== file.records.length) {
          throw new Error('This file is not a valid version 1 GREGOIR domain-vault record backup.');
        }
        return digest(file.records).then(function (sha256) {
          if (sha256 !== file.sha256) {
            throw new Error('Backup failed its integrity check.');
          }
          var plan = { add: [], same: 0, conflicts: [] };
          var names = model.collectionNames();
          var chain = Promise.resolve();
          file.records.forEach(function (item) {
            if (!item || names.indexOf(item.collection) === -1 ||
                !model.validateRecord(item.collection, item.record).ok) {
              throw new Error('Backup contains an invalid record.');
            }
            /* Each vault has its own dataset manifest. */
            if (item.collection === 'system') return;
            chain = chain.then(function () {
              return service.get(item.collection, item.record.id);
            }).then(function (found) {
              if (found.record === null) plan.add.push(item);
              else if (JSON.stringify(found.record) === JSON.stringify(item.record)) plan.same++;
              else plan.conflicts.push(item.collection + '/' + item.record.id);
            });
          });
          return chain.then(function () { return plan; });
        });
      });
    }

    /* Adds missing records only. Never overwrites or deletes. */
    function restore(plan) {
      var added = 0;
      function next() {
        var chunk = plan.add.slice(added, added + 500);
        if (!chunk.length) return Promise.resolve(added);
        return service.commitBatch({
          operations: chunk.map(function (item) {
            return { type: 'create', collection: item.collection,
              id: item.record.id, record: item.record, expectedRevision: null };
          })
        }).then(function (result) {
          if (!result.ok) {
            throw new Error('Restore stopped after ' + added + ' records: ' + result.reason);
          }
          added += chunk.length;
          return next();
        });
      }
      return next();
    }

    return { exportVault: exportVault, inspect: inspect, restore: restore };
  }

  return { create: create };
})();

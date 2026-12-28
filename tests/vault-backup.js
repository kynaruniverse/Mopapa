'use strict';
const assert = require('assert');
global.window = global;
require('../js/core/vault-record-model.js');
require('../js/core/vault-backup.js');
const model = window.Gregoir.vaultRecordModel;

function memory(rows) {
  return {
    rows,
    query: async (c, o) => {
      const all = [...rows].filter(([k, r]) => k.startsWith(c + '/') && r.kind === o.equals);
      const at = Number(o.cursor || 0), end = at + o.limit;
      return { records: all.slice(at, end).map(([, record]) => ({ record })),
        nextCursor: end < all.length ? String(end) : null };
    },
    get: async (c, id) => ({ record: rows.get(c + '/' + id) || null }),
    commitBatch: async (b) => {
      b.operations.forEach((op) => rows.set(op.collection + '/' + op.id, op.record));
      return { ok: true };
    }
  };
}

(async () => {
  const fake = Object.assign({}, model, { validateRecord: () => ({ ok: true }) });
  const rows = new Map();
  for (let i = 0; i < 650; i++) {
    rows.set('sources/s' + i, { id: 's' + i, kind: 'source-record' });
  }
  const make = (r) => window.Gregoir.vaultBackup.create(memory(r), fake, window);
  const text = await make(rows).exportVault();

  const target = new Map();
  const empty = make(target);
  const plan = await empty.inspect(text);
  assert.strictEqual(plan.add.length, 650);
  assert.strictEqual(target.size, 0, 'inspect must not write');
  assert.strictEqual(await empty.restore(plan), 650);
  assert.strictEqual((await empty.inspect(text)).same, 650);

  target.set('sources/s1', { id: 's1', kind: 'source-record', edited: true });
  assert.deepStrictEqual((await empty.inspect(text)).conflicts, ['sources/s1']);

  await assert.rejects(empty.inspect(text.replace('"s2"', '"sX"')), /integrity/);
  const secret = await make(rows).exportVault('correct horse');
  assert(!secret.includes('source-record'), 'encrypted export must hide records');
  const clean = make(new Map());
  assert.strictEqual((await clean.inspect(secret, 'correct horse')).add.length, 650);
  await assert.rejects(clean.inspect(secret, 'wrong horse'), /Wrong passphrase/);
  await assert.rejects(clean.inspect(secret), /Enter the passphrase/);
  await assert.rejects(make(rows).exportVault('short'), /8 characters/);
  console.log('vault backup tests passed');
})().catch((e) => { console.error(e); process.exit(1); });

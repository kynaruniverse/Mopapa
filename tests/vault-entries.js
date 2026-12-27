'use strict';
const assert = require('assert');
global.window = global;
require('../js/core/vault-record-model.js');
require('../js/core/vault-entries.js');
const model = window.Gregoir.vaultRecordModel;

const rows = new Map();
const service = {
  get: async (c, id) => rows.has(id) ? { ...rows.get(id) } : { record: null },
  query: async (c, o) => {
    const all = [...rows.values()], at = Number(o.cursor || 0), end = at + o.limit;
    return { records: all.slice(at, end), nextCursor: end < all.length ? String(end) : null };
  },
  commitBatch: async ({ operations: [op] }) => {
    const old = rows.get(op.id);
    if ((old ? old.revision : null) !== op.expectedRevision) return { ok: false, reason: 'revision-conflict' };
    if (op.type === 'delete') { rows.delete(op.id); return { ok: true }; }
    const check = model.validateRecord(op.collection, op.record);
    if (!check.ok) return check;
    rows.set(op.id, { record: op.record, revision: (old ? old.revision : 0) + 1 });
    return { ok: true };
  }
};

(async () => {
  const vault = window.Gregoir.vaultEntries.create(service);
  const entries = [];
  for (let i = 0; i < 230; i++) {
    entries.push({ id: 'e' + i, text: 'Item ' + i, room: 'todo', done: false,
      amounts: null, created: '2026-12-01T10:00:00.000Z' });
  }
  assert.strictEqual((await vault.copyFrom(entries)).added, 230);
  assert.deepStrictEqual(await vault.list(), entries);
  assert.strictEqual((await vault.copyFrom(entries)).same, 230);

  await vault.put({ ...entries[0], done: true });
  assert.strictEqual((await vault.list())[0].done, true);
  assert.deepStrictEqual((await vault.copyFrom(entries)).different, ['e0']);

  await vault.remove('e1');
  assert.strictEqual((await vault.list()).length, 229);
  console.log('vault entries tests passed');
})().catch((e) => { console.error(e); process.exit(1); });

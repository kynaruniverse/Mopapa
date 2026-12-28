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
  let local = [{ ...entries[2] }, { ...entries[3] }];
  const before = (await vault.list()).length;
  let message = '';
  const sync = vault.mirror(() => local, (m) => { assert(!/failed/.test(m), m); message = m; });
  const first = sync();
  assert.strictEqual(sync.unconfirmed(), true);
  await first;
  assert.strictEqual(sync.unconfirmed(), false);
  assert.strictEqual((await vault.list()).length, before, 'startup must not delete');
  assert(message.includes('0 missing, 0 different, 227 only in the vault'), message);

  local = [{ ...local[0], text: 'changed' }];
  await sync();
  const after = await vault.list();
  assert.strictEqual(after.length, before - 1);
  assert.strictEqual(after.find((e) => e.id === 'e2').text, 'changed');
  const missing = await vault.missingFrom(local);
  assert.strictEqual(missing.length, (await vault.list()).length - local.length);
  assert(!missing.some((e) => e.id === local[0].id));
  const empty = () => ({ customRooms: [], learned: {},
    ask: { aliases: [], boosts: {}, unanswered: [] } });
  let app = empty();
  const copy = () => window.Gregoir.vaultEntries.create(service)
    .mirror(() => [], (m) => assert(!/failed/.test(m), m), () => app);
  await copy()();
  assert(!rows.has('section-customRooms'), 'empty sections are not created');

  app.customRooms = [{ id: 'custom-garden', name: 'Garden', icon: 'note' }];
  await copy()();
  app = empty();
  await copy()();
  const found = await vault.recovery({ entries: [], ...empty() });
  assert.strictEqual(found.added.rooms, 1, 'empty app must not wipe the vault');

  app.customRooms = [{ id: 'custom-a', name: 'A', icon: 'note' }];
  const live = copy();
  await live();
  app = empty();
  await live();
  assert.deepStrictEqual(rows.get('section-customRooms').record.content.value, []);
  const archive = { conversations: [{ id: 'c1' }], messages: [{ id: 'm1' }] };
  app = { ...empty(), archive };
  await copy()();
  const back = await vault.recovery({ entries: [], conversations: [], messages: [],
    ...empty() });
  assert.strictEqual(back.added.conversations, 1);
  assert.deepStrictEqual(back.data.messages, archive.messages);
  console.log('vault entries tests passed');
})().catch((e) => { console.error(e); process.exit(1); });

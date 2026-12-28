'use strict';
const assert = require('assert');
global.window = global;
require('../js/core/vault-record-model.js');
require('../js/core/text-import.js');
const model = window.Gregoir.vaultRecordModel;

const rows = new Map();
const service = {
  get: async (c, id) => ({ record: rows.get(id) || null }),
  commitBatch: async ({ operations }) => {
    operations.forEach((op) => {
      assert(model.validateRecord(op.collection, op.record).ok);
      rows.set(op.id, op.record);
    });
    return { ok: true };
  }
};

(async () => {
  const importer = window.Gregoir.textImport.create(service, window);
  const long = '# Title\n' + 'a line of text\n'.repeat(2000) + 'x'.repeat(10001) + '😀';
  assert.strictEqual(window.Gregoir.textImport.split(long).join(''), long);

  const files = [
    { name: 'long.md', text: long },
    { name: 'empty.txt', text: ' ' },
    { name: 'photo.jpg', text: 'x' }
  ];
  const plan = await importer.inspect(files);
  assert(plan.add.length > 1);
  assert.strictEqual(plan.skipped.length, 2);
  assert.strictEqual(rows.size, 0, 'inspect must not write');
  await importer.commit(plan);

  const again = await importer.inspect(files);
  assert.strictEqual(again.add.length, 0);
  assert.strictEqual(again.same, plan.add.length);
  console.log('text import tests passed');
})().catch((e) => { console.error(e); process.exit(1); });

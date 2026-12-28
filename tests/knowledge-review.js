'use strict';
const assert = require('assert');
global.window = global;
require('../js/core/vault-record-model.js');
require('../js/core/knowledge-review.js');
const model = window.Gregoir.vaultRecordModel;

const data = {
  sources: new Map([['n1', { record: { id: 'n1', sourceType: 'note', title: 'Home',
    content: '# Heading here now\n- The boiler is serviced every March.\nIs it due soon?' } }]]),
  messages: new Map([
    ['m1', { record: { id: 'm1', payload: { role: 'user', text: 'My car is blue.' } } }],
    ['m2', { record: { id: 'm2', payload: { role: 'assistant', text: 'I think you like tea.' } } }]
  ]),
  knowledge: new Map(),
  evidence: new Map()
};
const service = {
  query: async (c) => ({ records: [...data[c].values()], nextCursor: null }),
  get: async (c, id) => data[c].get(id) || { record: null },
  commitBatch: async ({ operations }) => {
    operations.forEach((op) => {
      assert(model.validateRecord(op.collection, op.record).ok, 'invalid ' + op.collection);
      data[op.collection].set(op.id,
        { record: op.record, revision: (op.expectedRevision || 0) + 1 });
    });
    return { ok: true };
  }
};

(async () => {
  const review = window.Gregoir.knowledgeReview.create(service, window);
  assert.strictEqual(await review.suggest(), 2);
  const [first, second] = await review.list('candidate');
  await review.decide(first.record.id, 'approved', 'Boiler service: March.');
  await review.decide(second.record.id, 'rejected');
  assert.strictEqual(await review.suggest(), 0, 'reviewed items must not return');
  assert.strictEqual((await review.list('approved')).length, 1);
  assert.strictEqual(data.evidence.size, 1);
  const [kept] = await review.list('approved');
  await review.correct(kept.record.id, 'Boiler service is every April.');
  const [next] = await review.list('approved');
  assert.strictEqual(next.record.supersedesId, kept.record.id);
  assert.strictEqual((await review.list('superseded')).length, 1);
  assert.strictEqual(data.evidence.size, 2);
  assert(await review.sourceText(next.record));
  console.log('knowledge review tests passed');
})().catch((e) => { console.error(e); process.exit(1); });

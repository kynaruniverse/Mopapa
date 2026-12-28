'use strict';
const assert = require('assert');
global.window = global;
require('../js/core/vault-search.js');

const data = {
  knowledge: [{ status: 'approved', statement: 'Boiler service is every March.' },
    { status: 'candidate', statement: 'Passport is in the drawer.' }],
  sources: [
    { sourceType: 'note', title: 'Boiler', content: 'Serviced by Ace Heating. Next service March.' },
    { sourceType: 'other', title: 'hidden', content: { type: 'gregoir-entry' } }
  ],
  messages: [{ conversationId: 'c1', payload: { text: 'Visit York Minster and walk the walls.' } }]
};
const service = {
  query: async (c) => ({ records: data[c].map((record) => ({ record })), nextCursor: null }),
  get: async () => ({ record: { payload: { title: 'Trip' } } })
};

(async () => {
  const vault = window.Gregoir.vaultSearch.create(service);
  assert.strictEqual((await vault.search('When is the boiler service?'))[0].title, 'Approved memory');
  assert.strictEqual((await vault.search('York walls'))[0].title, 'Conversation: Trip');
  assert.deepStrictEqual(await vault.search('Where is my passport?'), []);
  console.log('vault search tests passed');
})().catch((e) => { console.error(e); process.exit(1); });

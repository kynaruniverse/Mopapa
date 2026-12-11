'use strict';

module.exports = {
  shardA: [{
    id: 'fixture-branch-conversation',
    title: 'Sanitised branch fixture',
    mapping: {
      root: {
        id: 'root',
        parent: null,
        children: ['branch-a', 'branch-b'],
        message: null
      },
      branch_a: {
        id: 'branch-a',
        parent: 'root',
        children: [],
        message: {
          id: 'fixture-message-a',
          author: { role: 'user' },
          create_time: 100,
          content: {
            content_type: 'text',
            parts: ['Fixture message A']
          }
        }
      },
      branch_b: {
        id: 'branch-b',
        parent: 'root',
        children: [],
        message: {
          id: 'fixture-message-b',
          author: { role: 'assistant' },
          content: {
            content_type: 'multimodal',
            parts: [
              'Fixture message B',
              {
                content_type: 'image',
                asset_pointer: 'fixture-asset-reference'
              }
            ]
          }
        }
      }
    }
  }],

  shardB: [{
    id: 'fixture-second-conversation',
    title: 'Second sanitised fixture',
    mapping: {
      only: {
        id: 'only',
        parent: null,
        children: [],
        message: {
          id: 'fixture-message-c',
          author: { role: 'user' },
          create_time: 200,
          content: {
            content_type: 'text',
            parts: ['Fixture message C']
          }
        }
      }
    }
  }]
};
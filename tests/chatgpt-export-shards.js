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
  }],

  buildStructuralProfile: function () {
    var conversations = [];
    var messageIndex = 0;
    var roleIndex = 0;
    var contentIndex = 0;

    function createMessage() {
      var index = messageIndex++;
      var role = roleIndex < 5376
        ? 'assistant'
        : 'user';

      roleIndex++;

      var content;

      if (contentIndex < 4231) {
        content = {
          content_type: 'text',
          parts: contentIndex < 12
            ? []
            : ['Fixture text']
        };
      } else if (contentIndex < 4272) {
        content = {
          content_type: 'multimodal_text',
          parts: [
            'Fixture multimodal text',
            {
              content_type: 'image',
              asset_pointer: 'fixture-asset-' + index
            }
          ]
        };
      } else if (contentIndex < 5344) {
        content = {
          content_type: 'reasoning_recap',
          content: 'Fixture reasoning recap'
        };
      } else {
        content = {
          content_type: 'thoughts',
          source_analysis_msg_id: 'fixture-analysis-' + index,
          thoughts: ['Fixture thought']
        };
      }

      contentIndex++;

      return {
        id: 'fixture-message-' + index,
        author: {
          role: role
        },
        create_time: 1760000000 + index,
        content: content
      };
    }

    for (var c = 0; c < 182; c++) {
      var mapping = {};
      var rootId = 'root-' + c;
      var parentId = rootId;
      var chainIds = [];
      var parentCount = c < 180 ? 41 : 40;

      mapping[rootId] = {
        id: rootId,
        parent: null,
        message: null
      };

      for (var n = 0; n < parentCount; n++) {
        var nodeId = 'node-' + c + '-' + n;

        mapping[nodeId] = {
          id: nodeId,
          parent: parentId,
          message: createMessage()
        };

        chainIds.push(nodeId);
        parentId = nodeId;
      }

      conversations.push({
        id: 'fixture-conversation-' + c,
        title: 'Sanitised structural fixture',
        current_node: parentId,
        mapping: mapping
      });
    }

    var extraChildren = [];

    for (var i = 0; i < 24; i++) {
      extraChildren.push(1);
    }

    extraChildren.push(5);
    extraChildren.push(2);

    extraChildren.forEach(function (count, index) {
      var parentId = 'node-0-' + index;

      for (var child = 0; child < count; child++) {
        var nodeId =
          'branch-' + index + '-' + child;

        conversations[0].mapping[nodeId] = {
          id: nodeId,
          parent: parentId,
          message: createMessage()
        };
      }
    });

    return conversations;
  }
};
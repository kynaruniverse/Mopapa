
'use strict';

const assertVaultRecordModel = require('assert');

module.exports = function registerVaultRecordModelTests(test, boot) {
  const timestamp = '2026-12-18T10:00:00.000Z';

  function provenance(origin) {
    return {
      origin: origin || 'user',
      capturedAt: timestamp
    };
  }

  function envelope(id, kind, extra) {
    return Object.assign({
      id: id,
      kind: kind,
      schemaVersion: 2,
      createdAt: timestamp,
      updatedAt: timestamp,
      provenance: provenance()
    }, extra || {});
  }

  function sourceRecord(id, extra) {
    return envelope(id, 'source-record', Object.assign({
      sourceType: 'note',
      title: 'Original source note',
      content: 'Original user-supplied content'
    }, extra || {}));
  }

  function knowledgeRecord(id, extra) {
    return envelope(id, 'knowledge-record', Object.assign({
      statement: 'The user prefers a particular approach.',
      status: 'candidate'
    }, extra || {}));
  }

  function evidenceRecord(id, extra) {
    return envelope(id, 'evidence-link', Object.assign({
      relationship: 'supports',
      leftCollection: 'sources',
      leftId: 'source-1',
      rightCollection: 'knowledge',
      rightId: 'knowledge-1'
    }, extra || {}));
  }

  function conversationRecord(id, extra) {
    const payload = Object.assign({
      id: id,
      status: 'active',
      receivedAt: timestamp,
      title: 'Imported conversation',
      participants: [],
      origin: { type: 'user_supplied' },
      governance: {}
    }, extra || {});

    return envelope(id, 'conversation-record', {
      status: payload.status,
      receivedAt: payload.receivedAt,
      payload: payload
    });
  }

  function messageRecord(id, extra) {
    const payload = Object.assign({
      id: id,
      conversationId: 'conversation-1',
      sequence: 0,
      receivedAt: timestamp,
      text: 'Imported message',
      governance: {}
    }, extra || {});

    return envelope(id, 'message-record', {
      conversationId: payload.conversationId,
      sequence: payload.sequence,
      receivedAt: payload.receivedAt,
      payload: payload
    });
  }
  
  test('record model exposes the canonical collections and version', function () {
    const w = boot({});
    const model = w.Gregoir.vaultRecordModel;

    assertVaultRecordModel.strictEqual(
      model.modelVersion(),
      2
    );

    assertVaultRecordModel.deepStrictEqual(
      Array.from(model.collectionNames()),
      [
        'sources',
        'knowledge',
        'evidence',
        'governance',
        'system',
        'conversations',
        'messages'
      ]
    );

    assertVaultRecordModel.deepStrictEqual(
      Array.from(model.definition('sources').kinds),
      ['source-record']
    );

    assertVaultRecordModel.strictEqual(
      model.definition('unknown'),
      null
    );
  });

  test('record model accepts archived conversation and message payloads', function () {
    const w = boot({});
    const model = w.Gregoir.vaultRecordModel;

    const conversation = conversationRecord('conversation-1');
    const message = messageRecord('message-1');

    assertVaultRecordModel.strictEqual(
      model.validateRecord('conversations', conversation).ok,
      true
    );

    assertVaultRecordModel.strictEqual(
      model.validateRecord('messages', message).ok,
      true
    );
  });

  test('record model rejects mismatched archive identity and invalid sequence metadata', function () {
    const w = boot({});
    const model = w.Gregoir.vaultRecordModel;

    const mismatchedConversation = conversationRecord('conversation-1');
    mismatchedConversation.payload.id = 'different-id';

    assertVaultRecordModel.strictEqual(
      model.validateRecord('conversations', mismatchedConversation).reason,
      'invalid-record-content'
    );

    const mismatchedMessage = messageRecord('message-1');
    mismatchedMessage.payload.conversationId = 'different-conversation';

    assertVaultRecordModel.strictEqual(
      model.validateRecord('messages', mismatchedMessage).reason,
      'invalid-record-content'
    );

    assertVaultRecordModel.strictEqual(
      model.validateRecord('messages', messageRecord('message-2', {
        sequence: -1
      })).reason,
      'invalid-record-content'
    );
  });
  
  test('record model accepts a valid original source record', function () {
    const w = boot({});
    const result = w.Gregoir.vaultRecordModel.validateRecord(
      'sources',
      sourceRecord('source-1')
    );

    assertVaultRecordModel.strictEqual(result.ok, true);
    assertVaultRecordModel.strictEqual(result.collection, 'sources');
    assertVaultRecordModel.strictEqual(result.kind, 'source-record');
  });

  test('record model enforces user note title and content boundaries', function () {
    const w = boot({});
    const validate = w.Gregoir.vaultRecordModel.validateRecord;

    const invalidNotes = [
      { title: '' },
      { title: '   ' },
      { title: 'x'.repeat(161) },
      { content: '   ' },
      { content: 'x'.repeat(10001) },
      { content: { text: 'Structured content is not a user note' } }
    ];

    invalidNotes.forEach(function (changes, index) {
      assertVaultRecordModel.strictEqual(
        validate(
          'sources',
          sourceRecord('invalid-note-' + index, changes)
        ).reason,
        'invalid-record-content'
      );
    });

    assertVaultRecordModel.strictEqual(
      validate('sources', sourceRecord('maximum-note', {
        title: 'T'.repeat(160),
        content: 'C'.repeat(10000)
      })).ok,
      true
    );
  });
  
  test('record model rejects invalid source records and envelopes', function () {
    const w = boot({});
    const validate = w.Gregoir.vaultRecordModel.validateRecord;

    assertVaultRecordModel.strictEqual(
      validate('sources', null).reason,
      'invalid-record'
    );

    assertVaultRecordModel.strictEqual(
      validate('sources', sourceRecord('')).reason,
      'invalid-record-envelope'
    );

    assertVaultRecordModel.strictEqual(
      validate('sources', sourceRecord('source-1', {
        schemaVersion: 1
      })).reason,
      'invalid-record-envelope'
    );

    assertVaultRecordModel.strictEqual(
      validate('sources', sourceRecord('source-1', {
        createdAt: 'not-a-date'
      })).reason,
      'invalid-record-envelope'
    );

    assertVaultRecordModel.strictEqual(
      validate('sources', sourceRecord('source-1', {
        provenance: {
          origin: 'unknown-origin',
          capturedAt: timestamp
        }
      })).reason,
      'invalid-record-envelope'
    );

    assertVaultRecordModel.strictEqual(
      validate('sources', sourceRecord('source-1', {
        content: '   '
      })).reason,
      'invalid-record-content'
    );

    assertVaultRecordModel.strictEqual(
      validate('sources', sourceRecord('source-1', {
        sourceType: 'unsupported'
      })).reason,
      'invalid-record-content'
    );
  });

  test('record model rejects impossible calendar and clock timestamps', function () {
    const w = boot({});
    const validate = w.Gregoir.vaultRecordModel.validateRecord;

    [
      '2026-02-29T10:00:00.000Z',
      '2026-04-31T10:00:00.000Z',
      '2026-13-01T10:00:00.000Z',
      '2026-12-18T24:00:00.000Z',
      '2026-12-18T10:60:00.000Z',
      '2026-12-18T10:00:60.000Z',
      '2026-12-18T10:00:00+25:00',
      '2026-12-18T10:00:00+01:60'
    ].forEach(function (invalidTimestamp) {
      assertVaultRecordModel.strictEqual(
        validate('sources', sourceRecord('invalid-timestamp', {
          createdAt: invalidTimestamp
        })).reason,
        'invalid-record-envelope',
        invalidTimestamp
      );
    });

    assertVaultRecordModel.strictEqual(
      validate('sources', sourceRecord('invalid-provenance-time', {
        provenance: {
          origin: 'user',
          capturedAt: '2026-02-29T10:00:00.000Z'
        }
      })).reason,
      'invalid-record-envelope'
    );

    assertVaultRecordModel.strictEqual(
      validate('sources', sourceRecord('valid-leap-day', {
        createdAt: '2024-02-29T10:00:00.000Z',
        updatedAt: '2024-02-29T10:00:00.000Z',
        provenance: {
          origin: 'user',
          capturedAt: '2024-02-29T10:00:00.000Z'
        }
      })).ok,
      true
    );

    assertVaultRecordModel.strictEqual(
      validate('sources', sourceRecord('valid-offset', {
        createdAt: '2026-12-18T10:00:00+05:30'
      })).ok,
      true
    );
  });

  test('record model rejects chronologically inconsistent record timestamps', function () {
    const w = boot({});
    const validate = w.Gregoir.vaultRecordModel.validateRecord;

    assertVaultRecordModel.strictEqual(
      validate('sources', sourceRecord('updated-before-created', {
        createdAt: '2026-12-18T12:00:00.000Z',
        updatedAt: '2026-12-18T11:59:59.999Z'
      })).reason,
      'invalid-record-envelope'
    );

    assertVaultRecordModel.strictEqual(
      validate('sources', sourceRecord('equal-envelope-times', {
        createdAt: '2026-12-18T12:00:00.000Z',
        updatedAt: '2026-12-18T12:00:00.000Z'
      })).ok,
      true
    );

    assertVaultRecordModel.strictEqual(
      validate('knowledge', knowledgeRecord('reversed-validity', {
        validFrom: '2026-12-19T00:00:00.000Z',
        validTo: '2026-12-18T00:00:00.000Z'
      })).reason,
      'invalid-record-content'
    );

    assertVaultRecordModel.strictEqual(
      validate('knowledge', knowledgeRecord('equal-validity', {
        validFrom: '2026-12-18T10:00:00.000Z',
        validTo: '2026-12-18T10:00:00.000Z'
      })).ok,
      true
    );

    assertVaultRecordModel.strictEqual(
      validate('knowledge', knowledgeRecord('offset-validity', {
        validFrom: '2026-12-18T10:00:00+02:00',
        validTo: '2026-12-18T09:00:00Z'
      })).ok,
      true
    );
  });
  
  test('record model accepts structured original source content', function () {
    const w = boot({});

    const result = w.Gregoir.vaultRecordModel.validateRecord(
      'sources',
      sourceRecord('source-document', {
        sourceType: 'document',
        content: {
          title: 'Original document',
          sections: ['First section', 'Second section']
        },
        provenance: provenance('import')
      })
    );

    assertVaultRecordModel.strictEqual(result.ok, true);
  });

  test('record model validates knowledge status and supersession identity', function () {
    const w = boot({});
    const validate = w.Gregoir.vaultRecordModel.validateRecord;
  
    assertVaultRecordModel.strictEqual(
      validate('knowledge', knowledgeRecord('knowledge-1')).ok,
      true
    );
  
    assertVaultRecordModel.strictEqual(
      validate('knowledge', knowledgeRecord('knowledge-2', {
        status: 'unverified'
      })).reason,
      'invalid-record-content'
    );
  
    assertVaultRecordModel.strictEqual(
      validate('knowledge', knowledgeRecord('knowledge-3', {
        supersedesId: ''
      })).reason,
      'invalid-record-content'
    );
  
    assertVaultRecordModel.strictEqual(
      validate('knowledge', knowledgeRecord('knowledge-4', {
        supersedesId: 'knowledge-4'
      })).reason,
      'invalid-record-content'
    );
  
    assertVaultRecordModel.strictEqual(
      validate('knowledge', knowledgeRecord('knowledge-5', {
        statement: '   '
      })).reason,
      'invalid-record-content'
    );
  
    assertVaultRecordModel.strictEqual(
      validate('knowledge', knowledgeRecord('knowledge-6', {
        status: 'approved',
        supersedesId: 'knowledge-1'
      })).ok,
      true
    );
  
    assertVaultRecordModel.strictEqual(
      validate('knowledge', knowledgeRecord('knowledge-7', {
        evidenceIds: ['evidence-1']
      })).reason,
      'invalid-record-content'
    );
  });

  test('record model validates explicit evidence relationship endpoints', function () {
    const w = boot({});
    const validate = w.Gregoir.vaultRecordModel.validateRecord;
  
    assertVaultRecordModel.strictEqual(
      validate('evidence', evidenceRecord('evidence-1')).ok,
      true
    );
  
    assertVaultRecordModel.strictEqual(
      validate('evidence', evidenceRecord('evidence-2', {
        relationship: 'unsupported'
      })).reason,
      'invalid-record-content'
    );
  
    assertVaultRecordModel.strictEqual(
      validate('evidence', evidenceRecord('evidence-3', {
        leftCollection: 'unknown'
      })).reason,
      'invalid-record-content'
    );
  
    assertVaultRecordModel.strictEqual(
      validate('evidence', evidenceRecord('evidence-4', {
        rightId: ''
      })).reason,
      'invalid-record-content'
    );
  
    assertVaultRecordModel.strictEqual(
      validate('evidence', evidenceRecord('evidence-5', {
        rightCollection: 'sources',
        rightId: 'source-1'
      })).reason,
      'invalid-record-content'
    );
  });

  test('record model accepts governance records without mixing them with knowledge', function () {
    const w = boot({});
    const model = w.Gregoir.vaultRecordModel;
    assertVaultRecordModel.strictEqual(
      w.Mopapa,
      undefined
    );    

    const record = envelope(
      'contract-1',
      'context-contract',
      {
        details: {
          purpose: 'Read-only context access',
          permissions: ['read']
        }
      }
    );

    const result = model.validateRecord('governance', record);

    assertVaultRecordModel.strictEqual(result.ok, true);
    assertVaultRecordModel.strictEqual(
      model.validateRecord('knowledge', record).reason,
      'unsupported-record-kind'
    );

    assertVaultRecordModel.strictEqual(
      model.validateRecord(
        'governance',
        envelope('contract-2', 'action-contract', {
          details: []
        })
      ).reason,
      'invalid-record-content'
    );
  });

  test('record model recognises the existing dataset manifest format', function () {
    const w = boot({});

    const manifest = {
      id: 'dataset-manifest',
      kind: 'dataset-manifest',
      format: 'gregoir-domain-vault',
      datasetId: 'dataset-1',
      dataModelVersion: 2,
      createdAt: timestamp
    };

    assertVaultRecordModel.strictEqual(
      w.Gregoir.vaultRecordModel.validateRecord(
        'system',
        manifest
      ).ok,
      true
    );

    manifest.format = 'unsupported';

    assertVaultRecordModel.strictEqual(
      w.Gregoir.vaultRecordModel.validateRecord(
        'system',
        manifest
      ).reason,
      'invalid-system-record'
    );
  });

  test('record model rejects unknown collections and unsupported record kinds', function () {
    const w = boot({});
    const validate = w.Gregoir.vaultRecordModel.validateRecord;

    assertVaultRecordModel.strictEqual(
      validate('unknown', sourceRecord('source-1')).reason,
      'unknown-collection'
    );

    assertVaultRecordModel.strictEqual(
      validate('sources', envelope('wrong-kind', 'knowledge-record', {
        statement: 'A statement',
        status: 'candidate',
      })).reason,
      'unsupported-record-kind'
    );
  });

  test('record model index policy excludes personal content and provenance', function () {
    const w = boot({});
    const model = w.Gregoir.vaultRecordModel;

    const sources = model.indexFields('sources');
    const knowledge = model.indexFields('knowledge');
    const evidence = model.indexFields('evidence');
    const governance = model.indexFields('governance');
    const conversations = model.indexFields('conversations');
    const messages = model.indexFields('messages');
    
    assertVaultRecordModel.deepStrictEqual(
      Array.from(sources),
      ['kind', 'sourceType', 'createdAt', 'updatedAt']
    );

    assertVaultRecordModel.deepStrictEqual(
      Array.from(knowledge),
      [
        'kind',
        'status',
        'supersedesId',
        'createdAt',
        'updatedAt'
      ]
    );

    assertVaultRecordModel.deepStrictEqual(
      Array.from(evidence),
      [
        'kind',
        'relationship',
        'leftCollection',
        'leftId',
        'rightCollection',
        'rightId',
        'createdAt'
      ]
    );

    assertVaultRecordModel.deepStrictEqual(
      Array.from(governance),
      ['kind', 'createdAt', 'updatedAt']
    );

    assertVaultRecordModel.deepStrictEqual(
      Array.from(conversations),
      ['kind', 'status', 'receivedAt', 'updatedAt']
    );

    assertVaultRecordModel.deepStrictEqual(
      Array.from(messages),
      ['kind', 'conversationId', 'sequence', 'receivedAt']
    );
    
    [
      'content',
      'statement',
      'details',
      'provenance',
      'evidenceIds'
    ].forEach(function (field) {
      assertVaultRecordModel.strictEqual(
        sources.indexOf(field),
        -1
      );
      assertVaultRecordModel.strictEqual(
        knowledge.indexOf(field),
        -1
      );
      assertVaultRecordModel.strictEqual(
        governance.indexOf(field),
        -1
      );
      assertVaultRecordModel.strictEqual(
        conversations.indexOf(field),
        -1
      );

      assertVaultRecordModel.strictEqual(
        messages.indexOf(field),
        -1
      );      
    });

    sources.push('content');

    assertVaultRecordModel.strictEqual(
      model.indexFields('sources').indexOf('content'),
      -1
    );

    assertVaultRecordModel.deepStrictEqual(
      Array.from(model.indexFields('unknown')),
      []
    );
  });
};

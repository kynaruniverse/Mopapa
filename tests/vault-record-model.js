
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
      schemaVersion: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
      provenance: provenance()
    }, extra || {});
  }

  function sourceRecord(id, extra) {
    return envelope(id, 'source-record', Object.assign({
      sourceType: 'note',
      content: 'Original user-supplied content'
    }, extra || {}));
  }

  function knowledgeRecord(id, extra) {
    return envelope(id, 'knowledge-record', Object.assign({
      statement: 'The user prefers a particular approach.',
      status: 'candidate',
      evidenceIds: ['evidence-1']
    }, extra || {}));
  }

  function evidenceRecord(id, extra) {
    return envelope(id, 'evidence-link', Object.assign({
      relationship: 'supports',
      left: {
        collection: 'sources',
        id: 'source-1'
      },
      right: {
        collection: 'knowledge',
        id: 'knowledge-1'
      }
    }, extra || {}));
  }

  test('record model exposes the canonical collections and version', function () {
    const w = boot({});
    const model = w.Gregoir.vaultRecordModel;

    assertVaultRecordModel.strictEqual(
      model.modelVersion(),
      1
    );

    assertVaultRecordModel.deepStrictEqual(
      Array.from(model.collectionNames()),
      [
        'sources',
        'knowledge',
        'evidence',
        'governance',
        'system'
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
        schemaVersion: 2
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

  test('record model validates knowledge status and evidence identities', function () {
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
        evidenceIds: ['evidence-1', 'evidence-1']
      })).reason,
      'invalid-record-content'
    );

    assertVaultRecordModel.strictEqual(
      validate('knowledge', knowledgeRecord('knowledge-4', {
        evidenceIds: ['']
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
        evidenceIds: []
      })).ok,
      true
    );
  });

  test('record model validates evidence relationship references', function () {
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
        right: {
          collection: 'unknown',
          id: 'knowledge-1'
        }
      })).reason,
      'invalid-record-content'
    );

    assertVaultRecordModel.strictEqual(
      validate('evidence', evidenceRecord('evidence-4', {
        right: {
          collection: 'sources',
          id: 'source-1'
        }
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
      dataModelVersion: 1,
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
        evidenceIds: []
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

    assertVaultRecordModel.deepStrictEqual(
      Array.from(sources),
      ['kind', 'sourceType', 'createdAt', 'updatedAt']
    );

    assertVaultRecordModel.deepStrictEqual(
      Array.from(knowledge),
      ['kind', 'status', 'createdAt', 'updatedAt']
    );

    assertVaultRecordModel.deepStrictEqual(
      Array.from(evidence),
      ['kind', 'relationship', 'createdAt']
    );

    assertVaultRecordModel.deepStrictEqual(
      Array.from(governance),
      ['kind', 'createdAt', 'updatedAt']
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

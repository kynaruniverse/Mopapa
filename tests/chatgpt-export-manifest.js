'use strict';

function buildManifest() {
  return {
    manifest_file: 'export_manifest.json',
    version: 1,
    export_files: [
      {
        path: 'conversations-000.json',
        size_bytes: 100
      },
      {
        path: 'conversations-001.json',
        size_bytes: 120
      },
      {
        path: 'sites/export_manifest.json',
        size_bytes: 171
      },
      {
        path: 'index.html',
        size_bytes: 200
      }
    ],
    logical_files: {
      'conversations.json': {
        files: [
          'conversations-000.json',
          'conversations-001.json'
        ],
        shard_count: 2,
        sharded: true
      },
      'sites/export_manifest.json': {
        files: ['sites/export_manifest.json'],
        sharded: false
      },
      'index.html': {
        files: ['index.html'],
        shard_count: 1,
        sharded: true
      }
    }
  };
}

function buildEntries() {
  return [
    {
      path: 'export_manifest.json',
      sizeBytes: 500
    },
    {
      path: 'conversations-000.json',
      sizeBytes: 100
    },
    {
      path: 'conversations-001.json',
      sizeBytes: 120
    },
    {
      path: 'sites/export_manifest.json',
      sizeBytes: 171
    },
    {
      path: 'index.html',
      sizeBytes: 200
    }
  ];
}

module.exports = {
  buildManifest: buildManifest,
  buildEntries: buildEntries,
  sitesManifest: {
    artifacts: [],
    incomplete_corpora: [],
    inventory_warnings: [],
    omissions: [],
    redactions: [],
    requested_at: '2026-12-05T02:09:45.329841+00:00'
  }
};
'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.chatgptManifest = (function () {
  function fail(reason, detail) {
    return {
      ok: false,
      reason: reason,
      detail: detail || null
    };
  }

  function isObject(value) {
    return !!value &&
      typeof value === 'object' &&
      !Array.isArray(value);
  }

  function validPath(value) {
    if (
      typeof value !== 'string' ||
      !value.length ||
      value.charAt(0) === '/' ||
      value.indexOf('\\') !== -1
    ) {
      return false;
    }

    var parts = value.split('/');

    return parts.every(function (part) {
      return part.length > 0 &&
        part !== '.' &&
        part !== '..';
    });
  }

  function validSize(value) {
    return typeof value === 'number' &&
      isFinite(value) &&
      value >= 0 &&
      Math.floor(value) === value &&
      value <= Number.MAX_SAFE_INTEGER;
  }

  function validateExport(manifest, archiveEntries) {
    if (!isObject(manifest)) {
      return fail('invalid-manifest');
    }

    if (manifest.version !== 1) {
      return fail('unsupported-manifest-version');
    }

    if (
      !validPath(manifest.manifest_file) ||
      !Array.isArray(manifest.export_files) ||
      !isObject(manifest.logical_files) ||
      !Array.isArray(archiveEntries)
    ) {
      return fail('invalid-manifest-structure');
    }

    var expected = Object.create(null);
    var actual = Object.create(null);
    var logicalReferences = Object.create(null);

    for (var i = 0; i < manifest.export_files.length; i++) {
      var file = manifest.export_files[i];

      if (
        !isObject(file) ||
        !validPath(file.path) ||
        !validSize(file.size_bytes)
      ) {
        return fail('invalid-export-file', {
          index: i
        });
      }

      if (Object.prototype.hasOwnProperty.call(
        expected,
        file.path
      )) {
        return fail('duplicate-export-path', {
          path: file.path
        });
      }

      expected[file.path] = file.size_bytes;
    }

    if (Object.prototype.hasOwnProperty.call(
      expected,
      manifest.manifest_file
    )) {
      return fail('manifest-listed-as-export-file');
    }

    var logicalNames = Object.keys(manifest.logical_files);

    for (var j = 0; j < logicalNames.length; j++) {
      var logicalName = logicalNames[j];
      var logical = manifest.logical_files[logicalName];

      if (
        !validPath(logicalName) ||
        !isObject(logical) ||
        !Array.isArray(logical.files) ||
        logical.files.length === 0 ||
        typeof logical.sharded !== 'boolean'
      ) {
        return fail('invalid-logical-file', {
          logicalName: logicalName
        });
      }

      if (
        logical.sharded &&
        (
          !validSize(logical.shard_count) ||
          logical.shard_count < 1 ||
          logical.shard_count !== logical.files.length
        )
      ) {
        return fail('invalid-shard-count', {
          logicalName: logicalName
        });
      }

      if (
        !logical.sharded &&
        logical.files.length !== 1
      ) {
        return fail('unexpected-multiple-files', {
          logicalName: logicalName
        });
      }

      var seenLogicalFiles = Object.create(null);

      for (var k = 0; k < logical.files.length; k++) {
        var physicalPath = logical.files[k];

        if (
          !validPath(physicalPath) ||
          !Object.prototype.hasOwnProperty.call(
            expected,
            physicalPath
          )
        ) {
          return fail('unknown-logical-file-reference', {
            logicalName: logicalName,
            path: physicalPath
          });
        }

        if (seenLogicalFiles[physicalPath]) {
          return fail('duplicate-logical-file-reference', {
            logicalName: logicalName,
            path: physicalPath
          });
        }

        seenLogicalFiles[physicalPath] = true;
        logicalReferences[physicalPath] = true;
      }
    }

    for (var p = 0; p < archiveEntries.length; p++) {
      var entry = archiveEntries[p];

      if (
        !isObject(entry) ||
        !validPath(entry.path) ||
        !validSize(entry.sizeBytes)
      ) {
        return fail('invalid-archive-entry', {
          index: p
        });
      }

      if (Object.prototype.hasOwnProperty.call(
        actual,
        entry.path
      )) {
        return fail('duplicate-archive-entry', {
          path: entry.path
        });
      }

      actual[entry.path] = entry.sizeBytes;
    }

    if (!Object.prototype.hasOwnProperty.call(
      actual,
      manifest.manifest_file
    )) {
      return fail('missing-manifest-file');
    }

    var missing = [];
    var sizeMismatches = [];

    Object.keys(expected).forEach(function (path) {
      if (!Object.prototype.hasOwnProperty.call(actual, path)) {
        missing.push(path);
      } else if (actual[path] !== expected[path]) {
        sizeMismatches.push({
          path: path,
          expected: expected[path],
          actual: actual[path]
        });
      }
    });

    if (missing.length) {
      return fail('missing-export-files', {
        paths: missing
      });
    }

    if (sizeMismatches.length) {
      return fail('export-file-size-mismatch', {
        files: sizeMismatches
      });
    }

    var unexpected = Object.keys(actual).filter(
      function (path) {
        return path !== manifest.manifest_file &&
          !Object.prototype.hasOwnProperty.call(
            expected,
            path
          );
      }
    );

    var unreferenced = Object.keys(expected).filter(
      function (path) {
        return !logicalReferences[path];
      }
    );

    return {
      ok: true,
      manifestFile: manifest.manifest_file,
      version: manifest.version,
      logicalFiles: logicalNames.length,
      exportFiles: manifest.export_files.length,
      archiveFiles: Object.keys(actual).length,
      unexpectedFiles: unexpected,
      unreferencedFiles: unreferenced
    };
  }

  function validateSitesManifest(manifest) {
    if (!isObject(manifest)) {
      return fail('invalid-sites-manifest');
    }

    var arrayFields = [
      'artifacts',
      'incomplete_corpora',
      'inventory_warnings',
      'omissions',
      'redactions'
    ];

    for (var i = 0; i < arrayFields.length; i++) {
      if (!Array.isArray(manifest[arrayFields[i]])) {
        return fail('invalid-sites-manifest-field', {
          field: arrayFields[i]
        });
      }
    }

    if (
      typeof manifest.requested_at !== 'string' ||
      isNaN(Date.parse(manifest.requested_at))
    ) {
      return fail('invalid-sites-manifest-time');
    }

    return {
      ok: true,
      artifacts: manifest.artifacts.length,
      incompleteCorpora: manifest.incomplete_corpora.length,
      inventoryWarnings: manifest.inventory_warnings.length,
      omissions: manifest.omissions.length,
      redactions: manifest.redactions.length
    };
  }

  return {
    validateExport: validateExport,
    validateSitesManifest: validateSitesManifest
  };
}());
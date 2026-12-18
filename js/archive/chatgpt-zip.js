
'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.chatgptZip = (function () {
  var DEFAULT_LIMITS = {
    maxArchiveBytes: 1024 * 1024 * 1024,
    maxEntries: 10000,
    maxEntryBytes: 64 * 1024 * 1024,
    maxTotalExtractedBytes: 64 * 1024 * 1024
  };

  function fail(reason, detail) {
    return {
      ok: false,
      reason: reason,
      detail: detail || null
    };
  }

  function validSize(value) {
    return typeof value === 'number' &&
      isFinite(value) &&
      value >= 0 &&
      Math.floor(value) === value &&
      value <= 9007199254740991;
  }

  function normaliseLimits(options) {
    options = options || {};

    if (
      !options ||
      typeof options !== 'object' ||
      Array.isArray(options)
    ) {
      return null;
    }

    var limits = {};
    var keys = Object.keys(DEFAULT_LIMITS);

    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      var value = options[key] === undefined
        ? DEFAULT_LIMITS[key]
        : options[key];

      if (
        !validSize(value) ||
        value < 1 ||
        value > DEFAULT_LIMITS[key]
      ) {
        return null;
      }

      limits[key] = value;
    }

    for (var j = 0; j < Object.keys(options).length; j++) {
      if (
        !Object.prototype.hasOwnProperty.call(
          DEFAULT_LIMITS,
          Object.keys(options)[j]
        )
      ) {
        return null;
      }
    }

    return limits;
  }

  function safePath(value, directory) {
    if (
      typeof value !== 'string' ||
      !value.length ||
      value.length > 1024 ||
      value.indexOf('\\') !== -1 ||
      /[\u0000-\u001f\u007f]/.test(value) ||
      value.charAt(0) === '/' ||
      /^[a-zA-Z]:/.test(value)
    ) {
      return null;
    }

    if (directory && value.charAt(value.length - 1) === '/') {
      value = value.slice(0, -1);
    }

    if (!value.length) return null;

    var parts = value.split('/');

    for (var i = 0; i < parts.length; i++) {
      if (
        !parts[i].length ||
        parts[i] === '.' ||
        parts[i] === '..'
      ) {
        return null;
      }
    }

    return value;
  }

  function closeQuietly(reader) {
    if (!reader || typeof reader.close !== 'function') {
      return Promise.resolve();
    }

    return Promise.resolve()
      .then(function () {
        return reader.close();
      })
      .catch(function () {});
  }

  function inspect(file, options) {
    var limits = normaliseLimits(options);

    if (!limits) {
      return Promise.resolve(fail('invalid-limits'));
    }

    if (
      !file ||
      !validSize(file.size) ||
      typeof file.slice !== 'function'
    ) {
      return Promise.resolve(fail('invalid-archive-file'));
    }

    if (file.size > limits.maxArchiveBytes) {
      return Promise.resolve(
        fail('archive-size-limit-exceeded')
      );
    }

    var library = window.zip;

    if (
      !library ||
      typeof library.BlobReader !== 'function' ||
      typeof library.ZipReader !== 'function'
    ) {
      return Promise.resolve(
        fail('zip-library-unavailable')
      );
    }

    var reader;

    try {
      reader = new library.ZipReader(
        new library.BlobReader(file),
        {
          strictness: 'strict',
          checkAmbiguity: true,
          checkOverlappingEntry: true
        }
      );
    } catch (error) {
      return Promise.resolve(
        fail('zip-reader-initialisation-failed')
      );
    }

    return Promise.resolve()
      .then(function () {
        return reader.getEntries();
      })
      .then(function (entries) {
        if (!Array.isArray(entries) || !entries.length) {
          return closeQuietly(reader).then(function () {
            return fail('empty-or-invalid-zip');
          });
        }

        if (entries.length > limits.maxEntries) {
          return closeQuietly(reader).then(function () {
            return fail('archive-entry-limit-exceeded');
          });
        }

        var seen = Object.create(null);
        var byPath = Object.create(null);
        var inventory = [];

        for (var i = 0; i < entries.length; i++) {
          var entry = entries[i];

          if (
            !entry ||
            typeof entry.directory !== 'boolean' ||
            typeof entry.encrypted !== 'boolean' ||
            typeof entry.symlink !== 'boolean'
          ) {
            return closeQuietly(reader).then(function () {
              return fail('invalid-archive-entry-metadata', {
                index: i
              });
            });
          }

          var path = safePath(
            entry.filename,
            entry.directory
          );

          if (!path) {
            return closeQuietly(reader).then(function () {
              return fail('unsafe-archive-entry-path', {
                index: i
              });
            });
          }

          if (Object.prototype.hasOwnProperty.call(seen, path)) {
            return closeQuietly(reader).then(function () {
              return fail('duplicate-archive-entry-path', {
                path: path
              });
            });
          }

          seen[path] = true;

          if (entry.encrypted) {
            return closeQuietly(reader).then(function () {
              return fail('encrypted-entry-not-supported', {
                path: path
              });
            });
          }

          if (entry.symlink) {
            return closeQuietly(reader).then(function () {
              return fail('symbolic-link-entry-not-supported', {
                path: path
              });
            });
          }

          if (
            !validSize(entry.diskNumberStart) ||
            entry.diskNumberStart !== 0
          ) {
            return closeQuietly(reader).then(function () {
              return fail('multi-volume-entry-not-supported', {
                path: path
              });
            });
          }

          if (
            !validSize(entry.compressedSize) ||
            !validSize(entry.uncompressedSize) ||
            !validSize(entry.compressionMethod) ||
            entry.compressedSize > file.size
          ) {
            return closeQuietly(reader).then(function () {
              return fail('invalid-archive-entry-size', {
                path: path
              });
            });
          }

          if (entry.directory) continue;

          if (typeof entry.getData !== 'function') {
            return closeQuietly(reader).then(function () {
              return fail('invalid-archive-entry-reader', {
                path: path
              });
            });
          }

          byPath[path] = entry;

          inventory.push({
            path: path,
            sizeBytes: entry.uncompressedSize,
            compressedSize: entry.compressedSize,
            compressionMethod: entry.compressionMethod
          });
        }

        var closed = false;
        var busy = false;
        var totalDeclaredBytes = 0;
        var totalExtractedBytes = 0;

        function readText(path) {
          if (closed) {
            return Promise.resolve(
              fail('archive-reader-closed')
            );
          }

          if (busy) {
            return Promise.resolve(
              fail('archive-reader-busy')
            );
          }

          if (
            typeof path !== 'string' ||
            safePath(path, false) !== path
          ) {
            return Promise.resolve(
              fail('unsafe-archive-entry-path')
            );
          }

          if (path.slice(-5).toLowerCase() !== '.json') {
            return Promise.resolve(
              fail('unsupported-entry-type')
            );
          }

          var entry = byPath[path];

          if (!entry) {
            return Promise.resolve(
              fail('archive-entry-not-found')
            );
          }

          if (
            entry.compressionMethod !== 0 &&
            entry.compressionMethod !== 8
          ) {
            return Promise.resolve(
              fail('unsupported-compression-method')
            );
          }

          if (
            entry.uncompressedSize > limits.maxEntryBytes ||
            totalDeclaredBytes + entry.uncompressedSize >
              limits.maxTotalExtractedBytes
          ) {
            return Promise.resolve(
              fail('extraction-size-limit-exceeded')
            );
          }

          if (
            typeof window.WritableStream !== 'function' ||
            typeof window.TextDecoder !== 'function'
          ) {
            return Promise.resolve(
              fail('streaming-text-not-supported')
            );
          }

          totalDeclaredBytes += entry.uncompressedSize;
          busy = true;

          var decoder;
          var decodeFailed = false;
          var chunks = [];
          var actualBytes = 0;

          try {
            decoder = new window.TextDecoder('utf-8', {
              fatal: true
            });
          } catch (error) {
            busy = false;
            return Promise.resolve(
              fail('streaming-text-not-supported')
            );
          }

          var output = new window.WritableStream({
            write: function (chunk) {
              if (
                !chunk ||
                !validSize(chunk.byteLength)
              ) {
                throw new Error('invalid-output-chunk');
              }

              actualBytes += chunk.byteLength;
              totalExtractedBytes += chunk.byteLength;

              if (
                actualBytes > limits.maxEntryBytes ||
                totalExtractedBytes >
                  limits.maxTotalExtractedBytes
              ) {
                throw new Error('extraction-limit-exceeded');
              }

              try {
                chunks.push(
                  decoder.decode(chunk, {
                    stream: true
                  })
                );
              } catch (error) {
                decodeFailed = true;
                throw error;
              }
            },

            close: function () {
              try {
                chunks.push(decoder.decode());
              } catch (error) {
                decodeFailed = true;
                throw error;
              }
            }
          });

          return Promise.resolve()
            .then(function () {
              return entry.getData(output, {
                strictness: 'strict',
                checkAmbiguity: true,
                checkLocalDirectory: true,
                checkLocalFilename: true,
                checkOverlappingEntry: true,
                checkCrc32: true,
                useWebWorkers: false
              });
            })
            .then(function () {
              if (actualBytes !== entry.uncompressedSize) {
                return fail('uncompressed-size-mismatch');
              }

              return {
                ok: true,
                text: chunks.join(''),
                sizeBytes: actualBytes
              };
            })
            .catch(function (error) {
              if (
                error &&
                error.message === 'extraction-limit-exceeded'
              ) {
                return fail('extraction-limit-exceeded');
              }

              if (decodeFailed) {
                return fail('invalid-text-encoding');
              }

              return fail('archive-entry-read-failed');
            })
            .then(function (result) {
              busy = false;
              return result;
            }, function () {
              busy = false;
              return fail('archive-entry-read-failed');
            });
        }

        function close() {
          if (busy) {
            return Promise.resolve(
              fail('archive-reader-busy')
            );
          }

          if (closed) {
            return Promise.resolve({
              ok: true
            });
          }

          closed = true;

          return Promise.resolve()
            .then(function () {
              return reader.close();
            })
            .then(function () {
              return {
                ok: true
              };
            })
            .catch(function () {
              return fail('archive-reader-close-failed');
            });
        }

        return {
          ok: true,
          archiveBytes: file.size,
          stats: {
            entries: entries.length,
            files: inventory.length
          },
          entries: inventory,
          readText: readText,
          close: close
        };
      })
      .catch(function () {
        return closeQuietly(reader).then(function () {
          return fail('invalid-or-unreadable-zip');
        });
      });
  }

  return {
    inspect: inspect,
    limits: function () {
      return Object.assign({}, DEFAULT_LIMITS);
    }
  };
}());

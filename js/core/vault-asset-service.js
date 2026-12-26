
'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.vaultAssetService = (function () {
  var MAX_ASSET_BYTES = 16 * 1024 * 1024;
  var MAX_COLLECTION_BYTES = 32 * 1024 * 1024;
  var MAX_COLLECTION_FILES = 100;

  function isObject(value) {
    return !!value &&
      typeof value === 'object' &&
      !Array.isArray(value);
  }

  function validName(value, maximum) {
    return typeof value === 'string' &&
      value.trim().length > 0 &&
      value.trim() === value &&
      value.length <= maximum;
  }

  function createId(host, prefix) {
    var bytes = new host.Uint8Array(16);
    host.crypto.getRandomValues(bytes);

    var hex = Array.prototype.map.call(bytes, function (value) {
      return value.toString(16).padStart(2, '0');
    }).join('');

    return prefix + ':' + hex;
  }

  function validateFiles(files, host) {
    var submitted;

    try {
      submitted = Array.prototype.slice.call(files);
    } catch (error) {
      throw new TypeError('A readable file collection is required');
    }

    if (
      !submitted.length ||
      submitted.length > MAX_COLLECTION_FILES
    ) {
      throw new RangeError(
        'A collection must contain between 1 and 100 files'
      );
    }

    var totalSize = 0;

    submitted.forEach(function (file) {
      if (
        !file ||
        !(file instanceof host.Blob) ||
        typeof file.name !== 'string' ||
        !file.name.trim() ||
        file.name.length > 255 ||
        typeof file.size !== 'number' ||
        !isFinite(file.size) ||
        Math.floor(file.size) !== file.size ||
        file.size < 0 ||
        file.size > MAX_ASSET_BYTES ||
        typeof file.type !== 'string'
      ) {
        throw new TypeError('An asset file is invalid');
      }

      if (
        file.lastModified !== undefined &&
        file.lastModified !== null &&
        (
          typeof file.lastModified !== 'number' ||
          !isFinite(file.lastModified) ||
          file.lastModified < 0 ||
          Math.floor(file.lastModified) !== file.lastModified
        )
      ) {
        throw new TypeError('An asset file has invalid modification metadata');
      }

      totalSize += file.size;

      if (totalSize > MAX_COLLECTION_BYTES) {
        throw new RangeError(
          'The collection exceeds the 32 MiB size limit'
        );
      }
    });

    return {
      files: submitted,
      totalSize: totalSize
    };
  }

  function toHex(bytes) {
    return Array.prototype.map.call(bytes, function (value) {
      return value.toString(16).padStart(2, '0');
    }).join('');
  }

  function hashFile(file, host) {
    if (
      !host.crypto ||
      !host.crypto.subtle ||
      typeof host.crypto.subtle.digest !== 'function' ||
      typeof file.arrayBuffer !== 'function'
    ) {
      return Promise.reject(
        new Error('Web Crypto SHA-512 is unavailable')
      );
    }

    return file.arrayBuffer().then(function (buffer) {
      return host.crypto.subtle.digest('SHA-512', buffer);
    }).then(function (digest) {
      if (!digest || digest.byteLength !== 64) {
        throw new Error('Web Crypto returned an invalid SHA-512 digest');
      }

      return toHex(new host.Uint8Array(digest));
    });
  }

  function create(domainService, host) {
    host = host || window;

    if (
      !isObject(domainService) ||
      typeof domainService.saveAssetCollection !== 'function' ||
      !host ||
      typeof host.Blob !== 'function' ||
      typeof host.Uint8Array !== 'function' ||
      !host.crypto ||
      typeof host.crypto.getRandomValues !== 'function'
    ) {
      throw new TypeError(
        'A compatible domain service and browser crypto host are required'
      );
    }

    function importFiles(files, collectionName) {
      var validated;

      try {
        validated = validateFiles(files, host);

        if (!validName(collectionName, 160)) {
          throw new TypeError('A valid collection name is required');
        }
      } catch (error) {
        return Promise.reject(error);
      }

      var collectionId = createId(host, 'asset-collection');
      var assets = validated.files.map(function (file) {
        return {
          id: createId(host, 'asset'),
          kind: 'asset',
          collectionId: collectionId,
          name: file.name,
          mediaType: file.type || 'application/octet-stream',
          size: file.size,
          lastModified: typeof file.lastModified === 'number'
            ? file.lastModified
            : null,
          hashAlgorithm: 'SHA-512',
          hash: null,
          blob: file
        };
      });

      // Every digest must finish before the persistence call is made.
      return Promise.all(
        validated.files.map(function (file) {
          return hashFile(file, host);
        })
      ).then(function (hashes) {
        hashes.forEach(function (hash, index) {
          assets[index].hash = hash;
        });

        var collection = {
          id: collectionId,
          kind: 'asset-collection',
          createdAt: new Date().toISOString(),
          name: collectionName,
          assetIds: assets.map(function (asset) {
            return asset.id;
          }),
          totalSize: validated.totalSize,
          fileCount: assets.length
        };

        // One call; the provider saves every asset and the collection
        // in one IndexedDB readwrite transaction.
        return domainService.saveAssetCollection(
          collection,
          assets
        ).then(function (result) {
          if (!result || result.ok !== true) {
            throw new Error('The asset collection was not saved');
          }

          return {
            collectionId: collectionId,
            fileCount: assets.length,
            totalSize: validated.totalSize,
            assets: assets.map(function (asset) {
              return {
                id: asset.id,
                name: asset.name,
                size: asset.size,
                mediaType: asset.mediaType,
                hashAlgorithm: asset.hashAlgorithm,
                hash: asset.hash
              };
            })
          };
        });
      });
    }

    return {
      importFiles: importFiles,
      limits: function () {
        return {
          maxAssetBytes: MAX_ASSET_BYTES,
          maxCollectionBytes: MAX_COLLECTION_BYTES,
          maxCollectionFiles: MAX_COLLECTION_FILES
        };
      }
    };
  }

  return {
    create: create
  };
})();

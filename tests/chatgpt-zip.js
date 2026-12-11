
'use strict';

function createEntry(path, content, overrides, state) {
  var bytes = Buffer.from(content || '', 'utf8');

  var entry = Object.assign({
    filename: path,
    directory: false,
    encrypted: false,
    symlink: false,
    diskNumberStart: 0,
    compressedSize: bytes.length,
    uncompressedSize: bytes.length,
    compressionMethod: 8
  }, overrides || {});

  entry.getData = function (stream, options) {
    state.readOptions = options;

    var writer = stream.getWriter();

    return writer.write(new Uint8Array(bytes))
      .then(function () {
        return writer.close();
      })
      .catch(function (error) {
        return writer.abort(error)
          .catch(function () {})
          .then(function () {
            throw error;
          });
      });
  };

  return entry;
}

function createLibrary(entries, state) {
  state = state || {};

  function BlobReader(file) {
    this.file = file;
    state.blobReaderFile = file;
  }

  function ZipReader(blobReader, options) {
    this.blobReader = blobReader;
    this.options = options;
    state.readerOptions = options;
  }

  ZipReader.prototype.getEntries = function () {
    return Promise.resolve(entries);
  };

  ZipReader.prototype.close = function () {
    state.closeCount = (state.closeCount || 0) + 1;
    return Promise.resolve();
  };

  return {
    library: {
      BlobReader: BlobReader,
      ZipReader: ZipReader
    },
    state: state
  };
}

function createFile(size) {
  return {
    size: size,
    slice: function () {
      return this;
    }
  };
}

module.exports = {
  createEntry: createEntry,
  createLibrary: createLibrary,
  createFile: createFile
};

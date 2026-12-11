'use strict';

const fs = require('fs');
const vm = require('vm');
const zlib = require('zlib');

function crc32(buffer) {
  let crc = 0xffffffff;

  for (let i = 0; i < buffer.length; i++) {
    crc ^= buffer[i];

    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^
        ((crc & 1) ? 0xedb88320 : 0);
    }
  }

  return (crc ^ 0xffffffff) >>> 0;
}

function createZip(entries, options) {
  options = options || {};

  const localParts = [];
  const centralParts = [];
  let offset = 0;

  entries.forEach(function (entry) {
    const name = Buffer.from(entry.name, 'utf8');
    const data = Buffer.from(entry.text, 'utf8');
    const compressed = zlib.deflateRawSync(data);

    const actualCrc = crc32(data);
    const storedCrc = options.corruptCrc
      ? (actualCrc ^ 1) >>> 0
      : actualCrc;

    const localName = entry.localName
      ? Buffer.from(entry.localName, 'utf8')
      : name;

    const local = Buffer.alloc(30);

    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x5021, 12);
    local.writeUInt32LE(storedCrc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(localName.length, 26);
    local.writeUInt16LE(0, 28);

    localParts.push(local, localName, compressed);

    const central = Buffer.alloc(46);

    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x5021, 14);
    central.writeUInt32LE(storedCrc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);

    centralParts.push(central, name);

    offset += local.length +
      localName.length +
      compressed.length;
  });

  const centralDirectory = Buffer.concat(centralParts);
  const centralOffset = offset;

  const end = Buffer.alloc(22);

  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(centralOffset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([
    ...localParts,
    centralDirectory,
    end
  ]);
}

function loadRealLibrary(win) {
  win.Blob = Blob;
  win.WritableStream = WritableStream;
  win.ReadableStream = ReadableStream;
  win.TransformStream = TransformStream;
  win.TextDecoder = TextDecoder;
  win.TextEncoder = TextEncoder;
  win.CompressionStream = CompressionStream;
  win.DecompressionStream = DecompressionStream;
  win.self = win;

  const bundle = fs.readFileSync(
    __dirname + '/../vendor/zip.js/zip-native.min.js',
    'utf8'
  );

  vm.runInContext(bundle, win, {
    filename: 'zip-native.min.js'
  });

  if (
    !win.zip ||
    typeof win.zip.BlobReader !== 'function' ||
    typeof win.zip.ZipReader !== 'function'
  ) {
    throw new Error('Real zip.js bundle did not initialise');
  }

  return win;
}

module.exports = function (register, boot) {
  register(
    'ChatGPT ZIP real integration opens and extracts a genuine compressed archive',
    async function () {
      const win = loadRealLibrary(boot({}));

      const expected = {
        valid: true,
        source: 'real-zip',
        text: 'Unicode ✓'
      };

      const bytes = createZip([
        {
          name: 'conversations-000.json',
          text: JSON.stringify(expected)
        }
      ]);

      const file = new Blob([bytes], {
        type: 'application/zip'
      });

      const inspected = await win.Mopapa.chatgptZip.inspect(file);

      assertReal(inspected.ok, inspected.reason);

      try {
        assertReal(inspected.stats.entries === 1);
        assertReal(inspected.stats.files === 1);

        const result = await inspected.readText(
          'conversations-000.json'
        );

        assertReal(result.ok, result.reason);
        assertReal(
          JSON.stringify(JSON.parse(result.text)) ===
          JSON.stringify(expected)
        );
      } finally {
        const closed = await inspected.close();
        assertReal(closed.ok, closed.reason);
      }
    }
  );

  register(
    'ChatGPT ZIP real integration rejects corrupted CRC data',
    async function () {
      const win = loadRealLibrary(boot({}));

      const bytes = createZip(
        [{
          name: 'conversations.json',
          text: '{"valid":true}'
        }],
        {
          corruptCrc: true
        }
      );

      const inspected = await win.Mopapa.chatgptZip.inspect(
        new Blob([bytes])
      );

      assertReal(inspected.ok, inspected.reason);

      try {
        const result = await inspected.readText(
          'conversations.json'
        );

        assertReal(!result.ok);
      } finally {
        const closed = await inspected.close();
        assertReal(closed.ok, closed.reason);
      }
    }
  );

  register(
    'ChatGPT ZIP real integration rejects local filename mismatches',
    async function () {
      const win = loadRealLibrary(boot({}));

      const bytes = createZip([{
        name: 'conversations.json',
        localName: 'conversatioNs.json',
        text: '[]'
      }]);

      const inspected = await win.Mopapa.chatgptZip.inspect(
        new Blob([bytes])
      );

      assertReal(inspected.ok, inspected.reason);

      try {
        const result = await inspected.readText(
          'conversations.json'
        );

        assertReal(!result.ok);
      } finally {
        const closed = await inspected.close();
        assertReal(closed.ok, closed.reason);
      }
    }
  );

  register(
    'ChatGPT ZIP real integration rejects traversal paths',
    async function () {
      const win = loadRealLibrary(boot({}));

      const bytes = createZip([{
        name: '../outside.json',
        text: '{}'
      }]);

      const result = await win.Mopapa.chatgptZip.inspect(
        new Blob([bytes])
      );

      assertReal(!result.ok);
      assertReal(
        result.reason === 'unsafe-archive-entry-path'
      );
    }
  );

  register(
    'ChatGPT ZIP real integration rejects duplicate filenames',
    async function () {
      const win = loadRealLibrary(boot({}));

      const bytes = createZip([
        {
          name: 'same.json',
          text: '{}'
        },
        {
          name: 'same.json',
          text: '{"second":true}'
        }
      ]);

      const result = await win.Mopapa.chatgptZip.inspect(
        new Blob([bytes])
      );

      assertReal(!result.ok);
    }
  );
};

function assertReal(condition, detail) {
  if (!condition) {
    throw new Error(
      'Real ZIP integration assertion failed' +
      (detail ? ': ' + detail : '')
    );
  }
}
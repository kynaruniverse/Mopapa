import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import vm from 'node:vm';
import {
  hashBlob,
  hashReadableStream
} from '../js/archive/streaming-sha512.mjs';

function createCrossRealmBytes() {
  return vm.runInNewContext('new Uint8Array([1, 2, 3])');
}

function expected(bytes) {
  return crypto.createHash('sha512').update(bytes).digest('hex');
}

function streamFrom(chunks, options = {}) {
  let index = 0;

  return new ReadableStream({
    pull(controller) {
      if (index < chunks.length) {
        controller.enqueue(chunks[index++]);
        return;
      }

      if (options.error) {
        controller.error(options.error);
      } else {
        controller.close();
      }
    },
    cancel(reason) {
      if (options.onCancel) options.onCancel(reason);
    }
  });
}

function bytes(length, seed = 0) {
  const result = new Uint8Array(length);

  for (let i = 0; i < length; i++) {
    result[i] = (i * 31 + seed) & 0xff;
  }

  return result;
}

const empty = new Uint8Array(0);
const abc = new TextEncoder().encode('abc');

assert.equal(
  (await hashReadableStream(streamFrom([]), { maxBytes: 0 })).digest,
  'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce' +
  '47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e'
);

assert.equal(
  (await hashReadableStream(streamFrom([abc]), { maxBytes: 3 })).digest,
  'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a' +
  '2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f'
);

assert.equal(
  (await hashReadableStream(streamFrom([abc]), { maxBytes: 3 })).digest,
  expected(abc)
);

for (const length of [1, 111, 112, 127, 128, 129, 239, 240, 255, 256, 1024, 65537]) {
  const input = bytes(length, 19);
  const result = await hashReadableStream(
    streamFrom([
      input.subarray(0, Math.min(1, length)),
      input.subarray(Math.min(1, length), Math.min(128, length)),
      input.subarray(Math.min(128, length), Math.min(4097, length)),
      input.subarray(Math.min(4097, length))
    ]),
    { maxBytes: length }
  );

  assert.equal(result.digest, expected(input), `length ${length}`);
  assert.equal(result.size, length, `size ${length}`);
  assert.equal(result.algorithm, 'SHA-512');
}

const multiChunk = bytes(2 * 1024 * 1024 + 37, 7);
const multiChunks = [];
for (let offset = 0; offset < multiChunk.length; offset += 65537) {
  multiChunks.push(
    multiChunk.subarray(offset, Math.min(offset + 65537, multiChunk.length))
  );
}
const multiResult = await hashReadableStream(
  streamFrom(multiChunks),
  { maxBytes: multiChunk.length }
);
assert.equal(multiResult.digest, expected(multiChunk));
assert.equal(multiResult.size, multiChunk.length);

const exactLimit = await hashReadableStream(
  streamFrom([bytes(4)]),
  { maxBytes: 4 }
);
assert.equal(exactLimit.size, 4);

let cancelled = false;
await assert.rejects(
  hashReadableStream(
    streamFrom([bytes(3), bytes(2)], {
      onCancel() {
        cancelled = true;
      }
    }),
    { maxBytes: 4 }
  ),
  /exceeds maxBytes/
);
assert.equal(cancelled, true);

await assert.rejects(
  hashReadableStream(streamFrom([new ArrayBuffer(4)]), { maxBytes: 4 }),
  /Uint8Array/
);

const streamFailure = new Error('simulated stream failure');
await assert.rejects(
  hashReadableStream(
    new ReadableStream({
      start(controller) {
        controller.error(streamFailure);
      }
    }),
    { maxBytes: 10 }
  ),
  function (error) {
    return error === streamFailure;
  }
);

await assert.rejects(
  hashReadableStream(streamFrom([bytes(1)]), { maxBytes: -1 }),
  /maxBytes/
);

await assert.rejects(
  hashReadableStream(streamFrom([bytes(1)]), { maxBytes: 1.5 }),
  /maxBytes/
);

const preAborted = new AbortController();
preAborted.abort('test cancellation');
await assert.rejects(
  hashReadableStream(streamFrom([bytes(1)]), {
    maxBytes: 1,
    signal: preAborted.signal
  }),
  { name: 'AbortError' }
);

const midStreamAbort = new AbortController();
let firstAbortChunkSent = false;
let abortPullPending = false;
const abortingStream = new ReadableStream({
  pull(controller) {
    if (!firstAbortChunkSent) {
      firstAbortChunkSent = true;
      controller.enqueue(bytes(1));
      return;
    }

    if (!abortPullPending) {
      abortPullPending = true;

      return new Promise(function (resolve) {
        setTimeout(function () {
          midStreamAbort.abort('mid-stream cancellation');
          resolve();
        }, 0);
      });
    }
  }
});

await assert.rejects(
  hashReadableStream(abortingStream, {
    maxBytes: 10,
    signal: midStreamAbort.signal
  }),
  { name: 'AbortError' }
);

const crossRealmBytes = createCrossRealmBytes();
const crossRealmResult = await hashReadableStream(
  streamFrom([crossRealmBytes]),
  { maxBytes: 3 }
);
assert.equal(crossRealmResult.digest, expected(new Uint8Array([1, 2, 3])));

const blobBytes = bytes(512 * 1024 + 13, 43);
const blobResult = await hashBlob(
  new Blob([blobBytes], { type: 'application/octet-stream' }),
  { maxBytes: blobBytes.length }
);
assert.equal(blobResult.digest, expected(blobBytes));
assert.equal(blobResult.size, blobBytes.length);

await assert.rejects(
  hashBlob(new Blob([bytes(5)]), { maxBytes: 4 }),
  /exceeds maxBytes/
);

await assert.rejects(
  hashBlob({ size: 1, stream() {} }, { maxBytes: 1 }),
  /must be a Blob/
);

assert.equal(
  (await hashBlob(new Blob([empty]), { maxBytes: 0 })).digest,
  expected(empty)
);

console.log('Portable archive incremental SHA-512 tests passed.');

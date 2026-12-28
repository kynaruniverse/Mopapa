import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { hashReadableStream } from '../js/archive/streaming-sha512.mjs';

const window = {
  crypto: crypto.webcrypto,
  TextEncoder,
  TextDecoder,
  ReadableStream,
  Uint8Array,
  Object,
  JSON,
  Number,
  String,
  Array,
  TypeError,
  Error,
  Promise
};
window.window = window;
vm.createContext(window);
vm.runInContext(
  fs.readFileSync(new URL('../js/archive/integrity.js', import.meta.url), 'utf8'),
  window,
  { filename: 'js/archive/integrity.js' }
);
const integrity = window.Gregoir.archiveIntegrity;

assert.equal(integrity.canonicalize({ z: 1, a: '€𝄞😀', nested: [true, null, -0] }),
  '{"a":"€𝄞😀","nested":[true,null,0],"z":1}');
assert.equal(integrity.canonicalize({ '\uE000': 1, '\uD800\uDC00': 2 }),
  '{"𐀀":2,"":1}');
assert.equal(integrity.canonicalize({ n: 333333333.33333329 }),
  '{"n":333333333.3333333}');
assert.equal(integrity.canonicalize({ n: 1e30 }), '{"n":1e+30}');
assert.equal(integrity.canonicalize({ n: 1e-27 }), '{"n":1e-27}');
assert.equal(integrity.canonicalize({ text: '\b\t\n\f\r"\\' }),
  '{"text":"\\b\\t\\n\\f\\r\\"\\\\"}');

const chunked = [];
integrity.canonicalizeChunks({ large: 'x'.repeat(200000), unicode: '😀'.repeat(20000) },
  chunk => chunked.push(chunk), { chunkSize: 4096 });
const chunkText = chunked.join('');
assert.equal(chunkText, integrity.canonicalize({ large: 'x'.repeat(200000), unicode: '😀'.repeat(20000) }));
assert.ok(chunked.length > 1);
assert.ok(chunked.every(chunk => chunk.length <= 4097));

const streamValue = { a: '😀'.repeat(50000), b: [1, 2, 3] };
const stream = integrity.canonicalReadableStream(streamValue, { chunkSize: 4096 });
const reader = stream.getReader();
const decoder = new TextDecoder();
let streamed = '';
const streamChunkSizes = [];

while (true) {
  const result = await reader.read();
  if (result.done) break;

  streamChunkSizes.push(result.value.byteLength);
  streamed += decoder.decode(result.value, { stream: true });
}

assert.ok(streamChunkSizes.length > 1);
assert.ok(
  streamChunkSizes.every(size => size <= 4096),
  'Every canonical UTF-8 stream chunk must respect the configured byte limit.'
);
streamed += decoder.decode();
assert.equal(streamed, integrity.canonicalize(streamValue));
const streamedDigest = await hashReadableStream(
  integrity.canonicalReadableStream(streamValue, { chunkSize: 4096 }),
  { maxBytes: Buffer.byteLength(streamed, 'utf8') }
);
assert.equal(streamedDigest.digest, crypto.createHash('sha512')
  .update(Buffer.from(streamed, 'utf8')).digest('hex'));
assert.equal(streamedDigest.size, Buffer.byteLength(streamed, 'utf8'));

assert.deepEqual(
  JSON.parse(JSON.stringify(integrity.parseJSON('{"a":1,"b":[true,null,"x"]}'))),
  { a: 1, b: [true, null, 'x'] }
);
const protoSafe = integrity.parseJSON('{"__proto__":{"polluted":true},"constructor":1}');
assert.equal(Object.prototype.polluted, undefined);
assert.equal(Object.prototype.hasOwnProperty.call(protoSafe, '__proto__'), true);
assert.equal(protoSafe.__proto__.polluted, true);

for (const bad of [
  '{"a":1,"a":2}',
  '{"a":1,"\\u0061":2}',
  '{"__proto__":1,"__proto__":2}',
  '{"x":01}',
  '{"x":1.}',
  '{"x":1e}',
  '{"x":1e400}',
  '{"x":NaN}',
  '{"x":Infinity}',
  '[1,]',
  '{"x":}',
  '{"x":1} trailing',
  '\uFEFF{}',
  '"\\uD800"',
  '"\\uDC00"'
]) {
  assert.throws(() => integrity.parseJSON(bad), undefined, `must reject ${bad}`);
}
assert.throws(() => integrity.parseJSON('[[[0]]]', { maxDepth: 2 }));
assert.throws(() => integrity.parseJSON('[1,2,3]', { maxNodes: 3 }));

for (const invalid of [
  undefined, NaN, Infinity, function () {}, new Date(), '\uD800', '\uDC00'
]) {
  assert.throws(() => integrity.canonicalize({ invalid }));
}
const sparse = [];
sparse.length = 1;
assert.throws(() => integrity.canonicalize(sparse));
const hidden = {};
Object.defineProperty(hidden, 'secret', { value: 1, enumerable: false });
assert.throws(() => integrity.canonicalize(hidden));
const accessor = {};
Object.defineProperty(accessor, 'value', { enumerable: true, get() { throw new Error('must not run'); } });
assert.throws(() => integrity.canonicalize(accessor));
const extraArray = [1];
extraArray.extra = true;
assert.throws(() => integrity.canonicalize(extraArray));
const symbol = { a: 1 };
symbol[Symbol('hidden')] = 2;
assert.throws(() => integrity.canonicalize(symbol));
const circular = {};
circular.self = circular;
assert.throws(() => integrity.canonicalize(circular));

const digest = await integrity.digest({ value: 'abc' }, 'sha512');
const expected = crypto.createHash('sha512')
  .update(Buffer.from('{"value":"abc"}', 'utf8')).digest('hex');
assert.equal(digest, expected);
assert.equal(await integrity.verify({ value: 'abc' }, 'sha512', expected), true);
assert.equal(await integrity.verify({ value: 'abc' }, 'sha512', '0'.repeat(128)), false);

console.log('Portable archive strict JSON and streaming canonicalisation tests passed.');

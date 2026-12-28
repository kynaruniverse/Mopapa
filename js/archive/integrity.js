'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.archiveIntegrity = (function () {
  var DEFAULT_CHUNK_SIZE = 65536;
  var DEFAULT_MAX_DEPTH = 256;

  function fail(message) {
    throw new TypeError(message);
  }

  function validateString(value) {
    for (var i = 0; i < value.length; i++) {
      var code = value.charCodeAt(i);
      if (code >= 0xD800 && code <= 0xDBFF) {
        if (i + 1 >= value.length) fail('Canonical JSON contains invalid Unicode.');
        var next = value.charCodeAt(i + 1);
        if (next < 0xDC00 || next > 0xDFFF) fail('Canonical JSON contains invalid Unicode.');
        i++;
      } else if (code >= 0xDC00 && code <= 0xDFFF) {
        fail('Canonical JSON contains invalid Unicode.');
      }
    }
  }

  function * quoteTokens(value) {
    validateString(value);

    var shortEscapes = {
      '"': '\\"',
      '\\': '\\\\',
      '\b': '\\b',
      '\t': '\\t',
      '\n': '\\n',
      '\f': '\\f',
      '\r': '\\r'
    };

    yield '"';

    for (var i = 0; i < value.length; i++) {
      var ch = value.charAt(i);
      var code = value.charCodeAt(i);

      if (Object.prototype.hasOwnProperty.call(shortEscapes, ch)) {
        yield shortEscapes[ch];
      } else if (code <= 0x1F) {
        yield '\\u' + ('0000' + code.toString(16)).slice(-4);
      } else if (code >= 0xD800 && code <= 0xDBFF) {
        yield value.slice(i, i + 2);
        i++;
      } else {
        yield ch;
      }
    }

    yield '"';
  }

  function ownSymbols(value) {
    return typeof Object.getOwnPropertySymbols === 'function'
      ? Object.getOwnPropertySymbols(value)
      : [];
  }

  function * canonicalTokens(value, ancestors, depth, maxDepth) {
    if (depth > maxDepth) fail('Canonical JSON exceeds the maximum nesting depth.');
    if (value === null) { yield 'null'; return; }
    if (typeof value === 'string') {
      yield * quoteTokens(value);
      return;
    }
    if (typeof value === 'boolean') { yield value ? 'true' : 'false'; return; }
    if (typeof value === 'number') {
      if (!isFinite(value)) fail('Canonical JSON cannot contain non-finite numbers.');
      yield JSON.stringify(value);
      return;
    }
    if (typeof value !== 'object') fail('Canonical JSON contains an unsupported value.');
    if (ancestors.indexOf(value) !== -1) fail('Canonical JSON cannot contain circular references.');
    if (ownSymbols(value).length) fail('Canonical JSON cannot contain symbol properties.');

    ancestors.push(value);
    if (Array.isArray(value)) {
      var arrayNames = Object.getOwnPropertyNames(value);
      for (var a = 0; a < arrayNames.length; a++) {
        var arrayName = arrayNames[a];
        if (arrayName === 'length') continue;
        if (!/^(0|[1-9][0-9]*)$/.test(arrayName) || Number(arrayName) >= value.length) {
          fail('Canonical JSON arrays cannot contain extra properties.');
        }
        var arrayDescriptor = Object.getOwnPropertyDescriptor(value, arrayName);
        if (!arrayDescriptor || !arrayDescriptor.enumerable ||
            !Object.prototype.hasOwnProperty.call(arrayDescriptor, 'value')) {
          fail('Canonical JSON arrays cannot contain accessors or hidden properties.');
        }
      }
      yield '[';
      for (var i = 0; i < value.length; i++) {
        if (!Object.prototype.hasOwnProperty.call(value, i)) {
          fail('Canonical JSON arrays cannot contain missing elements.');
        }
        var itemDescriptor = Object.getOwnPropertyDescriptor(value, String(i));
        if (!itemDescriptor || !itemDescriptor.enumerable ||
            !Object.prototype.hasOwnProperty.call(itemDescriptor, 'value')) {
          fail('Canonical JSON arrays cannot contain accessors or hidden properties.');
        }
        if (i) yield ',';
        yield * canonicalTokens(itemDescriptor.value, ancestors, depth + 1, maxDepth);
      }
      yield ']';
    } else {
      var prototype = Object.getPrototypeOf(value);
      if (prototype !== null &&
          (Object.prototype.toString.call(value) !== '[object Object]' ||
           Object.getPrototypeOf(prototype) !== null)) {
        fail('Canonical JSON objects must be plain objects.');
      }
      var names = Object.getOwnPropertyNames(value);
      var keys = [];
      for (var k = 0; k < names.length; k++) {
        var key = names[k];
        var descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (!descriptor || !descriptor.enumerable ||
            !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
          fail('Canonical JSON objects cannot contain accessors or hidden properties.');
        }
        keys.push(key);
      }
      keys.sort();
      yield '{';
      for (var j = 0; j < keys.length; j++) {
        if (j) yield ',';
        var currentKey = keys[j];
        yield * quoteTokens(currentKey);
        yield ':';
        yield * canonicalTokens(Object.getOwnPropertyDescriptor(value, currentKey).value,
          ancestors, depth + 1, maxDepth);
      }
      yield '}';
    }
    ancestors.pop();
  }

  function makeTokenIterator(value, options) {
    options = options || {};
    var maxDepth = options.maxDepth === undefined ? DEFAULT_MAX_DEPTH : options.maxDepth;
    if (!Number.isSafeInteger(maxDepth) || maxDepth < 1 || maxDepth > 4096) {
      fail('maxDepth must be a safe integer between 1 and 4096.');
    }
    return canonicalTokens(value, [], 0, maxDepth);
  }

  function canonicalize(value, options) {
    var iterator = makeTokenIterator(value, options);
    var result = '';
    var next;
    while (!(next = iterator.next()).done) result += next.value;
    return result;
  }

  function canonicalizeChunks(value, onChunk, options) {
    if (typeof onChunk !== 'function') fail('onChunk must be a function.');
    options = options || {};
    var chunkSize = options.chunkSize === undefined ? DEFAULT_CHUNK_SIZE : options.chunkSize;
    if (!Number.isSafeInteger(chunkSize) || chunkSize < 256 || chunkSize > 1048576) {
      fail('chunkSize must be a safe integer between 256 and 1048576.');
    }
    var iterator = makeTokenIterator(value, options);
    var pending = '';
    var next;
    while (!(next = iterator.next()).done) {
      pending += next.value;
      if (pending.length >= chunkSize) {
        onChunk(pending);
        pending = '';
      }
    }
    if (pending) onChunk(pending);
  }

  function canonicalReadableStream(value, options) {
    if (typeof ReadableStream !== 'function' || typeof TextEncoder !== 'function') {
      throw new Error('ReadableStream and TextEncoder are required for streaming canonical JSON.');
    }
    options = options || {};
    var chunkSize = options.chunkSize === undefined ? DEFAULT_CHUNK_SIZE : options.chunkSize;
    if (!Number.isSafeInteger(chunkSize) || chunkSize < 256 || chunkSize > 1048576) {
      fail('chunkSize must be a safe integer between 256 and 1048576.');
    }
    var iterator = makeTokenIterator(value, options);
    var encoder = new TextEncoder();
    var finished = false;
    return new ReadableStream({
      pull: function (controller) {
        if (finished) return;

        var text = '';
        var byteLength = 0;

        while (byteLength < chunkSize) {
          var next = iterator.next();

          if (next.done) {
            finished = true;
            break;
          }

          var token = next.value;
          var tokenByteLength = encoder.encode(token).byteLength;

          if (text && byteLength + tokenByteLength > chunkSize) {
            controller.enqueue(encoder.encode(text));
            text = '';
            byteLength = 0;
          }

          text += token;
          byteLength += tokenByteLength;
        }

        if (text) {
          controller.enqueue(encoder.encode(text));
        }

        if (finished) {
          controller.close();
        }
      },
      cancel: function () { finished = true; }
    });
  }

  function parseJSON(text, options) {
    if (typeof text !== 'string') fail('JSON input must be a string.');
    if (text.charCodeAt(0) === 0xFEFF) fail('JSON input must not begin with a BOM.');
    options = options || {};
    var maxDepth = options.maxDepth === undefined ? DEFAULT_MAX_DEPTH : options.maxDepth;
    var maxNodes = options.maxNodes === undefined ? 2000000 : options.maxNodes;
    if (!Number.isSafeInteger(maxDepth) || maxDepth < 1 || maxDepth > 4096) fail('Invalid maxDepth.');
    if (!Number.isSafeInteger(maxNodes) || maxNodes < 1) fail('Invalid maxNodes.');
    var index = 0;
    var nodes = 0;

    function whitespace() {
      while (index < text.length) {
        var c = text.charCodeAt(index);
        if (c === 0x20 || c === 0x09 || c === 0x0A || c === 0x0D) index++;
        else break;
      }
    }

    function stringValue() {
      var start = index;
      if (text.charAt(index) !== '"') fail('Invalid JSON string.');
      index++;
      while (index < text.length) {
        var code = text.charCodeAt(index);
        if (code === 0x22) {
          index++;
          var value;
          try { value = JSON.parse(text.slice(start, index)); }
          catch (error) { fail('Invalid JSON string escape.'); }
          validateString(value);
          return value;
        }
        if (code <= 0x1F) fail('JSON strings cannot contain unescaped control characters.');
        if (code === 0x5C) {
          index++;
          if (index >= text.length) fail('Incomplete JSON escape.');
          var escaped = text.charAt(index);
          if ('"\\/bfnrtu'.indexOf(escaped) === -1) fail('Invalid JSON escape.');
          if (escaped === 'u') {
            var hex = text.slice(index + 1, index + 5);
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail('Invalid Unicode escape.');
            index += 5;
          } else index++;
        } else index++;
      }
      fail('Unterminated JSON string.');
    }

    function value(depth) {
      if (depth > maxDepth) fail('JSON input exceeds the maximum nesting depth.');
      nodes++;
      if (nodes > maxNodes) fail('JSON input exceeds the maximum node count.');
      whitespace();
      var ch = text.charAt(index);
      if (ch === '"') return stringValue();
      if (ch === '{') {
        index++;
        whitespace();
        var object = {};
        var seen = Object.create(null);
        if (text.charAt(index) === '}') { index++; return object; }
        while (true) {
          whitespace();
          if (text.charAt(index) !== '"') fail('JSON object keys must be strings.');
          var key = stringValue();
          if (Object.prototype.hasOwnProperty.call(seen, key)) {
            fail('JSON object contains a duplicate key: ' + key);
          }
          seen[key] = true;
          whitespace();
          if (text.charAt(index) !== ':') fail('Expected colon after JSON object key.');
          index++;
          var member = value(depth + 1);
          Object.defineProperty(object, key, {
            value: member, enumerable: true, configurable: true, writable: true
          });
          whitespace();
          if (text.charAt(index) === '}') { index++; return object; }
          if (text.charAt(index) !== ',') fail('Expected comma in JSON object.');
          index++;
        }
      }
      if (ch === '[') {
        index++;
        whitespace();
        var array = [];
        if (text.charAt(index) === ']') { index++; return array; }
        while (true) {
          array.push(value(depth + 1));
          whitespace();
          if (text.charAt(index) === ']') { index++; return array; }
          if (text.charAt(index) !== ',') fail('Expected comma in JSON array.');
          index++;
        }
      }
      if (text.slice(index, index + 4) === 'true') { index += 4; return true; }
      if (text.slice(index, index + 5) === 'false') { index += 5; return false; }
      if (text.slice(index, index + 4) === 'null') { index += 4; return null; }
      var numberMatch = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/.exec(text.slice(index));
      if (numberMatch) {
        index += numberMatch[0].length;
        var number = Number(numberMatch[0]);
        if (!isFinite(number)) fail('JSON number is outside the finite IEEE-754 range.');
        return number;
      }
      fail('Invalid JSON value at character ' + index + '.');
    }

    var result = value(0);
    whitespace();
    if (index !== text.length) fail('Unexpected content after JSON value.');
    return result;
  }

  function utf8Bytes(value) {
    if (typeof TextEncoder === 'function') return new TextEncoder().encode(value);
    var encoded = encodeURIComponent(value);
    var bytes = [];
    for (var i = 0; i < encoded.length; i++) {
      if (encoded.charAt(i) === '%') {
        bytes.push(parseInt(encoded.substr(i + 1, 2), 16));
        i += 2;
      } else bytes.push(encoded.charCodeAt(i));
    }
    return new Uint8Array(bytes);
  }

  function bytesToHex(buffer) {
    var bytes = new Uint8Array(buffer);
    var result = '';
    for (var i = 0; i < bytes.length; i++) result += ('0' + bytes[i].toString(16)).slice(-2);
    return result;
  }

  function digest(value, algorithm) {
    var selected = algorithm || 'sha512';
    var algorithms = { sha512: 'SHA-512', sha256: 'SHA-256' };
    if (!Object.prototype.hasOwnProperty.call(algorithms, selected)) {
      return Promise.reject(new TypeError('Unsupported digest algorithm.'));
    }
    var crypto = window.crypto;
    var subtle = crypto && crypto.subtle;
    if (!subtle || typeof subtle.digest !== 'function') {
      return Promise.reject(new Error('Secure browser digest support is unavailable.'));
    }
    var bytes;
    try { bytes = utf8Bytes(canonicalize(value)); }
    catch (error) { return Promise.reject(error); }
    return subtle.digest(algorithms[selected], bytes).then(bytesToHex);
  }

  function verify(value, algorithm, expected) {
    var selected = algorithm || 'sha512';
    var expectedLength = selected === 'sha512' ? 128 : selected === 'sha256' ? 64 : 0;
    if (!expectedLength || typeof expected !== 'string' || expected.length !== expectedLength ||
        !/^[0-9a-f]+$/i.test(expected)) return Promise.resolve(false);
    return digest(value, selected).then(function (actual) { return actual === expected.toLowerCase(); });
  }

  return {
    canonicalize: canonicalize,
    canonicalizeChunks: canonicalizeChunks,
    canonicalReadableStream: canonicalReadableStream,
    parseJSON: parseJSON,
    digest: digest,
    verify: verify
  };
}());

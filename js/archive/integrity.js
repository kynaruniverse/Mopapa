'use strict';

var Gregoir = window.Gregoir = window.Gregoir || {};

Gregoir.archiveIntegrity = (function () {
  function fail(message) {
    throw new TypeError(message);
  }

  function validateString(value) {
    for (var i = 0; i < value.length; i++) {
      var code = value.charCodeAt(i);

      if (code >= 0xD800 && code <= 0xDBFF) {
        if (i + 1 >= value.length) {
          fail('Canonical JSON contains invalid Unicode.');
        }

        var next = value.charCodeAt(i + 1);

        if (next < 0xDC00 || next > 0xDFFF) {
          fail('Canonical JSON contains invalid Unicode.');
        }

        i++;
      } else if (code >= 0xDC00 && code <= 0xDFFF) {
        fail('Canonical JSON contains invalid Unicode.');
      }
    }

    return JSON.stringify(value);
  }

  function canonicalizeValue(value, ancestors) {
    if (value === null) return 'null';

    if (typeof value === 'string') {
      return validateString(value);
    }

    if (typeof value === 'boolean') {
      return value ? 'true' : 'false';
    }

    if (typeof value === 'number') {
      if (!isFinite(value)) {
        fail('Canonical JSON cannot contain non-finite numbers.');
      }

      return JSON.stringify(value);
    }

    if (typeof value !== 'object') {
      fail('Canonical JSON contains an unsupported value.');
    }

    if (ancestors.indexOf(value) !== -1) {
      fail('Canonical JSON cannot contain circular references.');
    }

    ancestors.push(value);

    var result;

    if (Array.isArray(value)) {
      var items = [];

      Object.keys(value).forEach(function (key) {
        if (
          !/^(0|[1-9][0-9]*)$/.test(key) ||
          Number(key) >= value.length
        ) {
          fail('Canonical JSON arrays cannot contain extra properties.');
        }
      });

      for (var i = 0; i < value.length; i++) {
        if (!Object.prototype.hasOwnProperty.call(value, i)) {
          fail('Canonical JSON arrays cannot contain missing elements.');
        }

        items.push(
          canonicalizeValue(value[i], ancestors)
        );
      }

      result = '[' + items.join(',') + ']';
    } else {
      var prototype = Object.getPrototypeOf(value);

      if (
        prototype !== null &&
        (
          Object.prototype.toString.call(value) !== '[object Object]' ||
          Object.getPrototypeOf(prototype) !== null
        )
      ) {
        fail('Canonical JSON objects must be plain objects.');
      }

      if (
        typeof Object.getOwnPropertySymbols === 'function' &&
        Object.getOwnPropertySymbols(value).length
      ) {
        fail('Canonical JSON objects cannot contain symbol properties.');
      }

      var keys = Object.keys(value).sort();

      result = '{' + keys.map(function (key) {
        var descriptor = Object.getOwnPropertyDescriptor(
          value,
          key
        );

        if (
          !descriptor ||
          !Object.prototype.hasOwnProperty.call(
            descriptor,
            'value'
          )
        ) {
          fail('Canonical JSON objects cannot contain accessors.');
        }

        return validateString(key) + ':' +
          canonicalizeValue(descriptor.value, ancestors);
      }).join(',') + '}';
    }

    ancestors.pop();

    return result;
  }

  function canonicalize(value) {
    return canonicalizeValue(value, []);
  }

  function utf8Bytes(value) {
    var encoded = encodeURIComponent(value);
    var bytes = [];

    for (var i = 0; i < encoded.length; i++) {
      if (encoded.charAt(i) === '%') {
        bytes.push(
          parseInt(encoded.substr(i + 1, 2), 16)
        );
        i += 2;
      } else {
        bytes.push(encoded.charCodeAt(i));
      }
    }

    return new Uint8Array(bytes);
  }

  function bytesToHex(buffer) {
    var bytes = new Uint8Array(buffer);
    var result = '';

    for (var i = 0; i < bytes.length; i++) {
      result += ('0' + bytes[i].toString(16)).slice(-2);
    }

    return result;
  }

  function digest(value, algorithm) {
    var selected = algorithm || 'sha512';

    var algorithms = {
      sha512: 'SHA-512',
      sha256: 'SHA-256'
    };

    if (!Object.prototype.hasOwnProperty.call(
      algorithms,
      selected
    )) {
      return Promise.reject(
        new TypeError('Unsupported digest algorithm.')
      );
    }

    var crypto = window.crypto;
    var subtle = crypto && crypto.subtle;

    if (!subtle || typeof subtle.digest !== 'function') {
      return Promise.reject(
        new Error('Secure browser digest support is unavailable.')
      );
    }

    var canonical;

    try {
      canonical = canonicalize(value);
    } catch (error) {
      return Promise.reject(error);
    }

    var bytes;

    try {
      bytes = utf8Bytes(canonical);
    } catch (error) {
      return Promise.reject(error);
    }

    return subtle.digest(
      algorithms[selected],
      bytes
    ).then(function (result) {
      return bytesToHex(result);
    });
  }

  function verify(value, algorithm, expected) {
    var selected = algorithm || 'sha512';
    var expectedLength = selected === 'sha512'
      ? 128
      : selected === 'sha256'
        ? 64
        : 0;

    if (
      !expectedLength ||
      typeof expected !== 'string' ||
      expected.length !== expectedLength ||
      !/^[0-9a-f]+$/i.test(expected)
    ) {
      return Promise.resolve(false);
    }

    return digest(value, selected).then(function (actual) {
      return actual === expected.toLowerCase();
    });
  }

  return {
    canonicalize: canonicalize,
    digest: digest,
    verify: verify
  };
}());
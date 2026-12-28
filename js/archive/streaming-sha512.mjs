import { sha512 } from '../../vendor/noble-hashes/sha2.js';

function validateMaxBytes(value) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError('maxBytes must be a non-negative safe integer.');
  }

  return value;
}

function abortError(reason) {
  if (reason instanceof Error) return reason;

  const error = new Error(
    typeof reason === 'string' && reason
      ? reason
      : 'The hashing operation was aborted.'
  );

  error.name = 'AbortError';
  return error;
}

function throwIfAborted(signal) {
  if (signal && signal.aborted) {
    throw abortError(signal.reason);
  }
}

function bytesToHex(bytes) {
  let result = '';

  for (let i = 0; i < bytes.length; i++) {
    result += bytes[i].toString(16).padStart(2, '0');
  }

  return result;
}

/**
 * Incrementally hashes a ReadableStream of Uint8Array chunks with SHA-512.
 *
 * maxBytes is mandatory: callers must select a limit appropriate to the
 * archive member or payload being processed. Input chunks are never joined.
 */
export async function hashReadableStream(readable, options = {}) {
  const maxBytes = validateMaxBytes(options.maxBytes);
  const signal = options.signal || null;

  if (
    !readable ||
    typeof readable.getReader !== 'function'
  ) {
    throw new TypeError('readable must be a ReadableStream.');
  }

  if (
    signal &&
    (
      typeof signal.aborted !== 'boolean' ||
      typeof signal.addEventListener !== 'function' ||
      typeof signal.removeEventListener !== 'function'
    )
  ) {
    throw new TypeError('signal must be an AbortSignal.');
  }

  throwIfAborted(signal);

  const reader = readable.getReader();
  const hasher = sha512.create();
  let totalBytes = 0;
  let abortHandler = null;

  if (signal) {
    abortHandler = function () {
      try {
        const cancellation = reader.cancel(
          abortError(signal.reason)
        );

        if (cancellation && typeof cancellation.catch === 'function') {
          cancellation.catch(function () {});
        }
      } catch (error) {
        // The main read loop observes the aborted signal and reports it.
      }
    };

    signal.addEventListener('abort', abortHandler, { once: true });
  }

  try {
    while (true) {
      throwIfAborted(signal);

      const item = await reader.read();

      throwIfAborted(signal);

      if (item.done) break;

      const chunk = item.value;
      const isByteArray = (
        chunk instanceof Uint8Array ||
        (
          ArrayBuffer.isView(chunk) &&
          chunk.constructor &&
          chunk.constructor.name === 'Uint8Array' &&
          'BYTES_PER_ELEMENT' in chunk &&
          chunk.BYTES_PER_ELEMENT === 1
        )
      );

      if (!isByteArray) {
        throw new TypeError(
          'ReadableStream chunks must be Uint8Array values.'
        );
      }

      if (chunk.byteLength > maxBytes - totalBytes) {
        throw new RangeError(
          'The streamed payload exceeds maxBytes.'
        );
      }

      totalBytes += chunk.byteLength;

      // Keep each hasher update bounded without copying or joining chunks.
      for (let offset = 0; offset < chunk.byteLength; offset += 1024 * 1024) {
        hasher.update(
          chunk.subarray(
            offset,
            Math.min(offset + 1024 * 1024, chunk.byteLength)
          )
        );
      }
    }

    throwIfAborted(signal);

    return {
      algorithm: 'SHA-512',
      digest: bytesToHex(hasher.digest()),
      size: totalBytes
    };
  } catch (error) {
    try {
      await reader.cancel(error);
    } catch (cancelError) {
      // Preserve the original read, validation, limit or abort error.
    }

    hasher.destroy();
    throw error;
  } finally {
    if (signal && abortHandler) {
      signal.removeEventListener('abort', abortHandler);
    }

    reader.releaseLock();
  }
}

/**
 * Incrementally hashes a Blob without materialising it as one ArrayBuffer.
 */
export async function hashBlob(blob, options = {}) {
  const maxBytes = validateMaxBytes(options.maxBytes);

  if (
    typeof Blob === 'undefined' ||
    !(blob instanceof Blob)
  ) {
    throw new TypeError('blob must be a Blob.');
  }

  if (blob.size > maxBytes) {
    throw new RangeError(
      'The Blob exceeds maxBytes.'
    );
  }

  if (typeof blob.stream !== 'function') {
    throw new Error(
      'Streaming Blob support is unavailable in this browser.'
    );
  }

  const result = await hashReadableStream(
    blob.stream(),
    {
      maxBytes: maxBytes,
      signal: options.signal || null
    }
  );

  if (result.size !== blob.size) {
    throw new Error(
      'The streamed Blob size did not match its declared size.'
    );
  }

  return result;
}

export const archiveHashing = Object.freeze({
  algorithm: 'SHA-512',
  hashReadableStream,
  hashBlob
});

// The application uses classic scripts; this module exposes the API only
// after its dependency graph has loaded successfully.
if (typeof window !== 'undefined') {
  const Gregoir = window.Gregoir = window.Gregoir || {};
  Gregoir.archiveHashing = archiveHashing;
}

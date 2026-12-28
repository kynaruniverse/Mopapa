# Integration edits for the SHA-512 foundation

The archive contains the new files under their repository-relative paths. Apply
the following three small edits to the existing repository files.

## 1. `index.html`

Immediately after:

```html
<script src="js/archive/integrity.js"></script>
```

add:

```html
<script type="module" src="js/archive/streaming-sha512.mjs"></script>
```

## 2. `tests/browser.js`

### 2a. Serve `.mjs` with the JavaScript MIME type

In the existing `mimeTypes` object, add:

```js
  '.mjs': 'text/javascript; charset=utf-8',
```

For example, it belongs immediately after the existing `.js` entry.

### 2b. Add a real-browser integration test

In `async function run()`, immediately after these existing registrations:

```js
  await registerIndexedDBV5MigrationTests(check);
  await registerIndexedDBAssetTests(check);
  await registerVaultAssetServiceTests(check);
```

insert:

```js
  await check('portable archive incremental SHA-512 is available in the browser', async function (page) {
    var result = await page.evaluate(async function () {
      var api = window.Gregoir && window.Gregoir.archiveHashing;

      if (
        !api ||
        api.algorithm !== 'SHA-512' ||
        typeof api.hashReadableStream !== 'function' ||
        typeof api.hashBlob !== 'function'
      ) {
        return {
          available: false
        };
      }

      var bytes = new TextEncoder().encode('abc');

      var streamResult = await api.hashReadableStream(
        new ReadableStream({
          start: function (controller) {
            controller.enqueue(bytes.subarray(0, 1));
            controller.enqueue(bytes.subarray(1));
            controller.close();
          }
        }),
        {
          maxBytes: 3
        }
      );

      var blobResult = await api.hashBlob(
        new Blob([bytes]),
        {
          maxBytes: 3
        }
      );

      var limitRejected = false;

      try {
        await api.hashBlob(
          new Blob([bytes]),
          {
            maxBytes: 2
          }
        );
      } catch (error) {
        limitRejected = error instanceof RangeError;
      }

      return {
        available: true,
        streamResult: streamResult,
        blobResult: blobResult,
        limitRejected: limitRejected
      };
    });

    assert.strictEqual(result.available, true);

    var expected =
      'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a' +
      '2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f';

    assert.strictEqual(result.streamResult.algorithm, 'SHA-512');
    assert.strictEqual(result.streamResult.digest, expected);
    assert.strictEqual(result.streamResult.size, 3);

    assert.strictEqual(result.blobResult.algorithm, 'SHA-512');
    assert.strictEqual(result.blobResult.digest, expected);
    assert.strictEqual(result.blobResult.size, 3);

    assert.strictEqual(result.limitRejected, true);
  });
```

## 3. `.github/workflows/test.yml`

### 3a. Include the vendored JavaScript in the syntax check

Change:

```sh
for f in $(find js tests -name '*.js'); do
```

to:

```sh
for f in $(find js tests vendor/noble-hashes -name '*.js'); do
```

### 3b. Run the standalone incremental hashing tests

Immediately after the existing `Tests` step, add:

```yaml
      - name: Portable archive incremental SHA-512 tests
        run: node tests/portable-archive-integrity.mjs
```

The standalone test imports the `.mjs` wrapper and its vendored modules, so
Node parses and executes all of those modules as part of this step.

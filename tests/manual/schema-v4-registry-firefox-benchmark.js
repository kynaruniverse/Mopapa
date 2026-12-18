'use strict';

var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var playwright = require('playwright');

var benchmarkPath = path.join(
  __dirname,
  'schema-v4-registry-device-benchmark.html'
);

var server;
var browser;

function startServer() {
  return new Promise(function (resolve, reject) {
    server = http.createServer(function (request, response) {
      var pathname;

      try {
        pathname = new URL(
          request.url,
          'http://127.0.0.1'
        ).pathname;
      } catch (error) {
        response.writeHead(400);
        response.end('Bad request');
        return;
      }

      if (pathname !== '/benchmark') {
        response.writeHead(404);
        response.end('Not found');
        return;
      }

      fs.readFile(benchmarkPath, function (error, content) {
        if (error) {
          response.writeHead(500);
          response.end('Could not read benchmark page');
          return;
        }

        response.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store'
        });

        response.end(content);
      });
    });

    server.once('error', reject);

    server.listen(0, '127.0.0.1', function () {
      resolve(server.address().port);
    });
  });
}

async function main() {
  var port;

  try {
    port = await startServer();

    browser = await playwright.firefox.launch({
      headless: true
    });

    var context = await browser.newContext();
    var page = await context.newPage();

    page.setDefaultTimeout(30000);

    await page.goto(
      'http://127.0.0.1:' + port + '/benchmark',
      { waitUntil: 'load' }
    );

    await page.locator('#confirm').check();
    await page.locator('#run').click();

    await page.waitForFunction(function () {
      var runButton = document.getElementById('run');
      var downloadButton = document.getElementById('download');

      return (
        runButton &&
        !runButton.disabled &&
        downloadButton &&
        !downloadButton.disabled
      );
    }, null, { timeout: 300000 });

    var rawReport = await page.locator('#report').textContent();
    var report = JSON.parse(rawReport);

    assert.strictEqual(
      report.reportType,
      'Gregoir disposable device storage benchmark'
    );

    assert.strictEqual(report.stoppedByUser, false);
    assert.ok(report.results.length > 0);

    assert.ok(
      report.cleanupVerification &&
      report.cleanupVerification.verified === true &&
      report.cleanupVerification.probeInserted === true &&
      report.cleanupVerification.keysTargetedForRemoval >= 1 &&
      report.cleanupVerification.keysRemaining === 0,
      'Benchmark report must confirm temporary-key cleanup'
    );

    var remainingTemporaryKeys = await page.evaluate(function () {
      var keys = [];

      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);

        if (
          key &&
          key.indexOf('gregoir.device-benchmark.v1.') === 0
        ) {
          keys.push(key);
        }
      }

      return keys;
    });

    assert.deepStrictEqual(
      remainingTemporaryKeys,
      [],
      'Firefox must contain no remaining benchmark-prefixed keys'
    );

    assert.ok(
      report.origin.indexOf('http://127.0.0.1:') === 0,
      'Firefox benchmark must use the isolated local test origin'
    );

    report.results.forEach(function (row, index) {
      var isLast = index === report.results.length - 1;

      if (row.status === 'complete') {
        assert.strictEqual(
          row.measuredRunsCompleted,
          report.requestedMeasuredRuns,
          'Completed Firefox workload must contain all measured runs'
        );

        return;
      }

      assert.ok(
        isLast && row.status === 'quota_exceeded',
        'Only the final workload may stop at a storage quota boundary'
      );

      assert.match(
        row.failure || '',
        /QuotaExceededError/i
      );

      assert.ok(
        row.failurePhase === 'warmup' ||
        row.failurePhase === 'measurement',
        'Quota failure must identify its failure phase'
      );

      if (row.failurePhase === 'warmup') {
        assert.strictEqual(row.measuredRunsCompleted, 0);
      } else {
        assert.ok(
          row.measuredRunsCompleted > 0 &&
          row.measuredRunsCompleted < report.requestedMeasuredRuns,
          'Measurement-phase quota failure must report partial samples'
        );
      }
    });

    console.log(
      'FIREFOX DISPOSABLE BENCHMARK REPORT: ' +
      JSON.stringify(report)
    );

    console.log('Firefox disposable benchmark completed.');
  } finally {
    if (browser) {
      await browser.close();
    }

    if (server) {
      await new Promise(function (resolve) {
        server.close(resolve);
      });
    }
  }
}

main().catch(function (error) {
  console.error('Firefox disposable benchmark failed:', error);
  process.exitCode = 1;
});
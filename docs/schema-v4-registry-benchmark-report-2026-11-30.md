
# Schema v4 Identity Registry Benchmark Report

**Report date:** 30 November 2026  
**Evidence status:** Initial CI benchmark evidence recorded  
**Implementation authority:** None  
**Production registry limit:** Not established

## 1. Executive summary

The first automated registry workload benchmark completed successfully in GitHub Actions after the storage quota boundary was changed to an explicitly reported result rather than a CI failure.

The benchmark exercised seven planned workload sizes:

- 0 identity entries
- 100 identity entries
- 500 identity entries
- 1,000 identity entries
- 2,000 identity entries
- 5,000 identity entries
- 10,000 identity entries

The schema-v3 application storage projection completed its measured stages through 5,000 identity entries.

At 10,000 identity entries, the initial attempt to write the schema-v3 projection to `localStorage` failed with `QuotaExceededError`. JSON parsing and serialization still completed. Storage-dependent stages were correctly reported as `not_run`.

This is a CI browser storage observation. It is not a measured schema-v4 registry capacity limit.

## 2. Evidence provenance

| Item | Evidence |
|---|---|
| Repository | `kynaruniverse/Mopapa` |
| Branch | `main` |
| Benchmark harness commit | `377fdc99ea940cc5eaa8311cccf295bc5f3d176e` |
| GitHub Actions workflow run | `46492520568` |
| GitHub Actions run number | `554` |
| Job ID | `142108592595` |
| Workflow | `test` |
| Job result | `success` |
| Browser test result | 109/109 passed |
| Node.js | 20.20.2 |
| Operating system | Ubuntu 24.04.5 |
| Browser | Headless Chromium 141.0.7390.37 |
| Reported hardware concurrency | 4 |
| Reported device memory | 8 GB |

The benchmark harness and workload generator are test-only files:

- `tests/schema-v4-registry-benchmark.js`
- `tests/schema-v4-registry-workload.js`

No production schema, storage, recovery, or registry implementation was changed for this benchmark.

## 3. Measurement method

The harness uses:

- 3 warm-up runs per measured stage.
- 30 measured repetitions per completed stage.
- Median and p95 timing.
- Minimum and maximum timing in the underlying benchmark result.
- Separate reporting of failed, incomplete and unrun stages.

The browser benchmark uses isolated browser contexts for each workload size.

The measured application operations are:

1. JSON parsing.
2. JSON serialization.
3. Application load and existing schema-v3 validation.
4. Application save transaction.
5. Exact persisted read-back comparison.
6. Post-write application load and schema-v3 validation.

The application save measurement is a combined transaction. The existing application API does not expose primary storage writing as an independently measurable operation.

## 4. Workload composition

The workload generator creates multiple conversations and messages. It includes active and suppressed imported message identities in its generated test workload.

The browser benchmark does not persist the complete generated schema-v4 workload.

Instead, it creates a schema-v3 projection containing:

- Conversation records.
- Active message records.
- The existing schema-v3 root properties.

It does not include:

- `datasetId`.
- `importedRecordIdentities`.
- Suppressed message records.
- Schema-v4 metadata or registry validation.

Consequently, the identity-entry count is a workload sizing label. It is not the number of registry entries actually written to browser storage.

| Workload identity entries | Conversations | Generated messages | Suppressed messages | Active messages in projection |
|---:|---:|---:|---:|---:|
| 0 | 0 | 0 | 0 | 0 |
| 100 | 10 | 90 | 10 | 80 |
| 500 | 50 | 450 | 50 | 400 |
| 1,000 | 100 | 900 | 100 | 800 |
| 2,000 | 200 | 1,800 | 200 | 1,600 |
| 5,000 | 500 | 4,500 | 500 | 4,000 |
| 10,000 | 1,000 | 9,000 | 1,000 | 8,000 |

This distinction is essential when interpreting the storage results.

## 5. Timing results

All timings are milliseconds. Each cell shows median / p95.

| Identity entries | JSON parse | JSON serialization | Application load + v3 validation | Application save transaction | Exact read-back | Post-write load + v3 validation |
|---:|---:|---:|---:|---:|---:|---:|
| 0 | 0 / 0 | 0 / 0 | 0 / 0.1 | 0 / 0.1 | 0 / 0 | 0 / 0.1 |
| 100 | 0.1 / 1.0 | 0 / 0.1 | 0.3 / 0.5 | 0.2 / 0.2 | 0 / 0 | 0.2 / 0.3 |
| 500 | 0.3 / 0.6 | 0.2 / 0.5 | 1.5 / 2.0 | 0.7 / 0.9 | 0 / 0 | 1.0 / 1.8 |
| 1,000 | 0.6 / 0.8 | 0.5 / 0.8 | 3.7 / 4.1 | 2.7 / 3.3 | 0 / 0.1 | 2.0 / 3.1 |
| 2,000 | 1.2 / 1.7 | 1.2 / 2.0 | 5.4 / 6.8 | 6.75 / 8.6 | 0 / 0.1 | 5.7 / 7.7 |
| 5,000 | 2.8 / 3.9 | 3.25 / 4.8 | 14.65 / 20.9 | 15.75 / 20.5 | 0.1 / 0.1 | 12.95 / 17.6 |
| 10,000 | 5.8 / 8.2 | 6.9 / 9.9 | Not run | Not run | Not run | Not run |

The 10,000-entry result is not a failed JSON benchmark. Parsing and serialization completed. The initial browser storage write failed before the application load and save stages could run.

## 6. Storage quota observation

At 10,000 workload identity entries, the initial fixture write to `mopapa.v1` returned:

`QuotaExceededError`

The browser benchmark recorded:

- `seedStorageStatus`: `quota_exceeded`
- JSON parsing: complete
- JSON serialization: complete
- Application load and schema-v3 validation: not run
- Application save transaction: not run
- Exact persisted read-back: not run
- Post-write load and schema-v3 validation: not run

The 5,000-entry workload completed its storage-dependent stages.

The observed failure boundary is therefore between the tested 5,000 and 10,000 workload points in this particular CI environment. No finer boundary search was performed.

This does not establish that a 10,000-entry schema-v4 registry exceeds a particular universal storage quota. The persisted fixture was a schema-v3 projection, not the complete registry.

## 7. Correctness and CI outcome

The corresponding GitHub Actions run completed successfully.

- JavaScript syntax checks passed.
- Unit tests passed.
- Browser smoke tests passed.
- Benchmark stages through 5,000 entries completed.
- The 10,000-entry quota failure was recorded as a boundary observation.
- All 109 browser tests passed.

The successful CI result confirms that the test harness correctly handles the observed quota failure. It does not establish that a schema-v4 registry implementation is correct or production-ready.

## 8. Measurements not yet available

The following protocol measurements remain outstanding:

| Measurement | Status | Reason |
|---|---|---|
| Schema-v4 metadata structural validation | Not measured | No production schema-v4 validator |
| Schema-v4 registry semantic validation | Not measured | No production registry validator |
| Schema-v4 cross-reference validation | Not measured | No production cross-reference validator |
| Complete schema-v4 load | Not measured | No production schema-v4 state |
| Isolated primary storage write | Not measured | Current save API combines serialization, write and read-back |
| Schema-v4 recovery-copy creation and verification | Not measured | No schema-v4 registry state |
| Schema-v4 backup export and restore | Not measured | Current backup does not contain schema-v4 metadata |
| Physical Android Chrome performance | Not measured | CI used headless Chromium |
| Second desktop browser performance | Not measured | Only CI Chromium was measured |

## 9. Digest and canonicalisation limitation

The workload generator computes test fixture digests using its own restricted recursive key-sorting canonicalizer.

The fixture labels its canonicalisation metadata as `RFC8785`, but this test helper is not a complete RFC 8785 implementation.

The benchmark does not establish:

- RFC 8785 conformance.
- Production digest verification performance.
- Production SHA-512 or SHA-256 validation performance.
- Production schema-v4 registry correctness.

The existing independent RFC 8785 validation evidence remains separate from this benchmark.

## 10. Interpretation

The measured results show that the existing schema-v3 record projection loads and saves successfully in CI Chromium through the 5,000-entry workload.

The 5,000-entry application save transaction had a median of 15.75 ms and p95 of 20.5 ms in this environment.

The 10,000-entry fixture could not be seeded into `localStorage`. This is a useful signal to investigate with further workload points and physical-device testing, but it is not sufficient evidence to choose a production registry limit.

The results must not be extrapolated to Android devices, other browsers, or the eventual schema-v4 dataset.

## 11. Required follow-up evidence

Before selecting a production registry limit, the benchmark programme still requires:

1. Physical Android Chrome measurements on a representative device.
2. A second desktop browser measurement.
3. A finer storage-boundary search between the currently tested 5,000 and 10,000 workload points.
4. Measurements using the complete schema-v4 metadata and registry.
5. Actual schema-v4 structural, semantic and cross-reference validation timings.
6. Recovery-copy creation and verification timings using the complete dataset.
7. Backup export and restore timings with schema-v4 metadata.
8. Correctness checks covering identity preservation, suppression, references, rollback and recovery.
9. A review of the smallest repeatable failure boundary and a defensible safety margin.

Any new evidence must identify its exact source commit, harness version, environment, sample count and workload composition.

## 12. Decision and approval boundary

**No production registry limit is approved by this report.**

The benchmark is an initial CI baseline only.

It does not authorise:

- Production schema-v4 implementation.
- A production registry limit.
- Storage architecture changes.
- IndexedDB migration.
- Recovery-copy limit changes.
- Backup limit changes.
- Changes to the migration contract.

The benchmark protocol remains the governing measurement plan. This report records only the evidence actually collected on 30 November 2026.

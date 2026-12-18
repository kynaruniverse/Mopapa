# Historical Schema v4 Identity Registry Benchmark Report

**Status:** Historical benchmark evidence from the predecessor Gregoir project  
**Report date:** 30 November 2026  
**Evidence recorded:** CI Chromium, CI Firefox and physical Android benchmark results  
**Implementation authority:** None  
**Current production data model:** Schema v3  
**Production registry limit:** Not established

This document preserves benchmark measurements collected on 30 November 2026 during investigation of the proposed schema-v4 imported identity registry.

It is a historical technical evidence record, not a current GREGOIR performance specification, approved benchmark programme, implementation requirement or delivery commitment.

The measurements describe the specific test harnesses, workloads, browser versions and environments recorded in this report. They must not be generalised beyond those conditions.

The current product authority is `PRODUCT.md`. Current architecture and technical decisions are governed by `ENGINEERING.md`. Current implementation priorities and sequencing are governed by `ROADMAP.md`.

The historical benchmark protocol is retained in `schema-v4-registry-benchmark-protocol.md`. Neither that protocol nor this report authorises production schema-v4 implementation or establishes a production registry limit.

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
| Repository | `kynaruniverse/Gregoir` |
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

### Physical Android evidence

| Item | Evidence |
|---|---|
| Test date | 30 November 2026 |
| Report timestamp | `2026-11-30T20:15:14.803Z` |
| Device | Physical Android device; model not reported |
| Operating system | Android 10 (browser user-agent) |
| Browser | Chrome 158.0.0.0 Mobile |
| User-agent | `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36` |
| Reported hardware concurrency | 8 |
| Reported device memory | 4 GB |
| Browser storage estimate before test | 10,737,418,240 bytes quota; 0 bytes usage |
| Browser storage estimate after test | 10,737,418,240 bytes quota; 0 bytes usage |
| Benchmark origin | `https://gregoir-b1xcakqq7-pongowarrior-5715s-projects.vercel.app` |
| Warm-up runs requested | 3 |
| Measured runs requested | 30 |
| Report file | `gregoir-device-benchmark-2026-11-30T20-18-20-591Z.json` |
| Report result | `stoppedByUser: false` |

The benchmark harness and workload generator are test-only files:

- `tests/schema-v4-registry-benchmark.js`
- `tests/schema-v4-registry-workload.js`

No production schema, storage, recovery, or registry implementation was changed for this benchmark.

### Headless Firefox CI evidence

| Item | Evidence |
|---|---|
| Test date | 30 November 2026 |
| Source commit | `b7665bb3e2b7bd7006a00be70c7d61c331fd48b8` |
| GitHub Actions run | `46508444111` |
| GitHub Actions run number | `560` |
| Job ID | `142164928461` |
| Job result | `success` |
| Browser | Headless Firefox 142 |
| User-agent | `Mozilla/5.0 (X11; Linux x86_64; rv:142.0) Gecko/20100101 Firefox/142.0` |
| Operating system | Ubuntu GitHub Actions runner |
| Reported hardware concurrency | 4 |
| Device memory | Not exposed by Firefox |
| Benchmark origin | Isolated local HTTP origin (`127.0.0.1`) |
| Warm-up runs requested | 3 |
| Measured runs requested | 30 |
| Report timestamp | `2026-11-30T20:40:55.676Z` |
| Report result | `stoppedByUser: false` |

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

At 10,000 workload identity entries, the initial fixture write to `gregoir.v1` returned:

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

## 8. Measurements not collected for this report

The following measurements were not collected as part of the benchmark evidence recorded on 30 November 2026.

This table records the scope and limitations of that historical report. It does not establish that these measurements remain outstanding in the current project, that they are approved requirements or that they form a current implementation backlog.

| Measurement | Status | Reason |
|---|---|---|
| Schema-v4 metadata structural validation | Not measured | No production schema-v4 validator |
| Schema-v4 registry semantic validation | Not measured | No production registry validator |
| Schema-v4 cross-reference validation | Not measured | No production cross-reference validator |
| Complete schema-v4 load | Not measured | No production schema-v4 state |
| Isolated primary storage write | Not measured | Current save API combines serialization, write and read-back |
| Schema-v4 recovery-copy creation and verification | Not measured | No schema-v4 registry state |
| Schema-v4 backup export and restore | Not measured | Current backup does not contain schema-v4 metadata |
| Physical Android Chrome performance | Partially measured | One physical Android Chrome environment measured using the disposable synthetic benchmark; actual schema-v4 application operations remain unmeasured |
| Second browser engine performance | Partially measured | Headless Firefox 142 measured in CI; physical desktop Firefox remains unmeasured |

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

The CI results must not be extrapolated to Android devices or other browsers. The separate physical Android results apply only to the tested device, browser and synthetic fixture. Neither benchmark establishes the behaviour of the eventual schema-v4 dataset.

## 11. Historical proposed follow-up evidence

The original benchmark proposal identified the following additional evidence as potentially necessary before a production registry limit could be considered.

This list preserves the follow-up work proposed at the time of the report. It is not an active GREGOIR benchmark programme, an approved delivery sequence or a current commitment to implement schema v4.

Any future decision to reuse this work must first be assessed against the current product definition, engineering authority, roadmap, actual implementation and existing test coverage.

1. Additional physical Android Chrome measurements on other representative devices and browser versions. The current evidence covers only one device and one browser environment.
2. A second desktop browser measurement.
3. A finer storage-boundary search on the physical Android device between the completed 2,000-entry workload and the failed 5,000-entry workload, using a controlled test design.
4. Measurements using the complete schema-v4 metadata and registry.
5. Actual schema-v4 structural, semantic and cross-reference validation timings.
6. Recovery-copy creation and verification timings using the complete dataset.
7. Backup export and restore timings with schema-v4 metadata.
8. Correctness checks covering identity preservation, suppression, references, rollback and recovery.
9. A review of the smallest repeatable failure boundary and a defensible safety margin.

Any new evidence must identify its exact source commit, harness version, environment, sample count and workload composition.

## 12. Physical Android benchmark results

### 12.1 Workload and measurement method

The manual device benchmark was run on a physical Android device using the deployment-specific Vercel origin recorded in Section 2.

The page generated synthetic schema-v4-sized datasets and measured:

- JSON serialization.
- JSON parsing.
- Primary disposable `localStorage` write.
- Primary disposable `localStorage` read-back.
- Recovery-copy-equivalent second-key write.
- Recovery-copy-equivalent second-key read-back.

The benchmark requested 3 warm-up runs and 30 measured repetitions per workload size.

It used disposable keys under the `gregoir.device-benchmark.v1.` prefix. It did not access the production `gregoir.v1` key.

### 12.2 Workload outcomes

| Identity entries | Conversations | Generated messages | Active messages | Suppressed messages | UTF-8 bytes | Result |
|---:|---:|---:|---:|---:|---:|---|
| 0 | 0 | 0 | 0 | 0 | 279 | Complete |
| 100 | 10 | 90 | 80 | 10 | 120,256 | Complete |
| 500 | 50 | 450 | 400 | 50 | 600,176 | Complete |
| 1,000 | 100 | 900 | 800 | 100 | 1,200,076 | Complete |
| 2,000 | 200 | 1,800 | 1,600 | 200 | 2,399,876 | Complete |
| 5,000 | 500 | 4,500 | 4,000 | 500 | Not measured | Quota exceeded during warm-up |

For each completed workload, all 30 measured repetitions completed.

The 5,000-entry workload failed during warm-up, before measured repetitions began. The failed operation was the primary disposable `localStorage` write. The reported exception was `QuotaExceededError`.

The benchmark stopped at that boundary. No larger workload was attempted.

### 12.3 Android timing results

All timings are milliseconds. Each cell shows median / p95.

| Entries | Serialization | Parsing | Primary write | Primary read-back | Recovery write | Recovery read-back |
|---:|---:|---:|---:|---:|---:|---:|
| 0 | 0 / 0.1 | 0 / 0 | 0 / 0.1 | 0 / 0 | 0.1 / 0.1 | 0 / 0.1 |
| 100 | 0.3 / 0.6 | 0.3 / 0.5 | 0.2 / 0.3 | 0.1 / 0.2 | 0.3 / 0.5 | 0 / 0.2 |
| 500 | 1.3 / 1.6 | 1.3 / 1.8 | 1.9 / 2.3 | 0.2 / 0.3 | 2 / 2.6 | 0.2 / 0.3 |
| 1,000 | 2.4 / 2.8 | 2.65 / 3.5 | 6.4 / 6.8 | 0.4 / 0.6 | 6.3 / 7 | 0.4 / 0.6 |
| 2,000 | 13.1 / 17.2 | 5.55 / 9.1 | 13.9 / 15.5 | 0.95 / 1.2 | 14.1 / 16.4 | 0.9 / 1.2 |
| 5,000 | Not measured | Not measured | Quota exceeded during warm-up | Not run | Not run | Not run |

The 2,000-entry workload completed all measured operations. Its primary and recovery-equivalent writes had median timings of 13.9 ms and 14.1 ms respectively.

The 5,000-entry failure is a storage boundary observation, not a timing result.

### 12.4 Storage estimate and quota interpretation

The browser Storage API reported a quota estimate of 10,737,418,240 bytes and zero usage both before and after the test.

This estimate must not be interpreted as the usable `localStorage` quota.

The actual disposable `localStorage` write failed at the 5,000-entry workload. The Storage API estimate and the observed localStorage failure describe different browser storage mechanisms and must not be conflated.

The exact localStorage quota was not measured. No finer boundary search was performed between 2,000 and 5,000 entries.

### 12.5 Test limitations

The physical-device page explicitly reports these limitations:

- Synthetic representative records, not user data.
- Fixed-length placeholder digests; no digest verification.
- No production schema-v4 structural validation.
- No production schema-v4 semantic validation.
- No production recovery-copy code.
- Recovery measurement is a second disposable `localStorage` key.
- Results apply only to this browser origin and environment.

The test therefore does not satisfy the full correctness requirements in the benchmark protocol.

It does not establish production schema-v4 capacity, production recovery safety, or a production registry limit.

### 12.6 Combined CI and Android interpretation

The CI benchmark completed its schema-v3 projection storage stages through 5,000 workload entries and encountered a quota failure at 10,000.

The physical Android disposable benchmark completed through 2,000 workload entries and encountered a quota failure at 5,000 during warm-up.

These results indicate that storage boundaries differ across the tested environments and benchmark implementations. The workloads are not identical persisted datasets: the CI harness writes a schema-v3 projection, while the Android page writes a synthetic schema-v4-sized fixture.

The results must not be treated as a directly comparable cross-device capacity test.

The Android result establishes a quota failure at its 5,000-entry test point, while the CI result establishes a quota failure at its 10,000-entry test point. Because the persisted fixtures and benchmark implementations differ, these points cannot establish that one environment has a lower capacity than the other.

No universal quota or production registry limit can be inferred.

## 13. Headless Firefox benchmark results

### 13.1 Workload and execution

The standalone disposable benchmark page was served by a local HTTP server and executed in headless Firefox through Playwright.

The runner used an isolated localhost origin and did not access the production `gregoir.v1` storage key.

The workload requested 3 warm-up runs and 30 measured repetitions per size.

The runner validated the report structure, origin, completed sample counts and quota failure phase.

GitHub Actions run 560 completed successfully. The Firefox benchmark step passed.

### 13.2 Workload outcomes

| Identity entries | Conversations | Generated messages | Active messages | Suppressed messages | UTF-8 bytes | Result |
|---:|---:|---:|---:|---:|---:|---|
| 0 | 0 | 0 | 0 | 0 | 279 | Complete |
| 100 | 10 | 90 | 80 | 10 | 120,256 | Complete |
| 500 | 50 | 450 | 400 | 50 | 600,176 | Complete |
| 1,000 | 100 | 900 | 800 | 100 | 1,200,076 | Complete |
| 2,000 | 200 | 1,800 | 1,600 | 200 | 2,399,876 | Complete |
| 5,000 | 500 | 4,500 | 4,000 | 500 | Not measured | Quota exceeded during warm-up |

All five completed workload sizes had 30 measured repetitions.

The 5,000-entry workload failed during warm-up with `QuotaExceededError`. No measured repetitions were completed at that size.

### 13.3 Firefox timing results

All timings are milliseconds. Each cell shows median / p95.

| Entries | Serialization | Parsing | Primary write | Primary read-back | Recovery write | Recovery read-back |
|---:|---:|---:|---:|---:|---:|---:|
| 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| 100 | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 0 | 0 / 1 | 0 / 0 |
| 500 | 1 / 2 | 1 / 2 | 1 / 2 | 0 / 0 | 1 / 2 | 0 / 0 |
| 1,000 | 2 / 3 | 2 / 3 | 3 / 4 | 0 / 0 | 3 / 4 | 0 / 0 |
| 2,000 | 4 / 5 | 3 / 6 | 6 / 7 | 0 / 0 | 6 / 7 | 0 / 0 |
| 5,000 | Not measured | Not measured | Quota exceeded during warm-up | Not run | Not run | Not run |

The 2,000-entry workload completed all 30 repetitions for every operation.

At 2,000 entries, median serialization was 4 ms, parsing was 3 ms, primary write was 6 ms and recovery-equivalent write was 6 ms.

Zero-millisecond read-back timings reflect the benchmark's millisecond timing resolution. They do not mean the operations require literally no time.

### 13.4 Storage estimate and cleanup verification

Firefox reported:

| Measurement | Usage | Quota |
|---|---:|---:|
| Before benchmark | 16,384 bytes | 10,737,418,240 bytes |
| After benchmark | 4,803,953 bytes | 10,737,418,240 bytes |

A follow-up run added two cleanup checks:

1. The benchmark reports the number of temporary keys remaining after its cleanup routine.
2. The Firefox runner independently enumerates localStorage and asserts that no keys with the benchmark prefix remain.

GitHub Actions run 562 passed both checks. The report recorded:

- `temporaryKeysFoundBeforeRun`: 0
- `cleanupVerification.verified`: true
- `cleanupVerification.keysRemaining`: 0
- Independent Firefox localStorage inspection: empty array

The storage estimate nevertheless remained at 4,803,953 bytes after the benchmark.

The direct key inspection establishes that no benchmark-prefixed localStorage keys remained. It does not explain the Storage API usage estimate. That discrepancy remains unresolved and must not be interpreted as proof of retained benchmark keys or as a reliable measurement of localStorage contents.

The Firefox runner uses a disposable browser context that is closed when it finishes. No production Gregoir storage was accessed.

A subsequent cleanup-probe run verified actual key removal. The benchmark deliberately inserted one temporary probe key, the cleanup routine targeted one key, and zero benchmark-prefixed keys remained. The Firefox runner independently enumerated localStorage and confirmed that no benchmark-prefixed keys remained. GitHub Actions run 563 passed these checks.

This verifies the cleanup routine's key-removal behaviour in the disposable Firefox test context. It does not explain the Storage API usage estimate, which remains unresolved.

### 13.5 Test limitations

The Firefox benchmark has the same fundamental limitations as the physical Android benchmark:

- Synthetic representative records, not user data.
- Fixed-length placeholder digests; no digest verification.
- No production schema-v4 structural validation.
- No production schema-v4 semantic validation.
- No production recovery-copy implementation.
- Recovery measurement is a second disposable `localStorage` key.
- Headless Linux Firefox is not a physical desktop browser test.
- Results apply only to the tested browser version and environment.

The benchmark does not establish production schema-v4 capacity or recovery safety.

### 13.6 Combined benchmark interpretation

The current observations are:

| Environment | Browser | Highest completed workload | Quota failure point |
|---|---|---:|---:|
| GitHub Actions | Headless Chromium 141 | 5,000 | 10,000 |
| Physical Android | Chrome 158 | 2,000 | 5,000 |
| GitHub Actions | Headless Firefox 142 | 2,000 | 5,000 |

These are observations from different environments and benchmark implementations.

The CI Chromium benchmark writes a schema-v3 application projection. The Android and Firefox benchmarks use synthetic schema-v4-sized fixtures with disposable storage keys.

The workload sizes and quota boundaries are therefore not directly comparable capacity measurements.

No universal browser quota, production registry limit or cross-browser performance ranking can be inferred.

## 14. Historical evidence and approval boundary

This report preserves the benchmark evidence collected on 30 November 2026.

Its measurements are limited to the specific test environments, workload compositions, benchmark implementations and browser versions described in this document.

The report establishes neither a production schema-v4 registry capacity nor a production performance guarantee.

**No production registry limit is established or approved by this report.**

The evidence does not authorise:

- Production schema-v4 implementation.
- A production registry limit.
- Storage architecture changes.
- IndexedDB migration.
- Recovery-copy limit changes.
- Backup limit changes.
- Changes to the migration contract.
- Changes to production persistence, import, export, restore or migration behaviour.

The current production application remains on schema v3.

The benchmark protocol retained alongside this report is a historical design proposal. It is not an active governing measurement plan or an outstanding implementation gate.

The existence of this report, its measurements and its historical follow-up proposals does not establish that any proposed schema-v4 capability has been implemented, approved or scheduled.

Any future use of this evidence must be assessed against the current GREGOIR product definition, engineering authority, roadmap, actual implementation and existing test coverage.

Current product decisions, technical requirements and implementation priorities remain governed by `PRODUCT.md`, `ENGINEERING.md` and `ROADMAP.md`.
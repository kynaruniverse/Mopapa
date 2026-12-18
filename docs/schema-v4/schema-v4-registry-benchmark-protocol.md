# Historical Schema v4 Identity Registry Benchmark Protocol

**Status:** Historical benchmark-design proposal from the predecessor Gregoir project  
**Original scope:** Empirical registry-size, validation, storage and performance limits  
**Implementation authority:** None  
**Current production data model:** Schema v3  
**Production registry limit:** Not established

This document preserves the proposed benchmark methodology for investigating the practical limits of a proposed schema-v4 imported identity registry.

It is a historical technical reference, not an active GREGOIR benchmark programme, approved performance specification, implementation requirement or delivery commitment.

The current product authority is `PRODUCT.md`. Current architecture and technical decisions are governed by `ENGINEERING.md`. Current implementation priorities and sequencing are governed by `ROADMAP.md`.

## 1. Historical purpose

The original proposal sought to establish measured evidence for the maximum practical size of a proposed schema-v4 imported identity registry.

Its central design principle was that a registry-length limit should not be selected arbitrarily.

The proposed assessment considered:

- Registry validation.
- Dataset parsing and loading.
- Serialization and persistence.
- Exact read-back and validation.
- Recovery-copy overhead.
- Browser storage quota.
- Backup export and restore.
- Responsiveness on representative Android and desktop browsers.

A successful benchmark at one size would not establish that larger sizes were safe.

These remain potential considerations for a future implementation, but this document does not establish that such an implementation is approved or scheduled.

## 2. Historical proposed registry workload

The original proposal specified structurally and semantically valid schema-v4 datasets.

Each imported message identity was expected to include:

- A valid source dataset UUID.
- A message source record ID.
- Its local message record ID.
- A SHA-512 digest with 128 hexadecimal characters.
- RFC 8785 canonicalisation.
- Digest input version 1.
- Exactly one parent-conversation reference.
- A calendar-valid UTC `importedAt` timestamp.
- An active or suppressed status.

Imported conversation identities were also to be included where appropriate.

The proposed workload included both active and suppressed identities. Suppressed identities were to remain in the registry and count towards its size.

The original design rejected arrays of incomplete placeholder objects as a substitute for representative registry records.

These are historical workload-design requirements. They do not establish that the current benchmark harness implements or validates a complete schema-v4 workload.

## 3. Historical proposed workload sizes

The original measurement points were:

| Registry entries | Original purpose |
|---:|---|
| 0 | Empty-registry baseline |
| 100 | Small imported dataset |
| 500 | Moderate dataset |
| 1,000 | Intermediate dataset |
| 2,000 | Larger dataset |
| 5,000 | High-volume dataset |
| 10,000 | Stress and quota investigation |

These were proposed measurement points, not production limits.

The original design required failed workloads to be recorded as failures rather than reported as successful saves or validation results.

It also proposed testing beyond 10,000 entries if that workload passed.

No production limit can be inferred from these proposed sizes.

## 4. Historical proposed measurements

The original protocol proposed measuring the following independently:

1. JSON parsing.
2. Existing schema-v3 record validation.
3. Schema-v4 metadata structural validation.
4. Identity-registry semantic validation.
5. Cross-record and reference validation.
6. Complete dataset load and validation.
7. Dataset serialization.
8. Primary-storage write.
9. Exact persisted read-back.
10. Complete post-write validation.
11. Protected recovery-copy creation and verification.
12. Application backup export.
13. Application backup restore.

It also proposed reporting end-to-end timings alongside individual stage timings.

Combining unrelated timings into a single figure was discouraged because that could conceal the slowest operation.

These measurements describe the intended scope of the historical proposal. They must not be interpreted as measurements already performed or capabilities available in the current application.

## 5. Historical repetition and statistical method

The original proposal specified:

- At least 30 measured repetitions where operations could safely be repeated.
- A fresh isolated storage context for each independent workload.
- Separate warm-up and measured runs.
- Median, p95, minimum and maximum reporting.
- Separate reporting of failed and incomplete runs.
- Recording whether the browser was foregrounded or backgrounded.
- Explanations for excluded anomalous results.

Where 30 repetitions could not be completed on a mobile device, the actual sample count was to be reported and the result treated as provisional.

These remain proposed methodological considerations, not current GREGOIR acceptance criteria.

## 6. Historical proposed browser and device coverage

The original protocol proposed collecting measurements from:

- Android Chrome on a physical Android device.
- Desktop Chrome or Chromium.
- A second desktop browser where available.

The proposed environment record included:

- Device model.
- Operating-system version.
- Browser name and exact version.
- Available device memory where reliably observable.
- Normal or private browsing mode.
- Initial storage state.
- Whether other tabs or applications were active.

CI headless Chromium results were to be reported separately from physical-device results.

CI timings were not to be presented as Android performance guarantees.

## 7. Historical storage isolation and recovery-copy controls

The original proposal required each workload to start from a controlled storage state.

It specified that recovery copies from earlier workload sizes must not accumulate unnoticed.

For each test, it proposed recording:

- Exact initial storage state.
- Primary dataset size.
- Recovery-copy count and estimated size.
- Recovery-copy preservation outcome.
- Primary write and read-back outcomes.
- Quota exceptions.
- Whether rollback was attempted and verified.

The original design did not permit disabling recovery protection merely to make a benchmark pass.

A benchmark bypassing required recovery behaviour would not represent production operation.

These requirements were part of the proposed schema-v4 benchmark design. They are not evidence that the current application has schema-v4 recovery-copy functionality.

## 8. Historical proposed dataset composition

The original protocol proposed realistic conversation and message records, including:

- Multiple conversations.
- Multiple messages per conversation.
- Valid conversation references.
- Realistic record IDs and UUIDs.
- Active and suppressed imported identities.
- SHA-512 and SHA-256 digest representations.
- The maximum permitted reference count for the first archive profile.

It also proposed a separate stress workload for unusually long record IDs and source references if those fields remained unbounded.

Record content was to remain deterministic so that benchmark runs could be compared.

## 9. Historical proposed correctness checks

The original protocol treated performance results as invalid unless every successful run also established:

- Complete structural validation.
- Complete semantic validation.
- No duplicate portable identities.
- Correct active and suppressed record resolution.
- Correct source references.
- Exact preservation of original record properties.
- Exact dataset identity preservation.
- Exact registry preservation after reload.
- Correct recovery-copy behaviour.
- Correct backup export and restore behaviour.

A fast but incorrect result was to be treated as a failed benchmark.

These checks describe the intended complete schema-v4 benchmark. The existing benchmark evidence does not satisfy all of them.

## 10. Historical proposed failure boundaries

The original design proposed recording the first workload size at which any of the following occurred:

- Validation exceeded the responsiveness target.
- Save or read-back failed.
- Recovery-copy preservation failed.
- Storage quota was exceeded.
- Backup export failed.
- Backup restore failed.
- The browser tab became unresponsive or was terminated.
- Dataset integrity or registry consistency was lost.

It also cautioned against inferring a universal browser quota from a single device or browser.

## 11. Historical production-limit decision model

The original proposal specified that a production registry limit should only be selected after reviewing the collected evidence.

Its proposed decision criteria were:

- A limit below the smallest repeatable failure boundary across supported environments.
- A documented safety margin.
- Consideration of the complete dataset and recovery-copy overhead, not just registry JSON size.
- Enforcement before an operation could exceed the limit.
- Rejection of an operation without damaging the existing dataset.
- Consistent documentation in the relevant migration and semantic-validation specifications.

If the evidence did not justify a reliable maximum, the proposal rejected inventing one.

**No production schema-v4 registry limit has been established by this historical protocol or the available benchmark results.**

Any future limit would require an independently approved design supported by representative implementation and verification evidence.

## 12. Historical evidence publication requirements

The original protocol proposed publishing a benchmark report containing:

- Exact source commit.
- Benchmark harness version.
- Device and browser details.
- Workload definitions.
- Raw timing results.
- Statistical summaries.
- Storage and recovery-copy measurements.
- Failure boundaries.
- Correctness results.
- A proposed production limit and safety margin, or an explicit statement that the evidence was insufficient.

Physical-device measurements were to be distinguished from CI measurements.

### 12.1 Existing benchmark evidence

A report dated 30 November 2026 is retained in `schema-v4-registry-benchmark-report-2026-11-30.md`.

That report records CI Chromium, headless Firefox and physical Android benchmark evidence, together with the limitations of each test.

The evidence must be interpreted within those limitations:

- The CI Chromium application benchmark persisted a schema-v3 projection, not a complete schema-v4 registry.
- The physical Android benchmark used a disposable synthetic fixture and did not exercise production schema-v4 validation or recovery code.
- The Firefox benchmark used a disposable synthetic workload in an isolated browser environment.
- The fixture digest helper used a restricted recursive key-sorting canonicaliser, not a complete RFC 8785 implementation.
- Schema-v4 structural, semantic and cross-reference validation were not measured.
- Production schema-v4 recovery-copy creation, backup export and restore were not measured.
- The results do not establish a production registry limit.

The report is historical measurement evidence, not proof that the original full protocol was completed.

### 12.2 Benchmark harness boundary

The retained benchmark harness and workload generator are test-only material:

- `tests/schema-v4-registry-benchmark.js`
- `tests/schema-v4-registry-workload.js`

The harness's CI application benchmark uses a schema-v3 projection of generated workload records. Its identity-entry count is a workload sizing label, not the number of schema-v4 registry entries actually persisted.

The workload generator's digest helper must not be treated as proof of RFC 8785 conformance.

The presence of these test files does not establish that schema-v4 production validation, persistence, recovery or backup functionality exists.

## 13. Historical approval boundary

This protocol records a historical benchmark-design proposal. It does not authorise or require implementation.

It does not authorise:

- Production schema-v4 code.
- A production registry limit.
- Changes to storage architecture.
- Changes to recovery-copy limits.
- IndexedDB migration.
- Changes to the existing application backup limit.
- Changes to production persistence, import, export, restore or migration behaviour.

The current production application remains on schema v3.

This document does not establish an active Gate B, an outstanding implementation gate or an approved future benchmark programme.

Any proposed reuse of this methodology must first be assessed against the current GREGOIR product definition, engineering authority, roadmap, actual implementation and existing test coverage.

Current decisions and implementation priorities belong in `PRODUCT.md`, `ENGINEERING.md` and `ROADMAP.md`, not in this historical proposal.

# Schema v4 Identity Registry Benchmark Protocol

**Status:** Gate B measurement protocol proposal  
**Scope:** Empirical registry-size, validation, storage and performance limits  
**Implementation authority:** None

## 1. Purpose

Establish measured evidence for the maximum practical size of the schema-v4 imported identity registry.

No arbitrary registry-length limit may be selected.

The final limit must account for:
- Registry validation.
- Dataset parsing and loading.
- Serialization and persistence.
- Exact read-back and validation.
- Recovery-copy overhead.
- Browser storage quota.
- Backup export and restore.
- Responsiveness on representative Android and desktop browsers.

A successful benchmark at one size does not establish that larger sizes are safe.

## 2. Registry workload

Use structurally and semantically valid schema-v4 datasets.

Each imported message identity must include:
- A valid source dataset UUID.
- A message source record ID.
- Its local message record ID.
- A SHA-512 digest with 128 hexadecimal characters.
- RFC8785 canonicalisation.
- Digest input version 1.
- Exactly one parent-conversation reference.
- A calendar-valid UTC importedAt timestamp.
- An active or suppressed status.

Include imported conversation identities where appropriate.

The test data must include both active and suppressed identities. Suppressed identities must remain in the registry and count towards its size.

Do not benchmark arrays of incomplete placeholder objects.

## 3. Workload sizes

Test these registry sizes:

| Registry entries | Purpose |
|---:|---|
| 0 | Empty-registry baseline |
| 100 | Small imported dataset |
| 500 | Moderate dataset |
| 1,000 | Intermediate dataset |
| 2,000 | Larger dataset |
| 5,000 | High-volume dataset |
| 10,000 | Stress and quota investigation |

These are measurement points, not proposed production limits.

If a workload fails, record the exact failure boundary. Do not report a failed workload as a successful save or validation result.

If 10,000 entries pass, further increases may be tested to identify the practical boundary.

## 4. Required measurements

Measure the following independently:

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

Report end-to-end timings as well as individual stage timings.

Do not combine unrelated timings into a single figure that hides the slowest operation.

## 5. Repetition and statistical reporting

For each workload and browser environment:

- Perform at least 30 measured repetitions where the operation can be repeated safely.
- Use a fresh isolated storage context for each independent workload.
- Separate warm-up runs from measured runs.
- Report median, p95, minimum and maximum.
- Report failed and incomplete runs separately.
- Record whether the browser was foregrounded or backgrounded.
- Do not remove slow results merely because they appear anomalous. Explain any excluded run and its reason.

If 30 repetitions cannot be completed on a mobile device, report the actual sample size and treat the result as provisional.

## 6. Browser and device coverage

At minimum, collect measurements from:

- Android Chrome on a physical Android device.
- Desktop Chrome or Chromium.
- A second desktop browser where available.

Record:
- Device model.
- Operating-system version.
- Browser name and exact version.
- Available device memory where reliably observable.
- Whether the test used normal or private browsing.
- Whether storage was initially empty.
- Whether other tabs or applications were active.

CI headless Chromium results must be reported separately from physical-device results.

CI timings must not be presented as Android performance guarantees.

## 7. Storage isolation and recovery-copy controls

Every workload must start from a controlled storage state.

Do not allow recovery copies from earlier workload sizes to accumulate unnoticed.

For each test:
- Record the exact initial storage state.
- Record primary dataset size.
- Record recovery-copy count and estimated size.
- Record whether recovery-copy preservation succeeded.
- Record primary write and read-back outcomes.
- Record any quota exception.
- Record whether rollback was attempted and verified.

Do not disable recovery protection to make a benchmark pass.

A benchmark that bypasses required recovery behaviour is not representative of production operation.

## 8. Dataset composition

Use realistic conversation and message records, including:
- Multiple conversations.
- Multiple messages per conversation.
- Valid conversation references.
- Realistic record IDs and UUIDs.
- Both active and suppressed imported identities.
- SHA-512 and SHA-256 digest representations.
- The maximum permitted reference count for the first archive profile.

Include a separate stress workload for unusually long record IDs and source references if those fields remain unbounded.

Keep record content deterministic so that benchmark runs can be compared.

## 9. Correctness checks

Performance results are invalid unless every successful run also establishes:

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

A fast incorrect result is a failed benchmark.

## 10. Failure boundaries

Record the first workload size at which any of the following occurs:

- Validation exceeds the responsiveness target.
- Save or read-back fails.
- Recovery-copy preservation fails.
- Storage quota is exceeded.
- Backup export fails.
- Backup restore fails.
- Browser tab becomes unresponsive or is terminated.
- Dataset integrity or registry consistency is lost.

Do not infer a universal browser quota from one device or browser.

## 11. Production limit decision

The final production registry limit must be selected only after reviewing all collected results.

It must:
- Be below the smallest repeatable failure boundary across supported environments.
- Include a documented safety margin.
- Account for the complete dataset and recovery-copy overhead, not just registry JSON size.
- Be enforced before an operation can exceed the limit.
- Reject an operation without damaging the existing dataset.
- Be documented in the migration contract and semantic-validation contract.

If the evidence does not justify a reliable maximum, the implementation must not invent one.

## 12. Evidence publication

Publish a benchmark report containing:

- Exact source commit.
- Benchmark harness version.
- Device and browser details.
- Workload definitions.
- Raw timing results.
- Statistical summaries.
- Storage and recovery-copy measurements.
- Failure boundaries.
- Correctness results.
- Proposed production limit and safety margin, or an explicit statement that the evidence is insufficient.

The report must distinguish physical-device measurements from CI measurements.

## 13. Approval boundary

This protocol authorises measurement design only.

It does not authorise:
- Production schema-v4 code.
- A production registry limit.
- Changes to storage architecture.
- Changes to recovery-copy limits.
- IndexedDB migration.
- Changes to the existing application backup limit.

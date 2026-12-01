
# Mopapa Schema v4 Test Coverage Baseline

**Status:** Gate B evidence document  
**Date:** 1 December 2026  
**Baseline commit:** `c42fe73a120da7f866f18c52e2eb2c2e67b6f8e8`  
**Related documents:**
- `schema-v4-migration-contract.md`
- `schema-v4-semantic-validation.md`
- `schema-v4-metadata.schema.json`
- `schema-v4-migration-test-matrix.md`
- `schema-v4-fault-injection-implementation-map.md`
- `schema-v4-registry-benchmark-protocol.md`

**Implementation authority:** None. This document records existing test evidence and missing coverage. It does not authorise production implementation.

## 1. Purpose

This document establishes the test-coverage baseline before schema-v4 implementation.

It prevents three things from being confused:

1. Existing schema-v3 tests that exercise related behaviour.
2. Existing generic storage and recovery tests that provide reusable regression coverage.
3. New schema-v4 acceptance tests that must be written and pass before v4 migration or backup functionality can be accepted.

A related schema-v3 test is not a passing schema-v4 acceptance test.

The acceptance IDs in `schema-v4-migration-test-matrix.md` remain authoritative.

## 2. Current implementation boundary

At the baseline commit:

- The production store uses `SCHEMA_VERSION = 3`.
- The existing primary storage key remains `mopapa.v1`.
- There is no production schema-v4 dataset identity.
- There is no production imported-record identity registry.
- There is no schema-v4 migration or loader.
- There is no schema-v4 application-backup export or restore path.
- There is no production v4 registry semantic validator.
- The registry workload and benchmark code is test-only.
- No v4 dataset creation, migration, registry or backup acceptance test can currently be considered passed.

The existing storage, recovery and schema-v3 tests remain valuable regression evidence. They do not establish that the proposed v4 contract has been implemented.

## 3. Existing relevant test evidence

The following tests exist in `tests/run.js` at the baseline commit.

### 3.1 Migration and preflight

Existing tests:

- `schema-v3 migration preflight accepts clean schema-v2 data without writing`
- `schema-v3 migration preflight accepts a fresh empty installation without writing`
- `schema-v3 migration preflight rejects unsafe data without replacing the original`
- `schema-v3 migration preflight rejects storage changed by another tab`
- `schema-v3 migration preflight rejects read-only tabs`
- `schema-v3 migration commits a clean v2 record and preserves its exact original`
- `schema-v3 migration creates a fresh schema-v3 store without a recovery copy`
- `schema-v3 migration refuses unsafe data without changing the original or legacy migration state`
- `schema-v3 migration refuses a changed primary record without overwriting it`
- `schema-v3 migration refuses read-only mode without writing`
- `failed schema migration preserves the original data and blocks writes`

Evidence classification:

These tests cover parts of the existing schema-v2-to-v3 migration and preflight behaviour.

They do not test schema-v3-to-v4 migration, dataset ID generation, v4 metadata construction, imported identity registry creation or v4 reload semantics.

### 3.2 Recovery-copy handling

Existing tests include:

- `reloading unchanged corrupt data reuses its existing recovery copy`
- `different corrupt data still receives a separate recovery copy`
- `protected recovery creation stops at the copy-count limit without deleting existing copies`
- `protected recovery creation stops before exceeding the estimated byte limit`
- `existing identical corrupt copy is reused even at the protected-copy limit`
- `partially rejected data is preserved when recovery inventory inspection fails`
- `corrupt-copy creation fails closed when inventory inspection fails`
- `recovery copies can be discovered after reloading storage`
- `recovery deletion requires external verification and a listed copy`
- `recovery deletion fails closed when inventory cannot be inspected`
- `recovery deletion reports failure when browser refuses removal`
- `failed recovery creation never prunes existing copies`
- `recovery preservation succeeds when automatic cleanup fails`
- `loading rejected entries reports when recovery backup fails`
- `corrupt storage is not marked recovered when corrupt-copy write cannot be verified`
- `corrupt storage reports when its recovery copy cannot be saved`

Evidence classification:

These tests provide substantial coverage of existing recovery-copy behaviour.

They do not prove the exact preservation and verification sequence required by the v4 migration transaction. New tests must exercise recovery-copy failure at the precise v4 transaction boundaries.

### 3.3 Storage writes, conflicts and rollback

Existing tests include:

- `store refuses to overwrite unread data after storage becomes available again`
- `store saves successfully when storage has not changed`
- `backup export refuses to create a stale copy after another tab changes saved data`
- `store refuses to save when the original storage key disappears`
- `store distinguishes storage failures from save conflicts`
- `silent storage write failure is detected and original data is restored`
- `storage write with altered content is rejected and original data is restored`
- `failed storage writes preserve the exact saved record and can be retried`
- `failed storage writes retain conflict protection after another tab saves`
- `failed JSON serialisation retains conflict protection after another tab saves`
- `archive creation refuses to overwrite newer data from another tab`
- `archive creation enters recovery protection when persisted rollback also fails`
- `failed archive creation restores in-memory and persisted data and permits retry with the same ID`
- `failed message persistence restores the archive and permits retry with the same ID`

Evidence classification:

These tests cover useful existing storage conflict, write verification and rollback behaviour.

They do not establish that every v4 rollback is guarded against overwriting a competing value. In particular, the v4 acceptance tests must explicitly distinguish:

- The exact candidate still being present.
- The exact original value having been restored.
- A competing value having replaced the candidate.
- A primary value whose state cannot safely be established.

A recovery copy must not be treated as proof of primary rollback.

### 3.4 Existing application backup and restore

Existing tests include:

- `restore imports entries, room-learning data and Ask learning data`
- `restore preserves the exact existing record before replacing it`
- `restore is cancelled when the current record changes during file reading`
- `restore is cancelled when the existing record cannot be preserved`
- `restore is rejected when existing storage cannot be read`
- `restore succeeds when no existing primary record is present`
- `read-only restore is rejected before creating a recovery copy`
- `restore is cancelled if tab becomes read-only while file is being read`
- `restore rejects malformed JSON without changing existing data`
- `restore rejects malformed top-level data without changing existing data`
- `restore rejects malformed entry records without changing existing data`
- `restore rejects duplicate entry IDs without changing existing data`
- `restore rejects a future schema version without replacing current data`
- `restore upgrades a valid unversioned backup to schema version 3`
- `restore rejects JSON without an entries array`
- `restore rolls back every in-memory data domain when the primary storage write fails`
- `restore rolls back when saved data changes before the import commits`
- `valid backup restore can replace corrupt saved data`

Evidence classification:

These tests cover the existing application backup format and its supported legacy versions.

They do not cover schema-v4 metadata, registry validation, preservation of imported identities, schema-v4 backup restoration or schema-v3 backup conversion into a new v4 dataset identity.

The portable archive format is separate and must not be conflated with application backup and restore.

### 3.5 Archive record preservation

Existing tests include:

- `schema version 3 rejects an archive message with a missing conversation without replacing saved data`
- `archive creation saves a conversation and message and preserves exact text after reload`
- `archive conversation update saves participants without changing message records`
- `archive conversation update rejects invalid participants without changing saved data`
- `failed archive conversation update restores the previous record and permits retry`
- `archive messages enforce per-conversation sequence uniqueness and read-only protection`
- `archive creation rejects duplicate IDs and messages without an existing conversation`
- `archive creation rejects whitespace-only message text without changing saved data`

Evidence classification:

These tests provide useful schema-v3 record validation and persistence coverage.

They do not collectively prove migration-wide deep equality of every existing record property, including unknown nested properties. Dedicated v4 migration fixtures must compare complete record objects before and after migration.

### 3.6 Registry workload tests

Existing tests include:

- `registry benchmark records pass the actual schema-v3 store validator`
- `registry benchmark schema-v3 projection rejects invalid message relationships`

Evidence classification:

These tests validate synthetic workload records against the existing schema-v3 store validator.

They do not validate a production v4 registry, v4 metadata semantics, imported identity conflicts or v4 storage transactions.

The benchmark fixtures and their digest generation must not be presented as production v4 validation.

## 4. Acceptance matrix coverage classification

The following classifications apply to the matrix in `schema-v4-migration-test-matrix.md`.

| Matrix group | Existing related evidence | New v4 acceptance tests required |
|---|---|---|
| M01–M03 | Schema-v3 migration and archive persistence tests | All three; v3-to-v4 candidate construction and exact record preservation |
| M04–M06 | Existing malformed data, unsupported schema and corrupt recovery tests | All three against the v4 migration source and version rules |
| M07–M09 | No dataset identity generation tests | All three; secure UUIDv4 success and deterministic failure cases |
| M10–M11 | Existing schema validation and serialization failure tests | Both against the complete v4 candidate |
| M12–M13 | Existing recovery-copy creation and verification tests | Both at the exact v4 migration preservation boundary |
| M14–M18, M16a | Existing changed-primary, read-only and storage-conflict tests | All six at the defined v4 transaction boundaries, including the competing-value change after recovery preservation |
| M19–M20 | Existing write failure and recovery-blocked tests | Both with exact v4 candidate and original-value assertions |
| M21–M22 | Existing guarded migration rollback and general save failure tests | Both with explicit competing-value protection and conditional rollback |
| M23–M26 | Existing reload and schema-v3 storage tests | All four for v4 commit, reload and recovery outcomes |
| P01–P13 | Existing archive record and backup preservation tests | All thirteen as migration-wide deep-equality and metadata-preservation assertions |
| F01–F06 | Existing fresh schema-v3 setup tests | All six for v4 first-run creation and failure handling |
| BEX01–BEX06 | Existing application backup export tests | All six for v4 metadata and registry export |
| R4-01–R4-11 | No v4 backup restore tests | All eleven |
| R3-01–R3-07 | Existing schema-v3 and legacy backup restore tests | All seven for schema-v3 backup conversion into v4 |

**No v4 acceptance ID is currently passed.**

Existing related evidence can be reused as regression coverage, but the new tests must assert the v4-specific contract.

## 5. Required test-harness capabilities

The current `boot()` helper in `tests/run.js` already provides general storage failure controls and direct access to the test storage backing object.

The fault-injection implementation map specifies the additional deterministic controls required.

Before v4 transaction acceptance tests are written, the test harness must be able to control:

- Read failure by storage key and call number.
- Write failure by storage key and call number.
- A write that takes effect but subsequently returns a mismatched read-back.
- Competing primary-value replacement at an exact transaction boundary.
- Recovery-copy write failure.
- Recovery-copy read-back mismatch.
- Removal failure.
- Secure randomness unavailable.
- Secure randomness throwing.
- Invalid deterministic random bytes.
- Write-authority transition at a defined transaction boundary.
- Candidate validation failure without changing production validation rules.

Fault injection must be deterministic. Tests must not depend on arbitrary timing, sleep intervals or race conditions.

Test-only controls must not leak into production behaviour.

## 6. Required new test layers

The implementation test suite must be developed in the following order.

### Layer 1: Pure metadata validation

- Structural validation of the two v4 root metadata properties.
- Dataset ID validation.
- Registry entry validation.
- Duplicate identity detection.
- UUID canonical comparison without rewriting stored strings.
- Active and suppressed state validation.
- Source identity and record-type consistency.
- Invalid and unsupported metadata rejection.

### Layer 2: Candidate construction and preservation

- Valid schema-v3 source fixtures.
- Empty and populated conversation/message collections.
- Multiple conversations and conversation-local sequences.
- Complete record deep equality.
- Unknown nested record properties.
- Exact text, timestamps, quote offsets, participants, origin and governance preservation.
- No mutation of the original source dataset during candidate construction.

### Layer 3: Identity generation

- Secure UUIDv4 success.
- Missing secure randomness.
- Random source exception.
- Invalid bytes.
- Invalid version or variant bits.
- No weak fallback.
- No primary write or recovery incident caused solely by a pre-write identity failure.

### Layer 4: Transaction and recovery

- Preflight rejection.
- Recovery-copy preservation and exact verification.
- Final baseline recheck.
- Write-authority recheck.
- Candidate write.
- Exact read-back.
- Complete persisted validation.
- Conditional rollback.
- Competing-value protection.
- Recovery-required state when primary state cannot be established.

### Layer 5: First-run and backup workflows

- First-run v4 creation.
- Retry after secure randomness failure.
- v4 backup export.
- v4 backup restore.
- v3 backup restore into v4.
- Reload after successful commit.
- Reload after verified rollback.
- Reload while recovery is required.

### Layer 6: Regression

Run the existing complete unit and browser suites after the new v4 tests. Existing schema-v3 behaviour must remain intact unless a separately approved migration change explicitly changes it.

## 7. Acceptance evidence requirements

Every new v4 test must record or assert:

1. Stable matrix test ID.
2. Deterministic fixture description.
3. Exact injected fault and injection point, where applicable.
4. Exact original primary raw value.
5. Exact final primary raw value or explicit uncertainty.
6. In-memory dataset before and after.
7. Recovery-copy state before and after.
8. Last-known baseline and write-authority state where relevant.
9. Expected outcome classification.
10. Whether the complete persisted candidate passed validation.

A test must not pass merely because the operation returned an error. It must prove the required storage and in-memory state.

A test must not label an operation `rolled_back` without exact verification of the original primary raw value.

A test must not label an operation `committed` without exact candidate read-back and complete validation.

## 8. Gate B exit criteria

Gate B test design is ready for implementation review only when:

- Every matrix ID has an explicit test case or a documented reason it is not applicable.
- Every failure outcome has a deterministic injection point.
- Rollback and conflict cases distinguish competing values from the original candidate.
- Record-preservation assertions compare complete objects.
- First-run and both backup restore paths are covered.
- Test-harness controls are specified without requiring production-only test hooks.
- Test execution order and evidence requirements are documented.
- No schema-v3 test is incorrectly counted as a v4 acceptance pass.
- The implementation map and migration contract agree with the acceptance matrix.

Passing existing regression tests alone does not satisfy these criteria.

## 9. Explicit approval boundary

This baseline is documentation and test planning only.

It does not authorise:

- Changes to `js/store.js`.
- Schema version 4 implementation.
- Dataset ID or imported identity registry production code.
- A new storage key or storage engine.
- IndexedDB migration.
- Production registry size limits.
- Changes to application backup semantics.
- Portable archive import/export implementation.
- MCP integration.
- Signatures or cryptographic identity claims.

Production implementation requires a separate explicit approval after the Gate B design and test requirements have been reviewed.

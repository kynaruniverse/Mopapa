Schema v4 Fault-Injection and Implementation Mapping

Status: Historical schema-v4 implementation-mapping review
Review date: 1 December 2026
Reviewed production baseline: schema v3 at commit "5d770d6840f5a20faa3df67ed7d002583fdf02a7"
Dependencies reviewed at that date: "schema-v4-migration-contract.md", "schema-v4-semantic-validation.md", "schema-v4-migration-test-matrix.md", and "../storage/storage-architecture.md"
Authority: None. This document preserves a dated assessment of the predecessor implementation and its proposed schema-v4 migration test requirements. It is not a current implementation assessment, approved delivery plan or authority for production changes.

1. Purpose

This review records the implementation and test gaps identified at the stated review baseline. Repository implementation, test coverage and governing decisions may have changed since that date.

The mappings, risks and proposed test requirements below must therefore be treated as historical evidence, not as verified descriptions of the current repository or a live list of outstanding work.

Schema-v4 proposals remain subject to the current product definition, engineering authority and roadmap. Any future proposal to reuse this work must first be checked against the actual implementation and existing regression coverage.

Current architecture and technical decisions are governed by `ENGINEERING.md`. Current implementation priorities and sequencing are governed by `ROADMAP.md`. The completion checklist tracks approved execution work.

This document maps the schema-v4 migration and backup acceptance matrix to the actual storage, recovery and backup implementation.

It distinguishes:

- Existing production mechanisms that may be reusable.
- Existing tests that provide partial coverage.
- Required test-only fault-injection capabilities.
- Missing production behaviour.
- Risks that must be resolved before implementation.

The reviewed application is schema v3. The proposed schema-v4 migration is not implemented.

2. Production baseline reviewed on 1 December 2026

2.1 Schema and loading

"js/store.js" currently declares "SCHEMA_VERSION = 3".

The "load()" function accepts stored schema versions up to 3 and validates schema-v3 data using "validSchemaV3Envelope()".

The loader reconstructs the supported root application properties. It does not preserve arbitrary unknown root properties. Existing conversation and message records are copied as complete nested objects.

Consequences:

- Dataset ID and imported-record identity metadata cannot safely be added as unknown root properties.
- Schema v4 requires an explicit loader and root metadata implementation.
- The existing loader must not be assumed to support v4.
- Future schema versions must not be mistaken for corrupt data or silently rewritten.

2.2 Existing migration functions

There are two distinct existing migration paths:

1. "migrate()" handles the older legacy migration path.
2. "schemaV3MigrationPreflight()" and "migrateSchemaV3()" handle schema-v2-to-v3 migration.

Neither implements schema-v3-to-v4 migration.

"migrateSchemaV3()" is the closer reference for a guarded migration transaction because it checks the observed primary value before attempting rollback. It remains a v2-to-v3 migration and is not an implementation of the v4 contract.

2.3 Storage transaction functions

Relevant functions in "js/store.js":

- "preserveRecoveryCopy(rawData)"
- "preserveCurrentRecoveryCopy()"
- "restoreFailedWrite(currentRaw)"
- "save()"
- "load()"
- "migrate()"
- "migrateSchemaV3()"
- "exportJSON()"
- "importJSON(file, cb)"

The existing primary storage key is "gregoir.v1".

The v4 design retains this single authoritative key. It does not authorise a second primary store.

3. Transaction risks identified at the review baseline

3.1 Generic save rollback is not sufficiently guarded

"save()" checks that the current primary raw value equals "lastKnownRaw", serialises the in-memory data, writes the candidate, and checks exact read-back.

On a write or read-back failure, it calls "restoreFailedWrite(currentRaw)".

"restoreFailedWrite()" attempts to write the original raw value without first checking that the primary still contains the candidate written by this save operation.

A competing value could therefore be overwritten during rollback.

The v4 transaction must not reuse this rollback behaviour unchanged.

Required v4 rule:

1. Read and retain the exact original raw value.
2. Verify write authority and baseline.
3. Preserve and verify the recovery copy.
4. Recheck the primary baseline and write authority.
5. Write the candidate.
6. Read the primary value.
7. Roll back only if the primary still contains the exact candidate written by this operation and write authority remains valid.
8. Verify exact restoration.
9. If another value is present, preserve it and classify the outcome as a conflict or recovery-required state. Do not overwrite it.

3.2 Legacy migration rollback is also insufficiently guarded

The existing "migrate()" path attempts to write the original raw value after a migration write or verification failure.

It does not first establish that the primary still contains the candidate.

This path must not be copied into the v4 implementation.

3.3 Existing schema-v3 migration is only a partial reference

"migrateSchemaV3()" reads the observed primary value after failure and only attempts rollback when that value equals the exact candidate.

This is the correct direction for avoiding blind overwrite.

Remaining limitations:

- It implements v2-to-v3, not v3-to-v4.
- It does not expose all required v4 transaction outcomes.
- A competing value or failed observation does not produce the complete conflict/recovery state model required by the v4 matrix.
- It does not implement dataset identity generation or registry validation.

Reuse its guarded-rollback principle, not its complete implementation.

3.4 Backup restore inherits save behaviour

"importJSON()":

1. Reads and validates the supplied backup.
2. Checks the current primary against "lastKnownRaw".
3. Preserves the current raw value when one exists.
4. Replaces the in-memory dataset with reconstructed supported properties.
5. Calls "save()".
6. Restores the previous in-memory dataset and migration flags if save fails.

Because it calls "save()", it inherits the generic rollback risk described above.

There is an additional state-propagation concern: if the failed save marks the import candidate as "recoveryBlocked", "importJSON()" restores the previous in-memory object without explicitly transferring that recovery-blocked state. This needs a dedicated acceptance test and a reviewed implementation decision.

The v4 backup restore path must use the same guarded transaction contract as migration. It must not create a separate, weaker replacement mechanism.

## 4. Historical matrix-to-implementation mapping

The following mapping records the relationship between the proposed test matrix and the implementation inspected on 1 December 2026. It does not establish current implementation status or current outstanding test coverage.

- **Matrix IDs: M01–M03**
  - Existing implementation: `load()`, `validSchemaV3Envelope()`, and candidate construction patterns.
  - Existing coverage: Schema-v3 archive and record-preservation tests.
  - Required v4 work: Implement v3-to-v4 candidate construction and exact record preservation.

- **Matrix IDs: M04–M06**
  - Existing implementation: `load()` and `validSchemaV3Envelope()`.
  - Existing coverage: Existing malformed and unsupported data tests.
  - Required v4 work: Define v4 source validation and explicit future-version handling.

- **Matrix IDs: M07–M09**
  - Existing implementation: No dataset identity generator.
  - Existing coverage: No v4 identity-generation tests.
  - Required v4 work: Add secure UUIDv4 generation and deterministic failure injection.

- **Matrix IDs: M10–M11**
  - Existing implementation: Candidate validation and `JSON.stringify()` in migration paths.
  - Existing coverage: Partial v2-to-v3 validation coverage.
  - Required v4 work: Add v4 candidate validation and serialization-failure tests.

- **Matrix IDs: M12–M13**
  - Existing implementation: `preserveRecoveryCopy()` and `preserveCurrentRecoveryCopy()`.
  - Existing coverage: Recovery-copy creation and verification tests.
  - Required v4 work: Add explicit failure injection for each preservation and verification boundary.

- **Matrix IDs: M14–M18**
  - Existing implementation: `lastKnownRaw`, `writeMode`, migration preflight and baseline checks.
  - Existing coverage: Changed-primary and read-only tests.
  - Required v4 work: Add deterministic conflicts after recovery preservation and before primary write.

- **Matrix IDs: M19–M20**
  - Existing implementation: `save()`, `restoreFailedWrite()`, and `migrateSchemaV3()`.
  - Existing coverage: General write-failure and recovery-blocked tests.
  - Required v4 work: Add exact v4 commit failure, verified rollback and rollback-failure cases.

- **Matrix IDs: M21–M22**
  - Existing implementation: Guarded rollback in `migrateSchemaV3()` and unguarded rollback in `restoreFailedWrite()`.
  - Existing coverage: Partial migration and save-failure tests.
  - Required v4 work: Add candidate read-back mismatch, competing-value protection and guarded validation-failure rollback.

- **Matrix IDs: M23–M26**
  - Existing implementation: No v4 transaction or loader.
  - Existing coverage: No v4 migration or reload tests.
  - Required v4 work: Implement and test complete v4 commit and reload semantics.

- **Matrix IDs: P01–P13**
  - Existing implementation: Schema-v3 record validator and record storage.
  - Existing coverage: Conversation, message, participant, quote and record-validation tests.
  - Required v4 work: Add migration-wide deep-equality fixtures, including unknown nested record properties.

- **Matrix IDs: F01–F06**
  - Existing implementation: Empty-store setup through `load()` and `migrateSchemaV3()`.
  - Existing coverage: Empty schema-v3 setup tests.
  - Required v4 work: Add v4 first-run creation, secure randomness and failed initial-write tests.

- **Matrix IDs: BEX01–BEX06**
  - Existing implementation: `exportJSON()`.
  - Existing coverage: Backup export validation and storage-conflict tests.
  - Required v4 work: Add v4 metadata and registry validation to backup export.

- **Matrix IDs: R4-01–R4-11**
  - Existing implementation: No v4 restore path.
  - Existing coverage: No v4 backup restore tests.
  - Required v4 work: Implement guarded v4 restore with exact registry preservation.

- **Matrix IDs: R3-01–R3-07**
  - Existing implementation: `importJSON()`.
  - Existing coverage: Schema-v3 and legacy backup restore tests.
  - Required v4 work: Add schema-v3-to-v4 backup restore with new secure dataset identity and guarded replacement.

No row in this table should be marked passed for v4 merely because a related schema-v3 test passes.

## 5. Historical test-harness fault-injection requirements

The current `boot()` helper in `tests/run.js` provides a localStorage test double with:

- General write failure through `failWrites`.
- Removal failure through `failRemovals`.
- Direct access to the backing storage object.
- Per-test replacement of storage methods where needed.

This is useful but insufficiently systematic for the complete v4 transaction matrix.

Add test-only controls for the following fault boundaries:

- **Read failure by key and call number:** A selected `getItem()` call throws without affecting other reads.
- **Write failure by key and call number:** A selected `setItem()` call throws.
- **Write-then-mismatch:** A write takes effect, but a selected later read returns a different value.
- **Competing primary replacement:** Replace `gregoir.v1` at a defined transaction boundary.
- **Recovery-copy write failure:** Fail a selected recovery-copy write without failing unrelated operations.
- **Recovery-copy read-back mismatch:** Allow recovery-copy write but make its verification fail.
- **Removal failure:** Retain the existing removal-failure capability.
- **Secure randomness unavailable:** Simulate missing secure randomness.
- **Secure randomness throws:** Simulate an exception from the secure random source.
- **Invalid random bytes:** Return deterministic invalid bytes for UUID validation.
- **Write-authority transition:** Change the test write mode at a defined transaction boundary.
- **Candidate validation failure:** Cause a controlled validator failure without modifying production rules.

The test harness must make the injection point explicit. Tests must not depend on arbitrary timing or race conditions.

These controls must remain in tests. They must not become production configuration switches.

6. Proposed guarded transaction test sequence

The v4 transaction tests should exercise these stages independently:

1. Read the initial primary raw value.
2. Validate the source dataset.
3. Construct the candidate without mutating active data.
4. Validate the candidate.
5. Serialise the candidate.
6. Check write authority.
7. Check the primary still equals the original raw value.
8. Preserve the original recovery copy.
9. Verify the recovery copy contains the exact original raw value.
10. Recheck write authority.
11. Recheck the primary baseline.
12. Write the candidate.
13. Read back the primary.
14. Compare exact candidate bytes.
15. Parse and fully validate the persisted candidate.
16. Activate the candidate in memory only after successful verification.
17. Update the last-known raw baseline only after successful verification.

Failure tests must inject a fault at each stage and assert both storage and in-memory state.

Rollback tests must separately cover:

- Primary still contains the exact candidate.
- Primary already contains the exact original value.
- Primary contains a different competing value.
- Primary cannot be read.
- Rollback write throws.
- Rollback write returns but exact restoration cannot be verified.
- Write authority is lost before rollback.

A recovery copy is not proof of primary rollback.

7. Historical backup-specific mapping

7.1 Export

"exportJSON()" currently checks migration state, storage availability and whether the primary still matches "lastKnownRaw".

For v4, export must additionally:

- Validate the complete v4 dataset.
- Validate dataset ID and registry metadata.
- Preserve active and suppressed registry entries.
- Preserve unknown record-level properties.
- Avoid generating or changing dataset identity.
- Avoid mutating the active dataset.

7.2 Restore

"importJSON()" currently accepts supported schema versions up to the current schema version and reconstructs a known root shape.

For v4, restore must additionally:

- Validate the complete v4 backup before changing active state.
- Preserve the supplied dataset ID and registry exactly.
- Reject duplicate or contradictory portable identities.
- Preserve UUID casing in stored strings.
- Use the same guarded replacement and rollback transaction as migration.
- Keep the previous in-memory dataset active until the persisted candidate is fully verified.
- Preserve recovery-blocked state if rollback cannot be established.
- Never overwrite a competing primary value during rollback.

Schema-v3 backup restore must create a new secure local dataset identity and an empty imported-identity registry, as specified by the migration contract.

8. Proposed test evidence requirements

Each v4 acceptance test must retain:

- Matrix test ID.
- Test name and fixture identifier.
- Exact injected fault and injection boundary.
- Exact primary raw value before and after.
- Candidate raw value, where one was constructed.
- Recovery-copy key and exact content, where applicable.
- In-memory dataset before and after.
- Last-known baseline before and after.
- Write-authority state before and after.
- Expected and observed transaction outcome.

A passing aggregate test count is not sufficient evidence if a named matrix row has not been exercised.

9. Risks recorded at the review baseline

The following risks were recorded at the 1 December 2026 review baseline. They must not be assumed to remain unresolved without checking the current implementation and test coverage:

1. Replace or isolate the unguarded generic rollback behaviour for the v4 transaction path.
2. Define explicit recovery-required state propagation through backup restore.
3. Define how the loader recognises v4 and handles unsupported future versions without treating them as corrupt.
4. Define secure UUID generation and deterministic test injection.
5. Provide a single guarded transaction path shared by migration and backup replacement.
6. Demonstrate that a competing primary value cannot be overwritten by rollback.
7. Map every matrix row to an actual test and retained evidence.

10. Approval boundary

This document is a review and test-design artefact only.

It does not authorise:

- Production changes to "js/store.js".
- Schema-v4 migration.
- Dataset identity generation in production.
- Backup export or restore changes.
- Changes to storage architecture or storage limits.
- Changes to recovery-copy retention or deletion policy.
- Portable archive import/export.

Production implementation requires separate explicit approval after the complete Gate B test design, transaction design and remaining risks have been reviewed.
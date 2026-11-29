
# Mopapa Schema v4 and Migration Contract

**Status:** Design proposal  
**Date:** 29 November 2026  
**Scope:** Persistent dataset identity, portable-import identity tracking, application backup compatibility, and schema-v3-to-v4 migration.  
**Implementation authority:** None. Production implementation requires separate explicit approval.

## 1. Purpose

Schema v4 will introduce the minimum persistent metadata needed to support the Portable Memory Archive format.

It must do so without:
- Changing the meaning or content of existing conversation or message records.
- Replacing the current storage engine.
- Introducing a second authoritative storage key.
- Introducing accounts, cloud synchronisation, or external processing.
- Combining the portable archive format with the existing application backup format.
- Silently merging, rewriting, or deleting records.

The existing application storage key remains `mopapa.v1`. The key name is a storage identifier, not the application schema version.

## 2. Current baseline

The current application uses:
- `SCHEMA_VERSION = 3`.
- The `mopapa.v1` localStorage key.
- Conversations and messages as supported archive collections.
- The existing `load()`, `migrate()`, `save()`, `importJSON()`, and recovery-copy mechanisms in `js/store.js`.

The current loader reconstructs recognised root-level properties. Unknown root-level properties are not a reliable persistence mechanism.

Consequently, schema-v4 metadata must be explicitly added to the application data model, validation, loading, saving, backup export, and backup import paths.

The existing application backup importer is not a portable archive importer and must not be reused as one.

## 3. Proposed schema-v4 root model

Schema v4 adds exactly two root-level properties:

- `datasetId`
- `importedRecordIdentities`

All existing schema-v3 properties and collections remain present.

No new collection is introduced.

### 3.1 datasetId

`datasetId` is a required UUIDv4 string.

Requirements:
- Generate it using a cryptographically secure random-number generator.
- Use `crypto.getRandomValues()` or an equivalently secure supported browser mechanism.
- Do not use `Math.random()`, timestamps, device characteristics, or content-derived values.
- Validate the UUID format before accepting it.
- Generate it once for a new dataset or during a successful v3-to-v4 migration.
- Preserve it during ordinary saves, reloads, exports, and restores.
- Never regenerate it merely because an archive is exported.
- Never infer it from record IDs.

If secure random generation is unavailable or fails, migration must not invent a weaker identifier. The original v3 data must remain recoverable and migration must remain incomplete.

### 3.2 importedRecordIdentities

This is an array of portable identity ledger entries.

Each entry represents one record identity originating in another portable dataset.

Proposed logical fields:

| Field | Meaning |
|---|---|
| `sourceDatasetId` | Dataset ID in which the record originated |
| `sourceRecordType` | Portable record type |
| `sourceRecordId` | Original portable record ID |
| `localRecordId` | Record ID used by Mopapa locally |
| `sourceDigestAlgorithm` | Digest algorithm used by the source envelope |
| `sourceDigest` | Original verified envelope digest |
| `sourceReferences` | Original portable envelope references |
| `sourceArchiveId` | Archive ID from which the record was imported |
| `importedAt` | UTC timestamp of successful import |
| `status` | `active` or `deleted` |

The portable identity key is:

`(sourceDatasetId, sourceRecordType, sourceRecordId)`

The digest is evidence of record-envelope integrity, not proof of truth, authorship, or the identity of the original author.

The registry must preserve the original source identity and references. It must not alter the original conversation or message record to store portable metadata.

### 3.3 Registry invariants

The registry must satisfy these invariants:

1. A portable identity may appear at most once.
2. An active registry entry must resolve to exactly one local record of the declared type and local ID.
3. A deleted entry must not resolve to an active local record.
4. A registry entry must never silently change its source identity or source digest.
5. A registry entry must not claim successful verification unless the source envelope passed the required integrity and semantic checks.
6. Registry references must remain portable references, not local-only references.
7. Invalid or contradictory registry entries make the schema-v4 dataset invalid.
8. Registry metadata must not be silently discarded by load, save, backup, or restore.

The exact JSON Schema and field-level constraints remain a deliverable of the implementation design phase.

## 4. Identity and collision policy

Portable identity and local record identity are different concepts.

Portable identity identifies a record in its originating dataset. Local record identity identifies the record inside the current Mopapa dataset.

The first implementation profile will use a conservative collision policy:

| Condition | Required result |
|---|---|
| Same portable identity and same digest already imported | Idempotent success; no duplicate |
| Same portable identity but different digest | Reject as conflict |
| Different portable identities with identical content | Keep distinct |
| Local record ID already occupied by a different record | Reject the import transaction |
| Required referenced conversation is missing | Reject the affected import transaction |
| Record is already represented by a deleted registry entry | Do not silently resurrect it |
| Archive omits a local record | Do not delete the local record |

No automatic ID rewriting is permitted in the first profile.

This means a record-ID collision between distinct datasets can prevent an otherwise valid import. This is an intentional limitation until a separate internal-identity mapping design is approved.

The application must report the conflict clearly and leave the dataset unchanged.

## 5. Record preservation

Schema v4 must not change the existing conversation or message record contracts merely to accommodate portable identity.

In particular, preserve:
- Original message text, including whitespace.
- Original timestamps and timestamp precision.
- Source timezone and timestamp status.
- Conversation boundaries and message sequence.
- Author and participant references.
- Conversation-local participants and quoted speakers.
- Quote offsets, including UTF-16 code-unit semantics.
- Governance properties.
- Origin metadata.
- Unknown record properties currently accepted by the record model.

Portable identity metadata belongs in the root-level registry and portable archive envelopes.

It must not be injected into original record objects.

## 6. Schema-v3 to schema-v4 migration

### 6.1 Preconditions

Migration may begin only when:
- The stored data parses successfully.
- The schema-v3 envelope validates.
- Existing recovery and corruption protections permit writes.
- Storage is available.
- The current stored raw value matches the last-known baseline.
- Secure random UUID generation is available.

A failed precondition must leave the original stored data unchanged.

### 6.2 Migration procedure

The migration must be a single guarded operation:

1. Read the current stored raw value.
2. Confirm it matches the previously observed baseline.
3. Parse and validate the complete schema-v3 dataset.
4. Preserve the original raw value using the existing protected recovery-copy mechanism.
5. Verify that the recovery copy was successfully preserved.
6. Generate and validate a cryptographically secure UUIDv4.
7. Build a complete schema-v4 candidate in memory.
8. Set `datasetId` to the generated UUID.
9. Set `importedRecordIdentities` to an empty array.
10. Preserve all existing recognised application data and records.
11. Validate the complete schema-v4 candidate.
12. Re-read the storage key and confirm that the original baseline has not changed.
13. Serialize the candidate.
14. Write it to the existing `mopapa.v1` key.
15. Read back the stored value.
16. Confirm exact read-back equality.
17. Parse and validate the persisted schema-v4 dataset.
18. Update in-memory state and mark migration complete only after all checks pass.

No intermediate schema-v4 state may be treated as successfully migrated.

### 6.3 Failure and rollback

If any step fails:
- Migration must report failure.
- The application must not claim that schema v4 is active.
- The original schema-v3 raw value must be retained or recoverable.
- The application must not continue with a partially migrated in-memory dataset.
- The existing recovery-blocked behaviour must be used if rollback cannot be verified.

A failed rollback must not be represented as an ordinary storage error. It is a recovery condition requiring explicit handling.

### 6.4 Concurrency

If another tab or application context changes the stored value after the initial read:
- Abort migration.
- Do not overwrite the newer value.
- Do not attempt to merge the two datasets.
- Report a storage conflict.
- Require a fresh reload and validation before retrying.

## 7. New dataset creation

A newly created dataset must receive a valid dataset ID before it is treated as a complete schema-v4 dataset.

The application must not create a predictable fallback identity if secure randomness is unavailable.

If initial identity generation fails, the application must report the failure and avoid persisting a dataset that claims to satisfy schema v4 without a valid identity.

The exact user-facing recovery behaviour for this condition must be settled before implementation.

## 8. Application backup compatibility

Application backups remain complete Mopapa dataset backups. They are not portable archive packages.

### 8.1 Schema-v4 backup export

A schema-v4 application backup must include:
- `schemaVersion`
- `datasetId`
- `importedRecordIdentities`
- All existing application data and collections.

The exported metadata must be validated before the backup is offered as successful.

### 8.2 Schema-v4 backup restore

Restoring a valid schema-v4 application backup must restore its dataset ID and identity registry exactly.

It must not generate a replacement dataset ID during restore.

The existing guarded replacement process must remain in force:
- Validate the complete imported candidate.
- Check the current storage baseline.
- Preserve a recovery copy before replacing existing data.
- Commit through the existing storage mechanism.
- Verify read-back.
- Restore the previous dataset if the commit fails.
- Enter recovery-blocked state if rollback cannot be verified.

### 8.3 Schema-v3 backup restore

A schema-v3 application backup has no portable dataset identity or imported identity registry.

When restoring one:
- Validate it using the schema-v3 rules.
- Create a new secure dataset ID.
- Initialise an empty identity registry.
- Construct a complete schema-v4 candidate.
- Commit through the guarded replacement process.

The application must not pretend that a dataset ID has been recovered from the old backup.

### 8.4 Unsupported or malformed backups

Backups with unsupported future schema versions, invalid metadata, contradictory registry entries, or invalid existing records must be rejected before replacement begins.

The existing dataset must remain unchanged.

## 9. Portable archive interaction

Portable archive import and export remain separate workflows.

Portable archive export:
- Uses the persistent `datasetId`.
- Preserves original record objects.
- Uses the portable identity registry to retain imported source identities and references.
- Does not change the application backup format.

Portable archive import:
- Verifies the archive before constructing a local candidate.
- Resolves portable identities against the identity registry.
- Applies the conflict rules in Section 4.
- Updates records and identity registry together.
- Uses all-or-nothing commit semantics.
- Does not reuse `importJSON()` as its implementation path.

A portable import must never leave a record committed without its corresponding identity ledger entry, or a ledger entry committed without its corresponding record, unless the entry is an explicitly defined deletion record.

## 10. Deletion and tombstone handling

The identity registry must prevent a previously imported record from being silently reintroduced after local deletion.

The proposed `deleted` status is intended to retain the source identity after the local record has been deleted.

However, the following details remain unresolved and must be specified before implementation:
- Whether deleting a record always creates a tombstone.
- Whether tombstones can be reversed.
- Whether tombstones are included in portable exports.
- How deletion receipts are represented in the archive format.
- How a later archive containing the same identity is handled.
- Whether deletion of a conversation affects imported message identities.

No deletion or tombstone behaviour may be implemented by inference.

Absence from an archive is never a deletion instruction.

## 11. Restore, copy, and dataset forking

Restoring a backup preserves its dataset ID. This is necessary for exact recovery but means that two independently used copies can share the same dataset identity.

This creates a future fork problem:
- A restored backup may be used on a second device.
- Both copies may subsequently create different records.
- Both copies may later produce archives claiming the same dataset ID.

Schema v4 must not silently solve this by changing the ID during ordinary restore.

A future explicit dataset-fork operation may generate a new dataset ID and define how existing record identities are treated. That operation is outside this contract and requires separate design and approval.

Until then, users must be warned that independently modifying restored copies can create identity ambiguity.

## 12. Validation and test requirements

Implementation must include deterministic tests for the following cases.

### 12.1 Identity generation
- Valid UUIDv4 generation.
- Cryptographic random source unavailable.
- Cryptographic random source throws.
- Invalid generated UUID rejected.
- No fallback to `Math.random()`.
- Existing dataset ID never regenerated during ordinary load or save.

### 12.2 Schema validation
- Valid schema-v3 dataset accepted for migration.
- Invalid schema-v3 dataset rejected.
- Valid schema-v4 dataset accepted.
- Missing dataset ID rejected.
- Malformed dataset ID rejected.
- Missing identity registry rejected.
- Registry with duplicate portable identities rejected.
- Invalid digest metadata rejected.
- Active registry entry without a matching local record rejected.
- Deleted registry entry with a matching active record rejected.

### 12.3 Migration success
- Existing v3 data migrates to v4.
- Existing records remain unchanged.
- Existing collections remain present.
- Dataset ID persists after reload.
- Empty registry is created.
- Migration is not repeated after successful completion.

### 12.4 Migration failures
- Recovery-copy creation fails.
- Recovery-copy verification fails.
- Storage baseline changes before commit.
- Candidate validation fails.
- Serialization fails.
- Write throws.
- Quota is exceeded.
- Read-back throws.
- Read-back differs from candidate.
- Persisted schema-v4 validation fails.
- Rollback succeeds.
- Rollback fails.
- Recovery-copy preservation after failed rollback succeeds.
- Recovery-copy preservation after failed rollback fails.

Every failure test must assert the actual persisted value and the resulting recovery state, not merely the returned boolean.

### 12.5 Backup compatibility
- Schema-v4 backup export and restore preserve dataset ID.
- Schema-v4 backup restore preserves registry entries exactly.
- Schema-v3 backup restore generates a new dataset ID.
- Schema-v3 restore creates an empty registry.
- Invalid backups do not alter existing data.
- Failed backup replacement restores the original dataset.
- Failed rollback activates recovery-blocked state.

### 12.6 Portable identity
- Same identity and same digest is idempotent.
- Same identity and different digest is rejected.
- Different identities with identical content remain distinct.
- Local ID collision is rejected without rewriting.
- Missing referenced conversation is rejected.
- Deleted identity is not silently resurrected.
- Registry and records commit together.
- Failed portable import leaves both unchanged.

### 12.7 Preservation and regression
- Exact message text is preserved.
- Whitespace is preserved.
- Original timestamp fields are preserved.
- Quote offsets are preserved.
- Participant references remain valid.
- Governance and unknown record properties remain intact.
- Existing schema-v3 application tests continue to pass where applicable.
- Existing backup and recovery tests remain valid or are explicitly updated to reflect schema v4.

## 13. Migration state model

The migration should have explicit, testable states:

| State | Meaning |
|---|---|
| `not_required` | Dataset is already valid schema v4 |
| `pending` | Valid schema v3 is awaiting migration |
| `validating` | Source and candidate are being checked |
| `preserving_recovery` | Original data is being protected |
| `committing` | Candidate is being written |
| `verifying` | Persisted candidate is being checked |
| `complete` | Schema v4 is persisted and validated |
| `blocked` | Migration cannot safely proceed |
| `recovery_required` | Rollback could not be verified |

The implementation may use internal booleans or another representation, but observable outcomes must be equivalent and unambiguous.

A blocked migration must never be reported as complete.

## 14. Security and privacy requirements

- Dataset IDs are identifiers, not authentication credentials.
- Identity registry entries are not proof of authorship.
- Digests establish integrity relative to the supplied data, not truth.
- No external service is required for migration or validation.
- No conversation text is transmitted during migration.
- No signing keys or private credentials are stored in the registry.
- No archive is automatically trusted merely because its dataset ID is syntactically valid.
- Imported metadata is untrusted input and must be validated before use.

## 15. Explicitly out of scope

This contract does not authorise:
- Production schema-v4 code.
- Portable archive import or export implementation.
- IndexedDB migration.
- MCP integration.
- Remote synchronisation.
- Accounts or identity providers.
- Signatures or certificate trust.
- Automatic merge or deduplication.
- Automatic ID rewriting.
- Dataset forking.
- Deletion receipt implementation.
- New memory, memory-source, or memory-relation record semantics.

## 16. Open decisions before implementation

The following must be resolved and documented:

1. Final JSON field names and exact registry schema.
2. Whether the source archive ID is mandatory in every registry entry.
3. Exact digest algorithms accepted in the registry.
4. Tombstone creation and propagation semantics.
5. Dataset fork and restored-copy behaviour.
6. Whether local record-ID collisions remain a permanent import rejection or require a future internal-ID mapping.
7. Exact user-facing behaviour when secure random generation is unavailable.
8. Whether registry compaction is ever permitted and how it preserves deletion history.
9. Maximum registry size and performance expectations.
10. Whether imported identity entries are immutable except for lifecycle status.

No unresolved decision may be silently filled in during implementation.

## 17. Approval gates

### Gate A: Design review
Review this contract against:
- `docs/personal-memory-record-specification.md`
- `docs/storage-architecture.md`
- `js/store.js`
- Existing storage, migration, backup, and recovery tests.

Resolve contradictions and all implementation-critical open decisions.

### Gate B: Contract freeze
Publish the final schema-v4 JSON Schema, migration state model, backup compatibility rules, and complete failure-test plan.

Record the exact approved contract version.

### Gate C: Implementation approval
Obtain explicit user approval before changing production code, schema constants, application storage, or migration behaviour.

### Gate D: Implementation verification
Implement in small, reviewable phases. Run the complete unit and browser suites, migration failure tests, backup compatibility tests, and repository CI. Verify actual persisted data and rollback behaviour.

**Current status: Gate A not yet complete. No production implementation is authorised.**

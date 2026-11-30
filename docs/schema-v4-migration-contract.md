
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

This is an array of portable identity ledger entries. Each entry records a source record identity imported into the current dataset.

The exact JSON representation is:

| Field | Type | Meaning |
|---|---|---|
| `sourceDatasetId` | string | UUIDv4 of the dataset in which the record originated |
| `sourceRecordType` | string | Portable record type |
| `sourceRecordId` | string | Original source record ID |
| `localRecordId` | string | Record ID assigned or retained locally |
| `sourceDigestAlgorithm` | string | `sha512` or `sha256` |
| `sourceCanonicalisation` | string | `RFC8785` |
| `sourceDigestInputVersion` | integer | Digest-input procedure version; initially `1` |
| `sourceDigest` | string | Verified digest of the original portable record envelope |
| `sourceReferences` | array | Original portable envelope references |
| `importedAt` | string | UTC timestamp when the import was successfully committed |
| `status` | string | `active` or `suppressed` |

The portable identity key is:

`(sourceDatasetId, sourceRecordType, sourceRecordId)`

`sourceArchiveId` is deliberately excluded from the permanent identity ledger. An archive ID identifies a particular export package, not the originating record. If import-event provenance is required later, it must be designed as separate event metadata rather than being confused with record identity.

The digest metadata must identify the exact procedure used to calculate the source envelope digest. The digest is evidence of integrity relative to the supplied bytes and canonicalisation procedure. It is not proof of truth, authorship, or the identity of the original author.

The registry preserves original source identity and portable references. It must not alter original conversation or message records to store portable metadata.

### 3.3 Registry invariants

The registry must satisfy these invariants:

1. A portable identity may appear at most once.
2. An `active` entry must resolve to exactly one local record of the declared type and local ID.
3. A `suppressed` entry must not resolve to an active local record.
4. A registry entry must never silently change its source identity, source digest, digest algorithm, canonicalisation, or digest-input version.
5. A registry entry must not claim successful verification unless the source envelope passed the required integrity and semantic checks.
6. Registry references must remain portable references, not local-only references.
7. Invalid or contradictory registry entries make the schema-v4 dataset invalid.
8. Registry metadata must not be silently discarded by load, save, backup, or restore.
9. Suppression is a local instruction not to reintroduce a previously imported identity. It is not a claim that the source dataset or any external copy deleted that record.
10. Registry entries must not be silently compacted or discarded.

The exact JSON Schema, field constraints, maximum supported registry size, and performance limits must be published before implementation. Limits must be based on measured device performance and storage behaviour, not arbitrary assumptions.


## 4. Identity and collision policy

Portable identity and local record identity are different concepts.

Portable identity identifies a record in its originating dataset. Local record identity identifies the record inside the current Mopapa dataset.

The first implementation profile uses this conservative collision policy:

| Condition | Required result |
|---|---|
| Same portable identity, same digest, existing active entry | Idempotent success; no duplicate |
| Same portable identity, different digest | Reject as conflict |
| Same portable identity, existing suppressed entry | Reject as locally suppressed; do not restore the record |
| Different portable identities with identical content | Keep distinct |
| Local record ID occupied by a different record | Reject the complete import transaction |
| Required referenced conversation is missing | Reject the complete import transaction |
| Archive omits a local record | Do not delete the local record |

No automatic ID rewriting is permitted in the first profile.

A record-ID collision between distinct datasets can therefore prevent an otherwise valid import. This is an intentional first-profile limitation. It must be reported clearly, with the local dataset left unchanged.

An internal-ID mapping system could remove this limitation in a future design, but it would change how local records, references, and imported identities are represented. It must not be introduced implicitly.

### 4.1 Transaction boundary

A portable import is one logical transaction covering:

- All accepted new records.
- All corresponding identity ledger entries.
- All affected local references.
- Any required updates to existing registry state.

If any record or reference fails validation, the complete candidate is rejected. No partial import is permitted.

The storage implementation may provide best-effort verified persistence rather than a true database transaction. The user-facing result must accurately distinguish a verified commit, a verified rollback, and a recovery-required outcome.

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
- The complete schema-v3 envelope validates.
- Existing corruption and recovery protections permit a write.
- Storage is available.
- The current stored raw value matches the last-known baseline.
- The current context has the existing application write authority.
- The existing writable-tab coordination mechanism permits the operation.
- Secure random UUID generation is available.

The migration must use the existing storage key, write authority, conflict detection, recovery-copy mechanism, and save architecture.

It must not introduce a second primary storage key, an independent locking system, or a separate migration persistence path.

A failed precondition must leave the original stored data unchanged.

### 6.2 Migration procedure

The migration must be a single guarded operation:

1. Confirm the current write authority and writable-tab coordination state.
2. Read the current stored raw value.
3. Confirm it matches the last-known baseline.
4. Parse and validate the complete schema-v3 dataset.
5. Generate a cryptographically secure UUIDv4.
6. Validate the generated UUID.
7. Construct a complete schema-v4 candidate in memory.
8. Set `datasetId` to the generated UUID.
9. Set `importedRecordIdentities` to an empty array.
10. Preserve all existing schema-v3 application data and record objects.
11. Validate the complete schema-v4 candidate.
12. Serialize the candidate before changing primary storage.
13. Preserve the original raw value using the existing protected recovery-copy mechanism.
14. Verify that the recovery copy was successfully preserved.
15. Re-read the primary storage value and confirm that the baseline has not changed.
16. Reconfirm write authority and writable-tab coordination.
17. Write the candidate to the existing `mopapa.v1` key.
18. Read back the stored value.
19. Confirm exact read-back equality.
20. Parse and validate the persisted schema-v4 dataset.
21. Update in-memory state and mark migration complete only after all checks pass.

The implementation must not claim that a read-then-write baseline check is an atomic compare-and-swap operation. Existing write coordination and conflict checks reduce concurrency risk but do not turn localStorage into a transactional database.

No intermediate schema-v4 state may be treated as successfully migrated.

### 6.3 Failure outcomes and rollback

Mopapa's existing persistence mechanism provides verified writes and best-effort restoration. It does not guarantee that every failed write can be reversed.

Migration must distinguish these outcomes:

**A. Commit verified**

- The candidate was written.
- Exact read-back succeeded.
- Persisted schema-v4 validation succeeded.
- In-memory state and the last-known baseline may be updated.
- Migration may be reported as complete.

**B. Commit failed; previous value restored and verified**

- The attempted candidate was not accepted.
- The previous raw value was restored.
- Exact read-back of the previous value succeeded.
- Migration remains incomplete.
- The original dataset remains the active dataset.

**C. Commit failed; restoration could not be verified**

- Migration remains incomplete.
- The application enters its existing recovery-blocked state.
- The application must not continue writing as though the migration succeeded.
- Any successfully preserved recovery copy must be identified as a recovery copy, not as proof that the primary value was restored.
- The user must be told that recovery is required.

**D. Baseline or write-authority conflict**

- Abort without overwriting the newer primary value.
- Do not merge competing datasets.
- Require a fresh reload and validation before another attempt.

A recovery copy is an additional preservation mechanism. It is not a substitute for verified restoration of the primary storage value.

The migration must not report an ordinary storage failure when the actual outcome is recovery-required.

### 6.4 Concurrency

Migration must respect the existing writable-tab coordination and write-authority controls.

If another tab or application context changes the stored value, or the current context loses write authority:

- Abort the migration.
- Do not overwrite the newer value.
- Do not merge the two datasets.
- Do not update the last-known baseline to conceal the conflict.
- Report a conflict or blocked migration outcome.
- Require a fresh reload and validation before retrying.

The implementation must not claim absolute protection against every possible browser-level race. Its guarantees must match the actual coordination and storage mechanisms.

### 6.5 In-memory state

The candidate must be constructed independently of the active in-memory dataset.

A failed migration must not leave the application operating on a partially migrated candidate.

The implementation must preserve the previous in-memory state until the persisted schema-v4 candidate has been read back and validated.

If persistence fails, the application must restore or retain the previous in-memory state and apply the appropriate recovery-blocked behaviour.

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

A portable import must never leave a record committed without its corresponding identity ledger entry, or a ledger entry committed without its corresponding record. Local suppression is not a portable deletion record and does not create an exception to this requirement.

### 9.1 Re-export identity and lineage

Portable export must preserve the originating portable identity of records previously imported into Mopapa.

The first implementation profile uses these rules:

1. A locally originated record without an active imported identity entry is exported using the current dataset ID and its local record ID.
2. A record with an active imported identity entry is exported using its original `sourceDatasetId`, `sourceRecordType`, and `sourceRecordId`.
3. The local record ID remains an internal mapping and must not replace the original portable identity.
4. Portable references must resolve to the portable identities of their target records, using the identity registry where applicable.
5. The archive descriptor must identify every dataset namespace required by exported record identities and references.
6. Suppressed records are not exported as active records or portable deletion instructions.
7. An imported record may retain its original portable identity only while its exported record envelope and references reproduce its stored source digest under the recorded digest procedure.
8. If an imported record has changed such that its original source digest no longer matches, export must not silently assign the original identity to the changed content. The first profile must reject the affected export and report the conflict.
9. Automatic identity replacement, record forking, or provenance rewriting is not permitted. A future explicit fork or lineage operation requires separate design and approval.

These rules preserve identity across export and re-import. They do not establish that imported records are immutable throughout the application. Any future operation that changes an imported record must account for its source identity and digest before that record can be exported again.

## 10. Local deletion and suppression

The identity registry must prevent a previously imported record from being silently reintroduced after local deletion.

The registry uses two lifecycle states:

- `active`: the imported record currently exists in the local dataset.
- `suppressed`: the imported record was removed locally and must not be silently reintroduced by a later import.

Suppression is local to the current Mopapa dataset.

It does not assert that:
- The originating dataset deleted the record.
- Another copy of Mopapa deleted the record.
- An external archive has been modified.
- A deletion receipt has been issued.

### 10.1 Suppression behaviour

When a locally imported record is deleted, its identity entry must be retained and changed to `suppressed`.

The entry retains its original source identity and digest metadata.

A later archive containing that same portable identity must not silently recreate the record. The import must report that the identity is locally suppressed.

Suppression must not be reversed automatically by importing the same record again.

A future explicit restore operation may be considered, but it requires a separate user-visible action, confirmation semantics, and audit behaviour. It is not part of the first implementation profile.

### 10.2 Related records

Conversation and message identities are independent portable record identities.

If deleting a conversation also removes locally imported messages belonging to it, every affected imported message identity must be suppressed as well.

The implementation must not leave active registry entries pointing to records that no longer exist.

If a deletion operation cannot update the affected records and identity entries together, it must fail without claiming that the deletion was fully completed.

### 10.3 Portable deletion receipts

Local suppression does not create a portable deletion receipt.

Portable deletion receipts, their authority, propagation, verification, and interaction with other datasets remain out of scope.

The first implementation profile must not export local suppression as though it were a source-authorised deletion instruction.

Absence from an archive is never a deletion instruction.

Registry entries must not be compacted or removed while doing so could permit a previously suppressed identity to be silently reintroduced.

## 11. Restore, copy, and dataset forking

Restoring a schema-v4 application backup preserves its dataset ID and identity registry exactly.

This is necessary for faithful recovery. It also means that two independently used copies can share the same dataset identity.

For the first schema-v4 profile:

- Ordinary restore preserves the original dataset ID.
- Exporting a backup does not generate a new dataset ID.
- Importing a portable archive does not generate a new dataset ID.
- Independently modifying multiple restored copies is not a supported synchronisation workflow.
- The application must warn users that independently modifying restored copies can create identity ambiguity.

A future explicit dataset-fork operation may generate a new dataset ID and define how existing local records, imported identities, provenance, and references are treated.

That operation is outside this contract and requires separate design and approval.

The application must not silently fork a dataset during ordinary restore or backup import.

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
- Suppressed registry entry with a matching active record rejected.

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
- Suppressed identity is not silently reintroduced.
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

## 16. Resolved design decisions and remaining implementation requirements

The following decisions are fixed for the first schema-v4 profile:

1. **Root metadata:** Exactly two new root properties: `datasetId` and `importedRecordIdentities`.
2. **Portable identity key:** `(sourceDatasetId, sourceRecordType, sourceRecordId)`.
3. **Local record-ID collision:** Reject the complete import transaction. Do not rewrite IDs.
4. **Archive ID:** Do not store `sourceArchiveId` in the permanent identity registry. Archive identity is transfer-package provenance, not record identity.
5. **Digest metadata:** Store algorithm, canonicalisation, digest-input version, and digest.
6. **Digest algorithms:** Support SHA-512 and SHA-256 as defined by the portable archive specification.
7. **Canonicalisation:** Use RFC 8785.
8. **Digest input:** Use portable record-envelope digest-input version 1.
9. **Local deletion:** Use `suppressed`, not `deleted`, to distinguish local suppression from source deletion.
10. **Suppression propagation:** Local suppression is not exported as a portable deletion receipt.
11. **Resurrection:** A suppressed identity cannot be silently reintroduced by an ordinary import.
12. **Registry compaction:** Prohibited until a separately approved design proves that suppression history and identity safety are preserved.
13. **Dataset restore:** Preserve the dataset ID exactly.
14. **Dataset fork:** Deferred to a separately approved operation.
15. **Storage guarantees:** Use verified writes and best-effort rollback. Never claim database-grade atomicity or guaranteed restoration.
16. **Concurrency:** Use existing write authority, writable-tab coordination, and baseline checks. Do not invent a second locking mechanism.

The following remain required deliverables before implementation approval:

- Complete JSON Schema for schema-v4 root metadata and identity registry entries.
- Exact validation rules for every registry field.
- Explicit handling of secure random generation failure during first-run creation and migration.
- User-facing recovery behaviour when initial dataset identity cannot be generated.
- Measured maximum registry size and performance limits.
- Detailed deletion integration requirements for every operation that can remove conversations or messages.
- A complete failure-test matrix covering persisted storage state, in-memory state, rollback, and recovery-blocked outcomes.
- A final compatibility review of application backup import and export.
- A frozen version of the portable archive and schema-v4 contracts.

No implementation-critical rule may be silently invented during coding. Any proposed change to a resolved decision requires a documented design revision and approval.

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

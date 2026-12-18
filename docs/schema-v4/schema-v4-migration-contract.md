# Historical Gregoir Schema v4 and Migration Contract

**Status:** Historical schema-v4 design proposal
**Original date:** 29 November 2026
**Scope:** Persistent dataset identity, portable-import identity tracking, application backup compatibility, and proposed schema-v3-to-v4 migration.
**Authority:** Historical technical reference only. This document does not define the current GREGOIR architecture, establish current implementation status, authorise production changes or create a current delivery commitment.

The current product authority is `PRODUCT.md`. Current architecture and technical decisions are governed by `ENGINEERING.md`. Current implementation priorities and sequencing are governed by `ROADMAP.md`.

## 1. Purpose

This document preserves a detailed technical proposal developed for the predecessor Gregoir application.

Its requirements, migration procedures, acceptance criteria, identity rules and security controls describe the proposed schema-v4 design at the time it was written. They are not independently approved GREGOIR requirements or evidence that any described capability has been implemented.

The current production application remains on schema v3. Schema-v4 material is retained as historical technical evidence and must be assessed against the current GREGOIR product definition, engineering authority, roadmap and actual implementation before any part is reused.

The detailed procedures below must not be treated as a live implementation specification or a separate delivery backlog.

The original proposal described schema v4 as introducing the minimum persistent metadata intended to support the Portable Memory Archive format.

It must do so without:
- Changing the meaning or content of existing conversation or message records.
- Replacing the current storage engine.
- Introducing a second authoritative storage key.
- Introducing accounts, cloud synchronisation, or external processing.
- Combining the portable archive format with the existing application backup format.
- Silently merging, rewriting, or deleting records.

The existing application storage key remains `gregoir.v1`. The key name is a storage identifier, not the application schema version.

## 2. Production baseline recorded in the proposal

At the time this proposal was prepared, the application used:
- `SCHEMA_VERSION = 3`.
- The `gregoir.v1` localStorage key.
- Conversations and messages as supported archive collections.
- The existing `load()`, `migrate()`, `save()`, `importJSON()`, and recovery-copy mechanisms in `js/store.js`.

The loader examined for this proposal reconstructed recognised root-level properties. Unknown root-level properties were therefore not considered a reliable persistence mechanism.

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


### 3.1.1 Secure identity generation failure

Secure identity generation failure must fail closed. The application must never substitute a weaker identifier or silently continue as though a valid dataset identity exists.

The required behaviour depends on the operation:

**First-run dataset creation**

- Do not create or persist a schema-v4 dataset without a valid `datasetId`.
- Do not create a temporary or predictable identity.
- Do not enable ordinary dataset operations against an incomplete dataset.
- Show a blocking setup error explaining that secure identity generation failed and no dataset was created.
- Provide an explicit retry action. Do not retry continuously or automatically in a loop.
- A retry must perform a fresh secure-randomness check and generate a new UUIDv4.

**Migration of an existing schema-v3 dataset**

- Abort migration before any primary-storage write.
- Leave the exact original schema-v3 primary value untouched.
- Do not create a recovery copy solely because identity generation failed before a write.
- Keep the existing schema-v3 dataset available under its existing supported behaviour.
- Disable schema-v4-dependent operations until migration succeeds.
- Report that migration is blocked because a secure dataset identity could not be generated.
- Permit another attempt only after a fresh reload and validation.

**Restore or import requiring a new dataset identity**

- Reject the operation before replacing or modifying the active dataset.
- Preserve the exact active primary-storage value and in-memory dataset.
- Report that the operation could not proceed because secure identity generation failed.
- Allow an explicit retry after a fresh validation.

**Existing schema-v4 datasets**

- A valid existing `datasetId` must be preserved.
- Do not generate a replacement merely because secure randomness is temporarily unavailable.
- Operations that do not require a new identity may continue subject to their other validation and security requirements.

**User-facing recovery and safety**

The error message must identify the failed operation, state whether existing data remains intact, and explain the next safe action.

For first-run creation, the message must state that no dataset was created or saved and offer retry.

For migration, the message must state that the existing dataset was not changed and that schema-v4 features remain unavailable until migration succeeds.

The application must not tell users to clear browser storage, reinstall the application, or discard existing data as a response to this failure.

A secure-randomness failure before any primary-storage write is a blocked operation, not a recovery-required storage incident. It must not activate recovery-blocked state unless a separate storage failure makes the persisted state uncertain.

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

Portable identity identifies a record in its originating dataset. Local record identity identifies the record inside the current Gregoir dataset.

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
17. Write the candidate to the existing `gregoir.v1` key.
18. Read back the stored value.
19. Confirm exact read-back equality.
20. Parse and validate the persisted schema-v4 dataset.
21. Update in-memory state and mark migration complete only after all checks pass.

The implementation must not claim that a read-then-write baseline check is an atomic compare-and-swap operation. Existing write coordination and conflict checks reduce concurrency risk but do not turn localStorage into a transactional database.

No intermediate schema-v4 state may be treated as successfully migrated.

### 6.3 Failure outcomes and rollback

Gregoir's existing persistence mechanism provides verified writes and best-effort restoration. It does not guarantee that every failed write can be reversed.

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

The application must follow the secure identity generation failure behaviour in Section 3.1.1.

A dataset without a valid `datasetId` must never be persisted or presented as a complete schema-v4 dataset.

## 8. Application backup compatibility

Application backups remain complete Gregoir dataset backups. They are not portable archive packages.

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

### 8.5 Backup compatibility invariants and acceptance criteria

Application backup compatibility must preserve dataset identity without confusing backup restoration with portable archive import.

The following rules are mandatory:

**Schema-v4 export**

- The exported backup contains the complete schema-v4 application dataset.
- `datasetId` is included exactly as stored.
- `importedRecordIdentities` is included with every entry and field preserved.
- Export must validate the complete dataset before reporting success.
- Export must not regenerate dataset identity, remove suppressed entries, compact the registry or rewrite record identities.
- Exporting a backup must not change the active dataset or its stored identity registry.

**Schema-v4 restore**

- The supplied dataset ID must be preserved exactly.
- Registry entries, including suppressed entries, must be preserved exactly.
- UUID comparison may use the canonical comparison rule defined by the semantic validation contract, but restore must not rewrite the original stored UUID strings.
- Restore must not silently regenerate an ID to resolve a conflict.
- A valid backup must be restored as the dataset it represents, not merged into the currently active dataset.
- A successful restore must be established by exact persisted read-back and complete schema-v4 validation.

**Schema-v3 restore**

- The complete schema-v3 backup must pass existing schema-v3 validation before migration.
- A new dataset ID must be generated using the approved cryptographically secure procedure.
- The identity registry must be initialised as an empty array.
- The resulting complete schema-v4 candidate must pass all schema-v4 validation before commit.
- Failure to generate a secure ID must reject the restore without replacing the active dataset.
- The application must not infer or claim that the new ID represents the identity of the old backup.

**Replacement safety**

- All parsing, structural validation, semantic validation and candidate construction must finish before the active dataset is replaced.
- The current storage baseline and write authority must be checked before replacement.
- The existing protected recovery-copy mechanism must succeed before the replacement write.
- The complete candidate must be committed through the existing storage mechanism.
- Exact read-back and complete validation are required before the restore is reported as successful.
- A failed replacement with verified rollback must leave the original dataset active.
- A failed replacement without verified rollback must activate recovery-blocked behaviour.
- Invalid, unsupported or contradictory backups must be rejected before replacement begins.

**Compatibility boundary**

Application backup restore and portable archive import are separate operations. Backup restore replaces the complete application dataset under the guarded restore procedure. Portable import adds eligible records under its separate all-or-nothing import contract. Neither operation may silently adopt the other's identity or conflict rules.

These invariants apply to backup export, backup restore, migration-created backups and any future backup compatibility adapter.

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

Portable export must preserve the originating portable identity of records previously imported into Gregoir.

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

Suppression is local to the current Gregoir dataset.

It does not assert that:
- The originating dataset deleted the record.
- Another copy of Gregoir deleted the record.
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


### 10.4 Application deletion-path integration

Every application operation that removes a conversation or message must use the same transactional deletion rules. UI code must not directly remove archive records from collection arrays.

Before changing the dataset, the deletion operation must:

1. Identify every local record that will be removed.
2. Resolve each affected record's portable identity, using its active imported identity entry when one exists, or the current dataset ID and local record ID when it originated locally.
3. Identify every active imported identity entry corresponding to the records being removed.
4. Construct and validate one complete candidate containing both the record removals and the corresponding registry status changes.

The candidate must be committed atomically through the existing guarded storage mechanism.

**Deleting one message**

- Remove only the selected message.
- Change its matching active imported identity entry to `suppressed`, if one exists.
- Do not suppress its parent conversation identity.
- Preserve the original source identity, digest metadata, and source references in the registry entry.

**Deleting a conversation**

- Remove the selected conversation and every message whose unchanged local `conversationId` identifies that conversation.
- Suppress the conversation's matching active imported identity entry, if one exists.
- Suppress every affected message's matching active imported identity entry.
- Do not leave active registry entries for any removed record.
- Do not suppress unrelated conversations or messages.

**Bulk deletion and future deletion interfaces**

Any future operation that clears, bulk-deletes, or otherwise removes conversations or messages must use the same candidate construction, identity resolution, suppression, validation, and commit procedure.

A bulk operation must calculate and validate its complete affected-record set before changing application state. Partial deletion is not permitted.

**Failure behaviour**

- If any affected record or identity mapping cannot be resolved consistently, reject the complete deletion.
- If candidate validation fails, leave the original dataset and registry unchanged.
- If recovery-copy preservation fails, do not begin the deletion.
- If persistence fails and the original primary value is verified intact or restored, restore the original in-memory dataset and registry.
- If the persisted outcome cannot be verified or safely restored, activate recovery-required behaviour.
- Never report a deletion as complete based only on an in-memory mutation or a returned success value.

**Existing application deletion paths**

The current schema-v3 application has deletion operations that are not portable archive-record deletion:

- `Gregoir.entries.remove()` removes a legacy saved entry and its associated Ask-learning boosts. It must retain its existing recovery and rollback behaviour. It must not create or suppress a portable conversation/message identity.
- `Gregoir.customRooms.remove()` removes a custom room but moves its entries to Notes. It does not delete those entries and must not suppress portable archive identities.
- Recovery-copy deletion removes a protected recovery artifact. It must remain separate from dataset-record deletion and must not change the dataset identity registry.

The current conversation archive has no conversation or message deletion API or UI operation. This contract defines the mandatory behaviour for any such operation introduced in the future. It does not authorise adding deletion functionality as part of schema-v4 migration.

Reserved memory, memory-source, and memory-relation record types remain outside the first portable archive profile. Their deletion and suppression semantics require separate approval when those record types are designed.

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

## 12. Historical validation and test requirements

The following test requirements preserve the proposed verification design. They are not evidence that these tests exist, have passed or remain outstanding in the current repository.

Any future reuse must be checked against existing implementation and regression coverage to avoid creating duplicate tests or assuming that historical gaps still exist.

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

Test every failure boundary in the migration procedure:

- Recovery-copy creation fails.
- Recovery-copy verification fails.
- Storage baseline changes before candidate construction.
- Storage baseline changes after recovery-copy preservation.
- Write authority is unavailable before migration.
- Write authority is lost before commit.
- Writable-tab coordination blocks migration.
- Secure random generation is unavailable.
- Secure random generation throws.
- Generated UUID is invalid.
- Candidate validation fails.
- Candidate serialization fails.
- Primary storage write throws before changing the stored value.
- Primary storage write throws after changing the stored value.
- Storage quota is exceeded.
- Read-back throws.
- Read-back is missing.
- Read-back differs from the candidate.
- Persisted schema-v4 parsing fails.
- Persisted schema-v4 structural validation fails.
- Persisted schema-v4 semantic validation fails.
- Rollback write throws.
- Rollback read-back throws.
- Rollback read-back differs from the original value.
- Recovery-copy preservation after failed rollback succeeds.
- Recovery-copy preservation after failed rollback fails.

For every failure, assert all applicable outcomes independently:

1. **Persisted primary value:** exact original value, verified candidate, conflicting newer value, or an explicitly recorded unverified state.
2. **In-memory dataset:** remains the original dataset unless the candidate has passed persisted verification.
3. **Last-known baseline:** is not advanced to conceal a failed commit or external change.
4. **Recovery copy:** whether it exists, whether it was verified, and whether it contains the exact pre-migration raw value.
5. **Write protection:** whether ordinary writes remain permitted or the application is recovery-blocked.
6. **Migration state:** the exact resulting state and observable outcome.
7. **Retry behaviour:** whether retry is prohibited until a fresh validated reload or recovery action.

Tests must distinguish a write that failed before changing storage from a write that changed storage but subsequently failed during read-back or verification.

Every failure test must inspect the actual stored raw value and in-memory state. Checking only a returned boolean, error message or migration state is insufficient.

No failure path may report migration success without exact persisted read-back and complete schema-v4 validation.

### 12.5 Backup compatibility

**Schema-v4 export**

- Export includes the exact dataset ID.
- Export includes the complete identity registry.
- Active and suppressed entries are both preserved.
- Export does not regenerate identity or mutate the active dataset.
- Invalid schema-v4 metadata prevents successful export.
- Exported data passes complete schema-v4 validation.

**Schema-v4 restore**

- Valid backup preserves dataset ID exactly.
- Valid backup preserves every registry entry and field exactly.
- Uppercase and lowercase UUID representations compare as the same identity without rewriting stored values.
- Suppressed entries remain suppressed.
- Invalid dataset ID is rejected.
- Missing or malformed registry is rejected.
- Duplicate portable identities are rejected.
- Contradictory active or suppressed entries are rejected.
- Unsupported registry record types produce the defined unsupported outcome.
- Invalid digest metadata and invalid timestamps are rejected.
- Restore does not merge with the currently active dataset.
- Successful restore is confirmed by exact persisted read-back and complete validation.

**Schema-v3 restore**

- Valid schema-v3 backup is accepted by the existing schema-v3 validator.
- A new secure dataset ID is generated.
- The identity registry is initialised empty.
- Existing records and application data remain unchanged.
- The resulting schema-v4 candidate passes complete validation.
- Secure random generation failure prevents replacement.
- No predictable fallback ID is accepted.

**Replacement and rollback**

- Invalid backups do not alter existing data.
- Unsupported future schema versions do not alter existing data.
- Recovery-copy creation failure prevents replacement.
- Recovery-copy verification failure prevents replacement.
- Baseline conflict prevents replacement.
- Write-authority loss prevents replacement.
- Candidate write failure with verified rollback restores the exact original dataset.
- Read-back failure with verified rollback restores the exact original dataset.
- Rollback failure activates recovery-blocked state.
- Recovery-copy success after rollback failure is not reported as successful primary restoration.
- Recovery-copy failure after rollback failure is reported as recovery-required.
- In-memory state and last-known baseline remain consistent with the verified persisted outcome.

Every replacement test must assert the exact persisted primary value, in-memory dataset, recovery-copy result and write-blocking state. A returned success or failure value alone is not sufficient.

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


### 12.8 Deletion and suppression integration

- Deleting a locally originated message does not create an imported identity entry.
- Deleting an imported message suppresses exactly its matching identity entry.
- Deleting an imported conversation suppresses its conversation identity and every affected imported message identity.
- Deleting a locally originated conversation suppresses only imported message identities among its affected messages.
- Deleting a message does not suppress its parent conversation.
- Deleting a conversation does not suppress unrelated records.
- Bulk deletion resolves the complete affected set before mutation.
- Duplicate or contradictory identity mappings reject the complete operation.
- A failed candidate validation leaves records and registry unchanged.
- Recovery-copy failure prevents deletion.
- Verified rollback restores the exact original records and registry.
- Unverified rollback activates recovery-required behaviour.
- No successful result is returned before persisted read-back and complete validation.
- Legacy entry deletion does not modify the portable identity registry.
- Custom-room deletion does not suppress entries moved to Notes.
- Recovery-copy deletion does not modify the active dataset or identity registry.
- No current conversation/message deletion API is assumed to exist.

## 13. Historical migration state model

This state model records the transitions proposed for the original schema-v4 migration design. It is retained as technical reference material and does not establish that these states exist in the current application or are approved for implementation.

Migration must expose explicit, testable states. Internal implementation may use another representation, but observable outcomes and permitted transitions must be equivalent.

### 13.1 States

| State | Meaning |
|---|---|
| `not_required` | Dataset is already valid schema v4 |
| `pending` | Valid schema v3 is awaiting migration |
| `validating` | Source data, write authority and candidate are being checked |
| `preserving_recovery` | Original data is being protected and the recovery copy verified |
| `committing` | The complete schema-v4 candidate is being written |
| `verifying` | Persisted data is being read back and fully validated |
| `complete` | Schema v4 is persisted, read back and validated |
| `blocked` | Migration cannot safely proceed and no migration commit is authorised |
| `recovery_required` | A failed commit could not be safely reversed and the application must remain recovery-blocked |

### 13.2 Permitted transitions

| Current state | Next state | Condition |
|---|---|---|
| `not_required` | None | Existing schema-v4 dataset has passed validation |
| `pending` | `validating` | Migration is explicitly started |
| `validating` | `preserving_recovery` | Source, candidate, secure identity and write preconditions pass |
| `validating` | `blocked` | Any validation, identity-generation, authority, storage or baseline precondition fails |
| `preserving_recovery` | `committing` | Recovery copy has been successfully preserved and verified; baseline and write authority are rechecked |
| `preserving_recovery` | `blocked` | Recovery-copy preservation or verification fails before primary storage is changed |
| `committing` | `verifying` | The exact candidate is present in primary storage, whether the write returned normally or reported an error after changing storage |
| `committing` | `blocked` | The candidate is not present and the exact original primary value is confirmed intact or successfully restored and verified |
| `committing` | `recovery_required` | The persisted value is unexpected or cannot be read reliably, and safe restoration cannot be verified |
| `verifying` | `complete` | Exact read-back and complete persisted schema-v4 validation pass |
| `verifying` | `blocked` | Verification fails but the original primary value is restored and verified |
| `verifying` | `recovery_required` | Verification fails and restoration cannot be verified |

A baseline or write-authority conflict discovered before the candidate write must transition to `blocked` without overwriting the newer primary value.

A conflict or failure after a write attempt must be classified using the actual persisted value and restoration result. It must not be classified solely from the error thrown by the write operation.

If the storage write reports an error after it may have changed the primary value, the implementation must inspect the actual stored value before deciding the outcome:

- If the exact candidate is present, continue to `verifying`. Migration is complete only if exact read-back and full schema-v4 validation succeed.
- If the exact original value remains present, classify the operation as blocked with the original dataset preserved.
- If a different or unexpected value is present, do not overwrite it blindly. Apply the existing conflict and recovery rules, and enter `recovery_required` if safe restoration cannot be verified.
- If storage cannot be read reliably, restoration cannot be assumed. Enter `recovery_required` unless the original value can subsequently be restored and verified.

A thrown write error must never, by itself, establish either successful persistence or successful rollback.

### 13.3 State invariants

- `complete` is permitted only after persisted read-back and complete schema-v4 validation.
- No state before `complete` may be presented as a successful migration.
- `blocked` must identify whether the primary-storage write was never attempted or was attempted but the exact original value remains intact or has been restored and verified. It must never imply that the candidate was successfully committed.
- `recovery_required` must activate the existing recovery-blocked behaviour.
- A recovery copy does not prove that primary storage was restored.
- A failed migration must not leave the application operating on a partially migrated in-memory candidate.
- The previous in-memory dataset must remain authoritative until persisted verification succeeds.
- The last-known storage baseline must not be updated to conceal a conflict or failed commit.
- A blocked or recovery-required migration must not automatically retry in a loop.
- A retry requires a fresh, successful reload and validation, and must not bypass unresolved recovery protection.

### 13.4 Observable outcomes

Callers and tests must be able to distinguish at least:

- Migration not required.
- Migration completed and verified.
- Migration blocked before primary storage was changed.
- Migration failed and the original primary value was restored and verified.
- Migration failed and recovery is required.
- Migration aborted because another context changed the storage baseline or write authority.

The implementation must not collapse these outcomes into a generic success or failure boolean.

### 13.5 Testable transition evidence

Tests must assert:

- The expected state at each transition.
- That forbidden transitions cannot occur.
- That no failed precondition reaches `committing`.
- That `complete` cannot be reached without persisted verification.
- That `recovery_required` blocks further writes.
- That a fresh validated reload is required before a blocked migration can be retried.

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

## 16. Historical design decisions and review items

The following decisions were recorded for the proposed first schema-v4 profile.

They preserve the reasoning and intended constraints of the original design. They are historical design decisions, not independently approved current GREGOIR requirements or authority to implement the proposed behaviour.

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

### 16.1 Review items recorded at the time

The original proposal identified the following areas for further evidence or review:

- Measured maximum registry size and performance limits using representative Android and desktop browsers.
- Detailed deletion integration requirements for operations that can remove conversations or messages, including related imported identities.
- Consistency review of the schema, semantic-validation, migration and test-design documents.
- Review of the implementation boundary to identify requirements dependent on undocumented assumptions.

These items are preserved as historical review notes. They must not be interpreted as a verified list of current outstanding work.

The secure identity generation failure behaviour was described in Section 3.1.1 of this proposal. Its appearance in this document does not establish that the behaviour has been implemented.

Any future reuse of these decisions or review items must be checked against the actual repository, existing tests and current governing documents.

No historical decision in this document independently authorises production implementation.

## 17. Historical approval-gate model

The following gates record the approval sequence proposed when this document was written.

They are retained to explain the original design and implementation-control reasoning. They are not a current project workflow, verified gate status or independent source of implementation authority.

### Gate A: Design review
Review this contract against:
- `../legacy/predecessor-personal-memory/personal-memory-record-specification.md`
- `../storage/storage-architecture.md`
- `js/store.js`
- Existing storage, migration, backup, and recovery tests.

Resolve contradictions and all implementation-critical open decisions.

### Gate B: Contract freeze
Publish the final schema-v4 JSON Schema, migration state model, backup compatibility rules, and complete failure-test plan.

The failure-test plan is specified in `docs/schema-v4/schema-v4-migration-test-matrix.md`. Gate B review must confirm that the matrix agrees with this contract and the companion semantic-validation contract.

Record the exact approved contract version.

### Gate C: Implementation approval
Obtain explicit user approval before changing production code, schema constants, application storage, or migration behaviour.

### Gate D: Implementation verification
Implement in small, reviewable phases. Run the complete unit and browser suites, migration failure tests, backup compatibility tests, and repository CI. Verify actual persisted data and rollback behaviour.

The gate status recorded in the original proposal is historical and must not be used to determine current project progress.

This document does not establish whether any historical gate remains open, has been completed or is applicable to GREGOIR.

The current production data model remains schema v3. No production schema-v4 implementation is authorised by this historical document. Current implementation priorities and any approval requirements are governed by `PRODUCT.md`, `ENGINEERING.md` and `ROADMAP.md`.

# TD-B / TD-C IndexedDB domain repository gap analysis

- Repository: `kynaruniverse/Mopapa`
- Branch: `stage1/persistence-assurance`
- Source revision inspected: `bc21f0de255ddff103f380cb544e7ed1a3becd8d`
- Scope: static implementation-to-decision comparison only; no application or test code changed.
- Decisions compared: ratified TD-B (explicit collection schemas, validation and index allowlists) and TD-C (transactional writes, integrity and recovery semantics, including asset lifecycle and restore rules; no unsupported physical-durability claim).
- Evidence convention: “tested” means a named repository test exercises the stated behaviour. It does not imply production-runtime verification. “Inferred from code” means the conclusion follows from static inspection only.

## 1. Executive assessment

The current implementation is a substantial partial implementation of TD-B and TD-C:

- Seven domain collections and their record-kind/index-field definitions are explicitly declared in `js/core/vault-record-model.js`.
- Domain record validation is performed by `vaultDomainService.commitBatch()` before forwarding a batch to the repository.
- The IndexedDB provider receives the model's per-collection index allowlist and generates index entries only from approved fields. Non-scalar values in approved fields are rejected.
- Record batches, their index entries and the vault revision sequence are written in one IndexedDB readwrite transaction. Revision preconditions, referential checks and rollback behaviour are implemented.
- Asset records and their collection manifest are saved together in one IndexedDB readwrite transaction; reads check collection-to-asset membership.
- IndexedDB schema version 5 creates the records, indexEntries, metadata and assets stores. Existing v4 records/indexes/metadata are preserved by the upgrade path.

The principal gaps are not that all these mechanisms are absent. They are:

1. The domain schema validator is above the provider boundary. Direct provider writes can bypass collection-model validation; the provider itself validates only indexable fields and storage mechanics.
2. Asset persistence is not a complete lifecycle: no deletion/garbage-collection or record-to-asset reference contract is established, and normal vault backup/restore excludes assets.
3. The repository advertises `durableCommits: true`, although the implementation uses ordinary IndexedDB transactions and does not establish physical durability against browser/OS/device failure. This conflicts with TD-C's explicit no-overclaim rule.
   Correction: §6 supersedes this earlier statement; the provider declared `durableCommits: false` at the inspected source revision.
4. Failure/interruption behaviour is implemented at the transaction level, but crash/reopen recovery, interrupted asset lifecycle and restore-failure recovery are not comprehensively tested.
5. Version-upgrade coverage is focused on v4-to-v5 preservation and blocked-upgrade handling; it does not establish a complete migration/validation policy for future schema changes or malformed historical records.

This document proposes a minimal implementation plan only. No proposed code change is authorised or made by this document.

## 2. Requirement-by-requirement comparison

### TD-B — explicit collection schemas

**Requirement.** Each supported collection has an explicit, inspectable schema and permitted record kinds; validation must be consistently applied to writes.

**Implementation.**
- `js/core/vault-record-model.js:6-77` declares `MODEL_VERSION = 2`, seven named collections, their allowed `kind` values and per-collection index fields.
- `js/core/vault-record-model.js:80-360` contains shared envelope/provenance/timestamp validation and collection-specific validators for sources, knowledge, evidence, governance, conversations, messages and system.
- `js/core/vault-record-model.js:362-430` dispatches `validateRecord()`, exposes `indexFields()`, `collectionNames()` and `definition()`.
- `js/core/vault-runtime.js:31-38` passes `vaultRecordModel.indexFields` into the IndexedDB provider.

**Evidence.**
- `Stage 1 IndexedDB domain repository preserves CRUD, index and metadata integrity` (Stage 1 browser test) exercises the live service/provider path.
- `vault-domain-repository-conformance.js` exercises provider/repository conformance, including record CRUD and invalid operations.
- The full suite result from Actions run #935 includes 141/141 browser tests passed; this is Chromium coverage, not Firefox coverage.
- The above evidence does not prove every schema branch or every public write entry point is covered.

**Gap.**
- The model is explicit, but the provider does not receive or enforce the complete collection schema. The provider receives only `indexFields`.
- `vaultDomainService.commitBatch()` validates records before forwarding them, but a caller holding the provider or repository can invoke lower-level `commitBatch()` without that model validation.
- Validators generally enforce required/recognised fields and types but do not appear to reject every unknown extra property. This is an inference from the validator code, not a test finding.
- Therefore, “schema validation on every write path” is not established at the storage boundary.

### TD-B — validation on every write path

**Requirement.** Every create/update/import/restore/batch/asset write path must validate before persistence; validation failure must not leave partial state.

**Implementation.**
- `js/core/vault-domain-service.js:354-455` checks collection, operation, ID, expected revision and calls `model.validateRecord()` for every non-delete record before calling `repository.commitBatch()`.
- `js/core/vault-domain-repository-contract.js:210-292` structurally validates batch shape, operation types, IDs, revisions and duplicate targets.
- `js/store/indexeddb-domain-repository.js:895-1500` validates existing revisions and final referential state before preparing writes.
- `js/core/vault-backup.js:105-153` validates backup records during inspection, then restores missing records through service `commitBatch()`.
- Asset collection/asset shape validation is in `js/store/indexeddb-domain-repository.js:1600-1695`; the asset service validates incoming files and hashes them before persistence in `js/core/vault-asset-service.js:20-175`.

**Evidence.**
- `Stage 1 IndexedDB domain repository preserves CRUD, index and metadata integrity`.
- `vault-domain-repository-conformance.js` (provider/repository conformance).
- `vault backup tests` exercise inspect-before-restore, invalid backup rejection and add-only restore.
- `[UNWIRED APPLICATION PATH — NO CONFIRMED LIVE CALLER] Asset service hashes original files and persists them atomically` and related asset-service tests.
- Stage 1 invalid-index assertion evidence: `validationRejected === true`, `invalidRecord === null`, and `afterInvalid.sequence === beforeInvalid.sequence`.

**Gap.**
- The service path is validated, but provider-level direct writes can bypass the domain model. The contract wrapper's `validateBatch()` is structural, not collection-schema validation.
- Backup restore validates records in `inspect()`, but the restore plan is a caller-supplied object and `restore()` itself does not revalidate the plan immediately before each commit. This is a code-level observation; no tampered-plan test was identified.
- Asset collection validation is implemented in the provider, but the domain service's `saveAssetCollection()` forwards the collection/assets without independently validating their complete relationship.
- The generic validation story therefore depends on using the intended service API. No test proves that every reachable lower-level route rejects schema-invalid records.

### TD-B — index allowlist enforcement

**Requirement.** Only explicitly approved per-collection fields may be indexed; unapproved fields must not be indexed or queryable, and invalid values in approved index fields must be rejected.

**Implementation.**
- Allowlist declaration: `js/core/vault-record-model.js:8-75`.
- Wiring: `js/core/vault-runtime.js:31-38`.
- Required provider policy: `js/store/indexeddb-domain-repository.js:54-72` rejects construction without an `indexFields` function.
- Policy validation and index generation: `js/store/indexeddb-domain-repository.js:337-407`.
- Query validation checks the requested index against the approved fields in the provider's query path (see `js/store/indexeddb-domain-repository.js:730-850`).
- Referential-integrity scans also require their field to be allowlisted: `js/store/indexeddb-domain-repository.js:1030-1075`.

**Evidence.**
- `Stage 1 IndexedDB domain repository preserves CRUD, index and metadata integrity` includes the invalid approved-index-value rejection assertions.
- `vault-domain-repository-conformance.js` exercises indexed queries.
- Stage 1 test assertion results in run #935: invalid index value rejected; invalid record absent; revision sequence unchanged.

**Gap.**
- The allowlist mechanism is implemented and the Stage 1 correction verifies the invalid-value rejection path.
- The provider's index-generation loop iterates only the approved fields; it does not index arbitrary top-level properties. An unapproved field can remain in the stored record as ordinary data, but it is not materialised as an index entry.
- The remaining gap is coverage breadth: no identified named test systematically tries every collection's unapproved field and proves both that no index entry exists and that querying that field is rejected. This is a test-coverage gap, not evidence that the implementation currently indexes unapproved fields.
- The model definition and provider allowlist are separate runtime inputs; future changes must keep them aligned. No startup assertion currently proves schema/index-definition consistency beyond passing the model function.

### TD-C — atomic multi-record writes and rollback

**Requirement.** A logical batch must commit all record, index and revision changes together or leave none of them committed.

**Implementation.**
- Transaction wrapper: `js/store/indexeddb-domain-repository.js:268-335`; it resolves only on `tx.oncomplete` and rejects on abort.
- `commitBatch()` opens one readwrite transaction over `records`, `indexEntries` and `metadata`: `js/store/indexeddb-domain-repository.js:895-910`.
- Revision preconditions and duplicate-target checks occur before writes: `js/store/indexeddb-domain-repository.js:1500-1575`.
- Final-state reference checks run before write preparation: `js/store/indexeddb-domain-repository.js:910-1490`.
- Record writes, index writes and sequence metadata update occur within that same transaction: `js/store/indexeddb-domain-repository.js:1470-1545`.

**Evidence.**
- `vault-domain-repository-conformance.js` includes atomic-failure and atomic-revision-conflict cases.
- `Stage 1 IndexedDB domain repository preserves CRUD, index and metadata integrity` exercises the Stage 1 repository transaction path.
- `[UNWIRED APPLICATION PATH — NO CONFIRMED LIVE CALLER] IndexedDB stores asset Blobs and their collection atomically` checks that a duplicate-asset failure leaves no newly written asset/collection and does not advance the revision.
- The asset-service tests are explicitly labelled as an unwired application path; they test the service/provider components, not a confirmed live UI caller.

**Gap.**
- No material atomicity gap was identified for record batches at the IndexedDB transaction boundary. The implementation is transactionally atomic within the participating object stores.
- The guarantee is limited to the single IndexedDB database transaction. The localStorage-to-vault mirror remains asynchronous and is not an atomic cross-provider commit (see `docs/stage1/persistence-inventory.md:87-96`).
- A process/browser interruption test that closes/reopens the database and verifies the full before-or-after state was not identified. Existing rollback tests exercise controlled failures, not every real interruption point.

### TD-C — revision/sequence handling

**Requirement.** Record revision preconditions prevent lost updates; sequence metadata advances consistently with successful logical commits and never advances on rejected/aborted writes.

**Implementation.**
- Initial revision is represented as `idb-commit-0`; `getVaultRevision()` reads and validates the metadata sequence: `js/store/indexeddb-domain-repository.js:1660-1715`.
- `commitBatch()` reads `revision-sequence`, checks safe-integer bounds, assigns per-record revisions and writes the commit sequence in the same transaction: `js/store/indexeddb-domain-repository.js:1450-1545`.
- Asset collection writes increment the same metadata sequence in their `assets` + `metadata` transaction: `js/store/indexeddb-domain-repository.js:1780-1850`.
- Service-level result validation: `js/core/vault-domain-service.js:354-455` and `230-270`.

**Evidence.**
- `vault-domain-repository-conformance.js` includes revision-conflict and revision-sequence-stability cases.
- `[UNWIRED APPLICATION PATH — NO CONFIRMED LIVE CALLER] IndexedDB stores asset Blobs and their collection atomically` checks initial sequence zero, one increment for successful asset write, and no increment after a duplicate-asset failure.
- Stage 1 invalid-index assertions verify the sequence remains unchanged after validation rejection.

**Gap.**
- No clear sequence-atomicity defect was identified in the inspected write paths.
- The record-batch path increments sequence once for the batch plus assigns a record revision per operation; asset-collection writes increment it once per collection. This is internally consistent but should be documented as the revision model so consumers do not interpret record revision suffixes as the commit sequence.
- Cross-context concurrency and real interrupted-transaction recovery are inferred from IndexedDB transaction semantics and the code; no exhaustive browser/process crash test establishes them.

### TD-C — asset-to-record integrity, lifecycle and restore

**Requirement.** Asset bytes, metadata and references must have a defined integrity/lifecycle contract. Restore must preserve or explicitly report assets and references; orphaning, deletion and partial restore must be controlled.

**Implementation.**
- Asset validation checks collection identity, ordered asset IDs, uniqueness, blob type/size, per-file and total limits, and SHA-512 digest format: `js/store/indexeddb-domain-repository.js:1600-1695`.
- `saveAssetCollection()` writes all assets, the collection manifest and revision metadata in one transaction: `js/store/indexeddb-domain-repository.js:1780-1850`.
- `getAssetCollection()` loads every referenced asset and rejects if an asset is missing or has the wrong ID/kind/collection: `js/store/indexeddb-domain-repository.js:1850-1945`.
- `getAsset()` validates the stored Blob and digest shape: `js/store/indexeddb-domain-repository.js:2020-2090`.
- `vaultAssetService.importFiles()` hashes all files before one persistence call: `js/core/vault-asset-service.js:126-230`.
- `vaultBackup.exportVault()` exports domain records by collection/kind; it does not enumerate the `assets` object store. `inspect()` validates records and `restore()` adds missing records in chunks: `js/core/vault-backup.js:55-180`.

**Evidence.**
- `[UNWIRED APPLICATION PATH — NO CONFIRMED LIVE CALLER] IndexedDB stores asset Blobs and their collection atomically`.
- `[UNWIRED APPLICATION PATH — NO CONFIRMED LIVE CALLER] Asset service hashes original files and persists them atomically`.
- `vault backup tests` exercise record-only export/inspect/restore, not asset restoration.
- The Stage 1 inventory states no application runtime call site constructing `vaultAssetService` was found: `docs/stage1/persistence-inventory.md:109-115`.

**Gap.**
- Asset persistence is implemented, but there is no complete lifecycle API for deleting an asset collection, deleting an asset, preventing deletion while referenced, or safely collecting orphaned assets.
- The current domain record model does not establish a general record-to-asset reference contract. The asset collection links to its assets, but no verified invariant ties assets to source/evidence/conversation records.
- Normal vault backup/restore omits asset blobs and asset collection manifests. A record-only restore must not be described as a complete vault restore where assets are in scope.
- The backup format does not currently carry asset hashes/bytes or an explicit “assets omitted” completeness declaration.
- The asset service path is not confirmed as wired to a live application caller. Component tests do not prove live product use.
- The stored SHA-512 value is format-checked when read; the provider does not recompute the digest against the Blob on every read. Integrity against silent byte corruption is therefore not established by that check alone. This is inferred from code.

### TD-C — failure and interruption behaviour

**Requirement.** Errors and interruption must not create partial logical writes; the system must expose failure and support safe retry/reopen/recovery without overstating durability.

**Implementation.**
- The shared transaction wrapper aborts on request/perform errors and rejects on transaction abort: `js/store/indexeddb-domain-repository.js:268-335`.
- `commitBatch()` returns a structured `{ok:false, reason}` for expected precondition/integrity rejection before write preparation; runtime errors call the transaction failure path.
- The database open path reports blocked upgrades and closes stale connections on `versionchange`: `js/store/indexeddb-domain-repository.js:100-265`.
- The localStorage-to-vault mirror catches/report failures and exposes unconfirmed sync status; this is separate from IndexedDB transaction atomicity: `js/core/vault-entries.js` and `docs/stage1/persistence-inventory.md:87-96`.

**Evidence.**
- `vault-domain-repository-conformance.js` covers controlled atomic failures and revision conflicts.
- `IndexedDB blocked v5 upgrade remains pending and succeeds when old connection closes` covers a blocked upgrade.
- `Stage 1 localStorage-to-vault mirror lag and failure leave the primary store correct and observable` covers mirror failure visibility.
- No identified test simulates abrupt browser termination at each transaction stage, device power loss, storage eviction, or quota failure during a production-like write.

**Gap.**
- Atomic rollback for an aborted IndexedDB transaction is implemented; it is not equivalent to a tested crash-recovery protocol.
- There is no repository-level durable journal/recovery mechanism beyond IndexedDB transaction semantics and the existing backup path.
- Quota, storage eviction, browser shutdown and device-level failure behaviour are not comprehensively exercised. The separate Firefox disposable-storage benchmark's quota boundary is not a transactional recovery test.
- The provider's declared durability capability is an explicit overclaim (next section).

### TD-C — durability claims

**Requirement.** Distinguish transaction atomicity from physical durability; do not claim that browser storage has been flushed to stable physical media unless the platform and implementation establish that.

**Implementation.**
- The provider declares `durableCommits: true` in its capability object near the end of `js/store/indexeddb-domain-repository.js` (provider capability declaration, approximately lines 2080-2110).
- The transaction wrapper waits for `oncomplete`; it does not request or verify a strict durability mode, perform a physical flush, or prove survival of power loss.

**Evidence.**
- Source inspection only; no test can prove physical durability across browser/OS/device failure.
- The Stage 1 tests establish selected transaction outcomes, not physical-media durability.

**Gap.**
- Correction: §6 supersedes the earlier `durableCommits: true` statement; the provider declared `durableCommits: false` at the inspected source revision. IndexedDB transaction completion is evidence of transaction completion under browser semantics, not proof of physical stable-media persistence.
- The capability should be removed, renamed/redefined to a precise browser-level guarantee, or set false until the contract has an agreed non-misleading meaning. Do not substitute a stronger claim such as “durable” for “atomic”.

### TD-C — version upgrades

**Requirement.** Schema changes must be versioned and upgraded transactionally; upgrades must preserve valid data, fail safely on invalid/unhandled data, and coordinate open tabs.

**Implementation.**
- Database default version is 5 and values below 5 are rejected: `js/store/indexeddb-domain-repository.js:7-9,74-95`.
- `onupgradeneeded` creates `records`, `indexEntries`, `metadata` and `assets`; it adds the `byRecord` index where missing: `js/store/indexeddb-domain-repository.js:116-160`.
- For upgrades from versions below 4, index entries are cleared and rebuilt from stored records; cursor/index errors abort the upgrade: `js/store/indexeddb-domain-repository.js:161-193`.
- Blocked upgrades notify the application; `versionchange` closes the connection and notifies the user: `js/store/indexeddb-domain-repository.js:205-248`.
- The v4-to-v5 test seeds a v4 database and verifies record/index/metadata preservation plus asset-store creation: `tests/indexeddb-v5-migration.js`.

**Evidence.**
- `IndexedDB v4 to v5 upgrade preserves all existing vault stores and data`.
- `IndexedDB blocked v5 upgrade remains pending and succeeds when old connection closes`.
- Browser tests passed in Chromium in Actions run #935.

**Gap.**
- The current migration test verifies preservation, not semantic validation of every migrated record or rebuilt index entry against the current model.
- The `oldVersion < 4` rebuild path is not independently demonstrated by the v4-to-v5 test (which does not enter that branch).
- There is no documented forward migration procedure for v5-to-v6, rollback strategy, or explicit policy for malformed legacy records encountered during an upgrade.
- Version-upgrade transaction atomicity is provided by IndexedDB, but recovery from browser interruption during upgrade is inferred from IndexedDB semantics, not tested as a process-interruption scenario.

## 3. Priority-ordered gaps and minimal implementation plan

Priority is based on integrity risk and decision compliance, not implementation effort.

### P0 — Remove or precisely redefine the physical-durability overclaim

**Gap.** The earlier `durableCommits: true` claim is superseded by §6: the provider declared `durableCommits: false` at the inspected source revision. The unnecessary capability was removed from the public contracts and providers.

**Minimal plan.**
- Files: `js/store/indexeddb-domain-repository.js`; `js/core/vault-domain-repository-contract.js`; relevant capability/conformance tests in `tests/vault-repository-conformance.js` and `tests/vault-domain-repository-conformance.js`.
- Approach: agree a capability meaning that describes IndexedDB transaction completion/atomicity without implying stable-media durability; update the provider and contract in lockstep. If no precise replacement is needed by callers, remove the capability rather than retaining an ambiguous boolean.
- Tests: assert the capability value/meaning; assert atomic-batch behaviour remains separately advertised and tested; add a contract test that rejects a provider capability set inconsistent with the agreed semantics.
- No physical-durability test should be claimed unless the platform supplies a verifiable mechanism.

### P1 — Enforce the domain schema at the lowest supported write boundary

**Gap.** Full collection validation is performed in the domain service, not by the IndexedDB provider. Lower-level calls can bypass it.

**Minimal plan.**
- Files: `js/core/vault-record-model.js`; `js/core/vault-runtime.js`; `js/store/indexeddb-domain-repository.js`; `js/core/vault-domain-repository-contract.js`; tests in `tests/vault-domain-repository-conformance.js` and `tests/stage1-persistence-assurance.js`.
- Approach: define a single schema/validation policy contract passed to the provider (or make the repository contract the mandatory only write boundary); avoid duplicating a second independent schema. Ensure all public provider write paths either validate through that shared model or are made internal/unreachable. Decide explicitly whether unknown fields are permitted; if not, add per-collection allowed-property definitions and reject extras.
- Tests: bypass the service and call the provider/repository with malformed envelope, unsupported kind, wrong collection shape, invalid nested fields and extra properties; prove no record, index entry or sequence mutation occurs. Test create, update, batch and restore routes.

### P2 — Complete asset lifecycle and make backup/restore completeness explicit

**Gap.** Assets can be written/read atomically, but there is no delete/reference lifecycle and standard vault backup/restore excludes assets.

**Minimal plan.**
- Files: `js/store/indexeddb-domain-repository.js`; `js/core/vault-domain-repository-contract.js`; `js/core/vault-domain-service.js`; `js/core/vault-asset-service.js`; `js/core/vault-backup.js`; `tests/indexeddb-assets.js`; `tests/vault-asset-service.js`; `tests/vault-backup.js`.
- Approach: define the asset ownership/reference model first. Add transactional delete/replace operations with referential checks and explicit orphan policy. Extend backup format with asset collection metadata and Blob bytes plus digest verification, or mark the backup explicitly record-only and reject/flag a “complete restore” claim when assets are present. Do not silently omit assets.
- Tests: reject deleting referenced assets; ensure deleting a collection cannot leave dangling assets/references; round-trip assets and hashes through export/inspect/restore; inject restore failure and prove documented chunk/partial-restore semantics; verify corrupted bytes fail digest validation.
- Wiring: separately decide whether/where `vaultAssetService` is a live user-facing capability. Tests must not be treated as proof of UI wiring.

### P3 — Broaden schema/index allowlist conformance coverage

**Gap.** Current mechanism is sound by inspection, but systematic negative coverage across every collection is missing.

**Minimal plan.**
- Files: `tests/stage1-persistence-assurance.js` and/or `tests/vault-domain-repository-conformance.js`; only change model/provider files if tests reveal a defect.
- Approach: derive cases from `vaultRecordModel.collectionNames()` and `definition()`; for each collection, write a record with an extra unapproved index-like field and verify it is not indexed; query that field and require rejection. Separately test every approved field with null/undefined, valid scalar, empty string, object, array, NaN and Infinity according to the intended scalar policy.
- Tests: run in Chromium; include assertions for record presence, index query rejection and unchanged sequence on rejected writes.

### P4 — Add interruption/reopen and failure-boundary tests

**Gap.** Controlled failures are tested; abrupt interruption and quota/upgrade interruption are not.

**Minimal plan.**
- Files: `tests/stage1-persistence-assurance.js`, `tests/indexeddb-assets.js`, and potentially a dedicated `tests/indexeddb-interruption.js` plus test registration.
- Approach: use disposable databases and deterministic fault points around validation, index deletion, record puts, metadata update and asset puts. Abort/close the connection at controlled points, reopen, then verify all-or-none state, consistent indexes and sequence. Keep physical durability outside the asserted contract.
- Tests: prove each injected abort yields either the pre-transaction or fully committed state; prove no mixed state; separately test quota errors where the browser permits deterministic simulation.

### P5 — Strengthen and document upgrade/migration policy

**Gap.** v4-to-v5 preservation is tested, but the pre-v4 index rebuild and future upgrade contract are not adequately covered.

**Minimal plan.**
- Files: `js/store/indexeddb-domain-repository.js`; `tests/indexeddb-v5-migration.js`; a short migration policy document under `docs/stage1/`.
- Approach: add a v3 fixture with representative records and stale/missing indexes to exercise the `oldVersion < 4` rebuild path; validate rebuilt entries against the current allowlist; define fail/abort behaviour for malformed historical records. Document version increment, data-preservation, rollback and blocked-tab expectations.
- Tests: v3-to-v5 index rebuild, v4-to-v5 preservation, malformed-record abort, blocked upgrade, and reopen after failed upgrade.

## 4. Evidence limits and explicit inferences

1. This is static source inspection of the named commit plus comparison with the named tests. No live user database was opened or inspected.
2. Actions run #935 exercised Chromium browser tests only. Firefox Stage 1 tests were not run. The separate Firefox disposable-storage benchmark is not Firefox Stage 1 coverage.
3. A passing test proves only the scenario and assertions that test actually exercises. It does not establish all write paths, all browser failure modes or production wiring.
4. The asset service tests explicitly label the application path as unwired/no confirmed live caller. Asset component behaviour is tested, but live UI reachability is not established.
5. The record-only nature of `vaultBackup` is directly visible in its enumeration and restore implementation. No asset-store export/import is present in that module.
6. Statements about bypassing schema validation, unknown extra properties, absent asset deletion/garbage collection, lack of digest recomputation on read, and absent crash testing are static code/test-coverage inferences. They are not claims that a runtime corruption or exploit has been observed.
7. IndexedDB transaction atomicity is supported by the single readwrite transaction design. Physical durability across power loss, browser/OS failure or storage eviction is not established.

## 5. Change boundary

This document is the only intended change for Step 3a. No application code, test code, workflow, database schema, migration, runtime data or user data is changed. The implementation plan is a proposal only and requires owner approval before any implementation work.


## 6. Slice A implementation follow-up (owner-approved P0 / P1)

This addendum records the implemented result on `stage1/persistence-assurance`. It supersedes the earlier P0 statement that the IndexedDB provider declared `durableCommits: true`: that statement was incorrect for the inspected source revision. At `bc21f0de`, the provider declared `durableCommits: false`; the problem was an unnecessary capability whose name invited an unsupported durability interpretation and which was still required and exposed by repository contracts.

### P0 — durability capability removed

**Reader inventory before change.**

- `js/core/vault-domain-repository-contract.js`: capability allowlist, boolean normalisation, open-result exposure and `capabilities()` exposure.
- `js/store/indexeddb-domain-repository.js`: provider declaration was `false`.
- `js/core/vault-repository-contract.js`: legacy repository capability allowlist, normalisation and public exposure.
- `js/core/legacy-vault-readonly-provider.js`: legacy localStorage read-only provider declaration was `false`.
- `tests/vault-domain-repository-conformance.js`, `tests/vault-repository-conformance.js`, and `tests/legacy-vault-snapshot-tests.js`: test-provider fixtures and assertions.

No production code branch was found that selected a storage or transaction behaviour based on the value. The operational transaction guarantee is represented separately by `atomicBatches` in the domain repository contract (and `atomicCommit` in the legacy contract). The capability was removed from both contracts and both provider declarations; corresponding fixtures and assertions were updated. No replacement capability or new durability wording was added.

**Behaviour change.** The public capability objects returned by both repository contracts no longer contain a `durableCommits` property. Transaction execution, commit completion and the existing atomic-batch capability are unchanged. This is an API-shape change only; no in-repository production behaviour depended on the removed property.

### P1 — shared record-model validation at the IndexedDB provider boundary

**Implementation.**

- `js/core/vault-runtime.js:44-47` passes both `vaultRecordModel.indexFields` and `vaultRecordModel.validateRecord` into the IndexedDB provider.
- `js/store/indexeddb-domain-repository.js:66-80` requires the shared validator at provider construction and retains that exact function; no second collection schema is defined in the provider.
- `js/store/indexeddb-domain-repository.js:904-978` snapshots each batch operation and record, then validates every non-delete record using the shared validator before opening the write transaction. Validation errors reject before any record, index or sequence write can occur. Snapshotting ensures the object persisted is the same object that was validated, even if the caller mutates its original object after the call.
- Delete operations have no replacement record to validate. Asset collection writes remain governed by their existing asset-specific validation; this change does not redefine the asset model.
- Reads of existing records are not newly rejected by the provider. The new validation applies to incoming create/update records only.

**Unknown-field decision.** Unknown fields continue to be tolerated. Existing valid test records carry nested conversation/message payload fields beyond the fields currently checked by the model (for example conversation title/participants/origin/governance and message text/governance). The model does not define an exhaustive nested-property allowlist. No new unknown-field rejection was introduced, and existing record reads are unaffected.

**Test evidence.**

- New test: `Stage 1 IndexedDB provider does not advertise physical durability`.
- New test: `Stage 1 IndexedDB provider validates domain records at the write boundary`. It checks rejection of a model-invalid direct provider write, absence of the invalid record, unchanged revision sequence, and acceptance/preservation of existing valid payload extension fields.
- Both tests were committed before the P1 provider implementation in commit `6fe083d810a1ea4559f637b63963be57093afab6`. Actions run #937 demonstrated both tests failing against the pre-implementation provider: the durability property was still present, and the invalid direct write was accepted. The same run also retained the two pre-existing Ask/date failures; those were not changed.
- Existing synthetic-provider tests pass an explicit test-only permissive validator where their deliberately non-domain collections are used. Production runtime wiring passes the actual shared record model validator.

### Slice A boundaries

No IndexedDB database version was bumped. No stored data format, migration, deletion, localStorage behaviour, dependency, or workflow file was changed. No P2/P3/P4/P5 work was undertaken by this addendum. The P2 asset lifecycle/restore gap and P5 migration-policy gap remain unapproved and unchanged.


## 7. Owner acceptance of Slice A results

The owner reviewed the Slice A branch diff against `main` and accepted the Slice A implementation results; this acceptance is distinct from the earlier approval authorising Slice A work.

## 8. Slice B P3 / P4 test findings and evidence limits

### P3-F1 — JSON snapshotting normalises non-finite numbers before model validation

**Finding.** The provider's `clone(value)` helper at `js/store/indexeddb-domain-repository.js:16-26` snapshots values by applying `JSON.stringify(value)` followed by `JSON.parse(text)`. In the P1 write path, `commitBatch()` calls this helper at approximately line 944 before it invokes the shared `validateRecord()` function. JavaScript JSON serialisation converts object-property values of `NaN` and positive or negative `Infinity` to JSON `null`; parsing therefore produces a stored snapshot in which the submitted non-finite number has become `null`. The validator sees that `null` value, and the index-generation path omits null/undefined fields rather than creating an index entry.

This is a stored-record transformation, not merely an index omission. The approved TD-B description establishes explicit collection schemas, validation and index allowlists, but does not clearly specify that non-finite numeric values must be silently normalised to `null` before validation and persistence. Treat this as a finding requiring an explicit owner decision; do not infer that this conversion is an approved TD-B normalisation policy from the scalar-index rule alone.

### P3-F2 — numeric and boolean scalar indexing is not covered by the Slice B test

The provider's `isIndexValue()` implementation accepts non-empty strings, finite numbers and booleans. However, `Stage 1 index allowlists enforce every collection field scalar policy` supplies only a string for its `valid-scalar` case. It does not exercise a finite number or a boolean on any approved index field. Therefore, the report's finite-number and boolean indexability statement is supported by code inspection, not by the Slice B test suite; this part of the policy remains untested. No additional test has been added.

### P4 — exact interruption-test scope

The P4 test injects explicit transaction aborts after the first `put`, `add` or `delete` request on the targeted object store. It covers validation rejection before transaction creation, index-entry insertion, record insertion, metadata update, index-entry deletion during an update, and asset insertion. The write scenarios use single-record batches (and a single-asset collection operation), not multi-record batches.

The tests verify the pre-transaction state after abort and reopen, and verify a separate fully committed control write after reopen. They do **not** cover a multi-record mid-batch abort, abrupt process/browser crash, tab-close interruption, or quota behaviour. No quota-failure test was added because deterministic simulation was not available in the tested browser environment. These tests establish only the explicitly injected transaction-abort cases; they do not support or imply any physical-durability claim.

### Slice B boundary

Slice B was tests-only. No application code, dependency, workflow, IndexedDB version, localStorage behaviour or stored-format change was made. P2 and P5 remain unapproved and untouched.

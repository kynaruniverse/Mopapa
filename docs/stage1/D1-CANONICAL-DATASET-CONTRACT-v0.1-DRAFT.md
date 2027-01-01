# D1 — Canonical Dataset Contract v0.1

**DRAFT — NOT OWNER-APPROVED**

- Repository: `kynaruniverse/mopapa`
- Target branch: `stage1/persistence-assurance`
- Status: design proposal only; no implementation authority is conferred.
- Date: 1 January 2027
- Data examples: synthetic only. This repository is public.

## 1. Purpose and decision boundary

This document proposes the contract for one canonical GREGOIR dataset: its ownership, object-store responsibilities, keys, revisions, query/index rules, snapshots, staged replacement and multi-tab write authority.

The owner has selected **Option C — one canonical IndexedDB database — as the target direction**. That is a direction for architecture, **not authorisation to implement**, migrate, cut over, retire localStorage, change a database version, or change any stored schema. This document leaves the unresolved sub-decisions to the owner.

The contract distinguishes:

- **Observed facts** — behaviour present in the source at the cited branch revision.
- **Proposed contract** — design requirements for a future implementation, not claims about current behaviour.
- **Owner decisions required** — choices that remain open and are not made by this document.

## 2. Observed current persistence topology

### 2.1 Three live/candidate persistence paths

1. **Primary application state is localStorage.** The application store uses the `gregoir.v1` key and its in-memory state includes entries, learned data, custom rooms, Ask learning, conversations and messages. The store is constructed through the localStorage adapter. [`js/store.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store.js#L1-L25); [`js/store/storage-adapter.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store/storage-adapter.js#L1-L47)

2. **The domain vault is a separate IndexedDB database.** Its current default name is `gregoir-domain-vault`, version 5. It creates `records`, `indexEntries`, `metadata` and `assets` object stores. [`js/store/indexeddb-domain-repository.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store/indexeddb-domain-repository.js#L1-L7); [object-store creation](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store/indexeddb-domain-repository.js#L120-L166)

3. **The conversation archive is another IndexedDB database, but is not the active archive provider.** Its default name is `gregoir-archive-v1`, version 1, with `conversations`, `messages` and `metadata` stores. The production persistence boundary reports `legacy-localstorage` as active and `indexedDBActive: false`. [`js/store/archive-repository.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store/archive-repository.js#L1-L5); [archive stores](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store/archive-repository.js#L130-L190); [`js/store/archive-persistence-boundary.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store/archive-persistence-boundary.js#L65-L100)

The startup code creates an archive-repository candidate and passes it to the boundary; that does not make it active. The portable-export path separately creates a uniquely named temporary archive database. [`js/main.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/main.js#L42-L105)

### 2.2 Existing domain record model

The current domain model declares seven collections: `sources`, `knowledge`, `evidence`, `governance`, `system`, `conversations` and `messages`. It also declares per-collection record kinds and index-field allowlists. [`js/core/vault-record-model.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/core/vault-record-model.js#L1-L65)

The current domain provider stores a record envelope keyed by collection and ID, with a separate index-entry store. Its transaction wrapper resolves on IndexedDB transaction completion and rejects on abort/error. [`js/store/indexeddb-domain-repository.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store/indexeddb-domain-repository.js#L275-L325)

### 2.3 Current copies of conversation and message data

The same conceptual conversation/message data currently appears in more than one persistence representation:

- The application store's `gregoir.v1` state contains `conversations` and `messages`. [`js/store.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store.js#L10-L25)
- The separate archive database has dedicated `conversations` and `messages` stores. [`js/store/archive-repository.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store/archive-repository.js#L141-L176)
- The domain record model also defines `conversations` and `messages` collections. [`js/core/vault-record-model.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/core/vault-record-model.js#L37-L64). The conversation-record importer writes conversation and message records to those collections in a domain batch. [`js/core/vault-conversation-records.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/core/vault-conversation-records.js#L89-L164)
- The application-to-domain mirror has an `archive` section alongside `customRooms`, `ask` and `learned`; the mirror's own comment says the application copy stays in charge. [`js/core/vault-entries.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/core/vault-entries.js#L1-L15); [mirror and recovery paths](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/core/vault-entries.js#L90-L239)

These are observed representations, not a statement that all are synchronised or mutually consistent at every instant. The localStorage-to-domain mirror is queued and asynchronous after the primary save; it is not a cross-provider atomic transaction. [`js/core/vault-entries.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/core/vault-entries.js#L119-L239)

## 3. Proposed canonical database and object-store contract

The following is a proposed logical contract for the target single database. Exact physical key paths and whether conversation/message records use the general record store or dedicated stores remain owner decisions in §10.

| Object store | Proposed responsibility | Key / index contract |
|---|---|---|
| `records` | Canonical structured records for domain and application collections. | Dataset-scoped primary key; logical uniqueness on `(datasetId, collection, id)`. |
| `indexEntries` | Explicit, materialised index entries derived only from the model's approved index fields. | Dataset- and collection-scoped index key; secondary lookup by `(datasetId, collection, id)` for replacement/deletion. |
| `assets` | Original binary payloads (Blob) plus validated metadata/ownership descriptors. | Dataset-scoped asset ID; descriptor references are dataset-local. |
| `metadata` | Dataset manifest, schema/data-model versions, dataset revision, migration state, archive/source manifests and restore-stage state. | Dataset-scoped metadata key; a reserved global namespace may hold the active-dataset pointer if this layout is selected. |
| `conversations` / `messages` (optional alternative) | Dedicated canonical archive collections if the owner chooses not to represent these records in `records`. | Dataset-scoped IDs; message-to-conversation index. Must not coexist as a second independently writable canonical copy. |
| `registry` (optional alternative) | Small global registry when datasets use separate databases. | One active-dataset pointer plus a controlled dataset inventory; located in a separate registry database. |

**Required invariants**

1. A dataset has one stable `datasetId`, one declared data-model/schema version, and one current revision.
2. Every durable record, index entry, asset, dataset manifest, migration-state or restore-stage mutation is owned by a repository operation. UI modules and feature services do not write object stores directly.
3. A write transaction validates the complete operation set before mutation; record writes and their derived index entries commit or abort together.
4. Index entries are derived data. They are never authoritative; rebuild/reconciliation must be possible from canonical records and the approved index allowlist.
5. Asset bytes and the metadata that makes them addressable must have an explicit lifecycle and referential policy. A record must not silently point to a missing asset, and a deletion must not silently strand an asset.
6. No two writable stores may independently claim to be canonical for the same logical conversation, message, application entry or asset.
7. Unknown record properties and historical records must follow an explicit compatibility policy. The new write contract must not cause existing records to be rejected merely because they are read; any read-time validation/recovery policy requires a separate owner decision.
8. Transaction completion is the commit boundary exposed to callers. It is not a claim of physical stable-media durability.

## 4. Dataset key layout alternatives

The owner selected one canonical database as the target, but the internal dataset-isolation layout remains open.

### Option A — dataset-scoped keys in one database

All datasets share the same database and object stores. Keys and indexes include `datasetId`, for example:

- `records`: `[datasetId, collection, id]`
- `indexEntries`: `[datasetId, collection, index, valueKey, id]`
- `assets`: `[datasetId, assetId]`
- `metadata`: `[datasetId, metadataKey]`

**Effects**

- **Queries:** every query is explicitly scoped by `datasetId`; prefix/range queries can use compound keys. Cross-dataset search can query the same stores, but must still state whether it is allowed.
- **Indexes:** one set of index definitions serves all datasets. Index entries must include dataset scope so identical IDs or values in different datasets cannot collide.
- **Deletion:** deleting one dataset requires bounded deletion of its records, index entries, assets and metadata. A single database-level delete is not available for one dataset; a dataset deletion must not remove other datasets.
- **Quota:** all datasets and staging data share the same origin quota and database. This does not create additional browser quota.
- **Upgrades:** one IndexedDB version upgrade changes the shared schema once, but it may affect every dataset. Existing connections across tabs can block it.

### Option B — one IndexedDB database per dataset plus a small registry pointer

A small registry database stores the active dataset ID, database name and a dataset inventory. Each dataset has its own database with unscoped keys such as `[collection, id]`.

**Effects**

- **Queries:** ordinary active-dataset queries open only the selected database. Cross-dataset queries, backup or comparison must enumerate and open multiple databases; no single index spans them.
- **Indexes:** each database has its own copy of the same index definitions. A schema upgrade must be applied to every database, potentially lazily or through an explicit upgrade sweep.
- **Deletion:** deleting a dataset can delete its database after all connections close. Registry cleanup and orphan-database recovery are required.
- **Quota:** databases still share the same browser-origin quota. Separate databases do not provide separate quota pools or extra storage.
- **Activation:** a replacement dataset is built and verified first, then the registry pointer is changed. The pointer update and the dataset contents cannot be committed in one cross-database IndexedDB transaction; recovery must handle an orphaned staged database or a pointer that refers to a missing database.

**Recommendation (not a decision): Option A.** Dataset-scoped keys in one database make cross-collection transactions, one revision boundary, global queries and one schema-upgrade path easier to reason about. Option B has a simpler whole-database deletion boundary but introduces registry coordination, multi-database upgrade fan-out and a cross-database activation boundary. The owner must choose.

## 5. Conversation/message canonical ownership alternatives

The current source has multiple representations (§2.3). The target must designate one authoritative representation and make every other copy either a migration source, a verified export projection, or a rebuildable cache.

- **Option 1 — domain `records` are canonical (recommended).** Store conversation and message records in the existing domain-model collections; retire the separate archive stores as independent writers after a separately approved migration/cutover. The legacy `gregoir.v1` arrays and mirrored `archive` section become migration/recovery inputs only. This aligns with the existing seven-collection model and the current domain conversation importer. It requires a defined mapping between existing archive objects and domain record envelopes.
- **Option 2 — dedicated `conversations` and `messages` stores are canonical.** Keep these as dedicated stores inside the one canonical database; define all other domain records as references/projections rather than duplicate full conversation/message records. The domain record model and Portable Archive collection mapping would need an explicit decision about how they refer to these stores.
- **Option 3 — source records are canonical.** Represent imported conversations and messages only as source/evidence records, with typed relationships and provenance. Dedicated archive stores and parallel conversation/message collections become non-canonical. This has the largest effect on archive-specific ordering, message lookup and import semantics.

**Recommendation (not a decision): Option 1.** It uses the existing domain collection contract and avoids retaining a second full archive repository. It must not be adopted without owner approval of the mapping, source fidelity, ordering, retention and restore semantics. No option is selected here.

## 6. Revision and transaction contract

### 6.1 Proposed rule

Each dataset has a monotonically increasing integer revision, stored in `metadata`. **Every writer increments that dataset revision exactly once in the same readwrite transaction as its data changes.** This includes:

- create/update/delete of any record;
- index-entry creation, replacement or deletion;
- asset and asset-collection writes, replacements and deletions;
- manifest and dataset metadata changes;
- migration/bootstrap changes;
- restore-stage writes and final dataset activation where the dataset's content/state changes.

A rejected operation or aborted transaction does not advance the revision. A read does not advance it. If a batch touches one dataset, it advances that dataset's revision once, not once per record. A cross-dataset transaction should be prohibited unless a separate multi-dataset revision contract is approved.

### 6.2 Existing behaviour (not yet this contract)

The current domain provider maintains a `revision-sequence` metadata value in the same transaction as record/index batch writes and asset-collection writes. It returns a commit revision for those operations. [record batch sequence/write](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store/indexeddb-domain-repository.js#L1536-L1628); [asset sequence/write](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store/indexeddb-domain-repository.js#L1868-L1930)

That is not yet a demonstrated revision contract across the separate archive database, the localStorage application store, all dataset metadata and every possible writer. The current archive repository has its own transaction wrapper and object stores; the application store writes through localStorage. [archive transaction](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store/archive-repository.js#L200-L325); [application save path](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store.js#L1680-L1775)

### 6.3 Commit semantics

Repository write Promises resolve only after the IndexedDB transaction's `complete` event. A caller must not display “saved” before that Promise resolves. The contract promises transaction-level atomicity for the declared stores, not a physical flush to stable media or survival of browser eviction, OS failure or power loss. The current provider's transaction wrapper already resolves on `oncomplete`. [`js/store/indexeddb-domain-repository.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store/indexeddb-domain-repository.js#L275-L325)

## 7. Snapshot and export consistency

A portable snapshot must describe one committed dataset revision even while the application is active.

**Proposed revision-checked snapshot protocol**

1. Open one readonly IndexedDB transaction spanning every object store included in the snapshot.
2. Read the dataset revision and all canonical records, metadata and asset descriptors/Blob references in that same transaction.
3. Allow that transaction to complete and close it. Do not keep an IndexedDB transaction open while hashing or serialising large Blob contents.
4. Hash immutable Blob references outside the transaction using incremental SHA-512 or bounded chunking.
5. Open a second readonly transaction and read the dataset revision again.
6. If the revision is unchanged, accept the snapshot as consistent at the captured revision. If it changed, discard the candidate and retry.
7. Use a bounded retry policy (recommended: three attempts with short backoff and cancellation). If the dataset keeps changing, fail with a specific `dataset-changing` result. Never emit a partial or falsely consistent archive.

This protocol depends on every writer obeying §6.1. A write path that bypasses the revision increment invalidates the consistency proof.

## 8. Staged restore, storage headroom and quota failure

Large restores should not replace the active dataset in place. They should build a separately identified staging dataset, validate it, then change the active pointer only after the staged dataset is complete.

Approximate peak origin storage is:

`D + N + I + M`

where:

- `D` = current active dataset;
- `N` = incoming replacement dataset;
- `I` = temporary/staging data and intermediate payloads;
- `M` = index, metadata and transaction overhead.

For a replacement approximately the same size as the existing dataset, peak demand can approach twice the current dataset plus staging/index/metadata overhead. The selected backup file on the user's filesystem is not itself counted as origin storage unless the application copies it into origin storage.

**Proposed failure semantics**

- `navigator.storage.estimate()` may be used as a preflight warning only; it is not a quota reservation.
- A quota failure aborts the current transaction. It must not change the active-dataset pointer.
- An incomplete staging dataset is marked incomplete where possible and is never exposed as active.
- Cleanup is explicit and retryable; the existing active dataset remains untouched.
- The UI reports that restore did not complete and does not report success.
- Deleting the old dataset after successful activation is a separate owner-authorised operation, not an automatic side effect of restore.

With Option B in §4, the same origin-quota limit applies even though old and new datasets are in different databases.

## 9. Ownership, tabs and caches

### 9.1 Proposed ownership rules

- One tab holds the exclusive application write lease. All other tabs are read-only.
- Only the owner tab may initiate durable writes, migrations, imports, restore activation or dataset deletion.
- The repository remains the final integrity boundary: optimistic per-record revisions, dataset revision checks and IndexedDB transaction atomicity apply even when a caller has the owner lease.
- A feature module may hold a derived in-memory view, but it may not become a second persistence authority.
- No dirty cache is flushed from `beforeunload`. A pending transaction may abort if a tab closes; callers must await transaction completion before acknowledging a save.
- An in-memory cache is updated only after a committed write and invalidated/refreshed after a failed write or observed dataset-revision change.

### 9.2 Observed tab coordination

Startup currently requests the exclusive Web Lock `gregoir-active-tab` with `ifAvailable: true`; a tab that does not acquire it starts read-only, and browsers without Web Locks also start read-only. [`js/main.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/main.js#L915-L955)

The domain repository handles blocked database upgrades and `versionchange` by notifying the page and closing its connection. [`js/store/indexeddb-domain-repository.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store/indexeddb-domain-repository.js#L200-L248)

### 9.3 Proposed coordination additions

Retain the single-owner Web Locks model. Add BroadcastChannel messages for revision-changed, restore-started/completed, dataset-activated, upgrade-required and owner-closed events. Broadcast messages are notifications only: a receiving tab must re-read the authoritative database revision and active pointer before refreshing or changing its state. The Web Lock, not BroadcastChannel, grants write authority.

## 10. Owner decisions required

No option below is selected by this draft.

1. **Dataset layout**
   - A. Dataset-scoped keys in one database.
   - B. One database per dataset plus a small registry database.
   - **Recommendation:** A, for shared transaction, revision, query and upgrade semantics.

2. **Canonical conversation/message representation**
   - 1. Domain `records` collections.
   - 2. Dedicated `conversations` and `messages` stores inside the canonical database.
   - 3. Source/evidence records only.
   - **Recommendation:** 1, subject to explicit mapping and preservation rules.

3. **Object-store layout**
   - A. `records`, `indexEntries`, `assets`, `metadata`, with conversation/message collections in `records`.
   - B. Same core stores plus dedicated `conversations`/`messages` stores.
   - C. A different owner-specified split.
   - **Recommendation:** A if decision 2 selects option 1.

4. **Dataset revision scope**
   - A. One revision per dataset, incremented once per committed transaction.
   - B. Per-store/per-collection revisions plus a separate dataset revision.
   - **Recommendation:** A as the minimum coherent snapshot boundary.

5. **Active-dataset pointer**
   - A. A global metadata record in the single database.
   - B. A separate registry database.
   - **Recommendation:** A with dataset-scoped keys; B only if decision 1 selects separate databases.

6. **Asset lifecycle**
   - A. Assets are dataset-owned and deletions are reference-checked and transactional.
   - B. Assets are immutable and retained until explicit whole-dataset deletion.
   - C. Another owner-defined reference/garbage-collection policy.
   - **Recommendation:** A, with no automatic deletion until references and recovery semantics are defined.

7. **Write ownership and tab coordination**
   - A. Retain exclusive Web Lock owner tab, add BroadcastChannel notifications and authoritative revision re-reads.
   - B. Permit multi-writer tabs using only optimistic revision checks.
   - **Recommendation:** A, preserving current single-owner posture.

8. **Cache semantics**
   - A. Derived cache updated only after committed writes; no unload flush.
   - B. No shared in-memory cache.
   - **Recommendation:** A if performance requires it; otherwise B is simpler.

9. **Legacy localStorage cutover**
   - A. Keep legacy reads/import available through a verified migration and controlled cutover; retire only after caller inventory, conformance, backup/restore and owner approval.
   - B. Keep a permanent read-only legacy importer after cutover.
   - C. Another owner-defined retention period.
   - **Recommendation:** A for cutover, then separately decide B versus retirement. This draft does not authorise any localStorage change.

10. **Staged restore cleanup**
    - A. Preserve the old active dataset after activation until the owner explicitly authorises deletion.
    - B. Delete the old dataset automatically after a verified activation.
    - **Recommendation:** A.

## 11. Non-authorisation and change boundary

This is a design draft only. It authorises no code, tests, workflow, dependency, schema, IndexedDB database-version, localStorage, migration, restore, data deletion, branch-history or runtime change. Any implementation requires a separate explicit owner approval with exact scope.

All examples and test fixtures for this public repository must be synthetic. No personal data, real conversation exports, real backups, credentials or secrets may be committed.

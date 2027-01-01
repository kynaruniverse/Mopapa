# Stage 1 persistence caller and data-flow inventory

- Repository: `kynaruniverse/Mopapa`
- Branch: `stage1/persistence-assurance`
- Source commit inspected: `2b803e91d5caafe64cc1f71016a6324aefcaf461`
- Inventory mode: read-only static source inspection
- Scope: persistence callers and data paths; no code, runtime data, or existing persistence state was changed.

## 1. Executive findings

The inspected application has three distinct persistence paths:

1. **Primary application store — localStorage.** `js/store.js` creates the store through `Gregoir.storeStorage`, uses the key `gregoir.v1`, and is the active store for ordinary application data and the archive UI. It also holds recovery and corrupt-data copies under keys prefixed `gregoir.v1.recovery.` and `gregoir.v1.corrupt.`.
2. **Domain vault — IndexedDB.** The owner-mode startup path initialises `indexeddb-domain-provider` through `vaultRuntime`. It stores domain records, index entries, metadata and assets. The application-entry mirror writes to this vault asynchronously after the localStorage save succeeds. This is a separate write path, not an atomic two-provider transaction.
3. **Archive IndexedDB — candidate / temporary export store.** The archive persistence boundary explicitly reports `legacy-localstorage` as active and `indexedDBActive: false`. Portable backup creates a separately named temporary IndexedDB archive, migrates/copies data into it for backup preparation, and attempts to destroy it during cleanup.

The source also defines an IndexedDB key/value adapter and an asynchronous storage adapter. No runtime instantiation or caller for those adapters was identified in the inspected application wiring. The asset service is defined and the domain provider exposes asset methods, but no application call site constructing or invoking `vaultAssetService` was identified.

## 2. Source revision and method

All line references below are against source commit `2b803e91d5caafe64cc1f71016a6324aefcaf461`, the branch HEAD read at the start of this inventory. The repository tree was read recursively and was not reported truncated. Relevant source files were read from that commit. Line numbers are 1-based.

This is a static source inventory. It establishes code paths and call sites visible in the inspected source; it does not establish which paths have executed in a particular browser session or the contents of any user's browser databases.

## 3. Primary application localStorage path

### 3.1 Adapter and canonical key

- `js/store/storage-adapter.js:5-38` — `Gregoir.storeStorage.create(window)` exposes `getItem`, `setItem`, `removeItem`, `key` and `length` over `window.localStorage`.
- `js/store.js:1-20` — constructs the application store using that adapter; primary key is `gregoir.v1`; in-memory state includes entries, learned data, custom rooms, Ask learning, conversations and messages.
- `js/store.js:1336-1405` — `load()` reads `gregoir.v1`, parses and validates the persisted envelope, and hydrates the in-memory application state.
- `js/store.js:1680-1775` (save implementation; key storage operations at 1721, 1740, 1749 and 1765) — `save()` checks the current raw value against the last-known value, serialises the in-memory state, writes `gregoir.v1`, and reads it back to verify the write.
- `js/store.js:3090-3124` — public store API exposes load, save, import/export, migration, snapshot and recovery operations.

### 3.2 Recovery-copy persistence

- `js/store.js:660-890` — scans and manages recovery/corrupt copies; creates verified copies using `setItem` and reads them back. Recovery keys use `gregoir.v1.recovery.<timestamp>[.<sequence>]`; corrupt copies use `gregoir.v1.corrupt.<timestamp>[.<sequence>]`.
- `js/store.js:2240-2340` — enumerates recovery/corrupt keys, reads copies, and implements explicitly confirmed recovery-copy deletion using `removeItem`.
- Additional direct storage operations include schema migration and rollback paths at `js/store.js:1100-1335`, and legacy migration/write paths at `js/store.js:1530-1610`.

### 3.3 Startup and archive UI callers

- `js/main.js:735-747` — lifecycle preparation sets write mode; hydration calls `M.store.load()`, `M.store.migrate()`, then `vaultRepositoryBootstrap.verifyLegacySnapshot(M.store)`.
- `js/main.js:159-174` — reads storage-persistence status and requests browser persistent-storage protection; this is a browser storage-management API, not a second data store.
- `js/main.js:211-297`, `415-582`, `614-650` — reads store state; exports primary/recovery data; enumerates and deletes recovery copies; imports JSON into the primary store.
- `js/store/archive-persistence-boundary.js:78-96` — active provider is hard-coded as `legacy-localstorage`; IndexedDB archive candidate is not active.
- `js/store/archive-service.js:34-196` — archive service reads and mutates the legacy store via its data/snapshot/archive methods.
- `js/ui/archive.js:120,245,393,464-481` — archive UI invokes the archive service for identity, reads and enable/migration preflight.
- `js/ui/archive-edit.js:103,157,303` — creates/updates conversations and adds messages through the archive service.
- `js/ui/archive-import.js:192,316` — inspects and imports conversation batches through the archive service.

### 3.4 Other direct application-store consumers

These modules read or mutate the in-memory store and/or invoke its save/recovery methods. They therefore reach the same `gregoir.v1` localStorage path; they are not independent persistence providers.

- `js/memory/entries.js:4,40,100,111-117,136,188,204,213,229,240,281` — reads entries and saves entry changes; also requests recovery-copy preservation.
- `js/understand/custom-rooms.js:39-47,78-131,141-184,235-299` — reads/writes custom rooms and entries, performs room repair, and saves/recovery-protects changes.
- `js/ask/ask-learning.js:13-14,69,95,153,171,209,224,247` — reads and saves Ask-learning state and entry-derived learning data.
- `js/memory/agenda.js:13` — reads entries.
- `js/memory/resurface.js:58` — reads entries.
- `js/memory/search.js:152` — reads entries.
- `js/ask/ask.js:104-105` — reads the application store data.
- `js/ui/room.js:19,129` — reads store save error and entry state for UI behavior.
- `js/ui/talk.js:243-255` — reads store save-error status for user feedback.

## 4. Domain vault IndexedDB path

### 4.1 Runtime activation and provider construction

- `js/main.js:784-819` — `initialiseDomainRuntime()` skips the domain runtime unless `writeMode === 'owner'`; otherwise creates `vaultRuntime` and initialises it. On success the provider is identified as `indexeddb-domain-provider`.
- `js/main.js:861-892` — passes the domain service to knowledge-review, vault-search, text-import, vault-backup, vault-sources and conversation-import UI modules.
- `js/main.js:919` — invokes domain runtime initialisation after application lifecycle startup.
- `js/core/vault-runtime.js:20-79` — constructs the IndexedDB provider, domain repository, domain service and initialisation service.
- `js/core/vault-initialization.js:1-82` and `js/core/vault-repository-bootstrap.js:1-70` — open/initialise the repository and bootstrap the domain dataset.
- `js/core/vault-dataset-bootstrap.js:106-166` — reads the repository and commits bootstrap records when needed.

### 4.2 IndexedDB schema and transaction path

- `js/store/indexeddb-domain-repository.js:6-180` — creates/opens the domain IndexedDB database and object stores: `records`, keyed by collection and record ID; `indexEntries`, with a `byRecord` index; `metadata`; and `assets`.
- `js/store/indexeddb-domain-repository.js:280-325` — central transaction wrapper; creates IndexedDB transactions and resolves/rejects on completion, error or abort.
- `js/store/indexeddb-domain-repository.js:895-1740` — record batch and metadata read/write operations, including `commitBatch`.
- `js/store/indexeddb-domain-repository.js:1780-1850` — writes asset records and collection metadata in a readwrite transaction.
- `js/store/indexeddb-domain-repository.js:1868-2120` — reads/lists asset collections and assets; provider exports `getRecord`, `queryRecords`, `listRecords`, `commitBatch`, and asset methods.
- `js/core/vault-domain-repository-contract.js:552-669,722-852,857-1044,1215-1221` — validates and forwards record, query, list, batch and asset calls.
- `js/core/vault-domain-service.js:252-336,438-509` — service-level record/list/batch and asset operations.

### 4.3 Asynchronous localStorage-to-domain-vault mirror

- `js/main.js:822-855` — after successful domain initialisation, constructs `vaultEntries`, creates the mirror, reads entries and section state from `M.store.data()`, and wraps `M.store.save()`. The wrapper first calls the original localStorage save; only if it returns true does it call `syncEntries()`. It also starts an initial sync at line 855.
- `js/core/vault-entries.js:6-239` — implements the mirror:
  - entry records are written to the `sources` collection using service `get` and `commitBatch`;
  - section snapshots are represented by `section-<name>` source records for `customRooms`, `ask`, `learned` and `archive`;
  - list/query reads existing vault entries;
  - the queued sync copies changed entries and removes entries previously seen by that mirror session but subsequently absent from the app snapshot;
  - failures are caught and reported; `sync.unconfirmed()` reports pending/failed sync.
- This is **asynchronous replication after the localStorage save**, not a single atomic write across localStorage and IndexedDB. The localStorage save can succeed while the mirror remains pending or fails. The code's unload guard warns while the mirror is unconfirmed.

### 4.4 Domain-vault service callers

- `js/ui/vault-sources.js:210-239,302-410,463-465` — queries, reads, creates, updates and deletes source records using the domain service.
- `js/core/knowledge-review.js:24,42,79,115,123,138,162,189` — queries and reads knowledge/evidence records and commits review/knowledge changes. UI wiring: `js/ui/knowledge-review.js:13,79`; startup wiring: `js/main.js:861-863`.
- `js/core/vault-search.js:70` — reads a conversation record through the service; UI wiring at `js/main.js:865-867`.
- `js/core/text-import.js:62,89` — reads existing source records and commits imported source records; UI wiring at `js/main.js:869-871`.
- `js/core/vault-backup.js:21,134,152` — queries vault records, checks existing records and commits restored records; UI wiring at `js/ui/vault-backup.js:13-16`.
- `js/core/vault-conversation-import.js:163,248,419` — queries messages, reads conversations and commits imported conversation/message batches; UI wiring at `js/main.js:886-892`.
- `js/core/vault-entries.js:32-75,83-109,119-166` — mirror operations described above; initialised at `js/main.js:822-855`.
- `js/ui/vault-backup.js:36,61,71` — recovery reads vault entries, then (only after user confirmation) imports a constructed copy through the primary store's `importJSON`; it is a cross-store recovery path, not a direct atomic transfer.

## 5. Asset storage

- `js/core/vault-asset-service.js:126-230` — defines file validation, SHA-512 hashing and `importFiles()`; calls `domainService.saveAssetCollection()`.
- `js/core/vault-domain-service.js:313-333,471-509` — exposes asset collection listing, asset reads and collection writes.
- `js/core/vault-domain-repository-contract.js:722-852,995-1078` — validates asset operations and provider results.
- `js/store/indexeddb-domain-repository.js:156,1780-1850,1868-2120` — persists asset blobs and collection records in the domain database's `assets` object store.
- The service and provider path is implemented, but no application runtime call site constructing `vaultAssetService` or invoking `importFiles()` was found in the inspected runtime wiring. Treat production asset import as **not verified as wired/active**. Asset persistence is available in the provider implementation; that is not proof that a user-facing caller currently uses it.

## 6. Separate archive IndexedDB and portable-backup path

- `js/store/archive-repository.js:1-5,80-175` — defines an archive IndexedDB repository, default database name `gregoir-archive-v1`; it creates archive object stores for conversations, messages and metadata.
- `js/main.js:51-60` — creates an archive repository candidate when IndexedDB is available and passes it to the persistence boundary.
- `js/store/archive-persistence-boundary.js:78-96` — despite receiving that candidate, reports `legacy-localstorage` as active and `indexedDBActive: false`.
- `js/store/archive-service.js:34-196` — confirms and delegates the production archive service to the legacy store; the candidate archive repository is not the active archive provider.
- `js/main.js:82-111` — creates portable-backup service wiring. The factory at lines 85-96 creates a new uniquely named archive IndexedDB repository for each portable export.
- `js/store/portable-backup.js:1-120` — creates the temporary repository, runs archive migration and backup preparation, and invokes cleanup/destroy for the temporary repository.
- `js/store/archive-backup.js:460-535` — reads the primary application's portable-backup snapshot and compares it with temporary archive repository state.
- `js/main.js:321-405` — user-triggered portable export; prepares the portable backup, downloads it, and reports cleanup warnings. This is a backup/export path, not the active production archive store.

## 7. Defined adapters with no verified runtime caller

- `js/store/async-storage-adapter.js:1-111` — defines a promise-based adapter over a supplied backend and a synchronous-storage wrapper. No runtime construction/reference was identified in the inspected startup wiring.
- `js/store/indexeddb-storage-adapter.js:1-292` — defines a generic IndexedDB key/value adapter (default database `gregoir-async-storage`); no runtime construction/reference was identified in the inspected startup wiring.
- `js/core/legacy-vault-readonly-provider.js:6-65` — defines a read-only legacy snapshot provider. `js/main.js:743` invokes `vaultRepositoryBootstrap.verifyLegacySnapshot(M.store)`; the provider implementation is available as a separate read-only adapter. It does not provide writes.

## 8. Script loading and reachability

- `index.html:389-415` loads the domain repository/service, IndexedDB domain repository, archive repository, legacy store, archive boundary/service, portable backup and archive migration modules.
- `index.html:457-483` loads vault UI/core modules, vault entries and main startup code.
- These script references establish inclusion in the page, not execution of every module or every exposed method.

## 9. Limits and unverified matters

1. This inventory is based on static source inspection at the stated commit. It does not include browser instrumentation, runtime traces, user-profile browser storage, DevTools database inspection or a live migration/restore exercise.
2. The source tree and relevant modules were readable at the stated commit. No runtime browser, IndexedDB contents, localStorage contents, user-specific database names/versions, or actual stored records were available to inspect.
3. Dynamic calls, third-party browser extensions, browser devtools, injected scripts and code not present in this repository cannot be inventoried from this source snapshot.
4. The archive candidate's actual IndexedDB open/upgrade behavior was not exercised. The source indicates that the active archive boundary remains localStorage and portable export uses a separate temporary repository.
5. The generic async and IndexedDB key/value adapters were not found wired into startup; absence of a discovered call site is not proof that no external or dynamically constructed caller exists.
6. Asset storage methods exist in the domain provider, but no active UI/runtime construction of `vaultAssetService` was identified. Actual asset writes and reads were not executed.
7. No tests were run because Step 1 was read-only inventory work. No code was changed.

## 10. Step 1 change boundary

Only this inventory document is added in this step. No application code, tests, existing documents, storage adapters, database schemas, browser data, migrations or persistence state were changed.

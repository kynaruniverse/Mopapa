# D2 — Portable Archive 2.0 Delta Specification v0.1

**DRAFT — NOT OWNER-APPROVED**

- Repository: `kynaruniverse/mopapa`
- Target branch: `stage1/persistence-assurance`
- Status: format/design proposal only; no implementation authority is conferred.
- Date: 1 January 2027
- Data examples: synthetic only. This repository is public.

## 1. Purpose and scope

This document proposes a **2.0.0 delta** to the existing Portable Archive Format 1.0. It extends the existing format; it does not invent a parallel `gregoir-backup` format.

The existing format identifier remains:

- `gregoir-portable-vault-archive`

The proposed major version is:

- `2.0.0`

The 2.0 delta adds complete application-state coverage and an explicit mapping to the canonical dataset contract in D1. It preserves the v1 domain-record, asset, original-source, integrity and BagIt concepts unless the owner approves a specific incompatibility.

**Encryption is outside D2.** D2 does not select a cipher, authenticated-encryption construction, KDF, parameter set, passphrase policy or recovery mechanism. It only reserves candidate descriptor/envelope fields and lists the work required for D3 (§11). No encrypted Portable Archive 2.0 is implemented or authorised by this draft.

## 2. Observed current code and format facts

### 2.1 Portable Archive Format 1.0 is a specification, not a production ZIP/BagIt implementation

The existing 1.0 specification defines the format identifier, version, SHA-512 integrity, RFC 8785 canonical JSON for record digests, BagIt 1.0 packaging, seven domain collections, assets, original source members and resource limits. It requires bounded-memory processing and incremental SHA-512 for production implementations. [`docs/PORTABLE-ARCHIVE-FORMAT-1.0.md`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/docs/PORTABLE-ARCHIVE-FORMAT-1.0.md#L15-L45); [resource and conformance requirements](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/docs/PORTABLE-ARCHIVE-FORMAT-1.0.md#L155-L197)

The loaded application scripts include the ZIP.js bundle and `js/archive/chatgpt-zip.js`, but the production code shown there constructs a `ZipReader` from a `BlobReader`; it is a ChatGPT-export import reader, not a Portable Archive/BagIt writer. [`index.html`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/index.html#L385-L420); [ZIP reader construction](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/archive/chatgpt-zip.js#L100-L180)

The ChatGPT ZIP reader checks paths, duplicate names, encrypted entries, symlinks, compression methods, CRC and declared/actual sizes. It streams extracted bytes into a `WritableStream`, but accumulates decoded text chunks and returns `chunks.join('')`; the current limits include 1 GiB compressed input and 64 MiB total extracted text. It accepts JSON members, not arbitrary Portable Archive payloads. [`js/archive/chatgpt-zip.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/archive/chatgpt-zip.js#L1-L10); [entry streaming and text accumulation](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/archive/chatgpt-zip.js#L340-L460)

The repository does already contain an incremental SHA-512 module. It hashes a `ReadableStream` chunk-by-chunk and exposes Blob hashing without materialising a Blob as one ArrayBuffer. This is a useful building block, not a ZIP or BagIt implementation. [`js/archive/streaming-sha512.mjs`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/archive/streaming-sha512.mjs#L1-L180)

**Observed conclusion:** the current codebase has a ZIP.js-backed reader for ChatGPT JSON exports and an incremental SHA-512 utility. The reviewed runtime code does not provide a complete Portable Archive 1.0 ZIP/BagIt writer or a general Portable Archive restore reader. The 1.0 document specifies the format; production packaging, full payload streaming and restore remain separate implementation work.

### 2.2 Existing backup formats

| Existing format | Observed coverage and behaviour | Proposed 2.0 disposition (not yet approved) |
|---|---|---|
| Application JSON, `gregoir.v1` | Exports the application store state as JSON and imports it through `FileReader`. The current restore path limits the input to 5 MiB and explicitly says it does not restore the separate IndexedDB conversation archive or domain-vault records/assets. [export](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store.js#L2100-L2170); [import](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store.js#L2430-L2605); [restore UI scope](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/main.js#L590-L665) | Keep a legacy application-data importer during migration/compatibility. Do not label it a complete dataset backup. After a verified v2 restore path exists, decide separately whether it remains a permanent import-only format or is retired. |
| `gregoir-portable-backup` v1 JSON | The code creates an envelope containing application data plus archive conversations, messages and metadata, with a SHA-512 integrity digest. It validates, serialises to canonical JSON text and parses JSON text. Creation clones the application snapshot and archive collections into one in-memory object. [envelope validation](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store/archive-backup.js#L130-L190); [serialize/parse/create](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store/archive-backup.js#L370-L530) | Preserve a v1 compatibility parser/import path if the owner wants old portable backups to remain usable. New complete exports should use Portable Archive 2.0. The existing v1 JSON parser is not itself a production BagIt reader or a full dataset restore UI. |
| `gregoir-vault-backup` v1 JSON | Exports domain records, not application state or asset Blobs. It accumulates records in an array, serialises one JSON string and hashes the complete records array. It currently offers optional PBKDF2-SHA-256 (310,000 iterations) and AES-GCM-256 encryption for that JSON string. Restore adds missing records in batches of up to 500; it does not overwrite or delete existing records. [`js/core/vault-backup.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/core/vault-backup.js#L1-L173) | Preserve a v1 compatibility importer if required. D2 makes no decision about retaining, changing or reusing its optional encryption. Any cryptographic treatment of this format is deferred to D3. Its current record-only and add-missing semantics must not be described as a complete dataset replacement restore. |
| `gregoir-portable-vault-archive` 1.0.0 | The format specification defines BagIt 1.0, SHA-512 manifests, seven domain collections, assets and original source payloads; it expressly excludes the whole application state held in `gregoir.v1`. [format identity/layout](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/docs/PORTABLE-ARCHIVE-FORMAT-1.0.md#L15-L45); [scope](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/docs/PORTABLE-ARCHIVE-FORMAT-1.0.md#L155-L197) | Keep 1.0 as a supported legacy format for any archives produced by a future/other conforming implementation. Define 2.0 as a major-version extension; do not silently reinterpret a 1.0 archive as a 2.0 archive. |

The existing `portable-backup` orchestration creates a uniquely named temporary archive IndexedDB repository, runs archive migration and backup preparation, then attempts to destroy the temporary repository. That is not the canonical database and does not provide a single consistent snapshot across the application's current separate stores. [`js/main.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/main.js#L80-L105); [`js/store/portable-backup.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store/portable-backup.js#L1-L120)

The existing application restore button imports only application JSON into the localStorage-backed application store; its own confirmation text excludes the separate archive and domain-vault records/assets. [`js/main.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/main.js#L590-L665)

## 3. Proposed Portable Archive 2.0 delta

### 3.1 Preserve the v1 foundation

The 2.0 archive MUST retain the v1 concepts unless an owner-approved 2.0 change is recorded:

- format identifier `gregoir-portable-vault-archive`, with major version `2.0.0`;
- one explicit dataset identity and dataset manifest;
- domain collection descriptors and record envelopes;
- asset collection descriptors and exact binary payloads;
- original source payload members where source preservation is claimed;
- SHA-512 payload and tag manifests;
- RFC 8785 canonical JSON for record-digest input;
- BagIt 1.0 packaging and safe generated payload paths;
- explicit resource ceilings, path validation, duplicate-path rejection, symlink/encrypted-entry policy, CRC and actual-size verification;
- inspection without writes and restore into an isolated staging dataset.

The v1 specification currently defines the seven collections `sources`, `knowledge`, `evidence`, `governance`, `system`, `conversations` and `messages`. 2.0 must map them to the D1 canonical dataset contract without silently dropping unknown record properties or source payloads. [`docs/PORTABLE-ARCHIVE-FORMAT-1.0.md`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/docs/PORTABLE-ARCHIVE-FORMAT-1.0.md#L35-L90)

### 3.2 Add an application-state section

2.0 adds an explicit application-state payload and schema. The initial candidate layout is:

```text
bagit.txt
bag-info.txt
manifest-sha512.txt
tagmanifest-sha512.txt
data/
  gregoir-archive.json
  application/
    application-manifest.json
    entries.json
    learned.json
    custom-rooms.json
    ask.json
    memories.json
    memory-sources.json
    memory-relations.json
  records/
    sources.json
    knowledge.json
    evidence.json
    governance.json
    system.json
    conversations.json       # only if selected as canonical representation
    messages.json             # only if selected as canonical representation
  assets/
    collections.json
    objects/<generated-asset-id>.bin
  original/
    <generated-source-id>.bin
  integrity/
    records-sha512.json
```

The application manifest must identify each application collection, its schema/data-model version, whether it is required or optional, and how it maps to the canonical dataset. The candidate application list includes `entries`, `learned`, `customRooms`, `ask`, `memories`, `memorySources` and `memoryRelations`, with conversations/messages handled by the canonical-ownership decision below. The exact field schema and restore semantics remain owner decisions.\n\nThe current schema-v3 validator requires `memories`, `memorySources` and `memoryRelations` to be arrays and requires each to be empty; the current application JSON importer initializes them as empty arrays. [validator](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store/archive-validation.js#L1-L25); [schema-v3 validation](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store/archive-validation.js#L222-L245); [application import initialization](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store.js#L2570-L2605). The recorded F-B2 finding is therefore latent/low: no live writer populates these arrays, and populated values are rejected rather than silently accepted or overwritten. 2.0 must include these fields in its application manifest and must not silently discard any encountered value; acceptance and restore of non-empty arrays require a separate owner decision and model contract.

**No duplicate canonical conversation/message payloads:** the archive descriptor must state where conversation and message content is canonical (D1 §5). If they are represented in domain `records`, the application section must not independently repeat the same full payload. If dedicated archive stores are selected, the descriptor must identify those as the canonical archive collections. Any compatibility projection must be labelled as such and must be verifiably equivalent to the canonical source.

### 3.3 Descriptor delta

The 2.0 descriptor should add, at minimum:

- `formatVersion`: `2.0.0`;
- `datasetId` and the captured `datasetRevision`;
- application-state schema version and included application collection list;
- domain data-model version and included domain collection list;
- asset and original-source inclusion/omission status;
- explicit canonical-ownership mapping for conversations/messages;
- required/optional feature declarations and unsupported-content policy;
- export timestamp and source-application metadata;
- a reserved protection/envelope descriptor (§10), without implementing encryption in D2.

The descriptor must report missing, failed, metadata-only or unsupported source payloads accurately. It must not call an export complete if any required collection or referenced asset is absent.

## 4. ZIP/BagIt writer and reader design

### 4.1 Observed JavaScript capability

The existing ZIP.js integration is used by the ChatGPT import path through `ZipReader` and `BlobReader`; the code reads selected JSON entries. It is not a general-purpose Portable Archive writer. [`index.html`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/index.html#L408-L420); [`js/archive/chatgpt-zip.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/archive/chatgpt-zip.js#L100-L180)

The existing incremental SHA-512 module can hash a Blob or ReadableStream in bounded chunks. It can be reused only after its limits, cancellation and test coverage are matched to the archive member policy. [`js/archive/streaming-sha512.mjs`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/archive/streaming-sha512.mjs#L1-L180)

The existing portable JSON backup creator builds a full object graph before canonical serialisation. The existing vault backup accumulates all records and builds one JSON string. Neither is a bounded-memory large-archive writer. [`js/store/archive-backup.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/store/archive-backup.js#L460-L530); [`js/core/vault-backup.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/core/vault-backup.js#L20-L110)

### 4.2 Proposed bounded-memory archive construction

A future 2.0 writer should process one logical member at a time and apply backpressure:

1. Capture a consistent dataset snapshot using §5.
2. Stream canonical JSON records in bounded pages/chunks; do not build one complete application object or all record arrays in memory.
3. For each asset/original Blob, obtain a stream (or bounded `slice()` chunks), feed each chunk to the incremental SHA-512 hasher and ZIP compressor/writer, and release the chunk before reading the next.
4. Retain only bounded metadata needed for BagIt manifests and the descriptor. The existing v1 entry ceilings are finite, but any revised 2.0 limits must be explicit.
5. Write the ZIP output to a streaming sink with backpressure. A large archive must not be assembled as one giant `ArrayBuffer` or one in-memory `Blob`.
6. Finalise the ZIP central directory, BagIt payload manifest and tag manifest in a defined order; verify the final archive before presenting it as complete.
7. On cancellation, quota, sink or hashing failure, close the writer, delete temporary output where possible and report failure. Never expose a truncated archive as a successful backup.

A bounded-memory implementation needs a real output sink. Candidate approaches are a user-selected File System Access writable stream, OPFS temporary storage followed by a user download, or a strictly size-limited in-memory fallback for small archives. The owner must choose the supported browser matrix and sink strategy; D2 does not add a dependency or implement any option.

### 4.3 Proposed bounded-memory inspection and restore

A future reader should inspect the ZIP central directory and BagIt metadata, then process each payload sequentially. It should stream each member to an incremental hasher and a dataset-scoped staging writer, validate declared and actual sizes while reading, and never retain all binary members in memory. JSON parsing may use bounded member limits; binary asset bytes should remain Blob/stream-backed. A failed member, digest mismatch, unsupported required feature or quota failure blocks activation.

The existing ChatGPT ZIP reader's text-chunk accumulation and 64 MiB extraction ceiling are not sufficient as a general 2.0 implementation. [`js/archive/chatgpt-zip.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/archive/chatgpt-zip.js#L340-L460)

## 5. Revision-checked snapshot protocol

2.0 must bind the archive to one canonical dataset revision.

1. Open one readonly transaction spanning every included object store.
2. Read the dataset revision, all canonical records, metadata and asset Blob references/descriptors in that transaction.
3. Let the transaction complete. Close it before hashing or serialising Blob contents.
4. Hash Blob streams outside the transaction using the incremental SHA-512 implementation or another bounded method.
5. Open a second readonly transaction and read the dataset revision again.
6. If the revision is unchanged, accept the captured snapshot. If changed, discard it and retry.
7. Recommended bound: three attempts with short backoff and cancellation. If the dataset continues changing, fail with `dataset-changing`; do not create a partial archive.

This is only valid if every writer increments the dataset revision in the same transaction as its changes, as proposed in D1. The archive descriptor records the captured revision. This protocol establishes a consistent logical snapshot; it does not claim physical durability.

## 6. Staged restore and quota model

Restore must never write incoming data over the active dataset. It creates an isolated staging dataset, validates all required records, indexes, assets and digests, and changes the active pointer only after successful verification.

Approximate peak origin storage:

`D + N + I + M`

- `D`: existing active dataset;
- `N`: incoming replacement dataset;
- `I`: temporary/staging data and intermediate payloads;
- `M`: index, metadata and transaction overhead.

For a replacement close to the current dataset size, peak demand can approach twice the existing dataset plus overhead. The archive file selected from the user's filesystem is not origin storage unless copied into origin storage. This applies to both dataset-scoped keys in one database and one-database-per-dataset: separate IndexedDB databases still share the same origin quota.

`navigator.storage.estimate()` is an advisory preflight, not a reservation. A quota failure aborts the current transaction, leaves the active pointer unchanged, marks the stage incomplete where possible and reports failure. Cleanup is retryable. The old active dataset is retained after activation until separately authorised for deletion.

## 7. Compatibility and migration policy

The following is the recommended compatibility posture, not a final retention decision:

- **Application JSON:** import-only legacy compatibility while old data remains; it is not a complete dataset archive.
- **`gregoir-portable-backup` v1:** retain a parser/compatibility import path for v1 JSON; do not extend its v1 schema in place.
- **`gregoir-vault-backup` v1:** retain a record-only compatibility importer if needed; preserve its add-missing semantics as a distinct legacy operation. Do not imply it restores assets or application state.
- **Portable Archive 1.0:** retain a v1 reader/conformance path for archives that meet the v1 specification; 2.0 is a major version with explicit application-state coverage.
- **Portable Archive 2.0:** the future complete backup/restore format, only after writer, reader, staged restore and conformance work are separately approved and verified.

Compatibility readers must not silently normalise away unknown fields or unsupported source payloads. If a reader cannot preserve required content, inspection must block restore and explain the loss boundary.

## 8. Integrity, authenticity and failure reporting

SHA-512 BagIt manifests and per-record digests detect accidental or deliberate modification only relative to the included manifests; by themselves they do not establish who created the archive. D2 proposes no signature, remote trust anchor or provenance authority. Any future signature/authenticity mechanism requires an explicit threat model and owner decision.

Inspection must distinguish at least:

- malformed ZIP/BagIt structure;
- unsafe or duplicate paths;
- unsupported compression or required feature;
- missing, truncated or size-mismatched member;
- BagIt manifest or record-digest mismatch;
- unsupported application/domain schema;
- missing or failed asset payload;
- inconsistent dataset identity/revision;
- insufficient storage/quota;
- cancellation or interrupted I/O.

No restore success may be reported until the staging dataset passes all required checks and the active pointer has been switched successfully.

## 9. Multi-tab and restore coordination

The current application uses an exclusive Web Lock for the owner tab; tabs that cannot obtain the lock are read-only. [`js/main.js`](https://github.com/kynaruniverse/Mopapa/blob/stage1/persistence-assurance/js/main.js#L915-L955)

The proposed 2.0 export/restore path must require the exclusive owner lock for snapshot coordination, staging activation and dataset deletion. A snapshot may be taken while reads continue, but the revision-check protocol must detect intervening writes. Restore activation must not race another writer. BroadcastChannel may notify other tabs that a revision or active dataset changed, but messages are advisory; tabs must re-read the canonical revision and pointer.

## 10. Reserved encryption envelope/descriptor fields — no encryption design in D2

D2 reserves a descriptor location for future D3 work. The following are **candidate field names only**, not an approved schema or cryptographic design:

- `protection.mode` (`none` or a future encrypted mode);
- `protection.envelopeVersion`;
- `protection.kdf.algorithm`, `protection.kdf.parameters`, `protection.kdf.salt`;
- `protection.contentEncryption.algorithm` and `protection.contentEncryption.parameters`;
- `protection.stream.chunkSize`, `protection.stream.nonceScheme`, `protection.stream.chunkCount`, `protection.stream.finalAuthentication`;
- `protection.authenticatedMetadata.version` and the authenticated descriptor fields.

No algorithm identifiers, parameter values, nonce layout, chunk construction, tag format, key hierarchy or passphrase handling are selected here. Until D3 is approved, only an unencrypted archive mode is in scope; an archive claiming an encrypted mode must be rejected as unsupported by a D2-only implementation.

## 11. D3 requirements — explicitly deferred

D3 must address all of the following before any encryption implementation is authorised:

1. **Threat model:** offline archive theft, weak/passphrase reuse, malicious archive input, compromised browser/device, script/dependency supply-chain compromise, memory exposure, metadata leakage, rollback/truncation and availability/recovery risks.
2. **Established streaming authenticated encryption:** select a published, independently analysed streaming AEAD construction and maintained implementation/library. Do not invent a bespoke chunk-encryption protocol. Specify nonce uniqueness, chunk ordering, authenticated metadata, truncation/reordering detection, finalisation and error handling.
3. **Current KDF guidance and source:** evaluate current guidance and realistic browser resource budgets. OWASP's Password Storage Cheat Sheet currently recommends Argon2id and lists minimum parameter profiles including 19 MiB memory, two passes and parallelism 1; RFC 9106 specifies Argon2 and gives recommended parameter profiles, including a lower-memory profile. These are reference points for D3, not a D2 parameter decision; password-storage guidance must be assessed carefully before applying it to archive key derivation. Sources: [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html); [RFC 9106 — Argon2](https://www.rfc-editor.org/rfc/rfc9106.html). NIST SP 800-132 is also relevant background for password-based key derivation for storage applications: [NIST SP 800-132](https://csrc.nist.gov/pubs/sp/800/132/final).
4. **Passphrase loss:** explicitly define and communicate that loss of the only passphrase/key may make an encrypted backup irrecoverable unless the owner separately approves a recovery design. Do not promise a hidden reset, account recovery or server-side escrow.
5. **Independent cryptographic review:** obtain review of the threat model, construction, implementation, test vectors, envelope parsing and recovery behaviour before release.
6. **TD-D alignment:** encrypted backup is not encryption of the live vault. The live vault must not hold substantial sensitive information until its separate protection design is approved and tested. Key handling and sensitive processing remain local and must not weaken owner sovereignty, visibility or control.

D3 must also define format-version negotiation, algorithm/KDF parameter agility, authenticated metadata, migration between cryptographic profiles, cancellation and memory wiping limits, passphrase verification at export time, and compatibility behaviour for older encrypted backups.

## 12. Owner decisions required

No option below is selected by this draft.

1. **2.0 scope**
   - A. Application state plus the v1 domain records/assets/original-source payloads in one complete dataset archive.
   - B. Application state and domain vault remain separate archive sections with explicit independent restore controls.
   - **Recommendation:** A, because the target is one canonical dataset and one verified restore boundary.

2. **Conversation/message canonical location (must agree with D1)**
   - A. Domain `records` collections.
   - B. Dedicated `conversations`/`messages` stores.
   - C. Source/evidence records only.
   - **Recommendation:** match D1 Option 1 (domain records), without duplicating the full payload in the application section.

3. **Legacy format compatibility**
   - A. Keep all four legacy formats as import-only readers until a later owner-approved retirement.
   - B. Keep only Portable Archive 1.0 and application JSON; retire the two JSON backup envelopes after migration.
   - C. Another owner-defined compatibility period.
   - **Recommendation:** A initially, with a later review based on verified v2 restore coverage.

4. **2.0 archive output sink**
   - A. File System Access writable stream where available.
   - B. OPFS temporary file followed by a browser download.
   - C. In-memory Blob only, with a strict small-archive ceiling.
   - D. A hybrid policy with explicit size limits and no large in-memory fallback.
   - **Recommendation:** D, preferring a streaming file sink and allowing only bounded fallback.

5. **2.0 archive reader**
   - A. Extend ZIP.js integration if its writer/reader API and streaming guarantees pass independent review.
   - B. Select another maintained ZIP implementation with streaming reader and writer support.
   - **Recommendation:** B unless the existing ZIP.js bundle is demonstrated to meet the complete v2 requirements; no library choice is made here.

6. **Archive limits**
   - A. Retain v1 ceilings for the first 2.0 implementation.
   - B. Recalculate per-device ceilings and allow configurable limits.
   - **Recommendation:** A initially, then revise only with measured device tests and explicit compatibility policy.

7. **Snapshot retry policy**
   - A. Three bounded retries, then fail with `dataset-changing`.
   - B. Owner-configurable retry/time budget.
   - **Recommendation:** A as a deterministic first contract.

8. **Staged restore storage policy**
   - A. Require enough quota for old + new + staging/index overhead; preserve old active dataset.
   - B. Offer an explicitly destructive in-place restore when space is insufficient.
   - **Recommendation:** A. Do not weaken recoverability to work around quota.

9. **Reserved protection descriptor**
   - A. Keep the candidate field names in §10 as non-operative reserved metadata.
   - B. Reserve only a single opaque `protection` envelope and defer internal field names to D3.
   - **Recommendation:** B if avoiding premature schema commitments is the priority; A if early descriptor compatibility is more valuable. Owner decision required.

10. **D3 sequencing**
    - A. Approve D3 threat model and crypto design before any encrypted archive support.
    - B. Keep Portable Archive 2.0 permanently unencrypted.
    - **Recommendation:** A as a separate, gated decision; this does not authorise D3 now.

11. **Legacy restore UX**
    - A. Keep application JSON restore clearly labelled as application-only until a complete v2 restore path exists.
    - B. Hide legacy restore after v2 is available, while retaining a documented importer.
    - **Recommendation:** A until v2 has verified end-to-end restore coverage.

## 13. Non-authorisation and change boundary

This is a design draft only. It authorises no ZIP/BagIt writer or reader, archive parser, encryption code, tests, workflow, dependency, schema, database-version, localStorage, migration, restore UI or data changes. D3 is explicitly deferred. Any implementation requires separate explicit owner approval with exact scope.

All examples and test fixtures for this public repository must be synthetic. No personal data, real conversation exports, real backups, credentials or secrets may be committed.

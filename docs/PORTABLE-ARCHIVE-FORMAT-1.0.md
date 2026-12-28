# GREGOIR Portable Vault Archive Format 1.0.0

**Status:** Normative contract for 33A-3C.1, including the clarification in PORTABLE-ARCHIVE-FORMAT-1.0-CLARIFICATION-33A-3C1.md  
**Scope:** IndexedDB domain vault and its original assets only  
**Supersedes:** The proposed production use of the historical Mopapa 0.2 review package  
**Does not describe:** A full backup of the legacy LocalStorage application

## 1. Design principles

1. Preserve source material byte-for-byte. Derived records must not replace original source payloads.
2. Keep source files, canonical domain records, derived knowledge and asset metadata separately addressable.
3. A successful inspection is not an import. No vault writes occur before explicit confirmation.
4. Never silently discard unsupported, absent, failed or metadata-only source content.
5. Never interpret source filenames or ZIP paths as trusted output paths.
6. Validate the complete archive before the restore commit.
7. A restore is all-or-nothing across the domain records, indexes, metadata and asset object store.
8. The portable format is independent of IndexedDB database version and implementation details.

## 2. Version and identifiers

- Format identifier: `gregoir-portable-vault-archive`
- Format version: `1.0.0`
- Domain data-model version in the current GREGOIR implementation: `2`
- Current IndexedDB database version: `5` (implementation detail; MUST NOT be used as the portable format version)
- Integrity algorithm: SHA-512
- JSON canonicalisation for domain-record digests: RFC 8785 (JCS)
- Bag packaging: BagIt 1.0

An implementation MUST reject an unsupported major format version. A newer minor or patch version may be accepted only when all required features are understood and unknown optional fields can be preserved or safely ignored.

## 3. Archive layout

A valid archive is a BagIt 1.0 bag. The payload layout is:

```text
bagit.txt
bag-info.txt
manifest-sha512.txt
tagmanifest-sha512.txt
data/
  gregoir-archive.json
  records/
    sources.json
    knowledge.json
    evidence.json
    governance.json
    system.json
    conversations.json
    messages.json
  assets/
    collections.json
    objects/
      <generated-asset-id>.bin
  original/
    <generated-source-id>.bin
  integrity/
    records-sha512.json
```

`original/` contains exact bytes of separately preserved source-export members when those members are retained as source evidence. The original member path and filename are metadata only. They MUST NOT be used directly as a payload path.

The original ZIP container itself is not required to be retained. The archive MUST retain the original member files individually when claiming that the corresponding source export was preserved. If the ZIP container itself is explicitly retained, it is an additional original source object.

All payload files MUST be listed in `manifest-sha512.txt`. All BagIt tag files other than `tagmanifest-sha512.txt` MUST be listed in `tagmanifest-sha512.txt`.

## 4. Descriptor and records

`data/gregoir-archive.json` identifies the format, archive, single dataset, data-model version, source applications, included domain collections and required/optional features.

GREGOIR 1.0 archives contain exactly one dataset. The dataset identity is the `datasetId` from the canonical `dataset-manifest` record in the `system` collection. A valid archive MUST contain exactly one such manifest and its `datasetId` MUST match the descriptor.

The seven current domain collections are:

- `sources`
- `knowledge`
- `evidence`
- `governance`
- `system`
- `conversations`
- `messages`

Each collection file is a JSON object with `collection` and `records`. Each record envelope contains `datasetId`, `recordId` and `record`. The complete domain record object is preserved. Unknown record properties MUST NOT be silently removed by archive parsing or re-serialization.

The archive format does not assume every future record kind is known to an older reader. Unknown record kinds MUST be retained as opaque records if the implementation can preserve their bytes/JSON value without altering them. If it cannot, inspection MUST report unsupported content and block a restore that would lose it.

## 5. Original source files and assets

`data/assets/collections.json` records asset collections and their members. Each asset object records:

- generated safe asset ID;
- collection ID;
- original filename as metadata;
- media type;
- byte size;
- last-modified metadata when available;
- SHA-512 digest of the original bytes;
- availability state.

Binary asset payloads are stored under `data/assets/objects/` using generated IDs, never source filenames.

Original source-export members are stored under `data/original/` using generated IDs. Their metadata MUST preserve the original relative member path as data, original filename, byte size, media type when known, SHA-512 digest and availability status.

Availability states are:

- `present`: payload is included and digest verified;
- `metadata-only`: metadata exists but the source export did not contain the payload;
- `failed`: source metadata explicitly reports a failed payload;
- `unsupported`: payload exists but this implementation cannot safely preserve or interpret it.

`metadata-only`, `failed` and `unsupported` are not equivalent to successful preservation. The archive descriptor and validation report MUST make their counts visible. An archive may preserve metadata-only entries, but MUST NOT claim complete payload preservation when any expected payload is absent or unsupported.

Conversation graph nodes without messages MUST be preserved in the original conversation source payload. They MUST NOT be fabricated as message records. Multimodal message content, references and source payloads MUST remain recoverable from the preserved source material even when GREGOIR cannot render them.

## 6. Integrity

`manifest-sha512.txt` protects every BagIt payload file. `tagmanifest-sha512.txt` protects the BagIt tag files.

`data/integrity/records-sha512.json` contains a SHA-512 digest for every domain record. The digest input is the RFC 8785 canonical UTF-8 JSON encoding, without BOM, of this object:

```json
{
  "datasetId": "the dataset identifier",
  "collection": "the collection name",
  "recordId": "the record identifier",
  "record": {}
}
```

The `record` member is the complete original domain record. The integrity index itself is protected by the BagIt payload manifest.

Asset and original-source-file digests are computed over their exact raw bytes, not over a decoded or re-encoded representation. SHA-512 digests are 128 lowercase hexadecimal characters.

An importer MUST independently recompute and compare all record and binary digests before any restore write transaction begins.

## 7. Dataset and conflict policy

- Same dataset, same record identity and same digest: `already-present`.
- Same dataset, same record identity but different digest: `conflict`; never overwrite.
- Same dataset, new record identity: eligible for import.
- Different dataset into an empty domain vault: controlled initialisation, replacing only the bootstrap dataset manifest as part of the atomic restore.
- Different dataset into a populated domain vault: reject.
- A record absent from the archive MUST NOT cause deletion from the destination.
- Multi-dataset archives MUST be rejected by format 1.0 readers.

No merge, overwrite or delete is implied by archive absence.

## 8. Atomic restore

The importer MUST complete archive parsing, path validation, entry-count and size checks, BagIt validation, schema validation, record validation, reference validation, dataset checks and all SHA-512 calculations before opening the final IndexedDB write transaction.

The final restore MUST commit records, index entries, metadata, asset collections and asset blobs in one read/write transaction spanning the relevant object stores. If the browser cannot create or complete that transaction, the restore MUST fail without a partial commit.

The implementation MUST NOT simulate whole-archive atomicity by sequentially calling the existing domain `commitBatch` and asset-save methods; those use separate transactions and do not provide a whole-archive rollback boundary.

## 9. Resource and ZIP safety limits

Format 1.0 uses these initial ceilings for one portable archive:

| Limit | Maximum |
|---|---:|
| Compressed archive input | 1 GiB |
| Total uncompressed payload | 1 GiB |
| One source/asset payload | 256 MiB |
| ZIP entries, including directory and metadata entries | 1,024 |
| Asset/source payload objects | 512 |
| Per-entry expansion ratio | 100:1 |

Implementations MUST also enforce path traversal protection, duplicate-path rejection, symlink rejection, encrypted-entry rejection unless explicitly supported, CRC verification, declared-versus-actual size checks and cancellation. Limits MUST be checked while reading, not trusted solely from ZIP central-directory metadata.

These are portable archive limits, separate from the existing ordinary asset-upload limits (16 MiB per file, 32 MiB per collection, 100 files). They are ceilings, not a promise that every Android device has enough free storage or memory. Importers MUST use bounded-memory processing and MUST NOT load the complete archive or a large binary member into one ArrayBuffer.

The standard Web Crypto `subtle.digest()` API is not incremental. Production implementation MUST use an independently tested incremental SHA-512 implementation or a correctly bounded chunked hashing strategy. It MUST NOT claim streaming SHA-512 while buffering the complete file.

## 10. Scope and non-goals

Format 1.0 backs up the IndexedDB domain vault and original assets stored in that vault. It does not claim to back up the entire GREGOIR application while legacy application features remain in `gregoir.v1` LocalStorage.

It does not require OPFS, permanent chunk storage, cloud services, hosted inference or paid APIs. ZIP processing may be streaming, but archive format semantics do not mandate a particular ZIP library.

## 11. Conformance

A conforming implementation MUST:

- validate BagIt manifests and tag manifests independently;
- validate descriptor, collection and asset metadata schemas;
- reject duplicate JSON object keys and invalid JSON constants;
- validate all seven collection names and dataset identity;
- verify every record and binary digest;
- preserve unknown source payload fields;
- report missing, failed and unsupported source payloads;
- reject unsafe or ambiguous ZIP paths;
- inspect without writes;
- restore atomically or not at all;
- pass synthetic fixtures for graph-only nodes, multimodal content, ready/metadata-only/failed library entries, binary assets, duplicate paths, digest mismatch and transaction rollback.

The real user's ChatGPT export is a private compatibility reference and MUST NOT be committed to the repository or CI artifacts.

# GREGOIR Portable Archive 1.0 — Contract clarification for 33A-3C.1

This clarification is part of the existing `docs/PORTABLE-ARCHIVE-FORMAT-1.0.md` contract. It does not change the archive identifier, format version, file layout, record digest input, or BagIt requirements.

## Version negotiation

Format 1.0 readers accept exactly `1.0.0`. A later minor or patch format version is not implicitly accepted by a 1.0 reader: it requires an updated reader and matching schema. This avoids a contradiction between exact schema validation and the earlier statement that a newer version might be accepted when understood.

## Asset collection metadata

The asset collection descriptor preserves the collection's `id`, `name`, `assetIds`, `createdAt`, `totalSize`, and `fileCount` when those fields are available in the source vault. `createdAt`, `totalSize`, and `fileCount` are optional in the schema to permit metadata from earlier valid records that did not retain those fields. If present, `totalSize` and `fileCount` must agree with the enumerated members and actual payload byte counts.

Each asset ID must occur in exactly one collection's `assetIds` list. Each asset descriptor's `collectionId` must refer to that collection, and the descriptor ID must be present in its collection's `assetIds` list. Duplicate asset IDs, duplicate collection IDs, dangling IDs, and unreferenced asset descriptors are invalid.

## Availability and payload paths

A payload descriptor with `availability: "present"` must have a non-null safe archive path and a valid SHA-512 digest. The payload must exist at that path and its actual byte length and digest must match the descriptor.

A payload descriptor with `availability: "metadata-only"`, `"failed"`, or `"unsupported"` must have a null payload path. A digest may be retained as metadata when it was known independently, but it does not imply that the bytes are included. These states must remain visible in the inspection report.

## JSON parsing and canonicalisation

Every JSON file in the archive must be parsed with duplicate-object-key detection. Duplicate keys are compared after JSON string escape decoding, so `"id"` and `"\u0069d"` are duplicates. Ordinary `JSON.parse()` alone is not sufficient for this check.

Invalid JSON constants, non-finite numbers, malformed number syntax, invalid Unicode scalar sequences, a leading byte-order mark, and trailing non-whitespace content must be rejected.

Record digests are calculated over the RFC 8785 canonical UTF-8 representation of the complete record envelope. Canonicalisation must not depend on object insertion order. The implementation must not silently omit non-enumerable properties, accessors, symbol properties, array holes, or extra array properties: these are not JSON data and must be rejected before digest generation.

Implementations should expose canonical JSON as bounded UTF-8 chunks for incremental hashing. The chunked representation must be byte-for-byte identical to canonicalising the same value as one string. Chunk boundaries must not split UTF-8 code points.

## Streaming qualification

A streaming hash of a binary payload must consume the payload incrementally. It is not sufficient to call `Blob.arrayBuffer()` or to construct a complete byte array before hashing.

The archive writer and reader must separately enforce the 1 GiB archive and expanded-payload limits, 256 MiB per source/asset payload, 1,024 ZIP entry limit, 512 payload-object limit, and 100:1 per-entry expansion ratio while processing actual data. Central-directory metadata is an early rejection aid, not the authoritative actual-byte count.

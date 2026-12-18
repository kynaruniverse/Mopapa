# Historical Gregoir Schema v4 Semantic Validation Contract

**Status:** Historical schema-v4 validation proposal
**Original context:** Predecessor Gregoir application
**Scope:** Proposed cross-field, cross-record and identity-registry validation
**Related historical documents:** `schema-v4-migration-contract.md`, `schema-v4-metadata.schema.json` and `schema-v4-migration-test-matrix.md`
**Authority:** Historical technical reference only. This document does not define current GREGOIR validation requirements, establish implementation status, authorise production changes or create a delivery commitment.

The current product authority is `PRODUCT.md`. Current architecture and technical decisions are governed by `ENGINEERING.md`. Current implementation priorities and sequencing are governed by `ROADMAP.md`.

## 1. Historical proposed validation layers

This section preserves the validation model proposed for the predecessor application's schema-v4 design.

The layers, rules and outcomes below describe that historical proposal. They are not evidence that the validation system exists in GREGOIR, that the proposed schema-v4 model has been approved, or that these rules are current production requirements.

The original proposal considered a schema-v4 dataset valid only when all of these layers passed:

1. JSON parsing and input-domain checks.
2. Existing schema-v3 application and record validation, applied to the preserved records.
3. Schema-v4 metadata JSON Schema validation.
4. Identity-registry semantic validation.
5. Cross-collection reference validation.
6. Migration or import compatibility checks where applicable.

Passing one layer does not imply that later layers pass.

Validation must not silently repair, normalise, discard or rewrite invalid metadata.

## 2. Proposed dataset identity rules

- `datasetId` must be a syntactically valid UUIDv4.
- The UUID must have the version and variant bits required by UUIDv4.
- A valid-looking UUID is not proof that it was generated securely.
- New IDs must originate from a cryptographically secure random source.
- An existing dataset ID must remain unchanged during ordinary load, save and backup export.
- A schema-v4 restore must preserve the supplied dataset ID.
- A schema-v3 restore must generate a new dataset ID through the approved secure-generation procedure.
- Failure to generate a secure ID must prevent the operation from claiming schema-v4 success.

## 3. Proposed portable identity uniqueness rules

The portable identity key is the exact tuple:

`(sourceDatasetId, sourceRecordType, sourceRecordId)`

Validation must reject:

- Duplicate portable identity tuples.
- Missing or empty identity components.
- Unsupported record types.
- Invalid source dataset UUIDs.
- Duplicate entries even if their local record IDs differ.
- Conflicting entries even if their digest values happen to match.

Comparison is exact and case-sensitive for record IDs. UUID comparison must be case-insensitive using the canonical lowercase UUID representation for comparison only. Uppercase and lowercase representations of the same valid UUID identify the same dataset. This rule applies consistently to dataset IDs, portable identity tuples and portable references. The original stored UUID strings must never be silently rewritten or normalised during validation, migration, import, export or backup restore. Duplicate detection must use canonical UUID comparison, including when otherwise identical references use different UUID letter casing.

## 4. Proposed local record resolution rules

For every registry entry:

- `sourceRecordType` determines the local collection to inspect.
- `localRecordId` must resolve using that collection's existing record ID field.
- An `active` entry must resolve to exactly one local record.
- A `suppressed` entry must resolve to no active local record.
- A local record must not be claimed by more than one active portable identity entry.
- The resolved record must have the expected record type.
- A missing, duplicated or contradictory local target invalidates the dataset.

The first schema-v4 implementation profile supports identity resolution only for `conversation` and `message` records. The `memory`, `memorySource` and `memoryRelation` types remain reserved because their record semantics and collections are not yet implemented. An active registry entry using one of these reserved types must produce the `unsupported` validation outcome, not `valid` or `invalid_identity`. A suppressed entry using a reserved type must also produce `unsupported`: the validator cannot safely establish its local lifecycle without the corresponding record semantics. The validator must preserve the original metadata and must not discard, rewrite or reinterpret the entry.

The validator must not rewrite local record IDs to make a registry entry resolve.

## 5. Proposed digest metadata rules

Each entry must satisfy all of these conditions:

- `sourceDigestAlgorithm` is `sha512` or `sha256`.
- `sourceCanonicalisation` is exactly `RFC8785`.
- `sourceDigestInputVersion` is exactly integer `1`.
- SHA-512 digests contain exactly 128 hexadecimal characters.
- SHA-256 digests contain exactly 64 hexadecimal characters.
- Digest comparison is performed on decoded hexadecimal bytes or a consistently defined canonical hexadecimal representation.
- Digest validation must use the exact portable record-envelope digest-input procedure associated with version 1.
- `importedAt` must be a real, calendar-valid UTC timestamp, not merely a string matching the required pattern.
- Invalid calendar dates, impossible time components, leap-second values not supported by the implementation profile, and timestamps without the required UTC `Z` suffix must be rejected.
- Timestamp validation must not silently convert a non-UTC timestamp into UTC or rewrite the supplied timestamp.

The JSON Schema pattern and `date-time` format provide structural checks. Semantic validation must additionally establish that the supplied date and time components represent an actual valid UTC timestamp.

A digest is an integrity comparison, not proof of truth, authorship, source identity or permission.

The registry's stored source digest must not be silently replaced when a record changes.

## 6. Proposed source-reference rules

Every `sourceReferences` item identifies a portable target using:

- `datasetId`
- `recordId`

The first portable archive profile supports references to conversations only.

For this profile:

- Every message envelope must contain exactly one reference to its parent conversation.
- The reference target must have record type `conversation`.
- The reference dataset ID and record ID must match the portable identity of that conversation.
- Conversation envelopes must not contain parent-conversation references.
- Registry `sourceReferences` must preserve the original envelope references exactly.
- The reference `recordId` must equal the message record's unchanged local `conversationId`.
- If the referenced conversation is present in the archive, its portable identity must match the reference exactly.

Validation must reject malformed references, duplicate references, missing parent-conversation references, and references that resolve to a record of the wrong type.

A reference to a conversation outside the current archive is not automatically invalid. It must remain an explicitly external portable reference and must not be rewritten as a local-only ID.

The reference representation does not independently identify a record type. Its interpretation is constrained by the first-profile rules above. Any future profile that permits references to other record types must introduce explicit type-disambiguation rules through a documented format revision. It must not silently reinterpret existing references.

Participants remain conversation-local. They are not promoted into global portable identities.

## 7. Proposed suppression invariants

- A suppressed entry must not resolve to an active local record.
- A suppressed identity must remain in the registry.
- Ordinary import must not reactivate it.
- Ordinary export must not emit it as an active record.
- Suppression must not be represented as a portable deletion receipt.
- Suppression history must not be silently compacted or discarded.

If deleting a conversation also removes imported messages within it, every affected imported message identity must be suppressed as part of the same logical operation.

## 8. Proposed record-preservation requirements

Schema-v4 validation must not modify existing conversation or message records.

The following must remain unchanged through migration:

- Record IDs.
- Conversation IDs and message sequence values.
- Original message text, including whitespace.
- Original and normalised timestamp fields.
- Timestamp precision, timezone and status.
- Author and participant references.
- Quoted-speaker records and UTF-16 code-unit offsets.
- Governance properties.
- Origin metadata.
- Unknown record properties accepted by the schema-v3 record validator.

Validation must operate on the candidate without using a cleaning function that silently changes record content.

## 9. Proposed unknown-property and malformed-input rules

- Existing record-level unknown properties remain preserved.
- The two schema-v4 metadata structures use the exact declared property sets.
- Unknown properties inside an identity registry entry are rejected.
- Unknown root-level application properties must not be treated as a substitute for declared schema-v4 metadata.
- Duplicate JSON object property names must be rejected before ordinary parsing can collapse them.
- Invalid Unicode, lone surrogates, non-finite numbers and malformed JSON must be rejected where they fall outside the portable archive input domain.
- No silent number coercion, property omission or Unicode normalisation is permitted.

## 10. Proposed validation outcomes

The original schema-v4 proposal required an implementation to distinguish at least the following outcomes.

These names and distinctions are preserved as historical design decisions. They do not establish that GREGOIR currently exposes these outcomes or that a schema-v4 validator has been implemented.

- `valid`: all applicable validation layers passed.
- `invalid_structure`: malformed root or registry structure.
- `invalid_identity`: malformed or duplicate portable identity.
- `invalid_reference`: unresolved or contradictory reference.
- `invalid_digest_metadata`: invalid digest procedure or digest representation.
- `invalid_registry_state`: active/suppressed state contradicts local records.
- `unsupported`: a required feature or record type cannot be interpreted safely.

The exact internal result object may be designed during implementation, but callers must be able to distinguish these failure classes without parsing human-readable error text.

## 11. Historical performance and limit considerations

The original proposal did not establish a maximum registry length.

It identified the following measurements as necessary before any implementation of that proposed design:

- Validation time at increasing registry sizes.
- Memory overhead during parse, validation and save.
- Serialization and read-back time.
- Storage usage including recovery copies.
- Performance on representative Android browsers and desktop browsers.

Publish measured limits and a safety margin before setting a production maximum.

## 12. Historical proposed test coverage

The original proposal identified the following tests as necessary to validate its schema-v4 design.

This list is historical test-design material. It does not establish that these tests currently exist, pass, remain outstanding or are approved GREGOIR acceptance criteria.

Any future reuse must first be compared with the actual implementation, existing regression coverage, `ENGINEERING.md` and `ROADMAP.md`.

The proposed tests covered:

- Valid empty registry.
- Valid active and suppressed entries.
- Every required field missing individually.
- Every field with an invalid type.
- Invalid UUID version and variant.
- Uppercase and lowercase representations of the same UUID compare as the same identity.
- UUID comparison does not rewrite the original stored UUID strings.
- Duplicate portable identity, including identities differing only in UUID letter casing.
- Duplicate portable references, including references differing only in UUID letter casing.
- Active and suppressed registry entries using reserved record types produce `unsupported`.
- Invalid calendar dates and impossible UTC time components in `importedAt`.
- Non-UTC timestamps and timestamps without the required `Z` suffix are rejected.
- Duplicate local active mapping.
- Active entry with missing local record.
- Active entry with wrong record type.
- Suppressed entry with an active local record.
- Suppressed entry with no active local record.
- SHA-512 and SHA-256 valid digest lengths.
- Wrong digest lengths and non-hexadecimal characters.
- Unsupported canonicalisation and digest-input versions.
- Duplicate and malformed references.
- Missing and mismatched conversation references.
- Exact record preservation, including unknown properties and whitespace.
- Malformed JSON and duplicate object property names.
- Registry validation after load, save, migration, backup export and restore.

Every negative test must assert that invalid data is rejected without silently changing the active dataset.

## 13. Historical approval boundary

This document and its companion JSON Schema preserve a proposed validation contract developed for the predecessor Gregoir application.

They do not authorise production changes to `store.js`, migration, backup, restore, deletion, import or export behaviour.

The proposed identity, suppression, digest, reference and record-preservation rules are not independently approved current GREGOIR requirements.

The current production application remains on schema v3. The existence of this validation proposal, its companion metadata schema or the related migration test matrix does not establish that schema v4 is implemented or approved.

Any future reuse of this material must be assessed against the current product definition, engineering architecture, implementation roadmap, actual repository and existing test coverage.

No historical requirement or test proposal in this document independently authorises production implementation.
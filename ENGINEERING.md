# Mopapa Engineering

**Status:** Active engineering reference  
**Purpose:** Record the current architecture, technical decisions, constraints and implementation requirements.

## 1. Current architecture

Mopapa is a client-side application built with vanilla JavaScript, HTML and CSS.

Current architectural characteristics:

- No application bundler.
- No package manager or production build step.
- JavaScript is organised into ordered script files.
- Modules use IIFEs and expose functionality through `window.Mopapa`.
- Script loading order is controlled by `index.html`.
- Primary persistence uses browser `localStorage`.
- Current storage key: `mopapa.v1`.
- The application is designed to run locally in a browser.

Do not introduce a framework, build system or dependency merely to reorganise existing code.

## 2. Main code areas

The following are the principal areas of the current application. Consult the actual script loading order in `index.html` before changing dependencies.

| Area | Responsibility |
|---|---|
| `index.html` | Application entry point and script loading order |
| `js/store.js` | Core persistence and store operations |
| `js/memory/` | Memory-entry functionality |
| `js/ask/` | Deterministic Ask retrieval and answer support |
| `js/ui/` | User interface functionality |
| `js/main.js` | Application initialisation |
| `tests/run.js` | Unit and functional test runner |
| `tests/browser.js` | Browser smoke and interaction tests |
| `.github/workflows/` | Automated validation |

The code is authoritative for actual behaviour. Documentation must not override implementation evidence.

## 3. Persistence and data model

### Current storage

The application currently uses `localStorage` under the existing key `mopapa.v1`.

The current application data model is schema version 3.

The application has a native conversation archive foundation with `conversations` and `messages` collections.

The proposed memory collections `memories`, `memorySources` and `memoryRelations` are not yet populated as a functioning memory-management system.

Other existing application data includes entries, learned information, custom rooms and Ask-related state.

Do not assume that the presence of a field or collection means its intended future functionality is implemented.

### Storage constraints

Browser `localStorage` is synchronous, quota-limited and not a transactional database.

Existing conflict handling, validation, recovery and rollback functionality must be assessed from the implementation and tests before being extended.

Rollback and recovery must not be described as universally guaranteed or atomic unless the implementation proves that guarantee.

### IndexedDB

IndexedDB is not currently approved as a replacement for the existing persistence architecture.

Reconsider it only when measured storage requirements or a specific capability demonstrate that the current approach is inadequate.

Do not migrate storage speculatively.

## 4. Ask architecture

Ask is intended to be deterministic and evidence-based.

Its responsibilities include:

- Interpreting the user's query.
- Matching relevant saved information.
- Resolving candidate matches.
- Selecting supporting source entries.
- Returning an answer when evidence is sufficient.
- Abstaining or requesting clarification when evidence is inadequate.
- Maintaining repeatable behaviour.

The original source entries must remain authoritative.

Aliases and learning support may improve retrieval, but must not manufacture evidence or turn an unsupported answer into a supported one.

Extracted candidate information must not silently enter Ask learning or be treated as confirmed memory.

Changes to matching or source selection must be evaluated against the existing benchmark and regression tests.

## 5. Testing and verification

The project uses automated unit, structured-scenario and browser tests.

The last verified baseline recorded for this documentation consolidation was commit:

`c2622b0796bafee95a820ed99eded9cfbfdae0ac`

At that commit, the reported results were:

| Test category | Result |
|---|---:|
| Ask answer criteria | 42/42 |
| Ask clarification | 1/1 |
| Ask abstention | 7/7 |
| Exact source sets | 50/50 |
| Required sources retrieved | 50/50 |
| Repeatability | 50/50 |
| Unit tests | 675/675 |
| Structured scenarios | 16/16 |
| Browser tests | 110/110 |

These are historical results for that verified commit, not a claim about any later unverified changes.

Every meaningful implementation batch should:

1. Add or update regression tests.
2. Run the relevant local or browser checks available to the project.
3. Be pushed to GitHub.
4. Be checked against the resulting Actions run.
5. Be marked verified only after the relevant checks pass.

A passing test suite does not prove that untested security, privacy or recovery properties are guaranteed.

## 6. Security and data integrity

Security decisions must be explicit and testable.

Important requirements include:

- Validate data before accepting it into the store.
- Preserve original source content.
- Detect malformed and conflicting records.
- Avoid treating identifiers as proof of authorship.
- Use secure randomness where identifiers require unpredictability.
- Ensure failed operations do not silently corrupt existing user data.
- Test failure paths, not only successful operations.
- Make recovery outcomes visible to the user.
- Do not claim deletion from external copies that Mopapa cannot control.

The schema-v4 fault-injection and migration work is not complete. Its outstanding requirements must remain visible in the roadmap.

## 7. Portable archive format

A portable archive specification has been developed separately from the current application implementation.

The following decisions were recorded in the version 0.2 specification:

- BagIt 1.0 package structure.
- ZIP may contain the BagIt package.
- SHA-512 is the default file and record integrity algorithm.
- RFC 8785 JSON Canonicalization Scheme is used for canonical JSON.
- Record digest input uses the specified envelope and digest-input version 1.
- Five record collections are defined.
- Format version 1.0.0 populates conversations and messages; the other three collections are reserved.
- Record identity is the tuple `(datasetId, recordId)`.
- Messages use fully qualified conversation references.
- Integrity uses record digests and BagIt manifests.
- A hash chain or Merkle tree is not required.
- Signatures are optional and are not required for archive validity.
- An import with the same identity and same digest is idempotent.
- An import with the same identity and a different digest is a conflict.
- Absence from an archive does not authorise deletion.
- An external copy cannot be remotely erased by deleting a local record.
- Verification reports separate result dimensions rather than collapsing all checks into one generic valid/invalid result.

These are format-level design decisions. They do not mean that Mopapa currently implements portable archive import or export.

### Compatibility issue to resolve

The portable archive descriptor permits a non-empty string dataset ID.

The schema-v4 application metadata design requires a UUIDv4 dataset ID.

Portable format validity and compatibility with a particular Mopapa application schema must be treated as separate checks until this difference is resolved.

### Package validation issue

The portable archive package contained a discrepancy between the digest printed in `CONFORMANCE.md` for vector 001 and the digest in `vectors/vector-001.expected.txt`.

Independent canonicalisation and SHA-512 reproduction supported the value in the expected vector file:

`8d0f37d03476e75653cd5ef586397a8258e62b7c9a22b66bc307eafb5d644243679f07ab15863dcfe608951f3cd96e288c9882baad58a7de78621f4760a2ac40`

The expected vector file contains the independently reproduced digest, but section 12 of the packaged `CONFORMANCE.md` still contains the obsolete digest `d0310e2b49751a4ba47b7def7f0d4c197fd8bd1b7640de246fca6f8f16bc76f4c82c85ab9ef3fc457b3383a80f4c6231642e03eb597847648a7d46c3b16fc395` and outdated candidate-vector wording.

The correct digest is recorded in `vectors/vector-001.expected.txt` and independently reproduced by the validation workflow. The workflow does not currently compare the digest printed in `CONFORMANCE.md` against that expected value.

The packaged conformance text therefore remains an identified inconsistency. Do not describe the entire package as internally reconciled until it is corrected and checked.

The package checksum previously recorded for the uploaded archive was:

`9c99eb70adb58955bddc7b49ba9881788418b6be30cee40e78859ebad19c1b42`

The current uploaded package SHA-256 matches the workflow's expected checksum. The independent validation workflow must still be run against this exact package after its repository move. A successful vector check does not resolve the separate stale digest printed in `CONFORMANCE.md`.

## 8. Schema v4

Schema v4 remains a proposed migration and validation direction, not the current production data model.

The existing schema-v4 work includes contracts, schemas, test matrices, benchmark protocols and reports.

Outstanding work includes:

- Fault injection for storage conflicts.
- Recovery-copy failure handling.
- Secure-randomness failure handling.
- Candidate validation failures.
- Rollback failure handling.
- Production structural validation.
- Production semantic validation.
- Cross-reference validation.
- Complete recovery verification.
- A justified registry size limit.
- A safe and tested migration path.

The existing benchmark results are not sufficient to establish a production registry limit.

The benchmark used synthetic fixtures and different browser/device environments. It did not establish the performance of a complete production schema-v4 validator and recovery process.

Do not implement or migrate to schema v4 solely because its design documents exist.

## 9. Data governance requirements

Future memory functionality must provide explicit handling for:

- Source attribution.
- User-supplied versus imported information.
- Candidate versus approved memories.
- Conflicting statements.
- Changes over time.
- Superseded information.
- Expiry and retention.
- Correction and deletion.
- Relationships between memories and sources.
- Auditability of important changes.

Origin labels must not be treated as proof of authorship.

A memory derived from a conversation must retain a traceable relationship to the relevant source material.

## 10. Implementation rules

- Preserve the existing coding conventions unless a change is justified.
- Inspect callers and script load order before changing shared functions.
- Prefer focused modules over duplicated logic.
- Do not create a second test for behaviour already covered adequately.
- Do not weaken existing tests to make a change pass.
- Add tests for negative and failure paths.
- Avoid speculative schema changes.
- Do not add paid services or hosted inference.
- Keep source text and provenance intact.
- Update this file only when an engineering decision or constraint materially changes.

## 11. Documentation authority

This is the authoritative engineering reference.

`PRODUCT.md` defines what the product should do.

`ROADMAP.md` records what is implemented, verified, outstanding or deferred.

`README.md` provides the project overview and entry point.
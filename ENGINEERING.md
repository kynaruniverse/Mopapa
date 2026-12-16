# GREGOIR Engineering

Version: 2.1
Status: Authoritative engineering reference
Purpose: Records the current architecture, technical decisions, constraints, security requirements and implementation boundaries.

---

## 1. Engineering Authority

GREGOIR's engineering must implement the governing product definition in "PRODUCT.md" and follow the delivery sequence in "ROADMAP.md".

The four maintained root documents have distinct responsibilities:

- "README.md": project overview and entry point.
- "PRODUCT.md": product purpose, principles and intended behaviour.
- "ENGINEERING.md": actual architecture, technical decisions and engineering constraints.
- "ROADMAP.md": implementation status, verification and delivery priorities.

The repository's code and passing tests determine what is implemented.

A documented proposal is not an implemented capability.

A successful test suite does not establish guarantees beyond the behaviour it actually tests.

## 2. Current Application Architecture

The existing application is a client-side application built with vanilla JavaScript, HTML and CSS.

Current characteristics:

- No application bundler.
- No production package installation requirement.
- JavaScript organised into ordered script files.
- IIFE-based modules.
- Existing functionality exposed through "window.Mopapa".
- Script loading order controlled by "index.html".
- Primary persistence still uses browser "localStorage".
- Existing primary storage key: "mopapa.v1".
- Current application data model: schema version 3.

The product name is GREGOIR. The existing namespace and storage key remain unchanged for compatibility.

Do not rename them as part of documentation or branding work.

Do not introduce a framework, build system or dependency merely to reorganise existing code.

Any architectural replacement must be justified by a demonstrated requirement and a safe migration plan.

## 3. Main Code Areas

Consult the actual script loading order in "index.html" before changing dependencies.

Area| Responsibility
"index.html"| Application entry point and script loading order
"js/store.js"| Existing core persistence and store operations
"js/store/"| Storage adapters and related storage responsibilities
"js/memory/"| Memory-entry functionality
"js/ask/"| Deterministic Ask retrieval and answer support
"js/ui/"| User interface functionality
"js/main.js"| Application initialisation
"tests/run.js"| Unit and functional test runner
"tests/browser.js"| Browser smoke and interaction tests
".github/workflows/"| Automated validation

The table is an architectural guide, not a replacement for inspecting the actual repository.

Before modifying a shared function, identify its callers and existing tests.

## 4. Current Persistence Architecture

### 4.1 Live storage

The current live application continues to use browser "localStorage" through the synchronous storage adapter.

The primary data key remains:

"mopapa.v1"

The current application data model remains schema version 3.

The store still exposes synchronous operations to existing callers.

This is important because startup, loading, saving, error handling, recovery and archive operations currently depend on synchronous behaviour.

### 4.2 Synchronous storage adapter

"js/store/storage-adapter.js" provides the application's synchronous storage boundary.

Its API includes:

- "getItem(key)"
- "setItem(key, value)"
- "removeItem(key)"
- "key(index)"
- "length()"

It wraps the existing browser storage behaviour.

It does not itself make the application asynchronous or migrate the live store to IndexedDB.

### 4.3 Asynchronous storage adapter

"js/store/async-storage-adapter.js" provides a Promise-based storage interface.

Its API includes:

- "getItem(key)"
- "setItem(key, value)"
- "removeItem(key)"
- "keys()"

It validates the backend contract and normalises synchronous exceptions and asynchronous rejections into Promise failures.

A legacy synchronous-storage bridge exists.

This foundation does not mean the live store has completed its transition to asynchronous persistence.

### 4.4 IndexedDB backend and archive repository

#### 4.4.1 IndexedDB storage backend

"js/store/indexeddb-storage-adapter.js" provides an isolated asynchronous IndexedDB key/value backend.

Its responsibilities include:

- Validating the IndexedDB host and configuration.
- Lazy database opening.
- Handling database upgrades.
- Handling blocked and failed opens.
- Clearing failed cached open promises so a later operation can retry.
- Closing connections on version changes.
- Executing read and write transactions.
- Enumerating keys.
- Propagating transaction failures.

It is not connected as a replacement for the live application store.

#### 4.4.2 Separate archive repository

"js/store/archive-repository.js" provides a separate IndexedDB repository for conversation archive records.

Its database is "mopapa-archive-v1", version 1. It creates:

- "conversations", keyed by record ID.
- "messages", keyed by record ID, with an index on "conversationId".
- "metadata", keyed by metadata key.

Its public operations are:

- "loadAll".
- "loadConversation".
- "replaceAll".
- "putConversation".
- "putMessage".
- "replaceConversation".
- "getMetadata".
- "deleteConversation".

The repository uses transactional reads and writes. Its tested safeguards include record and identifier validation, referential integrity, message ownership, participant-reference integrity, sequence integrity, atomic replacement, deletion consistency, multi-instance access and failure rollback.

The repository supports "generic" validation mode and explicit "schema-v3" validation mode. Strict mode delegates to "js/store/archive-validation.js" and validates the candidate conversation/message collections within the relevant write transaction.

This is a separate repository foundation, not the live archive persistence system. The current archive UI continues to use the synchronous application store and its schema-v3 collections in "mopapa.v1".

No existing application archive data has been migrated to this database. No live UI connection, backup/restore coordination or asynchronous application startup has been completed.

Do not describe this repository as the production archive or the live application store.

#### 4.4.3 Promise-based live archive service boundary

"js/store/archive-service.js" introduces a Promise-based archive service interface.

The service is created from the existing archive persistence boundary and currently delegates to the existing synchronous LocalStorage-backed application store.

Its operations include:

- "read".
- "ensureDatasetIdentity".
- "enable".
- "createConversation".
- "updateConversation".
- "addMessage".
- "inspectConversationImport".
- "importConversations".

The read operation returns detached archive collections rather than exposing the store's mutable arrays. When a schema-v3 dataset identity exists, it uses the store's verified archive snapshot operation.

The service checks the existing write mode and recovery state before permitting write operations or import inspection.

This is an asynchronous service contract, not an asynchronous persistence implementation. The underlying LocalStorage operations remain synchronous.

The live archive UI migration to this service is complete and verified.

The UI obtains detached archive snapshots through the service and routes archive activation, conversation creation, participant updates, message creation, import inspection and import confirmation through its Promise-based operations.

The live archive UI has no direct Mopapa.store calls. Successful writes are followed by a refreshed archive snapshot before the updated state is rendered. Write controls are disabled while operations are pending.

Import preview is displayed only after service-side inspection succeeds. Import confirmation uses the service import operation.

The existing browser suite verifies asynchronous loading, archive writes, import preview, duplicate handling, backup/restore and failure/recovery behaviour.

Repository-wide verification is performed automatically by GitHub Actions on every push. The workflow runs the JavaScript syntax check, unit test suite and browser test suite. GitHub Actions is the authoritative live record of the latest commit's verification result. This document records engineering behaviour and architecture, not individual CI run numbers or changing test totals.

A verified cleanup removed an obsolete duplicate synchronous import-preview renderer. The active Promise-based import-preview path remains in place, and the browser suite passed after the cleanup.

This completes the live UI migration to the Promise-based service boundary. It does not complete the IndexedDB migration.

The service still delegates to the synchronous LocalStorage-backed store. The current production provider remains LocalStorage. IndexedDB remains inactive. No archive migration, dual-write behaviour or replacement of the live application store is introduced by this integration.

#### 4.4.4 Separate IndexedDB domain repository

"js/store/indexeddb-domain-repository.js" provides a separate IndexedDB domain repository. It is distinct from both the conversation archive repository described above and the live application's LocalStorage-backed store.

Its database is "gregoir-domain-vault", version 2. It creates three object stores:

- "records".
- "indexEntries".
- "metadata".

Its implemented capabilities include:

- Domain record operations.
- Indexed queries.
- Cursor-based pagination.
- Atomic batch commits.
- Record revisions.
- Optimistic concurrency checks.

The repository advertises the following capabilities:

- "atomicBatches: true".
- "recordRevisions: true".
- "indexedQueries: true".
- "cursorPagination: true".
- "durableCommits: false".
- "crossContextCoordination: false".
- "stagedImports: false".

The capability flags are important. Atomic batch support and record revisions must not be interpreted as proof of durable commits, cross-context coordination or staged-import support.

The repository is loaded by "index.html", but it is not the live application's production persistence system. Its existence does not mean that the application has migrated to the domain repository or that production records are being stored in it.

"tests/vault-domain-repository-conformance.js" provides shared conformance coverage. Browser verification exercises the provider contract, atomicity, indexed queries, cursor pagination, concurrent database opens and revision conflicts across repository instances.

This domain repository is a separate technical foundation. Do not conflate it with "js/store/archive-repository.js", the Promise-based archive service, or the synchronous LocalStorage-backed production store.

### 4.5 Why a direct replacement is unsafe

The existing store is synchronous.

IndexedDB is asynchronous.

The existing application depends on immediate results from operations including:

- "load()".
- "save()".
- "saveError()".
- Archive creation and update operations.
- Import and restore operations.
- Recovery and rollback operations.

A direct replacement would change the timing and error semantics of these operations.

The transition must include a deliberate redesign of:

- Application startup.
- Initial data loading.
- Save lifecycle.
- Error propagation.
- Save rollback.
- Recovery copies.
- Concurrent writes.
- Multi-tab behaviour.
- Archive operations.
- Import and restore.
- User-visible recovery status.

Do not introduce a hybrid architecture in which some operations await persistence while other callers assume it has already completed.

### 4.6 Storage constraints

Browser "localStorage" is synchronous and quota-limited. It is not a transactional database.

The application currently serialises and stores its main dataset as a single record. This creates scaling and quota concerns as conversation archives grow.

Existing conflict handling, validation, recovery and rollback functionality must be assessed from the implementation and tests before being extended.

Rollback and recovery must not be described as universally guaranteed or atomic unless the implementation proves that guarantee.

## 5. Storage Direction and Migration Requirements

IndexedDB is the leading browser-storage candidate because an isolated implementation and failure tests now exist.

It is not yet approved as a live replacement.

Other platform candidates include:

- SQLite for native or desktop environments.
- SQLite-backed native Android storage.
- OPFS.
- SQLite WASM where appropriate.

Evaluate storage against:

- Transactional behaviour.
- Data integrity.
- Recovery.
- Large archive imports.
- Attachments.
- Query performance.
- Storage limits.
- Migration.
- Portability.
- Offline operation.
- Device security.

A production migration must include:

1. A defined source and destination data model.
2. Pre-migration validation.
3. A preserved recovery copy.
4. A controlled migration process.
5. Verification of record counts and identities.
6. Verification of content and relationships.
7. Defined handling of interrupted migration.
8. Defined rollback behaviour.
9. Tests for quota, corruption and transaction failures.
10. Clear user-visible success and failure states.

Do not delete the original data until the new store has been independently verified and the recovery requirements are satisfied.

## 6. Current Data Model and Archive

The current application has a native conversation archive foundation with "conversations" and "messages" collections.

Other existing application data includes entries, learned information, custom rooms and Ask-related state.

The proposed collections:

- "memories"
- "memorySources"
- "memoryRelations"

must not be treated as a complete, functioning memory-governance system merely because they appear in design work or validation code.

Distinguish between:

- Existing production data.
- Proposed schema.
- Reserved archive collections.
- Test fixtures.
- Imported source records.
- Approved personal knowledge.

The current application data model is schema version 3.

The live conversation archive remains part of the schema-v3 application dataset in "mopapa.v1". The separate IndexedDB archive repository is an isolated implementation and test foundation; it does not change the live data model or establish that migration has occurred.

Schema v4 remains a proposed migration and validation direction, not the production data model.

## 7. Ask Architecture

Ask is intended to be deterministic and evidence-based.

Its responsibilities include:

- Interpreting the user's query.
- Matching relevant saved information.
- Resolving candidate matches.
- Selecting supporting source entries.
- Returning an answer when evidence is sufficient.
- Abstaining or requesting clarification when evidence is inadequate.
- Maintaining repeatable behaviour.

Original source entries remain authoritative.

Aliases and learning support may improve retrieval, but must not manufacture evidence or turn an unsupported answer into a supported one.

Extracted candidate information must not silently enter Ask learning or be treated as confirmed memory.

Changes to matching or source selection must be evaluated against existing benchmarks and regression tests.

Future retrieval may use additional methods where justified, but evidence selection and permission enforcement must remain governed by deterministic, testable rules.

## 8. Portable Archive Format

A portable archive specification exists separately from the current application implementation.

Recorded format decisions include:

- BagIt 1.0 package structure.
- ZIP may contain the BagIt package.
- SHA-512 as the default file and record integrity algorithm.
- RFC 8785 JSON Canonicalization Scheme for canonical JSON.
- The specified envelope and digest-input version 1.
- Five record collections defined by the format.
- Format version 1.0.0 populates conversations and messages; other collections are reserved.
- Record identity is the tuple "(datasetId, recordId)".
- Messages use fully qualified conversation references.
- Integrity uses record digests and BagIt manifests.
- A hash chain or Merkle tree is not required by the current format.
- Signatures are optional and are not required for archive validity.
- An import with the same identity and same digest is idempotent.
- An import with the same identity and a different digest is a conflict.
- Absence from an archive does not authorise deletion.
- Deleting a local record cannot remotely erase an external copy.
- Verification reports separate result dimensions rather than collapsing all checks into one generic valid/invalid result.

These are format-level decisions.

They do not mean that the application currently implements complete portable archive import and export.

### 8.1 Compatibility issue

The portable archive descriptor permits a non-empty string dataset ID.

The schema-v4 application metadata design requires a UUIDv4 dataset ID.

Portable format validity and compatibility with a particular application schema must remain separate checks until this difference is resolved.

### 8.2 Conformance validation status

The initially uploaded v0.2 package contained a discrepancy between the digest printed in "CONFORMANCE.md" for vector 001 and the digest in "vectors/vector-001.expected.txt".

The discrepancy has been corrected. The digest in the packaged conformance document now matches the expected-vector file.

The independent validation workflow now:
- Recomputes the canonical bytes and SHA-512 digest for the applicable vectors.
- Checks that the conformance document contains exactly one vector 001 digest.
- Confirms that the conformance-document digest matches the expected-vector digest.
- Verifies the package checksum and ZIP integrity.
- Performs the independent schema and BagIt checks defined by the workflow.

The corrected package passed the independent validation workflow. The exact repository checkpoint and workflow evidence are recorded in "GREGOIR-COMPLETION-CHECKLIST.md".

This verifies the package checks performed by the workflow. It does not establish complete application-level portable archive import, export or restore.

## 9. Schema v4

Schema v4 remains a proposed migration and validation direction.

Existing schema-v4 work includes contracts, schemas, test matrices, benchmark protocols and reports.

Outstanding requirements include:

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

Existing benchmark results are not sufficient to establish a production registry limit.

Synthetic fixtures and CI browser environments do not establish performance on the user's physical Android device.

Do not implement or migrate to schema v4 solely because its design documents exist.

## 10. GREGOIR Domain and Governance Architecture

The long-term product has four connected foundations.

### 10.1 Personal Memory Vault

Responsible for original personal records, imported conversations, documents, attachments, events and other supported information.

Original information must remain distinguishable from summaries and derived knowledge.

### 10.2 Evidence-Backed Knowledge Ledger

Responsible for candidate and approved memories, provenance, evidence relationships, temporal validity, contradictions, correction, supersession and deletion.

Approved memories must retain meaningful relationships to their supporting records.

### 10.3 Context Governance

Responsible for controlling information disclosed to connected AI systems.

It requires identity, scoped permissions, purpose limitations, minimum disclosure, Context Contracts, policy evaluation, disclosure records and revocation.

### 10.4 Action Governance

Responsible for delegated agent authority.

It requires Action Contracts, operation limits, approval workflows, enforcement boundaries, safe execution, revocation and execution records.

Access to information does not grant authority to act.

### 10.5 Shared policy principles

Context and action governance must share consistent principles for:

- Identity.
- Permission.
- Purpose.
- Scope.
- Expiry.
- Approval.
- Audit.
- Revocation.

The two governance domains must remain distinct in what they authorise.

## 11. Security and Data Integrity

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
- Do not claim deletion from external copies GREGOIR cannot control.
- Keep untrusted imported content separate from executable instructions.
- Apply least privilege to every external connection.
- Deny requests when identity or permission cannot be established.
- Do not expose unrestricted credentials to agents.
- Treat approval, execution and successful completion as separate events.

### 11.1 Enforcement limitations

GREGOIR can only enforce or verify activity that passes through a boundary it controls or can reliably inspect.

An external agent with independent credentials may bypass GREGOIR.

The product must not claim universal prevention of unauthorised actions.

Revocation prevents future supported activity where enforcement is available. It cannot undo completed external actions or erase information already disclosed.

### 11.2 Cryptographic integrity

Cryptographic mechanisms may support:

- Record integrity.
- Signed audit records.
- Append-only event sequences.
- Hash-linked records.
- Integrity checkpoints.
- Verifiable exports.
- Deletion and supersession receipts.

Cryptography does not make a compromised device or stolen signing key trustworthy.

Signing-key generation, protection, recovery and rotation must be designed and tested.

Do not describe an audit ledger as absolutely tamper-proof.

## 12. Protocol and Interoperability Direction

### 12.1 MCP

MCP is the primary initial interoperability target.

Begin with read-only retrieval of approved memories and supporting evidence.

Use explicit scopes and deny unrestricted vault access.

Implement against the current official specification at the time of development.

### 12.2 HCP

Monitor Human Context Protocol work.

Adopt useful principles such as person-governed context, explicit authorisation, purpose limitation, time-limited access, revocation, disclosure transparency and portability.

Do not make a changing draft wire format a production dependency.

### 12.3 A2A

A2A may be useful for coordination between independent agents.

It is not required for the first context provider or action governance implementation.

### 12.4 MCP Apps

Interactive embedded interfaces may improve memory review, permission management and approvals.

GREGOIR must not depend on one provider's embedded application framework.

### 12.5 Other standards to evaluate

Use established standards where appropriate for:

- OAuth 2.1 and OpenID Connect.
- WebAuthn and passkeys.
- JSON Schema.
- RFC 8785 canonical JSON.
- Ed25519 signatures.
- BagIt RFC 8493.
- OpenTelemetry.
- W3C Verifiable Credentials where suitable for claims and receipts.

These are evaluation targets, not a requirement to introduce every standard immediately.

Do not use a verifiable credential system as a replacement for the main personal memory database.

## 13. Platform Architecture

GREGOIR is intended to support web, desktop and Android surfaces.

The core domain and governance logic must not be tied to one user interface.

Web/PWA

Retain the existing web application as the initial surface.

A browser page must not be assumed to provide persistent local server functionality or capabilities unavailable to browser environments.

Desktop

A desktop companion may provide:

- Local AI integrations.
- Local MCP hosting.
- Vault management.
- Agent supervision.
- Controlled local execution boundaries.
- Portable archive operations.

Tauri is a candidate, not an automatic decision.

Android

Android must eventually provide dependable local storage, device security, backup, restore and access to the governed personal context.

Capacitor and native Kotlin remain candidates until a technical assessment supports a decision.

Do not rewrite the application in Kotlin or Rust before the portable core and storage boundaries are established.

## 14. Privacy and External Services

The core product must remain useful without paid APIs, hosted inference or mandatory cloud services.

No hidden paid fallback is permitted.

External connections must be explicit, scoped and inspectable.

The product must distinguish:

- Data stored locally.
- Data transmitted to another service.
- Data disclosed to an AI provider.
- Authority delegated to an agent.
- Operations executed by an external service.

Remove unnecessary third-party network requests where practical.

Self-host required static assets where practical.

Do not introduce mandatory cloud synchronisation without a complete security, encryption, key-recovery and conflict-resolution design.

## 15. Testing and Verification

The project uses automated unit, structured-scenario and browser tests.

### 15.1 Historical implementation checkpoint

Implementation checkpoint commit:

"bac25f3b17d1741aa30b1e9df624d0ecf28b66c0"

GitHub Actions push workflow #731, run ID "48675395531", completed successfully on 10 December 2026. This is historical evidence for that implementation checkpoint, not the current repository verification status.

The workflow verified:

Test category| Result
Unit tests| 741/741
Browser tests| 100/100
JavaScript syntax checks| Passed
Browser smoke-test job| Passed
Firefox disposable storage benchmark| Completed

The browser suite includes the verified live archive UI integration, asynchronous snapshot refresh, conversation and participant operations, message creation, import inspection, duplicate handling, backup/restore and existing failure/recovery behaviour.

The cleanup in this commit removes an obsolete duplicate import-preview renderer. It does not replace or remove the active asynchronous import-preview path.

The Firefox disposable benchmark is synthetic CI evidence. Its 5,000-identity-entry / 4,500-generated-message scenario encountered a quota error during warm-up. This is not a physical Android measurement, a production storage limit or proof of production schema-v4 validation and recovery behaviour.

Historical specialised Ask evaluation results were recorded at earlier checkpoints. These included 33 named evaluation tests, 64/64 semantic source-support checks and 50/50 repeatability results. They must remain attributed to the workflows that actually executed them. They are not additional results from workflow #731.

This historical checkpoint verifies the results listed above only. It does not establish an IndexedDB production migration, schema-v4 production adoption, complete portable archive reconciliation or deployment verification for this exact commit.

### 15.2 Verification rules

Every meaningful implementation batch should:

1. Add or update regression tests.
2. Run relevant local or browser checks available to the project.
3. Be pushed to GitHub.
4. Be checked against the resulting Actions run.
5. Be inspected for unintended changes.
6. Be marked verified only after the relevant checks pass.

GitHub Actions is the authoritative live record of verification for the current repository commit. Static documentation must not attempt to mirror the latest repository HEAD, workflow run number or changing test totals.

The completion checklist records significant verification milestones only. A milestone should be recorded when it establishes meaningful implementation behaviour, a completed engineering stage, an important security or integrity property, or independently verified conformance.

Routine documentation-only pushes, formatting changes and ordinary maintenance commits do not require checklist updates. During active development, the exact pushed commit and its relevant Actions run must still be inspected before an implementation batch is marked verified. This verification activity does not require a permanent documentation entry for every push.

A passing test suite does not prove untested security, privacy or recovery properties.

### 15.3 Test preservation

Do not weaken existing tests to make a change pass.

Do not remove tests merely to reduce test counts.

Consolidation is permitted only when duplication or obsolete behaviour is demonstrated and equivalent or stronger coverage is retained.

## 16. Implementation Rules

- Preserve existing coding conventions unless a change is justified.
- Inspect callers and script load order before changing shared functions.
- Prefer focused modules over duplicated logic.
- Preserve source text and provenance.
- Keep storage migration separate from unrelated product changes.
- Do not introduce speculative schema changes.
- Do not add paid services or hosted inference.
- Keep failure and recovery paths visible.
- Treat imported content as untrusted data.
- Distinguish a proposed feature from an implemented capability.
- Update this document only when an engineering decision or constraint materially changes.

## 17. Repository Identity and Documentation

The product name is GREGOIR.

The repository currently remains "kynaruniverse/Mopapa".

The existing implementation namespace remains "window.Mopapa".

The existing local storage key remains "mopapa.v1".

The current application UI and some manual benchmark artefacts still contain visible Mopapa branding. The user-visible GREGOIR rebrand is not yet complete.

Do not perform a blind global replacement. The existing "window.Mopapa" namespace, "mopapa.v1" storage key, "mopapa-archive-v1" database name, imported origin values, fixture identifiers and portable archive package names are compatibility or historical identifiers. Any code-level rename must distinguish visible copy from persisted identifiers and include an explicit compatibility, migration and recovery plan.

These identifiers must not be changed as part of a documentation-only rebrand.

Any future code-level rename or storage-key migration requires a separate compatibility assessment, tests, recovery plan and explicit implementation batch.

The root documentation is authoritative:

- "PRODUCT.md" defines what the product should do.
- "ENGINEERING.md" defines actual architecture and technical constraints.
- "ROADMAP.md" records implementation status and delivery priorities.
- "README.md" provides the project overview and entry point.

Supporting documents under "docs/" preserve technical evidence, specifications and historical decisions. They must not become competing product or engineering authorities.
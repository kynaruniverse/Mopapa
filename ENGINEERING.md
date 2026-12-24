# GREGOIR Engineering

Version: 2.2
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

Current implementation characteristics:

- No application bundler.
- No production package installation requirement.
- JavaScript organised into ordered script files.
- IIFE-based modules.
- Existing functionality exposed through `window.Gregoir`.
- Script loading order controlled by `index.html`.
- Primary persistence still uses browser `localStorage`.
- Existing primary storage key: `gregoir.v1`.
- Current application data model: schema version 3.

These are facts about the existing implementation, not permanent architectural requirements.

The product name is GREGOIR. The predecessor namespace, storage keys, database names and branding do not constrain the new architecture.

The user has explicitly authorised discarding all existing application data if doing so produces a substantially better implementation. There is no requirement to preserve the legacy schema, migrate legacy records, maintain backwards compatibility or retain obsolete code solely for historical continuity.

Useful existing functionality, validated algorithms, research and tests should be retained where they support GREGOIR. Existing implementation details must not be retained merely because they already exist.

Legacy persistence must remain isolated and inactive once its replacement is ready. Do not delete or disable it before the replacement has passed its required tests.

Any internal rename must still be deliberate and tested. Avoid blind global replacements that could damage unrelated identifiers, fixtures or specifications.

Do not introduce a framework, build system or dependency merely to reorganise existing code. Introduce tooling only when it materially improves the reliability, security or maintainability of the product.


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

"gregoir.v1"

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

Its database is "gregoir-archive-v1", version 1. It creates:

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

This is a separate repository foundation, not the live archive persistence system. The current archive UI continues to use the synchronous application store and its schema-v3 collections in "gregoir.v1".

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

The live archive UI has no direct Gregoir.store calls. Successful writes are followed by a refreshed archive snapshot before the updated state is rendered. Write controls are disabled while operations are pending.

Import preview is displayed only after service-side inspection succeeds. Import confirmation uses the service import operation.

The existing browser suite verifies asynchronous loading, archive writes, import preview, duplicate handling, backup/restore and failure/recovery behaviour.

Repository-wide verification is performed automatically by GitHub Actions on every push. The workflow runs the JavaScript syntax check, unit test suite and browser test suite. GitHub Actions is the authoritative live record of the latest commit's verification result. This document records engineering behaviour and architecture, not individual CI run numbers or changing test totals.

A verified cleanup removed an obsolete duplicate synchronous import-preview renderer. The active Promise-based import-preview path remains in place, and the browser suite passed after the cleanup.

This completes the live UI migration to the Promise-based service boundary. It does not complete the IndexedDB migration.

The service still delegates to the synchronous LocalStorage-backed store. The current production provider remains LocalStorage. IndexedDB remains inactive. No archive migration, dual-write behaviour or replacement of the live application store is introduced by this integration.

#### 4.4.4 Separate IndexedDB domain repository

"js/store/indexeddb-domain-repository.js" provides a separate IndexedDB domain repository. It is distinct from both the conversation archive repository described above and the live application's LocalStorage-backed store.

Its database is "gregoir-domain-vault", version 4. It creates three object stores:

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
- "crossContextCoordination: true".
- "stagedImports: false".

The capability flags are important. Cross-context coordination is supported for revision-checked writes to the same database: IndexedDB read/write transaction ordering ensures that competing writes re-evaluate their revision preconditions against committed records. Browser verification exercises this behaviour across separate tabs. This does not provide a global lock for unrelated operations or establish physical-disk durability. Durable commits and staged imports remain unsupported.

The repository is loaded by "index.html" and is now connected to the live application startup through "js/core/vault-runtime.js".

After the existing application lifecycle starts, an owner-mode session initialises the domain runtime. Read-only sessions skip domain initialisation.

The first user-facing feature connected to this runtime is Vault Sources, implemented in "js/ui/vault-sources.js". It creates, reads, updates, queries and deletes user-authored note records through the domain service and the canonical "sources" collection.

This is a deliberately limited vertical integration. It does not replace the legacy LocalStorage-backed application store. Keep, Ask, rooms, tasks, existing memory entries, backup and restore continue to depend on the existing application persistence architecture.

  Vault Sources does not migrate legacy records, copy legacy data, or dual-write between persistence providers. Its records are stored separately in "gregoir-domain-vault".

The domain repository is therefore live for the Vault Sources feature, but it is not yet the authoritative persistence system for the whole application.


The repository's capability flags remain:

- "atomicBatches: true".
- "recordRevisions: true".
- "indexedQueries: true".
- "cursorPagination: true".
- "durableCommits: false".
- "crossContextCoordination: true".
- "stagedImports: false".

Cross-context coordination is supported for revision-checked writes to the same database. It does not provide a global lock for unrelated operations or establish physical-disk durability.

The current Vault Sources implementation does not apply application-layer encryption to stored notes. Browser and device protections are not a substitute for a GREGOIR data-protection design. Do not treat the new vault as ready for substantial sensitive personal information until the threat model, encryption requirements, key management and recovery strategy have been designed and verified.

"tests/vault-domain-repository-conformance.js" provides shared conformance coverage. Browser verification exercises the provider contract, atomicity, indexed queries, cursor pagination, concurrent database opens, revision conflicts across repository instances and competing writes across separate browser tabs.

Do not conflate this domain repository with "js/store/archive-repository.js", the Promise-based archive service, or the legacy LocalStorage-backed application store.


#### 4.4.5 ChatGPT conversation ingestion

The domain runtime now also supports ChatGPT conversation ingestion through:

- `js/core/vault-conversation-records.js`: prepares canonical conversation and message records, preserving source payload and provenance.
- `js/core/vault-conversation-import.js`: coordinates preflight inspection, duplicate recognition, conflict detection and persistence.
- `js/ui/vault-conversation-import.js`: provides the user-facing JSON file selection, preview, confirmation and import workflow.

The import interface is integrated into Vault Sources. It uses the existing ChatGPT JSON parser and accepts a locally selected `conversations.json` file. File reading and parsing occur in the browser. The file is not uploaded to a remote import service.

The workflow is deliberately confirmation-based:

1. The user selects a JSON export.
2. The existing parser produces conversation and message structures.
3. The coordinator validates the complete parsed input and inspects existing records without writing.
4. The interface displays the inspection summary.
5. The user explicitly confirms the import.
6. The coordinator rechecks existing records and persists new conversations through the domain service.

Each conversation and its associated messages are committed in one atomic batch. Conversations are processed sequentially, rather than placing an entire potentially large export into one transaction. If processing stops part-way through, the same import can be retried: previously committed conversations are recognised and verified, while remaining conversations can be imported.

An existing conversation is considered already present only when its import provenance and payload match and all associated messages pass integrity checks. The volatile top-level `receivedAt` field is excluded from payload equality because the parser assigns a new receipt timestamp when the same export is read again. Changed payloads, conflicting provenance, missing messages or altered message data are treated as conflicts rather than silently overwritten.

The browser suite verifies actual file selection, preview, absence of writes before confirmation, persistence, reload and repeated-import recognition.

This establishes a working ChatGPT JSON ingestion path into the domain vault. It does not establish full fidelity against the user's actual export, preservation of every attachment or unsupported content type, complete portable archive import/export, or migration of the legacy archive and application store. Those remain separate requirements.

The import interface does not replace the existing legacy archive import, backup or restore workflows. Those remain available until their replacements are implemented and verified.

### 4.5 Required application transition

The live application currently depends on synchronous LocalStorage operations. The intended production architecture is asynchronous.

The transition must replace the persistence assumptions throughout the application rather than disguise asynchronous operations behind synchronous interfaces.

The application must use explicit asynchronous domain services for:

- Initialisation and hydration.
- Record creation, reading, updating and deletion.
- Atomic multi-record operations.
- Import and export.
- Recovery and restoration.
- Concurrency and conflict handling.
- User-visible persistence status.

A successful write must not be reported before the underlying repository confirms completion.

No production feature may continue writing to a retired persistence system after the new system becomes authoritative.

Do not introduce dual writes or two competing sources of truth.

### 4.6 Canonical persistence decisions

GREGOIR will use one canonical domain repository contract.

The contract will be independent of the user interface and storage technology. Platform-specific providers will implement the same documented behaviour and pass shared conformance tests.

The initial architecture is local-first and offline-capable. Mandatory cloud synchronisation, hosted databases and external accounts are excluded.

The first production provider will be selected only after it passes the repository contract, transaction, failure, recovery, concurrency and realistic workload tests.

IndexedDB is the leading browser candidate, not an automatically approved production implementation.

SQLite is a leading candidate for native and desktop environments. Other providers may be considered only where a demonstrated platform requirement justifies them.

The archive remains a distinct domain service, but conversations and messages must not require a permanently competing persistence architecture. They must use the canonical repository boundary and the same production persistence authority.

### 4.7 Repository requirements

The canonical repository must provide:

- Stable record identities.
- Explicit record types and collection boundaries.
- Validated create, read, update and delete operations.
- Atomic multi-record transactions where required.
- Record revisions and optimistic concurrency checks.
- Explicit, allowlisted indexes.
- Cursor-based pagination for large collections.
- Referential integrity where records depend on other records.
- Defined deletion and supersession behaviour.
- Consistent error semantics.
- Reliable close, reopen and failure handling.
- Shared provider conformance tests.

Indexes must be deliberately declared. Do not automatically index every record property or duplicate sensitive and large values unnecessarily.

Repository capabilities must be accurately advertised. A provider must not claim durability, cross-context coordination, staged imports or other guarantees that its implementation and tests do not establish.

A successful transaction completion is the application's commit boundary. Do not equate this with an absolute physical-disk persistence guarantee.

Cross-tab and multi-instance writes must have explicit conflict semantics. Conflicts must be detected and surfaced rather than silently overwriting newer records.

Large imports must support validation and staging before becoming authoritative. An interrupted import must not leave a partially accepted dataset presented as complete.

### 4.8 Data migration and legacy retirement

There is no requirement to migrate the existing schema-v3 dataset into the new architecture.

The old application data may be discarded. A legacy export may be offered as an optional courtesy, but it must not dictate the new architecture or delay implementation.

Do not build permanent compatibility layers, dual-write mechanisms or complex migrations solely to preserve data the user has explicitly authorised us to discard.

The retirement sequence is:

1. Establish the canonical domain model and repository contract.
2. Implement and verify the selected production provider.
3. Implement domain services and asynchronous application lifecycle.
4. Move all required application features to the new services.
5. Verify application behaviour, failure handling, recovery and repository-wide tests.
6. Confirm that no active production caller depends on the legacy store.
7. Remove obsolete legacy persistence code, adapters, migration paths and tests only after their responsibilities have been replaced and equivalent or stronger coverage exists.

The old store may remain temporarily as isolated historical code during the transition. It must not remain a second production authority.

### 4.9 Backup, recovery and portability

Backup and recovery are core vault capabilities.

The repository and domain services must support independently verifiable exports and controlled restoration.

Import and restore must validate identities, content, relationships and integrity before accepting changes.

Recovery must distinguish a verified successful restore from a partial, rejected or interrupted operation.

Exported data must remain useful independently of GREGOIR.

No external copy may be represented as deleted merely because a local record was deleted.

### 4.10 Production readiness

The persistence architecture is not production-ready until:

- All production reads and writes use the canonical domain services.
- No synchronous legacy persistence path remains active.
- Repository conformance tests pass.
- Transaction and revision behaviour is verified.
- Concurrency and conflict behaviour is verified.
- Interrupted imports and failed writes are handled safely.
- Backup, export and restore are verified.
- The security model for stored personal information is established.
- The actual supported platform workload has been measured.
- The application can operate without paid or hosted dependencies.

The implementation and tests, not this design document, determine when these requirements have been met.

## 5. Canonical Domain Model

GREGOIR's data model must reflect the product's four connected foundations.

It must distinguish original information from knowledge derived from that information and from permissions governing its disclosure or use.

The canonical model must support the following logical domains.

### 5.1 Original source records

Preserve original conversations, messages, documents, attachments, notes, events and other supported information.

Original source material must remain distinguishable from summaries, interpretations and extracted claims.

Source identity, origin, attribution, timestamps and relevant relationships must be retained where available.

### 5.2 Knowledge records

Represent candidate, approved, rejected, corrected, disputed and superseded knowledge.

A knowledge record must retain its provenance and meaningful links to supporting evidence.

It must support temporal validity, uncertainty, contradiction and explicit user decisions.

A derived claim must never silently become an original source record.

### 5.3 Evidence relationships

Evidence relationships must connect knowledge to the source records that support, contradict or qualify it.

The model must allow evidence to be inspected independently of the claim it supports.

Missing or invalid evidence relationships must be detectable.

### 5.4 Governance records

Represent connection identities, permissions, Context Contracts, Action Contracts, approval requests, disclosure records, execution records, revocation and relevant policy decisions.

Context access and action authority must remain distinct.

A connection must not obtain unrestricted access merely because it has authenticated.

### 5.5 System and operational records

Represent dataset identity, schema versions, migrations, integrity checkpoints and other necessary system metadata.

Transient diagnostics and UI state must not be mistaken for permanent personal knowledge.

Audit records must be designed as first-class records with defined integrity and retention behaviour.

### 5.6 Model design rules

The exact physical collections and schemas must be established before production domain migration.

Use stable identifiers, explicit types, schema versions, timestamps, revision metadata and provenance references where appropriate.

Do not create collections merely because they appeared in an earlier proposal or legacy implementation.

Do not add speculative fields or abstractions without a demonstrated domain requirement.

The model must support independent validation and portable export.

The four foundations must use this shared model rather than creating unrelated copies of personal information and permissions.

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

### 11.3 Protection of personal data at rest

Local storage does not automatically provide adequate protection for sensitive personal information.

Before the new production vault is used for substantial personal data, GREGOIR must establish and test a documented threat model and data-protection design.

The design must cover:

- Data exposure through browser profiles, device access and application origins.
- Encryption of stored personal information where required by the threat model.
- Encryption-key generation, protection, recovery and rotation.
- Passphrase and device-authentication options where appropriate.
- Backup and export protection.
- Data access by connected AI systems and external integrations.
- Malicious or compromised same-origin application code.
- Device loss, theft and account compromise.
- Recovery when credentials or keys are unavailable.

Use established cryptographic standards and platform security facilities. Do not invent cryptographic algorithms or claim that encryption prevents access by malicious code already executing within an authorised application context.

Encryption must not be introduced without a tested recovery strategy. Losing an encryption key must not be disguised as a recoverable storage error.

The product must explain the limits of its protection accurately.

No mandatory cloud key escrow or paid security service is permitted.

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

GREGOIR must have one platform-independent domain and governance core.

The core must not depend on a particular user interface, storage provider, AI model or external service.

Platform-specific adapters provide storage, device security, user interface and integration capabilities. They must implement explicit contracts and pass relevant shared conformance tests.

### Web and PWA

The web application is the initial production surface.

IndexedDB is the leading local repository candidate for web, subject to the production requirements in this document.

Browser limitations must be documented honestly. A browser application must not claim native operating-system capabilities or guarantees it cannot provide.

### Desktop

A desktop application may provide stronger local integration, local MCP hosting, vault management and controlled execution boundaries.

SQLite is a leading storage candidate.

Tauri is a candidate framework, not a predetermined decision.

### Android

Android must eventually provide reliable local storage, device security, backup, restoration and access to the same governed personal context.

SQLite-backed native storage is a leading candidate.

Capacitor and native Kotlin remain implementation options until a practical technical assessment establishes the best route.

### Platform independence

Do not rewrite the application in Kotlin, Rust or another language merely to pursue platform independence.

First establish the domain model, repository contract, governance core and independently testable services.

Platform surfaces must not create separate competing versions of personal knowledge or permission rules.

### Synchronisation

Multi-device synchronisation is not a core dependency.

Do not introduce synchronisation until identity, encryption, key recovery, conflict resolution, deletion semantics and offline behaviour have been fully designed and tested.

Local-first operation must remain useful without a cloud account or hosted service.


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

The existing implementation namespace remains "window.Gregoir".

The existing local storage key remains "gregoir.v1".

The current application UI and some manual benchmark artefacts still contain visible Gregoir branding. The user-visible GREGOIR rebrand is not yet complete.

Do not perform a blind global replacement. The existing "window.Gregoir" namespace, "gregoir.v1" storage key, "gregoir-archive-v1" database name, imported origin values, fixture identifiers and portable archive package names are compatibility or historical identifiers. Any code-level rename must distinguish visible copy from persisted identifiers and include an explicit compatibility, migration and recovery plan.

These identifiers must not be changed as part of a documentation-only rebrand.

Any future code-level rename or storage-key migration requires a separate compatibility assessment, tests, recovery plan and explicit implementation batch.

The root documentation is authoritative:

- "PRODUCT.md" defines what the product should do.
- "ENGINEERING.md" defines actual architecture and technical constraints.
- "ROADMAP.md" records implementation status and delivery priorities.
- "README.md" provides the project overview and entry point.

Supporting documents under "docs/" preserve technical evidence, specifications and historical decisions. They must not become competing product or engineering authorities.
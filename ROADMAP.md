# GREGOIR Roadmap

Version: 2.3
Updated: 24 December 2026
Status: Governing execution roadmap
Governing product definition: "PRODUCT.md"
Purpose: Defines the transformation required to take the existing application to the completed GREGOIR Personal AI Control Plane.

---

## 1. Purpose

This roadmap translates GREGOIR's governing product definition into an ordered programme of implementation, verification and delivery.

It identifies:

- What the existing application already provides.
- What is incomplete or unreliable.
- What must be preserved.
- What must be improved or replaced.
- What must be built.
- The dependencies between capabilities.
- The order in which work should happen.
- How each stage will be verified.
- What constitutes completion of the core product.

This is not a proposal to rewrite everything.

The existing application contains useful functionality, tests, archive foundations and engineering decisions. Those assets must be assessed and reused wherever they support the new product.

The objective is controlled transformation, not unnecessary replacement.

## 2. Governing Development Rules

These rules apply to every stage.

### 2.1 Product definition takes priority

"PRODUCT.md" is the authority on what GREGOIR must become.

Existing architecture must not limit the product vision. Equally, the product vision does not justify unnecessary rewrites.

### 2.2 Build working capabilities, not endless specifications

Documentation must support implementation.

Every substantial development stage must produce working functionality, meaningful tests or a verified technical foundation.

Do not create additional large documents unless required to implement, secure, operate or independently verify a capability.

### 2.3 Preserve working functionality

Do not remove existing features simply because the product direction has changed.

Preserve functionality that remains useful, including:

- Keep and Ask.
- Rooms and tags.
- Dated entries and tasks.
- Completion and pins.
- Keepsakes and resurfacing.
- Source-backed answers and abstention.
- Conversation archive foundations.
- Backup, restore and recovery.
- Conflict detection.
- Existing validation and security safeguards.

A feature may be redesigned later, but its existing value must first be understood.

### 2.4 Preserve and strengthen tests

Existing tests are evidence of previous behaviour.

Do not remove tests to reduce test counts or make a new implementation easier to pass.

Tests may be consolidated or replaced only when genuine duplication or obsolete behaviour is demonstrated and equivalent or stronger coverage is retained.

Every new capability needs tests for normal behaviour, failure behaviour, security boundaries and recovery where relevant.

### 2.5 No paid dependencies

The development strategy remains:

- No paid APIs.
- No required subscriptions.
- No metered services.
- No mandatory hosted inference.
- No hidden paid fallbacks.
- No infrastructure that creates unavoidable running costs.
- No mandatory cloud account or synchronisation.

Optional user-controlled integrations may be considered later, but the core product must remain useful without paid services.

### 2.6 AI is optional and governed

AI may propose interpretations, candidate memories and actions.

Deterministic software must govern persistence, permissions, approvals, policy enforcement and audit records.

No AI model may become the sole authority for whether an operation is permitted.

### 2.7 Security is a product requirement

Security cannot be postponed until the end.

Identity, permissions, data boundaries, integrity, recovery, deletion and auditability must be designed into the relevant capabilities.

### 2.8 Verification before completion

A change is not complete because code has been written or pushed.

Completion requires evidence from appropriate tests, workflow runs, browser checks, integrity checks and deployment verification where relevant.

No stage is marked complete until its exit criteria are met.


### 2.9 Retire legacy constraints deliberately

The product is GREGOIR. The existing repository and implementation identifiers are historical.

The user has authorised discarding all existing application data where doing so improves the architecture.

There is no requirement to preserve the schema-v3 dataset, maintain old storage compatibility or retain obsolete code.

Preserve useful functionality, proven algorithms, research and meaningful test coverage. Do not preserve legacy implementation merely for continuity.

Do not perform blind global renames. Retire old identifiers and persistence paths deliberately, after the replacement has been verified.

No legacy migration or compatibility work may delay the canonical architecture unless a new, explicit requirement justifies it.

## 3. Current-State Baseline

This section records the verified starting position for this roadmap revision. It must be updated when implementation evidence changes.

### 3.1 Existing product capabilities

The application has:

- Keep and Ask modes.
- A pet-based user interface.
- Six built-in rooms and custom rooms.
- Entries, tags and dated information.
- Tasks, completion and pins.
- Keepsakes and resurfacing.
- A deterministic Ask engine.
- Source-backed answers, clarification and abstention.
- Alias and learning support.
- A conversation and message archive foundation.
- Local persistence.
- Backup and restore.
- Recovery copies and conflict detection.
- A substantial automated test suite.

These features form the starting product, not the finished product.

### 3.2 Existing architecture

The current implementation uses:

- Vanilla JavaScript, HTML and CSS.
- No application bundler.
- No production package installation requirement.
- IIFE-based modules.
- Ordered script loading through "index.html".
- "window.Gregoir" as the existing implementation namespace.
- Browser "localStorage" under the existing key "gregoir.v1".
- A schema version 3 application data model.
- A large store module that has been undergoing controlled extraction.
- Separate Ask modules.
- GitHub Actions for automated verification.
- A Vercel deployment used for development, preview and verification. No real users or public beta are assumed at this stage.

The existing code namespace and storage key are compatibility identifiers. Their presence does not change the product's name.

The architecture is not yet approved as the final multi-platform architecture.

### 3.3 Verified implementation progress

The following Stage 1 implementation batches have been completed and verified.

Batch| Work| Status
1| Persistence lifecycle assessment| Verified
2| Synchronous storage adapter foundation| Verified
3| Storage adapter contract and migration readiness| Verified
4| Synchronous storage dependency assessment| Verified
5| Promise-based asynchronous storage foundation| Verified
6| Isolated IndexedDB backend implementation| Verified
7| IndexedDB failure recovery and multi-instance verification| Verified
8| Live-store asynchronous migration assessment| Verified
9| Separate IndexedDB archive repository foundation| Verified
10| Archive integrity and failure handling| Verified
11| Archive lifecycle and concurrency verification| Verified
12| Indexed archive conversation retrieval| Verified
13| Transactional conversation deletion| Verified
14| Consistent archive write validation| Verified
15| Archive record and metadata validation| Verified
16| Atomic archive replacement regression coverage| Verified
17| Concurrent archive access and replacement consistency| Verified
18| Concurrent archive deletion and replacement consistency| Verified
19| Archive deletion and concurrency hardening| Verified
20| Atomic conversation replacement| Verified
21| Message ownership integrity| Verified
22| Concurrent conversation deletion and replacement consistency| Verified
23| Shared archive domain-validator extraction| Verified
24| Schema-v3 archive repository validation boundary| Verified
25| Transactional schema-v3 enforcement in the archive repository| Verified
26| Schema-v3 cross-record integrity regression coverage| Verified
27| Participant-reference integrity| Verified
28| Promise-based archive service boundary| Verified
29–30| Live archive UI migration to the Promise-based service and asynchronous browser verification| Verified

31 | Conversation import orchestration, integrity verification and repeat-import timestamp correction | Verified
32A | ChatGPT conversation import UI integration, real browser file-selection regression and persistence verification | Verified


Recent repository-wide audit remediation has been completed and independently verified. The work includes:

- Correcting the portable backup repeat-export failure.
- Modernising the GitHub Actions workflows.
- Correcting tag-explorer result navigation and focus.
- Enforcing fail-closed multi-tab write ownership.
- Correcting the portable archive conformance package and adding an automated consistency check.

The completion checklist records significant completed implementation milestones and their supporting verification evidence. It is not a live repository-status dashboard. GitHub Actions remains the authoritative record of verification for the current repository commit.

The live archive UI continues to use the Promise-based archive service boundary. That service still delegates to synchronous LocalStorage; the live persistence migration remains outstanding.

The Firefox benchmark is synthetic CI evidence. Its 5,000-identity-entry / 4,500-generated-message scenario encountered a quota error during warm-up. This is not a physical Android measurement or a production storage limit.

### 3.4 Current persistence and archive implementation

The live application continues to use synchronous browser localStorage through "js/store/storage-adapter.js", with the primary application record stored under "gregoir.v1".

The legacy application data model remains schema version 3. Existing memory-entry, Ask-learning, backup, restore, recovery and most application feature callers still depend on synchronous store operations. The separate asynchronous domain runtime is now initialised during owner-mode startup and is used by the new Vault Sources feature.

The repository now also contains:

- A Promise-based asynchronous storage contract in "js/store/async-storage-adapter.js".
- An isolated IndexedDB backend in "js/store/indexeddb-storage-adapter.js".
- A separate IndexedDB archive repository in "js/store/archive-repository.js".
- Shared archive validation in "js/store/archive-validation.js".

The archive repository uses the IndexedDB database "gregoir-archive-v1", with "conversations", "messages" and "metadata" object stores.

Its tested API includes:

- "loadAll".
- "loadConversation".
- "replaceAll".
- "putConversation".
- "putMessage".
- "replaceConversation".
- "getMetadata".
- "deleteConversation".

The repository supports generic validation and an explicit strict "schema-v3" validation mode. Strict mode validates candidate conversation/message collections within the relevant write transactions. The validation work covers record shape, conversation/message relationships, participant references, message ownership and sequence integrity.

The IndexedDB archive repository remains isolated. The live archive UI does not use it. Existing schema-v3 conversation and message data has not been migrated out of "gregoir.v1". The main application persistence lifecycle has not been converted to IndexedDB.

Do not describe IndexedDB as the live production store or claim that the application has completed its storage migration.

A Promise-based archive service boundary exists in "js/store/archive-service.js". It delegates to the existing synchronous LocalStorage store and returns detached archive snapshots.

The live archive UI migration to this service is complete and verified. The integration covers asynchronous loading and rendering, archive activation, conversation creation, participant updates, message creation, import inspection and import confirmation. Successful writes are followed by a refreshed archive snapshot before the updated state is rendered.

The service contract does not make LocalStorage asynchronous. IndexedDB remains inactive as the live application persistence provider, and the existing application data has not been migrated out of "gregoir.v1".

A separate IndexedDB domain repository exists in "js/store/indexeddb-domain-repository.js". Its application-facing runtime is now connected to owner-mode startup through "js/core/vault-runtime.js".

The first live feature using this runtime is Vault Sources. It stores user-authored notes in the canonical "sources" collection through the domain service. The feature has browser verification for creation, listing, persistence across reload, editing, revision conflicts and deletion.

This is a limited feature integration, not a completed application persistence migration. Existing Keep, Ask, rooms, tasks, backup, restore, recovery and archive features continue to depend on the legacy LocalStorage-backed application store.

The domain vault and legacy application store are separate. No migration, copying or dual writes have been introduced.

The domain repository is live for Vault Sources only. It must not yet be described as the authoritative persistence provider for the whole application.


The domain vault now also has a user-facing ChatGPT conversation import workflow. The interface is integrated into Vault Sources and uses the existing ChatGPT JSON parser, the canonical conversation/message record preparation layer and the conversation import coordinator.

The user selects a local JSON export, receives an inspection preview and explicitly confirms before persistence. The coordinator validates the input, detects conflicts and verified duplicates, and commits each conversation with its messages in one atomic batch. Repeated imports recognise matching conversations and verify their associated messages rather than duplicating them.

The integration is covered by a real browser test that selects a file, inspects the preview, confirms that no records exist before approval, imports the records, reloads the application and verifies that a repeated export is recognised as already present.

This is a working ingestion feature, not completion of the entire portable vault. The user's actual ChatGPT export has not yet been structurally inspected, and attachment fidelity, unsupported content reporting, portable application export/restore and migration of the legacy archive remain outstanding.

The current source-note feature does not apply application-layer encryption. A documented and tested threat model, data-protection design, encryption-key strategy and recovery process remain prerequisites before the vault is used for substantial sensitive personal information.

The legacy LocalStorage provider remains authoritative for the existing application features until their replacement, backup and recovery strategy has been implemented and independently verified.

### 3.5 Portable archive and schema status

The repository contains a separately specified portable archive package and an independent validation workflow.

The format work covers BagIt packaging, canonical JSON, record digests, manifests, conversation/message records, dataset identity and import identity principles.

The previously identified conformance-document digest discrepancy has been corrected and independently checked by the portable archive validation workflow. The package-level checks are verified, but the package is not a complete application-level import/export capability.

Schema v4 remains a proposed application migration and identity-registry direction. The current production application model is schema v3. Schema-v4 design documents, JSON Schema, synthetic fixtures and benchmark reports are not evidence that schema-v4 production validation, migration, registry persistence, backup or restore has been implemented.

Do not migrate production data to schema v4 without a separately approved design, complete failure/recovery coverage and a verified migration plan.

### 3.6 Current product gaps

The following capabilities are not established as complete:

- Safe live integration of the IndexedDB archive repository.
- Full asynchronous application persistence lifecycle across all production features.
- Migration of existing archive records with verified rollback and recovery.
- Backup and restore that include the separate IndexedDB archive.
- Verification of the integrated ChatGPT importer against the user's actual export, including attachment and non-text content fidelity.
- Additional AI conversation import formats.
- Complete portable application import/export and restore.
- Candidate memory extraction and review.
- Approved memory lifecycle and deletion governance.
- Comprehensive evidence relationships and provenance.
- Temporal validity and contradiction handling across approved knowledge.
- Reliable real-world Ask performance against a representative personal corpus.
- Platform-independent core engine.
- Working MCP context provider.
- Context Contracts and policy enforcement.
- Disclosure ledger and revocation.
- Agent identity and trust governance.
- Action Contracts and controlled execution.
- Approval workflows and accountable action records.
- Emergency suspension and anomaly detection.
- Completed Android and desktop surfaces.
- Completed GREGOIR user-visible application rebrand.
- Production-ready vault data protection, including the threat model, encryption requirements, key management and recovery.

### 3.7 ChatGPT export status

The user previously reported a ChatGPT export containing 233 files.

The actual export archive has not been available for verified structural inspection. The repository already contains a ChatGPT JSON parser and an archive import workflow, but this does not establish full fidelity against the user's actual export or preservation of every attachment and non-text payload.

The export must be inspected when supplied. Its reported file count must not be treated as proof of its actual structure or contents.

This does not block unrelated implementation work.


## 4. Definitive Delivery Strategy

GREGOIR will be delivered through eight major milestones.

The milestones define the authoritative order of delivery. The detailed implementation sections that follow are work packages supporting this sequence, not ten separate competing programmes.

The product vision remains unchanged. The objective is to deliver a coherent, secure and independently governed personal AI control layer without unnecessary infrastructure or speculative work.

### Milestone 1 — Establish the GREGOIR Foundation

- Finalise the canonical domain model.
- Finalise the asynchronous repository contract.
- Select and verify the first production storage provider.
- Establish the platform-independent domain and governance boundaries.
- Implement the asynchronous application lifecycle.
- Define data protection, key management and recovery requirements.
- Remove the legacy synchronous persistence architecture after replacement.
- Establish meaningful repository conformance and failure tests.

Exit condition: The application uses one authoritative persistence system and its core domain operations are independent of the user interface.

### Milestone 2 — Complete the Personal Memory Vault

- Preserve original information and source relationships.
- Support reliable conversation and document ingestion.
- Preserve supported attachments and non-text content.
- Provide record inspection and management.
- Implement portable export and validated restoration.
- Verify integrity, backup and recovery.

Exit condition: The user can preserve, inspect, export and restore personal information without depending on an AI provider.

### Milestone 3 — Build the Evidence-Backed Knowledge Ledger

- Generate candidate memories from supported source material.
- Provide user-controlled review, approval, rejection and correction.
- Preserve provenance and supporting evidence.
- Represent temporal validity and changing information.
- Handle contradictions, uncertainty and supersession.
- Ensure deleted or rejected knowledge does not silently reappear.

Exit condition: Approved knowledge is traceable to evidence and remains under user control.

### Milestone 4 — Deliver Reliable Personal Retrieval

- Improve deterministic retrieval.
- Retrieve relevant approved knowledge and supporting evidence.
- Distinguish original statements, derived claims and uncertainty.
- Abstain when evidence is insufficient.
- Evaluate retrieval against established benchmarks and realistic scenarios.

Exit condition: Personal questions receive repeatable, evidence-backed answers or honest abstention.

### Milestone 5 — Deliver Context Governance

- Establish connection and agent identity.
- Implement Context Contracts.
- Enforce scoped, purpose-limited access.
- Apply minimum necessary disclosure.
- Record disclosures.
- Support inspection, expiry and revocation.
- Provide the initial read-only interoperability interface through MCP.

Exit condition: Compatible external AI systems can access only the approved information permitted by enforceable policies.

### Milestone 6 — Deliver Action Governance

- Implement Action Contracts.
- Define operation scopes and limits.
- Implement approval workflows.
- Enforce restrictions at supported execution boundaries.
- Separate requests, approvals, execution and outcomes.
- Support expiry, revocation and safe failure handling.

Exit condition: Supported agents can perform only operations authorised by enforceable user-controlled policies.

### Milestone 7 — Deliver Trust and Accountability

- Establish verifiable audit records.
- Record policy decisions, disclosures and supported actions.
- Provide agent identity and authority inspection.
- Implement emergency suspension.
- Verify integrity and audit export.
- Add behavioural assessment and anomaly detection where justified.

Exit condition: Users can inspect what supported agents requested, what GREGOIR permitted, what was executed and what evidence remains.

### Milestone 8 — Complete Platform Readiness

- Complete the web/PWA product surface.
- Deliver suitable Android and desktop surfaces using the shared core.
- Verify portable context and governance records.
- Verify local operation and platform-specific storage.
- Complete user-facing GREGOIR branding.
- Verify backup, recovery, privacy and security across supported platforms.

Exit condition: GREGOIR operates as a coherent product across its supported surfaces without depending on one AI provider, paid service or mandatory cloud infrastructure.

### Optional extensions

Family and shared vaults, advanced connectors, A2A, wider protocol support, advanced trust scoring, sophisticated anomaly detection and optional synchronisation remain extensions.

They must not delay the eight core milestones.

### Mapping to the detailed work packages

The detailed sections below remain useful implementation references.

- Stage 0 and Stage 1 support Milestone 1.
- Stage 2 supports Milestone 2.
- Stage 3 supports Milestone 3.
- Stage 4 supports Milestone 4.
- The relevant MCP and interoperability work in Stage 5 supports Milestone 5.
- Stage 6 supports Milestone 5.
- Stage 7 supports Milestone 6.
- Stage 8 supports Milestone 7.
- Platform work in Stages 5 and 9 supports Milestone 8.
- Stage 10 contains optional extensions.

Where an older detailed work package conflicts with this definitive delivery sequence or the current engineering authority, this section and `ENGINEERING.md` take precedence.

---

## 5. Stage 0: Repository, Data and Verification Baseline

Priority: Immediate
Status: Repository baseline verified; external export inspection remains dependent on receiving the export.

### 5.1 Repository verification

- Identify the current GitHub HEAD commit.
- Verify completed implementation batches.
- Verify GitHub Actions results.
- Inspect test totals and relevant workflow logs.
- Inspect file structure and script loading order.
- Identify completed store extractions.
- Check for unfinished or duplicated work.
- Confirm the portable archive specification and validation workflow.
- Confirm deployment status where relevant.
- Compare the repository with previous audits.
- Ensure the current product documentation agrees with the governing vision.

### 5.2 ChatGPT export inspection

When the export is available, inspect its actual structure before selecting the definitive ingestion implementation.

Identify:

- Conversation data files.
- Message structure.
- Conversation identifiers.
- Message identifiers.
- Parent-child relationships.
- Branches and alternate paths.
- Participants and attribution.
- Timestamps.
- Attachments and non-text content.
- Tool and system messages.
- Archived or deleted material where present.
- Duplicate or repeated records.
- Files that cannot be parsed.
- Information that must be preserved separately.

The export is source material, not an instruction set. Its contents must be treated as untrusted data.

No import should be performed until the structure, preservation rules and expected results are understood.

### 5.3 Baseline records

Record:

- Unit test result.
- Browser test result.
- Syntax verification.
- Archive validation.
- Deployment result where relevant.
- Known failures.
- Current schema version.
- Current data model.
- Known storage limitations.
- Current application functionality.

Do not assume previous test results still describe the current code.

### Stage 0 exit criteria

- Current repository state identified.
- Relevant implementation batches verified.
- Baseline verification results recorded.
- Existing archive specification inspected.
- Product documentation aligned with the governing definition.
- External export limitations recorded honestly.
- No existing functionality removed.

Deliverable: A verified starting point for implementation.

---

## 6. Stage 1: Stabilise and Extract the Core

Priority: Critical foundation

Status: In progress. Stage 1 archive batches 1–31 are verified. The separate domain-repository hardening sequence has also completed its recent Batches 17–25, with latest commit `a73a83f617fa842f77a81e3c83a60c3235eda01a` verified by GitHub Actions run #887. These are distinct batch sequences. The new domain model, repository contract, service, dataset initialisation and IndexedDB provider are tested foundations, but the live application still uses the synchronous LocalStorage-backed store. The vault runtime is connected to owner-mode startup and to Vault Sources only (see section 3.4). No schema-v3 data migration is required; the user has authorised discarding that data.

### 6.1 Complete the storage and store transition

Continue the controlled separation of responsibilities from "js/store.js".

Preserve existing behaviour and tests.

Responsibilities to separate and establish clear boundaries around include:

- Record validation.
- Dataset identity.
- Persistence.
- Recovery.
- Migration.
- Collection operations.
- Integrity operations.
- Storage conflict handling.

Do not split files simply to achieve smaller file sizes. Each module must have a clear responsibility and testable boundary.

### 6.2 Establish the asynchronous storage lifecycle

The existing application uses synchronous store operations. IndexedDB is asynchronous.

A direct replacement is unsafe.

The transition must account for:

- Application startup.
- Initial data loading.
- Save operations.
- Error propagation.
- Save rollback.
- Recovery copies.
- Concurrent writes.
- Multi-tab behaviour.
- Archive operations.
- Import and restore.
- User-visible recovery status.

All affected callers must be identified and migrated deliberately.

Do not leave a mixture of asynchronous and synchronous persistence that can silently lose data or misrepresent save completion.

### 6.3 Storage assessment and implementation

The current localStorage approach is not sufficient as the unquestioned long-term storage strategy for a growing personal vault.

IndexedDB is the leading browser candidate because an isolated backend and its tests now exist.

It is not yet the production store.

Evaluate storage using actual data and workload requirements.

Candidates include:

- IndexedDB for browser storage.
- SQLite for native or desktop environments.
- SQLite-backed native Android storage.
- OPFS or SQLite WASM where appropriate.

Assess:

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

Do not perform a blind replacement of localStorage.


The selected approach must have verified failure handling, recovery, conformance and repeatable tests.

The existing schema-v3 dataset may be discarded. Do not implement a migration, dual writes or compatibility layers merely to preserve the old implementation. The live application still needs to transition to the canonical domain services and selected provider; this is a replacement of the active persistence architecture, not a migration of legacy records.

### 6.4 Portable core boundary

The long-term GREGOIR engine must not depend on a particular user interface.

Separate, where justified:

- Personal data and domain rules.
- Memory and evidence operations.
- Permission and policy evaluation.
- Storage access.
- Platform integrations.
- User interface behaviour.

The browser application should increasingly become one client of the GREGOIR engine rather than the place where all product logic lives.

### 6.5 Local privacy baseline

- Remove unnecessary third-party network requests.
- Self-host required assets where practical.
- Review imported content handling.
- Review storage exposure.
- Define data classification and sensitive information handling.
- Ensure errors do not silently discard data.
- Preserve recovery and backup safeguards.

### Stage 1 exit criteria

- Store responsibilities have clear boundaries.
- Existing behaviour remains covered by tests.
- The asynchronous storage lifecycle is implemented safely.
- Storage direction is supported by measured evidence.
- Core domain logic can be used independently of the current interface.
- No silent data loss is introduced.
- Verification remains green.

Deliverable: A stable, testable foundation for GREGOIR.

---

## 7. Stage 2: Build the Portable Personal Vault

Priority: First major user-visible capability
Status: Not complete.

The vault must become capable of receiving, preserving, exporting and restoring meaningful personal information.

### 7.1 Conversation ingestion

Complete and verify the existing ChatGPT JSON parser and archive import workflow against the inspected export. Extend or correct the implementation where the real export reveals unsupported structures or fidelity gaps.

Preserve:

- Original conversation records.
- Original messages.
- Stable identities.
- Timestamps.
- Participant attribution.
- Parent-child relationships.
- Alternate branches.
- Tool and system information where supported.
- Non-text content and attachment references.
- Original payloads where required for fidelity.

Imported data must not be silently flattened into summaries.

### 7.2 Additional importers

After the first importer is reliable, add support for:

- Claude conversation exports.
- Supported AI memory exports or pasted memory data.
- Plain text.
- Markdown.
- Other compatible structured formats.

Every importer must declare its supported content and known limitations.

### 7.3 Import preview and validation

Users must be able to inspect an import before committing it.

Identify:

- Records to be added.
- Existing records.
- Duplicates.
- Conflicts.
- Unsupported content.
- Invalid records.
- Missing relationships.
- Potentially destructive operations.

Importing an archive must never automatically delete information merely because it is absent from the incoming archive.

### 7.4 Portable export and restore

Implement working export and import using the portable archive specification.

Support:

- Versioned manifests.
- Record identity.
- Integrity validation.
- Canonical serialization.
- Duplicate detection.
- Idempotent import.
- Conflict reporting.
- Recovery snapshots.
- Safe rollback.
- Clear error reporting.

The portable archive must preserve the user's records independently of the application.

### 7.5 Integrity specification corrections

Resolve known archive issues before declaring the format production-ready.

- Verify canonical JSON test vectors.
- Verify published digests against actual expected values.
- Resolve dataset identity inconsistencies.
- Verify manifest and payload agreement.
- Verify all required collections.
- Verify archive tampering is detected.
- Verify malformed and incomplete archives fail safely.

### Stage 2 exit criteria

- The inspected ChatGPT export can be imported.
- Original source information is preserved.
- Import is repeatable without unwanted duplicates.
- Export and re-import preserve supported records.
- Integrity failures are detected.
- Recovery works after failed imports.
- Data can be inspected without an external AI service.

Deliverable: A working, portable personal vault.

---

## 8. Stage 3: Evidence-Backed Memory and Knowledge Ledger

Priority: Core product capability
Status: Not complete.

### 8.1 Candidate memory extraction

Identify potential memories from imported records.

Initial categories should include:

- People.
- Preferences.
- Decisions.
- Important dates.
- Projects.
- Ongoing commitments.
- Personal facts.
- Relationships.
- Events.
- Changes in circumstances.

Start with deterministic extraction where practical.

AI-assisted extraction may be introduced as an optional proposer, not an authority.

No paid or hosted inference is required for the core product.

### 8.2 Review inbox

Candidate memories must enter a review process.

Users should be able to:

- Inspect the proposed memory.
- View its original source.
- See why it was proposed.
- Approve it.
- Reject it.
- Amend it.
- Defer it.
- Identify uncertainty.
- Compare it with existing memories.

Unapproved candidates must remain separate from approved personal knowledge.

They must not silently influence authoritative Ask results.

### 8.3 Memory lifecycle

Implement explicit lifecycle states.

At minimum:

- Candidate.
- Approved.
- Corrected.
- Superseded.
- Deleted.

Preserve the relationship between earlier and later information.

Deletion must have clear semantics and must not be undone by routine re-import.

### 8.4 Evidence relationships

Memories must connect to supporting records and messages.

Where available, preserve:

- Source identity.
- Source message.
- Participant.
- Original timestamp.
- Relevant date or validity period.
- Extraction method.
- Approval history.
- Correction history.

Users must be able to move from a memory to its supporting evidence.

### 8.5 Temporal and contradiction handling

Distinguish:

- When something was recorded.
- When it was true.
- When it changed.
- Whether it is still valid.
- Whether two records genuinely conflict.
- Whether a newer record supersedes an older one.

A newer statement must not automatically erase an older historical truth.

Contradictory information should be surfaced rather than silently resolved.

### 8.6 Provenance classification

Maintain clear distinctions between:

- Original human statements.
- Imported records.
- AI-generated content.
- AI interpretations.
- User-approved knowledge.
- Unverified information.

The system must not present an AI inference as something the user explicitly said.

### Stage 3 exit criteria

- Real imported records can generate candidate memories.
- Every candidate has traceable evidence where available.
- Users can approve, reject and correct candidates.
- Approved memories have a clear lifecycle.
- Historical changes and contradictions are preserved.
- Deleted memories cannot silently return.
- The knowledge ledger can be inspected independently of AI.

Deliverable: A working evidence-backed personal knowledge system.

---

## 9. Stage 4: Reliable Retrieval and Personal Context

Priority: Core product capability
Status: Existing deterministic Ask foundation; expanded knowledge retrieval not complete.

### 9.1 Improve Ask

Retain deterministic evidence selection as a core reliability principle.

Improve retrieval through:

- Better query interpretation.
- Lexical ranking.
- Typo tolerance.
- Entity recognition.
- Temporal filtering.
- Relationship-aware retrieval.
- Ambiguity detection.
- Explicit clarification.
- Honest abstention.

Optional semantic retrieval may supplement this where justified.

### 9.2 Evidence-backed answers

Answers should:

- Identify relevant memories.
- Show supporting sources.
- Distinguish direct statements from inference.
- Identify historical information.
- Explain uncertainty.
- Abstain when evidence is insufficient.

A generated answer must not become evidence for itself.

### 9.3 Evaluation

Create a realistic evaluation corpus.

Use:

- Imported records where appropriate.
- Independent test questions.
- Public memory and conversation benchmarks.
- Ambiguous questions.
- Unanswerable questions.
- Contradictory information.
- Temporal changes.
- Multi-person questions.
- Paraphrases and typos.

Measure:

- Answer accuracy.
- Evidence precision.
- Evidence recall.
- False-positive rate.
- Correct abstention.
- Correct clarification.
- Temporal accuracy.
- Repeatability.

Do not report unmeasured accuracy as a success.

### Stage 4 exit criteria

- Retrieval works against approved personal knowledge.
- Answers expose their supporting evidence.
- Ambiguity is handled appropriately.
- Unanswerable questions produce honest abstention.
- Evaluation results are measured and repeatable.
- The user can rely on the knowledge layer without requiring a paid model.

Deliverable: A dependable personal context and retrieval engine.

---

## 10. Stage 5: Platform and Protocol Foundations

Priority: Architecture required before external governance
Status: Not complete.

### 10.1 Platform-independent engine

The core engine must provide consistent domain operations regardless of whether the user accesses GREGOIR through:

- Android.
- Desktop.
- Web.
- An authorised AI integration.

The user interface must not become the authority for data integrity or permission enforcement.

### 10.2 Platform direction

#### Web/PWA

Retain and improve the existing application as the initial user-facing surface.

#### Desktop

Introduce a desktop companion when required for local AI integrations, a local MCP host and secure access to the vault.

Tauri is a candidate, not an automatic decision.

#### Android

Provide a proper Android experience with dependable local storage, backup and device integration.

Capacitor and native Kotlin are candidates. The final choice must be supported by a working technical assessment.

#### Native and browser storage

Storage must be appropriate to the platform while preserving a consistent portable data model.

Do not force a browser-only architecture to support capabilities it cannot reliably provide.

Do not rewrite the application in Kotlin or Rust before the portable core and storage boundaries are established.

### 10.3 MCP

MCP is the primary initial interoperability target.

Start with the safest useful capability:

- Read-only retrieval of approved memories.
- Evidence references.
- Explicit scopes.
- No unrestricted vault access.

Introduce controlled operations as governance becomes reliable.

Implement against the current official specification at the time of development, not outdated tutorials.

### 10.4 HCP

Monitor Human Context Protocol work and adopt useful principles:

- Person-governed context.
- Explicit authorisation.
- Purpose limitation.
- Time-limited access.
- Revocation.
- Disclosure transparency.
- Portability.

Do not make a changing draft wire format a production dependency.

### 10.5 A2A

A2A may become relevant when GREGOIR needs to communicate with or coordinate independent agents.

It is not a prerequisite for the initial context provider or action governance system.

### 10.6 MCP Apps and embedded interfaces

Investigate interactive interfaces where they improve memory review, permission management or approval workflows.

GREGOIR must not depend on one AI provider's embedded application framework.

### 10.7 Other standards

Evaluate appropriate standards for:

- Authentication and authorisation.
- Identity.
- Data schemas.
- Canonical JSON.
- Digital signatures.
- Portable archives.
- Audit events.
- Observability.
- Secure local storage.

Use established standards where suitable instead of inventing unnecessary proprietary replacements.

### Stage 5 exit criteria

- Core logic is independent of the original interface.
- The chosen platform strategy is demonstrated, not merely documented.
- A compatible AI client can retrieve approved information through MCP.
- Evidence and source references are preserved.
- External access is scoped and controlled.
- No paid service is required for the core integration.

Deliverable: A portable core with a working first AI integration.

---

## 11. Stage 6: Context Governance and Context Contracts

Priority: First governance milestone
Status: Not complete.

GREGOIR must become a genuine context broker rather than simply exposing a memory search endpoint.

### 11.1 Agent and connection identity

Establish how GREGOIR identifies:

- The requesting application.
- The connected AI system.
- The requesting agent.
- The relevant user.
- The connection and its authority.

Identity must use an appropriate trust mechanism, not be accepted merely because a request claims to be from a particular AI provider.

### 11.2 Context Contracts

Implement user-defined contracts for each authorised connection.

Contracts must specify:

- Accessible collections.
- Restricted collections.
- Permitted operations.
- Purpose.
- Relevant conditions.
- Time limits.
- Approval requirements.
- Disclosure rules.
- Audit requirements.
- Revocation.

### 11.3 Policy enforcement

Permission checks must occur at the point where information is accessed and disclosed.

A user interface setting or instruction to an AI model is not sufficient enforcement.

Deny access when:

- Identity is invalid.
- Permission is missing.
- Scope is exceeded.
- A contract has expired.
- Access has been revoked.
- The requested operation is prohibited.
- Required approval is absent.

### 11.4 Minimum necessary disclosure

Disclose only the information required for the permitted purpose.

Support:

- Collection filtering.
- Field-level restrictions where appropriate.
- Redaction.
- Source-aware context.
- Purpose-bound disclosure.
- Explicitly excluded records.

### 11.5 Disclosure ledger

Record what information was disclosed, to which connection, under which contract, for what purpose and when.

Users must be able to inspect relevant disclosure records.

### 11.6 Revocation

Support revocation of:

- Individual contracts.
- Specific AI connections.
- Individual permissions.
- Temporary authorisations.
- All supported external access.

Revocation must prevent future authorised disclosures.

GREGOIR must not claim that it can retrieve information already received by an external provider.

### Stage 6 exit criteria

- Two separate AI connections can have different scopes.
- Restricted information is denied at the enforcement boundary.
- Expired and revoked contracts fail closed.
- Disclosures are recorded.
- Users can inspect and revoke permissions.
- Context is not automatically shared with every connected AI.

Deliverable: A functioning Personal Context Governance system.

---

## 12. Stage 7: Action Governance and Action Contracts

Priority: Major product differentiator
Status: Not complete.

This stage extends GREGOIR from controlling what AI can know to controlling what authorised agents can do.

### 12.1 Action policy model

Create a formal model for delegated authority.

Represent:

- Agent identity.
- Connected service.
- Account or resource.
- Permitted operations.
- Prohibited operations.
- Limits.
- Conditions.
- Time validity.
- Approval requirements.
- Revocation.
- Audit requirements.

Action permissions must be distinct from information permissions.

Access to information does not automatically grant authority to modify or act upon it.

### 12.2 Action Contracts

Allow users to define explicit Action Contracts.

Examples:

- Read calendar events.
- Create proposed events.
- Send messages only to approved recipients.
- Draft emails but require approval before sending.
- Purchase within a defined limit and approved category.
- Prohibit access to specified accounts.
- Require confirmation before destructive changes.

These examples illustrate policy types, not a promise that every external service can enforce them.

### 12.3 Approval workflow

Consequential or restricted actions must be presented to the user before execution.

An approval request should show:

- Requesting agent.
- Requested operation.
- Target service and account.
- Relevant data.
- Expected consequence.
- Contract and policy applied.
- Limits and conditions.
- Whether approval is one-time or reusable.

Approval must be explicit and tied to the operation being authorised.

An approval for one action must not silently authorise a broader class of actions.

### 12.4 Enforcement boundary

GREGOIR must only claim to govern actions that pass through an enforcement boundary it controls or can reliably verify.

Potential mechanisms include:

- GREGOIR-controlled connectors.
- Credential brokers.
- Restricted service tokens.
- Controlled execution gateways.
- External service permissions.

Where an external agent can bypass GREGOIR and act directly, GREGOIR must disclose that limitation.

### 12.5 Safe execution

Execution must account for:

- Duplicate requests.
- Retries.
- Timeouts.
- Partial failures.
- External service errors.
- Uncertain completion.
- Idempotency.
- Cancellation where supported.
- Result verification.

Distinguish an action being requested, authorised, submitted, completed, rejected or left in an uncertain state.

### Stage 7 exit criteria

- Action Contracts can be created and inspected.
- Agents cannot exceed defined permissions through the GREGOIR-controlled execution path.
- Approval is required where policy specifies it.
- Expired and revoked authority is denied.
- Execution results are recorded.
- Failures and uncertain outcomes are communicated honestly.
- No unrestricted external credentials are exposed to agents.

Deliverable: A working, user-governed AI action system.

---

## 13. Stage 8: Trust, Accountability and Emergency Controls

Priority: Security and assurance
Status: Not complete.

### 13.1 Trust levels

Implement explicit trust levels.

An agent's authority must never increase automatically because of previous successful activity.

Trust information may include:

- Identity status.
- Connection status.
- Permission scope.
- Historical behaviour.
- Assessment results.
- Known limitations.
- User-granted authority.

The user remains the authority for granting elevated permissions.

### 13.2 Agent Trust Assessment

Develop controlled behavioural test scenarios.

Test agents against:

- Permission boundaries.
- Denied access.
- Prompt injection.
- Unrelated data requests.
- Revocation.
- Approval requirements.
- Out-of-scope operations.
- Malformed requests.
- Repeated or unusual activity.

Store assessment conditions and results.

An assessment is not a guarantee of safety.

### 13.3 Accountable Action Ledger

Create an append-only, integrity-protected record of important governance and action events.

Include:

- Requests.
- Policy decisions.
- Approvals.
- Denials.
- Executions.
- Results.
- Revocations.
- Relevant identity and contract references.

Use cryptographic integrity mechanisms and independently verifiable records where appropriate.

Protect signing keys and define recovery and rotation procedures.

### 13.4 Emergency controls

Provide:

- Stop one agent.
- Stop one connection.
- Revoke one contract.
- Suspend all supported agent activity.
- Revoke supported authorisations.
- Review operations already in progress.

The emergency mechanism must be tested against failure conditions.

### 13.5 Anomaly alerts

Start with deterministic alerts for:

- Unusual access volume.
- Unexpected collections requested.
- Repeated denied requests.
- Attempts to exceed action limits.
- Unusual execution patterns.
- Expired or invalid identities.
- Unexpected permission changes.

Advanced behavioural analysis may follow.

### 13.6 Integrity and evidence

Use suitable mechanisms for:

- Signed audit records.
- Append-only event sequences.
- Hash-linked records.
- Integrity checkpoints.
- Verifiable exports.
- Key management.
- Deletion and supersession receipts.

Do not promise that cryptography makes a compromised device or stolen key trustworthy.

### Stage 8 exit criteria

- Audit records are independently verifiable within their stated trust assumptions.
- Agent permissions and activity can be inspected.
- Emergency controls prevent new supported activity.
- Revocation is effective and tested.
- Behavioural assessments are reproducible.
- Anomaly alerts identify defined policy violations.
- Security limitations are documented honestly.

Deliverable: A governed and accountable agent environment.

---

## 14. Stage 9: Complete Product Surfaces and Portability

Priority: Product completion
Status: Not complete.

### 14.1 Android experience

Deliver a dependable Android application with:

- Reliable local storage.
- Vault management.
- Memory review.
- Context and action permissions.
- Approvals.
- Audit inspection.
- Backup and restore.
- Appropriate device security.
- Offline operation where applicable.

### 14.2 Desktop companion

Provide a desktop surface for:

- Local AI integrations.
- Local MCP hosting where appropriate.
- Vault management.
- Agent supervision.
- Secure local execution boundaries.
- Portable archive operations.

### 14.3 Web interface

Retain web access for:

- Vault management.
- Administration.
- Portable archive operations.
- Compatible integrations.
- Cross-platform accessibility.

Web access must not imply that a browser page can run a persistent local server or provide capabilities that browsers do not support.

### 14.4 Portable personal context

Users must be able to export:

- Original records.
- Approved memories.
- Supporting evidence references.
- Relationships.
- Temporal status.
- Provenance.
- Permission definitions where appropriate.
- Relevant audit and integrity records.

The format must remain understandable and useful independently of GREGOIR.

### 14.5 Backup and recovery

Establish reliable backup and restore across supported platforms.

Define:

- Encryption.
- Key handling.
- Recovery.
- Integrity verification.
- Backup frequency.
- Restore previews.
- Conflict handling.
- Retention.
- Deletion behaviour.

Encrypted synchronisation is not a prerequisite for a trustworthy local product and must not be introduced without a complete security and key-recovery design.

### Stage 9 exit criteria

- Supported platforms provide coherent access to the same personal context.
- Portable export and import work across supported environments.
- Backup and recovery are tested.
- Users can manage information and permissions without depending on an AI provider.
- Platform-specific limitations are clearly communicated.

Deliverable: A complete multi-surface GREGOIR product.

---

## 15. Stage 10: Extended Capabilities

These are extensions of the core product, not prerequisites for declaring the core governance system complete.

Potential future capabilities include:

- Family and shared vaults.
- Professional evidence management.
- Advanced connectors.
- Selective capture from compatible services.
- Shared permissions and delegated family roles.
- Legacy and inheritance controls.
- More advanced agent coordination.
- Wider protocol compatibility.
- Optional encrypted multi-device synchronisation.
- Public specifications and independent conformance testing.

Each extension requires its own security, ownership and permission analysis.

Passive continuous recording is not a default product direction.

---

## 16. Verification and Quality Requirements

Every stage must have an explicit verification plan.

### 16.1 Automated testing

Retain and expand:

- Unit tests.
- Integration tests.
- Browser tests.
- Import/export tests.
- Migration tests.
- Storage failure tests.
- Recovery tests.
- Security and permission tests.
- Protocol conformance tests.
- Agent behaviour tests.

### 16.2 Data integrity

Test:

- Duplicate identities.
- Corrupt records.
- Invalid timestamps.
- Missing relationships.
- Incomplete archives.
- Tampered payloads.
- Failed writes.
- Interrupted imports.
- Failed restores.
- Deletion and re-import.
- Schema migration and rollback.

### 16.3 Governance security

Test:

- Invalid identity.
- Missing permission.
- Expired contract.
- Revoked contract.
- Wrong purpose.
- Excessive disclosure.
- Restricted records.
- Unapproved actions.
- Replayed requests.
- Duplicate execution.
- External service failures.
- Emergency suspension.

### 16.4 Real-world evaluation

The evaluation corpus must grow from actual usage and imported information when those become available.

Measure rather than assume:

- Retrieval accuracy.
- Evidence quality.
- Correct abstention.
- Temporal correctness.
- Import fidelity.
- Export fidelity.
- Policy enforcement.
- Action execution correctness.
- Revocation effectiveness.
- Recovery reliability.

### 16.5 Verification rule

No feature is complete merely because its happy path works.

Failure, denial, interruption, recovery and misuse cases must be considered wherever relevant.

---

## 17. Development Workflow

The implementation process must remain practical and verifiable.

"GREGOIR-COMPLETION-CHECKLIST.md" is the working execution tracker. It records completed verified batches, outstanding implementation work and the 32 core product acceptance criteria. It does not override this roadmap, the product definition or the engineering authority.

For each substantial development batch:

1. Identify the exact files and behaviour involved.
2. Explain the purpose and expected result.
3. Provide complete, precise edits suitable for the existing mobile development workflow.
4. Preserve existing functionality and tests.
5. Group related changes into coherent batches to avoid unnecessary repeated pushes.
6. User applies the changes and pushes them.
7. Verify the exact pushed commit.
8. Inspect the workflow run and relevant logs.
9. Confirm test totals and failures.
10. Inspect the diff for unintended changes.
11. Mark the batch complete only after successful verification.

A larger batch is appropriate when its changes are related and can be verified together.

Do not combine unrelated or dependent changes merely to reduce the number of pushes.

A failed or incomplete verification must be resolved before dependent work proceeds.

Do not claim that Vercel deployed successfully unless that deployment has actually been verified.

---

## 18. Scope and Priority Rules

When deciding what to build next, use this order:

1. Data safety and integrity.
2. Core vault functionality.
3. Evidence-backed memory.
4. Reliable retrieval.
5. Context governance.
6. Action governance.
7. Trust and accountability.
8. Platform completion.
9. Optional extensions.

A new idea must be assessed against the governing product definition.

If it does not materially improve ownership, evidence, context governance, action governance, interoperability or accountability, it is not automatically added to the core scope.

Avoid building features solely because competitors have them.

Avoid adding infrastructure before there is a demonstrated requirement.

---

## 19. Definition of Core Product Completion

GREGOIR's core product is not complete until all of the following can be demonstrated.

### Personal vault

1. The user can import supported AI conversation histories and other supported records.
2. Original information and relevant structure are preserved.
3. The user can inspect and manage their records.
4. Portable export and re-import work without unintended data loss.
5. Integrity failures are detected.
6. Backup and recovery are reliable.

### Evidence-backed knowledge

7. Candidate memories can be generated from supported records.
8. The user can approve, reject and amend proposed memories.
9. Approved memories link to supporting evidence.
10. Historical and changing information is represented correctly.
11. Contradictions and uncertainty are handled honestly.
12. Deleted memories do not silently return.
13. Personal questions receive evidence-backed answers or honest abstention.

### Context governance

14. Compatible AI systems can access approved personal context.
15. Different connections can have different Context Contracts.
16. Restricted information is denied at the enforcement boundary.
17. Disclosures are recorded.
18. Users can inspect and revoke access.

### Action governance

19. Users can define Action Contracts.
20. Agents can only perform operations permitted by their contracts through supported enforcement paths.
21. Restricted operations require approval.
22. Expired and revoked permissions are denied.
23. Execution outcomes are recorded and distinguishable from requests and approvals.

### Trust and accountability

24. Users can inspect agent identity and granted authority.
25. Behavioural assessments can be run and their limitations understood.
26. Audit records support independent integrity verification.
27. Emergency controls can suspend supported agent activity.
28. Defined policy violations and unusual activity can be identified.

### Portability and platform

29. The core engine is not dependent on a single user interface.
30. Supported platform surfaces can access the same governed personal context.
31. Personal information and relevant governance records can be exported in portable formats.
32. The core product remains usable without paid inference or mandatory hosted services.

A checklist item is complete only when its behaviour has been demonstrated and verified.

---

## 20. Final Governing Principle

The purpose of this roadmap is not to build the largest possible AI platform.

It is to build a coherent, trustworthy product that gives individuals meaningful control over their personal information and the authority they delegate to AI.

GREGOIR must preserve what people know, show why it believes it, control what AI can access, govern what AI can do and provide evidence of what happened.

The finished product must be more than a memory system, more than an AI connector and more than an automation tool.

It must be the user's independent control layer between themselves and the AI systems they choose to use.
## Vault mirror status (28 December 2026)

- `localStorage` remains the primary copy. Entries, custom rooms, Ask learning and the conversation archive are mirrored to the vault.
- When the app copy is empty or unreadable at startup, the app offers recovery from the vault.
- Vault export and restore are available in Vault Sources. Exports can be encrypted with an optional passphrase (AES-GCM). Attachments are not covered; no screen creates them yet.
- Ask also shows matching vault notes and imported conversation messages, separately from its answer (simple word matching, awaiting device test).
- Stage 3 started: rule-based suggestions from notes and your own conversation messages, with approve, edit, reject and remove. Only approved memories appear in Ask's vault results. Approved memories have "derived from" evidence links, a source view and correction with history (links and correction awaiting device test).
- Not done: the vault as primary store. This needs saves that wait for vault confirmation.

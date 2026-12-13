Gregoir

Product Transformation and Build Roadmap

Version 1.0

Status: Governing execution roadmap
Governing product definition: Gregoir Product Definition and Governing Vision v2.0
Purpose: Defines the transformation required to take the existing Gregoir application to the completed Personal AI Control Plane.

---

1. Purpose of This Roadmap

This document translates Gregoir's governing product definition into an ordered programme of implementation, verification and delivery.

It identifies:

- What Gregoir already has.
- What is incomplete or unreliable.
- What must be retained.
- What must be improved or replaced.
- What must be built.
- The dependencies between capabilities.
- The order in which work should happen.
- How each stage will be verified.
- What constitutes completion of the core product.

This is not a proposal to rewrite everything.

The existing application contains valuable functionality, tests, archive foundations and engineering decisions. Those assets must be assessed and reused wherever they support the new product.

The objective is to reach the intended product through controlled transformation, not unnecessary replacement.

2. Governing Rules for Development

The following rules apply to every stage.

2.1 Product definition takes priority

The Product Definition and Governing Vision v2.0 is the authority on what Gregoir must become.

Existing architecture must not limit the product vision. Equally, the product vision does not justify unnecessary rewrites.

2.2 Build working capabilities, not endless specifications

Documentation must support implementation.

Every substantial development stage must produce working functionality, meaningful tests or a verified technical foundation.

Do not create additional large documents unless they are required to implement, secure, operate or independently verify a capability.

2.3 Preserve working functionality

Existing features must not be removed simply because the product is changing direction.

Keep functionality that remains useful, including:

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

2.4 Preserve and strengthen tests

Existing tests are evidence of previous behaviour.

Do not remove tests to reduce test counts or make a new implementation easier to pass.

Tests may be consolidated or replaced only when genuine duplication or obsolete behaviour is demonstrated and equivalent or stronger coverage is retained.

Every new capability needs tests for normal behaviour, failure behaviour, security boundaries and recovery where relevant.

2.5 No paid dependencies

The development strategy remains:

- No paid APIs.
- No required subscriptions.
- No metered services.
- No mandatory hosted inference.
- No hidden paid fallbacks.
- No infrastructure that creates unavoidable running costs.
- No mandatory cloud account or sync.

Optional user-controlled integrations may be considered later, but the core product must remain useful without paid services.

2.6 AI is optional and governed

AI may propose interpretations, candidate memories and actions.

Deterministic software must govern persistence, permissions, approvals, policy enforcement and audit records.

No AI model may become the sole authority for whether an operation is permitted.

2.7 Security is a product requirement

Security cannot be postponed until the end.

Identity, permissions, data boundaries, integrity, recovery, deletion and auditability must be designed into the relevant capabilities.

2.8 Verification before completion

A change is not complete because code has been written or pushed.

Completion requires evidence from the appropriate tests, workflow runs, browser checks, integrity checks and deployment verification.

No stage is marked complete until its exit criteria are met.

---

3. Current-State Baseline

This section records the known starting position. It is not a substitute for a fresh repository inspection.

3.1 Existing product capabilities

Gregoir currently has:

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

3.2 Existing architecture

The known architecture is:

- Vanilla JavaScript, HTML and CSS.
- No bundler or package manager.
- Existing IIFE modules exposed through "window.Mopapa".
- Script loading controlled by "index.html".
- Existing live application persistence under the "mopapa.v1" localStorage key.
- Store responsibilities progressively extracted into separate modules.
- Separate Ask modules.
- A dedicated IndexedDB domain repository implemented and tested, but not yet connected to the live application.
- A separate conversation archive repository.
- GitHub Actions for automated verification.
- Vercel deployment.

The existing code identities "window.Mopapa" and "mopapa.v1" are compatibility boundaries. They must not be renamed merely to align internal branding with Gregoir. Any future migration must be deliberate, tested and preserve existing user data.

The current architecture is transitional. The IndexedDB domain repository is an isolated storage implementation, not evidence that the live application has migrated away from localStorage.

The architecture is not yet approved as the final platform architecture.

3.3 Recent verified implementation work

The following is the latest verified implementation checkpoint currently recorded in this roadmap review. It must be checked against GitHub before further implementation begins.

IndexedDB domain repository:

- Dedicated provider implemented in "js/store/indexeddb-domain-repository.js".
- Provider supports record retrieval, indexed queries, cursor pagination and atomic batch commits.
- Record revisions and optimistic concurrency checks are implemented.
- Index entries store metadata rather than duplicating complete record payloads.
- Database version 2 includes migration handling for the earlier index-entry structure.
- Concurrent opens and orderly closing are covered by browser tests.
- Independent repository instances are tested for revision conflicts.
- The provider remains separate from the live application's LocalStorage persistence.

Latest known verified commit:

"7887a507a8d2d5cd71d718ab75ca4afac1aefbc7"

Latest known GitHub Actions verification:

- Workflow run: 49175632459.
- Workflow conclusion: success.
- Browser tests: 103/103 passed.
- Syntax checks and unit tests completed successfully.
- Browser verification included Chromium and Firefox.
- Firefox disposable storage benchmarking completed.

These results establish that the tested provider behaviour works under the tested conditions. They do not establish that the live application has migrated to IndexedDB or that the complete production vault is finished.

Known provider capability boundaries:

- Atomic batches: supported.
- Record revisions: supported.
- Indexed queries: supported.
- Cursor pagination: supported.
- Durable commit guarantees: not established.
- Cross-context coordination: not established.
- Staged imports: not implemented.

The earlier store extraction and validation work remains part of the development history. Its current status must be established from the repository rather than inferred from older checkpoint totals.

All commit references, test totals and workflow results in this section are historical evidence. Before relying on them for a new development decision, verify the current GitHub HEAD and latest relevant workflow.

3.4 Existing archive and integrity foundations

Gregoir has an existing portable archive specification and validation work covering:

- BagIt packaging.
- SHA-512 integrity.
- RFC 8785 canonical JSON.
- Conversation and message records.
- Additional planned memory collections.
- Idempotent import principles.
- Dataset identity.
- Protection against accidental deletion through incomplete imports.

This archive work is a separate foundation from the IndexedDB domain repository. Neither should be assumed to provide the complete production vault independently.

The archive specification must be reconciled with the canonical domain data model before production import and export are implemented.

The domain repository must provide the record-level storage operations required by the application. The portable archive must provide a verifiable representation of supported records that can be exported, inspected, validated and restored independently.

The format is not yet a complete working application import/export capability.

Existing archive validation and integrity work must be preserved and extended where necessary. Do not replace established format decisions without identifying a concrete defect or incompatibility.

3.5 Known product gaps

The following capabilities are not established as complete:

- Full conversation ingestion from supported AI exports.
- Additional import formats.
- Production-ready portable export and import.
- A canonical domain model covering original records, messages, derived memories and evidence relationships.
- Candidate memory extraction.
- Memory review and approval.
- Full memory lifecycle.
- Evidence relationships and provenance.
- Temporal reasoning and contradiction handling.
- Reliable real-world Ask performance against a representative evaluation corpus.
- Production migration from the existing LocalStorage application to the selected domain storage provider.
- Durable commit guarantees and cross-context storage coordination.
- Staged imports and reliable import recovery.
- Cross-AI context delivery.
- Context Contracts.
- Permission enforcement at controlled disclosure boundaries.
- Agent identity and trust mechanisms.
- Action Contracts.
- Controlled action execution.
- Accountable action records.
- Emergency revocation.
- Agent behavioural assessment.
- Production-grade backup, restore and recovery across supported platforms.
- A proven platform-independent core engine.

The IndexedDB domain repository is an implemented and browser-tested technical foundation. Its existence must not be confused with completion of the production storage migration or the complete personal vault.

Each must be verified against the current repository before implementation is planned at file level.

---

4. Transformation Strategy

The transformation has four broad objectives.

Objective A: Establish a trustworthy personal information foundation

Gregoir must reliably preserve original information, support portable import/export and maintain the relationship between records and their sources.

Objective B: Turn information into reliable personal knowledge

Gregoir must create, review, approve, correct, retrieve and govern evidence-backed memories over time.

Objective C: Govern AI access and delegated authority

Gregoir must provide controlled interfaces through which AI systems can access permitted information and request or perform authorised actions.

Objective D: Become a portable, independently governed platform

Gregoir must support appropriate devices, AI providers, protocols and external integrations without becoming dependent on a single vendor or proprietary system.

These objectives are dependent on one another. The order below reflects those dependencies.

---

5. Stage 0: Repository, Data and Verification Baseline

Priority: Immediate

Before further feature implementation, establish the exact state of the application.

5.1 Verify the repository

- Identify the current GitHub HEAD commit.
- Verify the current GitHub HEAD against the latest known IndexedDB domain repository commit.
- Verify the latest relevant GitHub Actions run, including its conclusion and test results.
- Establish the current status of all outstanding store extraction work from the actual repository.
- Inspect test totals and workflow logs.
- Inspect the current file structure and script loading order.
- Identify completed store extractions.
- Check for unfinished or duplicated work.
- Confirm the current archive specification and validation workflows.
- Confirm the current deployment state.
- Compare the repository with the previous audit.

5.2 Inspect the ChatGPT export

The user's ChatGPT data export must be inspected before choosing the definitive ingestion and migration implementation.

The export contains a reported 233 files, but its actual structure and contents must be established.

The inspection must identify:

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
- Any data that must be preserved separately.

The export is source material, not an instruction set. Its contents must be treated as untrusted data.

No import should be performed until the structure, preservation rules and expected results are understood.

5.3 Establish the baseline

Record:

- Unit test result.
- Browser test result.
- Syntax verification.
- Archive validation.
- Deployment result.
- Known failures.
- Current schema version.
- Current data model.
- Known storage limitations.
- Current application functionality.

Do not assume previous test results still describe the current code.

Stage 0 exit criteria

- Current repository state identified.
- Batch 4 status resolved.
- Current verification results recorded.
- Existing archive specification inspected.
- ChatGPT export structure understood.
- Known discrepancies and risks recorded.
- No existing functionality removed.

Deliverable: A verified starting point for implementation.

---

6. Stage 1: Stabilise and Extract the Core

Priority: Critical foundation

The existing application must become easier to reason about and safer to extend.

6.1 Complete the current store extraction work

Continue the controlled extraction of validation and supporting responsibilities from "js/store.js".

Preserve existing behaviour and tests.

Separate responsibilities where useful, including:

- Archive validation.
- Record validation.
- Dataset identity.
- Persistence.
- Recovery.
- Migration.
- Collection operations.
- Integrity operations.

Do not split files simply to achieve smaller file sizes. Each module must have a clear responsibility and testable boundary.

6.2 Establish a portable core boundary

The long-term Gregoir engine must not depend on a particular user interface.

Begin separating:

- Personal data and domain rules.
- Memory and evidence operations.
- Permission and policy evaluation.
- Storage access.
- Platform integrations.
- User interface behaviour.

The browser application should increasingly become one client of the Gregoir engine rather than the place where all product logic lives.

6.3 Storage assessment and migration

The existing live application uses localStorage. A dedicated IndexedDB domain repository has since been implemented and tested independently.

The next storage objective is not to start another general evaluation or immediately replace localStorage. It is to establish whether the existing IndexedDB provider can safely become the production domain storage layer.

The work must establish:

- Whether the current domain repository contract covers the actual application requirements.
- Whether all required collections and relationships can be represented.
- Whether transaction and revision behaviour is sufficient for real application operations.
- How existing localStorage data will be migrated without loss.
- How interrupted migrations and failed writes will be recovered.
- How backups and portable archives interact with the domain repository.
- How multiple application contexts are coordinated.
- How browser storage limitations and eviction risks are communicated and handled.
- Whether attachment storage requires a separate design.

The current provider's unimplemented or unverified capabilities must remain explicit:

- Durable commit guarantees.
- Cross-context coordination.
- Staged imports.

Do not claim these capabilities until they have been implemented and tested.

SQLite, OPFS, SQLite WASM and native Android storage remain possible future platform choices. They must be evaluated against demonstrated requirements, not introduced as parallel storage projects prematurely.

Do not connect the provider to the live application until the domain contract, migration strategy, failure recovery and compatibility requirements have been verified.

Do not remove or rename the existing LocalStorage implementation merely because the IndexedDB provider exists.

The selected production storage architecture must be supported by repeatable tests, a recoverable migration plan and verified data preservation.

6.4 Local privacy baseline

- Remove unnecessary third-party network requests.
- Self-host required assets where practical.
- Review imported content handling.
- Review storage exposure.
- Define data classification and sensitive information handling.
- Ensure errors do not silently discard data.
- Preserve recovery and backup safeguards.

Stage 1 exit criteria

- Store responsibilities have clear boundaries.
- Existing behaviour remains covered by tests.
- Storage direction is supported by measured evidence.
- Core domain logic can be used independently of the current interface.
- No silent data loss is introduced.
- Verification remains green.

Deliverable: A stable, testable foundation for the new product.

---

7. Stage 2: Build the Portable Personal Vault

Priority: First major user-visible capability

The vault must become capable of receiving, preserving, exporting and restoring meaningful personal information.

7.1 Complete conversation ingestion

Implement the ChatGPT importer using the inspected export structure.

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

7.2 Additional importers

After the first importer is reliable, add support for:

- Claude conversation exports.
- Supported AI memory exports or pasted memory data.
- Plain text.
- Markdown.
- Other compatible structured formats.

Every importer must declare its supported content and known limitations.

7.3 Import preview and validation

Users must be able to inspect an import before committing it.

The process must identify:

- Records to be added.
- Existing records.
- Duplicates.
- Conflicts.
- Unsupported content.
- Invalid records.
- Missing relationships.
- Potentially destructive operations.

Importing an archive must never automatically delete information merely because it is absent from the incoming archive.

7.4 Portable export and restore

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

7.5 Integrity specification corrections

Resolve known archive issues before declaring the format production-ready.

Specifically:

- Verify canonical JSON test vectors.
- Verify published digests against actual expected values.
- Resolve dataset identity inconsistencies.
- Verify manifest and payload agreement.
- Verify all required collections.
- Verify archive tampering is detected.
- Verify malformed and incomplete archives fail safely.

Stage 2 exit criteria

- The inspected ChatGPT export can be imported.
- Original source information is preserved.
- Import is repeatable without creating unwanted duplicates.
- Export and re-import preserve the supported records.
- Integrity failures are detected.
- Recovery works after failed imports.
- Data can be inspected without relying on an external AI service.

Deliverable: A working, portable personal vault.

---

8. Stage 3: Evidence-Backed Memory and Knowledge Ledger

Priority: Core product capability

This stage turns stored information into structured personal knowledge.

8.1 Candidate memory extraction

Create a process that identifies potential memories from imported records.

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

AI-assisted extraction may be introduced as an optional proposer, not as an authority.

No paid or hosted inference is required for the core product.

8.2 Review inbox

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

8.3 Memory lifecycle

Implement explicit lifecycle states.

At minimum:

- Candidate.
- Approved.
- Corrected.
- Superseded.
- Deleted.

The lifecycle must preserve the relationship between earlier and later information.

Deletion must have clear semantics and must not be undone by a routine re-import.

8.4 Evidence relationships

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

The user must be able to move from a memory to its supporting evidence.

8.5 Temporal and contradiction handling

Gregoir must distinguish:

- When something was recorded.
- When it was true.
- When it changed.
- Whether it is still valid.
- Whether two records genuinely conflict.
- Whether a newer record supersedes an older one.

A newer statement must not automatically erase an older historical truth.

Contradictory information should be surfaced rather than silently resolved.

8.6 Provenance classification

Maintain clear distinctions between:

- Original human statements.
- Imported records.
- AI-generated content.
- AI interpretations.
- User-approved knowledge.
- Unverified information.

The system must not present an AI inference as something the user explicitly said.

Stage 3 exit criteria

- Real imported records can generate candidate memories.
- Every candidate has traceable evidence where available.
- Users can approve, reject and correct candidates.
- Approved memories have a clear lifecycle.
- Historical changes and contradictions are preserved.
- Deleted memories cannot silently return.
- The knowledge ledger can be inspected independently of AI.

Deliverable: A working evidence-backed personal knowledge system.

---

9. Stage 4: Reliable Retrieval and Personal Context

Priority: Core product capability

The user must be able to retrieve useful personal knowledge with honest evidence.

9.1 Improve Ask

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

9.2 Evidence-backed answers

Answers should:

- Identify relevant memories.
- Show supporting sources.
- Distinguish direct statements from inference.
- Identify historical information.
- Explain uncertainty.
- Abstain when evidence is insufficient.

A generated answer must not become evidence for itself.

9.3 Evaluation

Create a realistic evaluation corpus.

Use:

- The user's imported records where appropriate.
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

Stage 4 exit criteria

- Retrieval works against approved personal knowledge.
- Answers expose their supporting evidence.
- Ambiguity is handled appropriately.
- Unanswerable questions produce honest abstention.
- Evaluation results are measured and repeatable.
- The user can rely on the knowledge layer without requiring a paid model.

Deliverable: A dependable personal context and retrieval engine.

---

10. Stage 5: Platform and Protocol Foundations

Priority: Architecture required before external governance

Gregoir must be capable of serving multiple interfaces and AI systems without tying its core engine to one platform.

10.1 Platform-independent engine

The core engine must provide consistent domain operations regardless of whether the user accesses Gregoir through:

- Android.
- Desktop.
- Web.
- An authorised AI integration.

The user interface must not become the authority for data integrity or permission enforcement.

10.2 Platform direction

The intended long-term product is multi-surface.

Web/PWA

Retain and improve the existing application as the initial user-facing surface.

It provides continuity and a practical way to build the new product without discarding existing functionality.

Desktop

Introduce a desktop companion when required to support local AI integrations, a local MCP host and secure access to the vault.

Tauri is a candidate, not an automatic decision.

Android

Provide a proper Android experience with dependable local storage, backup and device integration.

Capacitor and native Kotlin are candidates. The final choice must be supported by a working technical assessment.

Native and browser storage

Storage must be appropriate to the platform while preserving a consistent portable data model.

Do not force a browser-only architecture to support capabilities it cannot reliably provide.

Do not rewrite the application in Kotlin or Rust before the portable core and storage boundaries are established.

10.3 MCP

MCP is the primary initial interoperability target.

Start with the safest useful capability:

- Read-only retrieval of approved memories.
- Evidence references.
- Explicit scopes.
- No unrestricted vault access.

Then introduce controlled operations as the governance system becomes reliable.

Implement against the current official specification at the time of development, not outdated tutorials.

10.4 Human-governed context interoperability

Monitor relevant work on human-governed context interoperability, including the Human Context Protocol where applicable.

Evaluate useful principles such as:

- Person-governed context.
- Explicit authorisation.
- Purpose limitation.
- Time-limited access.
- Revocation.
- Disclosure transparency.
- Portability.

Do not make an evolving draft, experimental protocol or unverified wire format a production dependency.

Adopt a protocol only when its specification, maturity, security model and practical interoperability have been assessed against Gregoir's requirements.

MCP remains the initial implementation target unless evidence establishes a better-supported approach.

10.5 A2A

A2A may become relevant when Gregoir needs to communicate with or coordinate independent agents.

It is not a prerequisite for the initial context provider or action governance system.

10.6 MCP Apps and embedded interfaces

Investigate interactive interfaces where they improve memory review, permission management or approval workflows.

Gregoir must not depend on a single AI provider's embedded application framework.

10.7 Other standards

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

Stage 5 exit criteria

- Core logic is independent of the original interface.
- The chosen platform strategy is demonstrated, not merely documented.
- A compatible AI client can retrieve approved information through MCP.
- Evidence and source references are preserved.
- External access is scoped and controlled.
- No paid service is required for the core integration.

Deliverable: A portable core with a working first AI integration.

---

11. Stage 6: Context Governance and Context Contracts

Priority: First governance milestone

Gregoir must become a genuine context broker rather than simply exposing a memory search endpoint.

11.1 Agent and connection identity

Establish how Gregoir identifies:

- The requesting application.
- The connected AI system.
- The requesting agent.
- The relevant user.
- The connection and its authority.

Identity must be established through an appropriate trust mechanism, not accepted merely because a request claims to be from a particular AI provider.

11.2 Context Contracts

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

11.3 Policy enforcement

Permission checks must occur at the point where information is accessed and disclosed.

A user interface setting or instruction to an AI model is not sufficient enforcement.

The system must deny access when:

- Identity is invalid.
- Permission is missing.
- Scope is exceeded.
- A contract has expired.
- Access has been revoked.
- The requested operation is prohibited.
- Required approval is absent.

11.4 Minimum necessary disclosure

The broker should disclose only the information required for the permitted purpose.

It should support:

- Collection filtering.
- Field-level restrictions where appropriate.
- Redaction.
- Source-aware context.
- Purpose-bound disclosure.
- Explicitly excluded records.

11.5 Disclosure ledger

Record what information was disclosed, to which connection, under which contract, for what purpose and when.

The user should be able to inspect relevant disclosure records.

11.6 Revocation

Support revocation of:

- Individual contracts.
- Specific AI connections.
- Individual permissions.
- Temporary authorisations.
- All supported external access.

Revocation must prevent future authorised disclosures.

Gregoir must not claim that it can retrieve information already received by an external provider.

Stage 6 exit criteria

- Two separate AI connections can have different scopes.
- Restricted information is denied at the enforcement boundary.
- Expired and revoked contracts fail closed.
- Disclosures are recorded.
- Users can inspect and revoke permissions.
- Context is not automatically shared with every connected AI.

Deliverable: A functioning Personal Context Governance system.

---

12. Stage 7: Action Governance and Action Contracts

Priority: Major product differentiator

This stage extends Gregoir from controlling what AI can know to controlling what authorised agents can do.

12.1 Action policy model

Create a formal model for delegated authority.

It must represent:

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

12.2 Action Contracts

Allow users to define explicit Action Contracts.

Examples:

- Read calendar events.
- Create proposed events.
- Send messages only to approved recipients.
- Draft emails but require approval before sending.
- Purchase within a defined limit and approved category.
- Prohibit access to specified accounts.
- Require confirmation before destructive changes.

The examples illustrate policy types, not a promise that every external service can enforce them.

12.3 Approval workflow

Consequential or restricted actions must be presented to the user before execution.

An approval request should show:

- Requesting agent.
- Requested operation.
- Target service and account.
- Relevant data.
- Expected consequence.
- Contract and policy applied.
- Limits and conditions.
- Whether the approval is one-time or reusable.

Approval must be explicit and tied to the operation being authorised.

An approval for one action must not silently authorise a broader class of actions.

12.4 Enforcement boundary

Gregoir must only claim to govern actions that pass through an enforcement boundary it controls or can reliably verify.

Potential mechanisms include:

- Gregoir-controlled connectors.
- Credential brokers.
- Restricted service tokens.
- Controlled execution gateways.
- External service permissions.

Where an external agent can bypass Gregoir and act directly, Gregoir must disclose that limitation.

12.5 Safe execution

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

Gregoir must distinguish an action being requested, authorised, submitted, completed, rejected or left in an uncertain state.

Stage 7 exit criteria

- Action Contracts can be created and inspected.
- Agents cannot exceed their defined permissions through the Gregoir-controlled execution path.
- Approval is required where policy specifies it.
- Expired and revoked authority is denied.
- Execution results are recorded.
- Failures and uncertain outcomes are communicated honestly.
- No unrestricted external credentials are exposed to agents.

Deliverable: A working, user-governed AI action system.

---

13. Stage 8: Trust, Accountability and Emergency Controls

Priority: Security and assurance

13.1 Trust Levels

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

13.2 Agent Trust Assessment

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

Store the assessment conditions and results.

An assessment is not a guarantee of safety.

13.3 Accountable Action Ledger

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

13.4 Emergency controls

Provide:

- Stop one agent.
- Stop one connection.
- Revoke one contract.
- Suspend all supported agent activity.
- Revoke supported authorisations.
- Review operations that were already in progress.

The emergency mechanism must be tested against failure conditions.

13.5 Anomaly alerts

Start with deterministic alerts for:

- Unusual access volume.
- Unexpected collections requested.
- Repeated denied requests.
- Attempts to exceed action limits.
- Unusual execution patterns.
- Expired or invalid identities.
- Unexpected permission changes.

Advanced behavioural analysis may follow.

13.6 Integrity and evidence

Use suitable mechanisms for:

- Signed audit records.
- Append-only event sequences.
- Hash-linked records.
- Integrity checkpoints.
- Verifiable exports.
- Key management.
- Deletion and supersession receipts.

Do not promise that cryptography makes a compromised device or stolen key trustworthy.

Stage 8 exit criteria

- Audit records are independently verifiable within their stated trust assumptions.
- Agent permissions and activity can be inspected.
- Emergency controls prevent new supported activity.
- Revocation is effective and tested.
- Behavioural assessments are reproducible.
- Anomaly alerts identify defined policy violations.
- Security limitations are documented honestly.

Deliverable: A governed and accountable agent environment.

---

14. Platform Expansion and Portability

Priority: After the core product foundations and governance capabilities are proven

The core product must have a dependable supported user-facing surface and a portable data model.

Additional platform surfaces are important to the wider product vision, but they must not delay completion of the essential vault, knowledge, retrieval and governance capabilities.

Platform expansion must follow demonstrated requirements and preserve consistent data and permission semantics.

14.1 Android experience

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

14.2 Desktop companion

Provide a desktop surface for:

- Local AI integrations.
- Local MCP hosting where appropriate.
- Vault management.
- Agent supervision.
- Secure local execution boundaries.
- Portable archive operations.

14.3 Web interface

Retain web access for:

- Vault management.
- Administration.
- Portable archive operations.
- Compatible integrations.
- Cross-platform accessibility.

Web access must not imply that a browser page can run a persistent local server or provide capabilities that browsers do not support.

14.4 Portable personal context

The user must be able to export:

- Original records.
- Approved memories.
- Supporting evidence references.
- Relationships.
- Temporal status.
- Provenance.
- Permission definitions where appropriate.
- Relevant audit and integrity records.

The format must remain understandable and useful independently of Gregoir.

14.5 Backup and recovery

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

Encrypted sync is not a prerequisite for a trustworthy local product and must not be introduced without a complete security and key-recovery design.

Stage 9 exit criteria

- Supported platforms provide coherent access to the same personal context.
- Portable export and import work across supported environments.
- Backup and recovery are tested.
- Users can manage information and permissions without depending on an AI provider.
- Platform-specific limitations are clearly communicated.

Deliverable: A complete multi-surface Gregoir product.

---

15. Stage 10: Extended Capabilities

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
- Optional encrypted multi-device sync.
- Public specifications and independent conformance testing.

Each extension requires its own security, ownership and permission analysis.

Passive continuous recording is not a default product direction.

---

16. Verification and Quality Requirements

Every stage must have an explicit verification plan.

16.1 Automated testing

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

16.2 Data integrity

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

16.3 Governance security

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

16.4 Real-world evaluation

The evaluation corpus must grow from actual usage and imported information.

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

16.5 Verification rule

No feature is complete merely because its happy path works.

Failure, denial, interruption, recovery and misuse cases must be considered wherever relevant.

---

17. Development Workflow

The implementation process must remain practical and verifiable.

For each development batch:

1. Identify the exact files and behaviour involved.
2. Explain the purpose and expected result.
3. Provide complete, precise edits suitable for the existing mobile development workflow.
4. Preserve existing functionality and tests.
5. User applies the changes and pushes them.
6. Verify the exact pushed commit.
7. Inspect the workflow run and relevant logs.
8. Confirm test totals and failures.
9. Inspect the diff for unintended changes.
10. Mark the batch complete only after successful verification.

A failed or incomplete verification must be resolved before dependent work proceeds.

Do not start several dependent batches before the preceding one has been checked.

Do not claim that Vercel deployed successfully unless that deployment has actually been verified.

---

18. Scope and Priority Rules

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

19. Definition of Core Product Completion

Gregoir's core product is not complete until all of the following can be demonstrated.

Personal vault

1. The user can import supported AI conversation histories and other supported records.
2. Original information and relevant structure are preserved.
3. The user can inspect and manage their records.
4. Portable export and re-import work without unintended data loss.
5. Integrity failures are detected.
6. Backup and recovery are reliable.

Evidence-backed knowledge

7. Candidate memories can be generated from supported records.
8. The user can approve, reject and amend proposed memories.
9. Approved memories link to supporting evidence.
10. Historical and changing information is represented correctly.
11. Contradictions and uncertainty are handled honestly.
12. Deleted memories do not silently return.
13. Personal questions receive evidence-backed answers or honest abstention.

Context governance

14. Compatible AI systems can access approved personal context.
15. Different connections can have different Context Contracts.
16. Restricted information is denied at the enforcement boundary.
17. Disclosures are recorded.
18. Users can inspect and revoke access.

Action governance

19. Users can define Action Contracts.
20. Agents can only perform operations permitted by their contracts through supported enforcement paths.
21. Restricted operations require approval.
22. Expired and revoked permissions are denied.
23. Execution outcomes are recorded and distinguishable from requests and approvals.

Trust and accountability

24. Users can inspect agent identity and granted authority.
25. Behavioural assessments can be run and their limitations understood.
26. Audit records support independent integrity verification.
27. Emergency controls can suspend supported agent activity.
28. Defined policy violations and unusual activity can be identified.

Portability and platform

29. The core engine is not dependent on a single user interface.
30. The core engine and its data model can operate independently of a particular user interface, and the initial supported application surface can access the same governed personal context through the established domain boundaries.
31. Personal information and relevant governance records can be exported in portable formats.
32. The core product remains usable without paid inference or mandatory hosted services.

A checklist item is complete only when its behaviour has been demonstrated and verified against its stated requirements.

The core product completion checklist defines the essential product capabilities. Additional platform surfaces and optional extensions remain governed by their own roadmap stages and must not be treated as completed merely because the core product is complete.

---

20. Final Governing Principle

The purpose of this roadmap is not to build the largest possible AI platform.

It is to build a coherent, trustworthy product that gives individuals meaningful control over their personal information and the authority they delegate to AI.

Gregoir must preserve what people know, show why it believes it, control what AI can access, govern what AI can do and provide evidence of what happened.

The finished product must be more than a memory system, more than an AI connector and more than an automation tool. It must be the user's independent control layer between themselves and the AI systems they choose to use.
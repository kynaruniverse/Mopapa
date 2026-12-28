# GREGOIR Completion Checklist

**Version:** 1.2
**Created:** 7 December 2026  
**Updated:** 24 December 2026  
**Governing product definition:** `PRODUCT.md` v2.0  
**Governing roadmap:** `ROADMAP.md` v2.3 
**Engineering authority:** `ENGINEERING.md` v2.2  
**Purpose:** The evidence-based execution tracker for delivering the GREGOIR Personal AI Control Plane.

---

## How to use this checklist

- This is the execution tracker. `PRODUCT.md` defines the product, `ENGINEERING.md` defines the actual technical state and constraints, and `ROADMAP.md` defines the ordered delivery programme.
- Check an item only after the behaviour or deliverable exists and the required verification has passed.
- A design document, proposed schema, passing unrelated test, successful push or completed happy path is not sufficient evidence by itself.
- Keep partial work unchecked. Record concise supporting evidence when an item is completed. Include exact commits and workflow runs for significant implementation milestones where they provide useful verification evidence.
- Do not delete or weaken existing tests to make progress appear faster.
- Group related edits into coherent batches. The developer applies edits and pushes; the exact commit and relevant Actions run are verified during active development. Routine pushes do not require checklist updates.
- The user has authorised discarding the existing schema-v3 application data. Do not make legacy-data migration, compatibility or dual writes prerequisites for the new architecture. Retire legacy code only after replacement behaviour and tests are verified.
- No paid API, subscription, metered service, mandatory hosted inference or mandatory cloud service may become a core dependency.
- Optional Stage 10 extensions are not required for core product completion.



## Verification record and milestone evidence

This section records significant verification milestones. It is not a live repository-status dashboard.

The current commit, workflow status and test results must be checked directly in GitHub Actions. They must not be inferred from this document.

| Milestone | Recorded evidence |
|---|---|
| Repository-wide audit verification baseline | Commit `673721727f0f35b6a214b82fc5b30b434b859250`; main CI run #821 passed JavaScript syntax checks, 823/823 unit tests, 16/16 structured scenarios and 105/105 browser tests. Firefox disposable storage benchmark completed. |
| Multi-tab safety implementation checkpoint | Commit `feb3f3a92d4f8e49db038bebe0e7c2d74cc5e75a`, verified by main CI run #817. |
| Portable archive independent validation | Run #11 passed on 15 December 2026 against repository commit `36cd60aeef7448a8e57d6d105950418edb0f409`. |
| Validated portable archive package SHA-256 | `3d887eb79e54a83773716baf6b6fff39a63eddae5f8858b58fac96eabb247fee` |
| Named Ask evaluation tests | 33/33 passed at the recorded evaluation checkpoint. |
| Semantic source-support checks | 64/64 returned sources passed at the recorded evaluation checkpoint. |
| Domain-repository hardening sequence (recent Batches 17–25; separate from Stage 1 Batches 1–31) | Latest commit `a73a83f617fa842f77a81e3c83a60c3235eda01a`; GitHub Actions run #887 passed, including syntax, unit, Chromium and Firefox browser tests and the Firefox disposable-storage benchmark. |
| ChatGPT export inspection | Previous project discussions record that ZIP-content work was completed. The repository tracker does not contain sufficient evidence to close the inspection item. Reconcile the existing work and its evidence before doing any repeat analysis. |
| ChatGPT conversation import UI integration (Batch 32A) | Commit `f8b35d95516481e9aeb71fbedec272d3ced8de87`; GitHub Actions run #901 passed, including syntax checks, 893/893 unit tests, 16/16 structured scenarios and 130/130 browser tests. Vercel status successful. Browser regression verifies local file selection, inspection preview, no writes before confirmation, conversation/message persistence, reload and repeated-export recognition. |


These records establish the outcomes of the named checkpoints only. They do not claim that the recorded commit or workflow is the latest repository state.

The storage benchmarks are synthetic CI evidence, not measurements of a physical Android device. The Chromium benchmark uses a schema-v3 record projection and does not execute production schema-v4 registry validation. The Firefox benchmark uses synthetic records and placeholder digests and does not execute production schema-v4 validation or production recovery-copy code. Neither quota result is an Android limit or a production registry limit.

## Existing capabilities: implemented, but not equivalent to the completed product

The current application already contains:

- Manual memory-entry capture, Keep and Ask workflows.
- Built-in and custom rooms, tags, dated entries, tasks, completion, pins, keepsakes and resurfacing.
- A deterministic Ask engine with source-backed responses, clarification and abstention.
- Ask aliases, feedback and learning support.
- A ChatGPT JSON parser and an archive import workflow.
- A native conversation/message archive in the existing schema-v3 application store.
- Local browser persistence, backup, restore, recovery-copy safeguards and conflict handling.
- A separately implemented IndexedDB archive repository with tested transactional operations.

These are foundations. They do not establish the full portable vault, approved knowledge ledger, Context Governance, Action Governance, agent accountability or multi-platform product.

---

# Stage 0: Repository, source and documentation baseline

**Status: Complete. Documentation alignment and available repository-side verification are recorded. Actual ChatGPT export inspection remains deferred until the export is supplied.**

- [x] Identify the repository HEAD used for the initial audit and inspect its changed files.
- [x] Inspect the push workflow and its job steps for the initial audit checkpoint.
- [x] Record unit and browser test totals from the initial audit verification workflow.
- [x] Record the original 88-file Stage 0 repository inventory from 7 December 2026.
- [x] Complete the subsequent repository-wide audit of 111 tracked files and sequence the identified remediation work.
- [x] Inspect the application entry point and script-loading order.
- [x] Inspect the current store, storage adapters, archive repository and archive validation.
- [x] Inspect the Ask modules, memory modules, UI modules, test suites and workflow definitions.
- [x] Read the uploaded `Gregoir Product Definition and Governing Vision` v2.0.
- [x] Read the uploaded `Gregoir Product Transformation and Build Roadmap` v1.0.
- [x] Confirm that repository `PRODUCT.md` is the current v2.0 product authority.
- [x] Identify the uploaded roadmap v1.0 as superseded by repository `ROADMAP.md` v2.1.
- [x] Identify historical and proposal documents that must remain supporting references rather than current authorities.
- [x] Update `ROADMAP.md` with verified progress through Batch 27 and current test evidence.
- [x] Update `ENGINEERING.md` with the archive repository, strict schema-v3 mode and current verification baseline.
- [x] Update `README.md` and `docs/README.md` to point to the execution checklist.
- [x] Add this `GREGOIR-COMPLETION-CHECKLIST.md` file to the repository root.
- [x] Push the documentation-alignment batch and verify the exact commit and Actions run.
- [x] Verify the portable archive independent-validation workflow and package state before claiming format reconciliation.
- [x] Verify the Vercel deployment status when relevant. Do not imply that the deployment has users or is a public beta.
- [ ] Inspect the user's actual ChatGPT export when it is supplied. Do not infer its contents from the reported file count.

**Stage 0 exit: Complete.** The current implementation, documentation, schemas, available independent validation, deployment status, limitations and outstanding work are accurately represented. The actual external export limitation is recorded; export inspection remains a later task.

---

# Stage 1: Stabilise and extract the core

## Verified implementation batches

All items below are verified complete against the project history and the corresponding successful workflow runs.

- [x] **Batch 1:** Persistence lifecycle assessment.
- [x] **Batch 2:** Synchronous storage adapter foundation.
- [x] **Batch 3:** Storage adapter contract and migration readiness.
- [x] **Batch 4:** Synchronous storage dependency assessment.
- [x] **Batch 5:** Promise-based asynchronous storage foundation.
- [x] **Batch 6:** Isolated IndexedDB backend implementation.
- [x] **Batch 7:** IndexedDB failure recovery and multi-instance verification.
- [x] **Batch 8:** Live-store asynchronous migration assessment.
- [x] **Batch 9:** Separate IndexedDB archive repository foundation.
- [x] **Batch 10:** Archive integrity and failure handling.
- [x] **Batch 11:** Archive lifecycle and concurrency verification.
- [x] **Batch 12:** Indexed archive conversation retrieval.
- [x] **Batch 13:** Transactional conversation deletion.
- [x] **Batch 14:** Consistent archive write validation.
- [x] **Batch 15:** Archive record and metadata validation.
- [x] **Batch 16:** Atomic archive replacement regression coverage.
- [x] **Batch 17:** Concurrent archive access and replacement consistency.
- [x] **Batch 18:** Concurrent archive deletion and replacement consistency.
- [x] **Batch 19:** Archive deletion and concurrency hardening.
- [x] **Batch 20:** Atomic conversation replacement.
- [x] **Batch 21:** Message ownership integrity.
- [x] **Batch 22:** Concurrent conversation deletion and replacement consistency.
- [x] **Batch 23:** Shared archive domain-validator extraction.
- [x] **Batch 24:** Schema-v3 archive repository validation boundary.
- [x] **Batch 25:** Transactional schema-v3 enforcement in the archive repository.
- [x] **Batch 26:** Schema-v3 cross-record integrity regression coverage.
- [x] **Batch 27:** Participant-reference integrity.
- [x] **Batch 28:** Promise-based archive service boundary.
- [x] **Batches 29–30:** Live archive UI integration, asynchronous snapshot refresh and browser regression verification.
- [x] **Batch 31:** Removal of the obsolete duplicate import-preview renderer and successful browser regression verification.

## Current storage and archive facts

- [x] Synchronous browser storage is isolated behind `js/store/storage-adapter.js`.
- [x] Promise-based storage contract exists in `js/store/async-storage-adapter.js`.
- [x] Isolated IndexedDB backend exists in `js/store/indexeddb-storage-adapter.js`.
- [x] IndexedDB archive repository exists in `js/store/archive-repository.js`.
- [x] Separate IndexedDB domain repository exists in `js/store/indexeddb-domain-repository.js`.
- [x] Domain repository uses database `gregoir-domain-vault`, version 4, with `records`, `indexEntries` and `metadata` object stores.
- [x] Domain repository supports atomic batches, record revisions, indexed queries and cursor pagination.
- [x] Domain repository advertises atomic batches, record revisions, indexed queries, cursor pagination and cross-context coordination as supported; durable commits and staged imports remain unsupported. Cross-context coordination is limited to the tested revision-checked write behaviour described in `ENGINEERING.md`.
- [x] Domain repository conformance coverage exists in `tests/vault-domain-repository-conformance.js`.
- [x] Domain repository remains separate from the live application persistence system.
- [x] Archive repository supports `loadAll`, `loadConversation`, `replaceAll`, `putConversation`, `putMessage`, `replaceConversation`, `getMetadata` and `deleteConversation`.
- [x] Archive repository uses separate `conversations`, `messages` and `metadata` object stores.
- [x] Generic validation mode remains available.
- [x] Strict `schema-v3` validation mode validates candidate conversation/message collections on supported write paths.
- [x] Cross-record checks cover conversation/message relationships, participant references, message ownership and sequence integrity.
- [x] Promise-based archive service boundary in `js/store/archive-service.js` implemented and independently verified.
- [x] Archive service returns detached snapshots and preserves existing write/recovery protections.
- [x] Live archive UI migration to the asynchronous service fully verified through the browser suite.
- [ ] The live application does not yet use the canonical domain repository for production reads and writes.
- [x] The vault runtime is connected to owner-mode startup (`js/main.js`) and to Vault Sources. Other features still use the LocalStorage-backed store.
- [ ] The application startup, hydration and save lifecycle have not been converted to the new asynchronous domain services.
- [ ] The existing LocalStorage-backed store remains the live persistence authority and has not been retired.
- [ ] The live backup, export and restore workflows have not yet been rebuilt around the canonical domain model.
- [ ] The portable core boundary is not yet established in the running application.
- [ ] The local privacy baseline review is not yet complete.

## Remaining Stage 1 work

- [ ] Confirm the canonical domain repository contract and production-provider selection criteria against the current implementation and workload evidence.
- [x] Complete the initial domain model, repository contract, domain service, dataset initialisation and IndexedDB provider foundations.
- [x] Verify domain repository atomicity, revisions, indexed queries, pagination, cross-context write conflicts and lifecycle behaviour through unit and real-browser tests.
- [x] Connect the existing archive UI to its Promise-based service boundary; this is a transitional UI boundary only, not production IndexedDB integration.
- [ ] Define and implement the application startup, asynchronous initialisation and hydration lifecycle around the new vault runtime.
- [ ] Define application loading, initialisation failure, retry and read-only states.
- [x] Connect one real application feature to the canonical domain services as a complete vertical slice, including create, read, update and delete. (Vault Sources)
- [x] Verify that the vertical slice persists through the selected provider and survives application restart. (Browser coverage recorded in `ROADMAP.md` section 3.4; IndexedDB used for this slice only.)
- [ ] Define interruption, transaction failure, conflict and recovery behaviour at the live application boundary.
- [ ] Rebuild backup, export and restore against the canonical domain model; prove that exports cannot silently omit supported records.
- [ ] Test startup, normal editing, import, backup, restore, failure, concurrency and recovery through the live application.
- [ ] Move required application features to the canonical domain services without dual writes or competing sources of truth.
- [ ] Confirm that no active production caller depends on the legacy store before retiring its code.
- [ ] Establish a portable domain/core boundary that is exercised by the running application.
- [ ] Complete the local privacy baseline review: third-party requests, assets, imported content, storage exposure, sensitive data and error handling.
- [ ] Complete the GREGOIR user-visible rebrand without blind renaming of internal identifiers.
- [ ] Verify retained Keep, Ask, rooms, tags, task, pin, keepsake and resurfacing behaviour where those capabilities remain part of the product.

**Legacy-data decision:** Existing schema-v3 data may be discarded. A migration from `gregoir.v1` is not required and must not be introduced as a prerequisite. Do not add dual writes or compatibility layers to preserve data the user has authorised us to discard.

**Stage 1 exit:** The live application starts through the new asynchronous runtime, uses one canonical repository authority for required production records, has a working end-to-end feature slice, has verified failure and recovery behaviour, and no longer relies on the legacy synchronous persistence path for active production functionality.

---

# Stage 2: Portable Personal Vault

## Conversation ingestion

- [ ] Inspect the actual ChatGPT export archive and document its real structure.
- [ ] Compare the existing ChatGPT parser with the actual export.
- [ ] Preserve conversation IDs and message IDs or document deterministic mapping rules.
- [ ] Preserve message order and parent-child relationships.
- [ ] Preserve branches and alternate paths.
- [ ] Preserve participants, authorship and attribution.
- [ ] Preserve timestamps and timestamp uncertainty.
- [ ] Preserve tool/system messages where supported.
- [ ] Preserve non-text content and attachment references.
- [ ] Identify which attachment bytes can be retained and which references cannot be resolved.
- [ ] Preserve original payloads where required for fidelity.
- [ ] Report unsupported content rather than silently dropping it.
- [x] Verify duplicate detection and repeatable import.
- [x] Verify malformed, incomplete and adversarial input handling.

## Import preview and validation

- [x] Show records to be added, already present, duplicated or conflicting.
- [ ] Show malformed and unsupported records.
- [ ] Show missing or invalid relationships.
- [ ] Identify potentially destructive operations.
- [x] Require explicit confirmation before committing.
- [x] Never delete records merely because they are absent from an incoming archive.
- [x] Make import atomic or provide a verified rollback mechanism.
- [x] Verify interrupted imports and retries.

## Additional import formats

- [ ] Define and implement a Claude export importer.
- [ ] Define supported AI memory imports or pasted memory data.
- [x] Define plain-text and Markdown import. (UTF-8 .txt/.md files up to 1 MB become notes titled from the file name, split over 10,000 characters; Markdown is kept as text, linked files and images are not imported, and an edited file imports as new notes. User tested.)
- [ ] Document each importer's fidelity limits.
- [ ] Test each importer with representative real-world fixtures.

## Portable archive and export

- [ ] Reconcile the portable archive specification with the production data model.
- [ ] Review portable archive dataset identity against the current canonical domain model; do not adopt historical schema-v4 UUID requirements without a demonstrated product or interoperability need.
- [x] Correct the previously identified vector 001 digest discrepancy and verify that the independent validation workflow checks the `CONFORMANCE.md` digest against the expected-vector file. This confirms only the checks performed by that workflow.
- [ ] Verify all canonical JSON vectors.
- [ ] Verify digest inputs and outputs against independent implementations.
- [ ] Verify BagIt manifests and payload agreement.
- [ ] Verify all required archive collections and version semantics.
- [ ] Implement working application export.
- [ ] Implement working application import and restore.
- [ ] Support idempotency and conflict reporting.
- [ ] Detect tampering, malformed manifests and incomplete archives.
- [ ] Preserve source records and relationships through export/re-import.
- [ ] Include archive records, approved knowledge and relevant provenance in the portable format as those capabilities are implemented.
- [ ] Provide clear verification reports.
- [ ] Test backup, restore and recovery on each supported platform.

**Stage 2 exit:** A user can import supported records, inspect them, preserve original structure, export them independently and restore them without silent loss.

---

# Stage 3: Evidence-Backed Knowledge Ledger

- [ ] Define the production memory record model and versioning rules.
- [ ] Define candidate, approved, corrected, superseded, disputed/restricted and deleted states.
- [ ] Define provenance types and distinguish human statements, imported records, AI content, AI interpretations and user-approved knowledge.
- [ ] Build candidate memory formation from supported source records.
- [ ] Keep candidates separate from approved knowledge.
- [ ] Prevent unapproved candidates from silently influencing authoritative Ask results.
- [ ] Provide a review inbox.
- [ ] Show source evidence and the reason each candidate was proposed.
- [ ] Allow users to approve, reject, amend and defer candidates.
- [ ] Support explicit uncertainty and ambiguity.
- [ ] Support duplicate and near-duplicate candidate review.
- [ ] Link approved memories to source conversations, messages and other records.
- [ ] Preserve participant attribution and source timestamps.
- [ ] Distinguish recorded time from real-world validity time.
- [ ] Preserve historical values when information changes.
- [ ] Detect and present contradictions without silently choosing one.
- [ ] Support correction and supersession with history.
- [ ] Define deletion semantics and deletion receipts where appropriate.
- [ ] Prevent deleted or suppressed memories from silently returning through re-import.
- [ ] Make the ledger inspectable and exportable without an AI service.
- [ ] Test all lifecycle transitions, provenance paths and failure cases.

**Stage 3 exit:** Approved memories are user-governed, evidence-linked, temporally meaningful, correctable, inspectable and safely deletable.

---

# Stage 4: Reliable Retrieval and Personal Context

- [ ] Define a representative evaluation corpus from supported records.
- [ ] Preserve and expand the existing deterministic Ask regression suite.
- [ ] Test query interpretation and paraphrases.
- [ ] Test typo tolerance and entity recognition.
- [ ] Test temporal filtering and historical questions.
- [ ] Test relationship-aware and multi-person retrieval.
- [ ] Test ambiguity and clarification.
- [ ] Test unanswerable questions and honest abstention.
- [ ] Test contradictions and superseded information.
- [ ] Ensure candidate memories cannot be mistaken for approved facts.
- [ ] Ensure generated answers never become evidence for themselves.
- [ ] Expose source evidence in answers.
- [ ] Distinguish direct statements from inference.
- [ ] Measure answer accuracy.
- [ ] Measure evidence precision and recall.
- [ ] Measure false-positive rate.
- [ ] Measure abstention and clarification correctness.
- [ ] Measure temporal accuracy.
- [ ] Measure repeatability.
- [ ] Evaluate relevant public benchmarks, including LongMemEval, LoCoMo, MemArena-L, HaluMem, HorizonBench, GroupMemBench, MemoryAgentBench and BEAM where suitable.
- [ ] Record benchmark adaptations, limits and reproducible results.
- [ ] Do not claim accuracy or superiority without measured evidence.

**Stage 4 exit:** Retrieval is dependable, evidence-backed and honest about uncertainty without requiring paid inference.

---

# Stage 5: Platform and Protocol Foundations

- [ ] Establish a platform-independent domain/core API.
- [ ] Separate domain rules from UI and platform adapters.
- [ ] Define storage interfaces and conformance tests.
- [ ] Select browser storage based on measured requirements and safe migration evidence.
- [ ] Evaluate SQLite/native Android storage for platform-specific needs.
- [ ] Evaluate desktop architecture only when the local integration requirement is clear.
- [ ] Demonstrate the web/PWA surface against the core API.
- [ ] Build a minimal MCP server/provider for read-only approved-memory retrieval.
- [ ] Preserve source evidence and provenance in MCP responses.
- [ ] Apply explicit scopes and fail-closed behaviour.
- [ ] Test with at least one compatible MCP client.
- [ ] Implement against the current official MCP specification at implementation time.
- [ ] Monitor HCP and adopt stable principles without depending on unstable draft wire formats.
- [ ] Defer A2A until independent-agent coordination is required.
- [ ] Evaluate MCP Apps as optional UI, not a product dependency.
- [ ] Evaluate OAuth 2.1/OIDC, WebAuthn/passkeys, JSON Schema, RFC 8785, Ed25519, BagIt, OpenTelemetry and W3C Verifiable Credentials where appropriate.
- [ ] Avoid introducing standards or infrastructure without a demonstrated need.
- [ ] Verify the core integration works without paid services or hosted inference.

**Stage 5 exit:** A portable core and a working, scoped, read-only AI integration are demonstrated.

---

# Stage 6: Context Governance and Context Contracts

- [ ] Define trusted connection and agent identity.
- [ ] Define user, client, agent, connection and resource identity boundaries.
- [ ] Define the Context Contract data model.
- [ ] Support accessible and excluded collections.
- [ ] Support operation and field-level scope where appropriate.
- [ ] Bind access to a declared purpose.
- [ ] Support expiry and time limits.
- [ ] Support explicit approval requirements.
- [ ] Implement deterministic policy evaluation at the disclosure boundary.
- [ ] Deny invalid identity, missing permission, scope excess, expired or revoked contracts.
- [ ] Implement minimum-necessary disclosure and redaction.
- [ ] Ensure one AI connection does not inherit another connection's permissions.
- [ ] Record disclosure events with identity, contract, purpose, scope and time.
- [ ] Provide an inspectable disclosure ledger.
- [ ] Support contract, connection and permission revocation.
- [ ] Test that revocation prevents future supported disclosures.
- [ ] Communicate that already-disclosed external information cannot be recalled.
- [ ] Test prompt-injection and malicious-content cases at the enforcement boundary.

**Stage 6 exit:** Separate AI connections receive only the information their active Context Contracts permit, and disclosures can be inspected and revoked.

---

# Stage 7: Action Governance and Action Contracts

- [ ] Define agent identity and connected-service identity.
- [ ] Define resource/account scope.
- [ ] Define the Action Contract data model.
- [ ] Keep action authority separate from information access.
- [ ] Define allowed and prohibited operations.
- [ ] Define limits, conditions, expiry and revocation.
- [ ] Define approval classes and explicit approval records.
- [ ] Show the agent, operation, target, account, consequence and policy before approval.
- [ ] Bind approval to the exact requested operation and parameters.
- [ ] Prevent approval from silently authorising broader operations.
- [ ] Build a controlled execution boundary.
- [ ] Use restricted credentials or service permissions where supported.
- [ ] Prevent unrestricted credentials from being exposed to agents.
- [ ] Fail closed when enforcement cannot be established.
- [ ] Handle duplicate requests and idempotency.
- [ ] Handle retries, timeouts and partial failures.
- [ ] Distinguish requested, authorised, submitted, completed, rejected and uncertain outcomes.
- [ ] Verify external results where possible.
- [ ] Support cancellation where the external service permits it.
- [ ] Test bypass limitations and document what GREGOIR cannot control.

**Stage 7 exit:** Agents can perform only explicitly permitted operations through supported enforcement paths, with required approvals and honest execution outcomes.

---

# Stage 8: Trust, Accountability and Emergency Controls

- [ ] Define agent trust and authority levels.
- [ ] Ensure trust levels never self-promote.
- [ ] Require explicit user approval for increased authority.
- [ ] Record agent version, configuration, tools and test conditions.
- [ ] Build reproducible behavioural assessments.
- [ ] Test denied access, scope boundaries, prompt injection, revocation, approvals, malformed requests and unusual activity.
- [ ] Communicate that passing an assessment is not a guarantee of safety.
- [ ] Define an append-only Accountable Action Ledger.
- [ ] Record requests, policy decisions, approvals, denials, executions, results and revocations.
- [ ] Define cryptographic integrity and verification assumptions.
- [ ] Define signing-key generation, storage, recovery and rotation.
- [ ] Support independent verification of exported audit records.
- [ ] Provide stop-one-agent, stop-one-connection and revoke-one-contract controls.
- [ ] Provide a global emergency suspension for supported activity.
- [ ] Test emergency controls under failure and concurrent-operation conditions.
- [ ] Identify operations already completed or in progress when emergency suspension occurs.
- [ ] Implement deterministic anomaly rules for unusual access, denied requests and policy violations.
- [ ] Make alerts inspectable and actionable.
- [ ] Define deletion and supersession receipts where required.
- [ ] Never describe the ledger as absolutely tamper-proof.

**Stage 8 exit:** Users can inspect authority and activity, verify audit integrity within stated assumptions, identify defined anomalies and stop future supported operations.

---

# Stage 9: Complete Product Surfaces and Portability

## Web/PWA

- [ ] Complete the web surface against the portable core.
- [ ] Support vault, memory review, permissions, approvals and audit inspection.
- [ ] Make browser capability limits explicit.
- [ ] Test offline behaviour and recovery where supported.

## Desktop

- [ ] Confirm the actual requirement for a desktop companion.
- [ ] Select a platform approach based on evidence.
- [ ] Provide secure local integration and MCP hosting where appropriate.
- [ ] Provide vault, agent and permission supervision.
- [ ] Test local execution boundaries and credential protection.

## Android

- [ ] Select native Kotlin or another approach based on a technical assessment.
- [ ] Provide dependable local storage.
- [ ] Provide vault management and memory review.
- [ ] Provide Context and Action Contract management.
- [ ] Provide approval and audit surfaces.
- [ ] Provide device-appropriate security and backup.
- [ ] Test offline use and recovery.

## Portability and backup

- [ ] Ensure supported surfaces use a consistent portable data model.
- [ ] Export original records, approved memories, evidence, relationships, provenance and relevant governance records.
- [ ] Verify cross-platform import and export.
- [ ] Define encryption and key handling for protected backups.
- [ ] Test restore preview, conflict handling, integrity verification and rollback.
- [ ] Document backup frequency, retention and deletion semantics.
- [ ] Do not introduce encrypted sync without a complete security and recovery design.

**Stage 9 exit:** Supported surfaces provide coherent access to the same governed context, with reliable portable export and recovery.

---

# Stage 10: Optional extensions (not core completion blockers)

- [ ] Family and shared vaults with explicit ownership and role boundaries.
- [ ] Professional evidence management.
- [ ] Advanced connectors.
- [ ] Selective capture from compatible services.
- [ ] Shared permissions and delegated family roles.
- [ ] Legacy and inheritance controls.
- [ ] Advanced agent coordination.
- [ ] Wider protocol compatibility.
- [ ] Optional encrypted multi-device sync.
- [ ] Public specifications and independent conformance testing.

Continuous passive recording is not a default direction. Each extension requires its own privacy, ownership, permission and security assessment.

---

# Core product completion: 32 acceptance criteria

These are the final product-level acceptance gates. They map to the governing definition and must all be demonstrated before core completion is declared. A partially implemented predecessor feature does not satisfy a criterion by itself.

## Personal vault

- [ ] **1.** Import supported AI conversation histories and other supported records.
- [ ] **2.** Preserve original information and relevant structure.
- [ ] **3.** Allow users to inspect and manage their records.
- [ ] **4.** Portable export and re-import work without unintended data loss.
- [ ] **5.** Detect integrity failures.
- [ ] **6.** Provide reliable backup and recovery.

## Evidence-backed knowledge

- [ ] **7.** Generate candidate memories from supported records.
- [ ] **8.** Allow users to approve, reject and amend proposed memories.
- [ ] **9.** Link approved memories to supporting evidence.
- [ ] **10.** Represent historical and changing information correctly.
- [ ] **11.** Handle contradictions and uncertainty honestly.
- [ ] **12.** Prevent deleted memories from silently returning.
- [ ] **13.** Provide evidence-backed answers or honest abstention.

## Context governance

- [ ] **14.** Allow compatible AI systems to access approved personal context.
- [ ] **15.** Support different Context Contracts for different connections.
- [ ] **16.** Deny restricted information at the enforcement boundary.
- [ ] **17.** Record information disclosures.
- [ ] **18.** Allow users to inspect and revoke access.

## Action governance

- [ ] **19.** Allow users to define Action Contracts.
- [ ] **20.** Restrict agents to permitted operations through supported enforcement paths.
- [ ] **21.** Require approval for restricted operations.
- [ ] **22.** Deny expired and revoked permissions.
- [ ] **23.** Record execution outcomes separately from requests and approvals.

## Trust and accountability

- [ ] **24.** Allow users to inspect agent identity and granted authority.
- [ ] **25.** Support behavioural assessments with understandable limitations.
- [ ] **26.** Provide audit records with independently verifiable integrity.
- [ ] **27.** Allow emergency suspension of supported agent activity.
- [ ] **28.** Identify defined policy violations and unusual activity.

## Portability and platform

- [ ] **29.** Keep the core engine independent of a single user interface.
- [ ] **30.** Allow supported platform surfaces to access the same governed personal context.
- [ ] **31.** Export personal information and relevant governance records in portable formats.
- [ ] **32.** Keep the core product usable without paid inference or mandatory hosted services.

---

## Completion sign-off

Core product completion may be declared only when:

- [ ] All 32 acceptance criteria are checked with linked evidence.
- [ ] All required stage exit criteria are met.
- [ ] No unresolved critical data-loss, permission-bypass or recovery defects remain.
- [ ] Security limitations and enforcement boundaries are documented honestly.
- [ ] Supported-platform backup, restore and portability tests pass.
- [ ] The final verification run is green and its commit is recorded.
- [ ] The product remains usable without mandatory paid services.

**Governing principle:** GREGOIR must preserve personal information, show why knowledge is believed, control what AI can access, govern what AI can do and provide evidence of what happened.

## Vault mirror progress (28 December 2026)

- [x] Vault export and restore (user tested)
- [x] Entry mirroring with startup comparison (user tested)
- [x] Recover entries from the vault (user tested)
- [x] Mirror custom rooms and Ask learning (user tested)
- [x] Mirror the conversation archive and offer recovery at startup (user tested)
- [x] Passphrase-encrypted vault export (user tested)
- [ ] Attachment backup
- [ ] Make the vault the primary store
- [x] Memory review inbox: suggest, approve, edit, reject (user tested)
- [ ] Evidence links, source view and correction of approved memories (awaiting device test)

# Legacy Personal Memory Architecture Reference

**Status:** Historical supporting design from the predecessor Gregoir Personal Memory Companion project. It is not the current GREGOIR product definition or architecture authority.

**Current relevance:** Selected principles concerning original evidence, provenance, memory lifecycle, temporal information and user governance may inform GREGOIR's Personal Memory Vault and Evidence-Backed Knowledge Ledger. Any reuse requires review against the current root documentation.

This document preserves the predecessor project's architectural reasoning and historical technical decisions. It does not establish current GREGOIR requirements, approve implementation work or override newer engineering decisions. Where its statements conflict with current GREGOIR documentation or verified implementation, the current documentation and verified repository state take precedence.

**Authority:** Superseded for current product direction and implementation decisions by `PRODUCT.md`, `ENGINEERING.md` and `ROADMAP.md`. Historical approval statements in this document do not authorise current work.

Purpose: Preserve the predecessor project's intended personal-memory architecture and the reasoning behind its proposed components. This purpose is historical and does not define GREGOIR's current product architecture.

1. Predecessor product purpose

The predecessor project, Gregoir, was conceived as a personal memory companion designed to help people preserve, organise, retrieve and use information from their own lives.

Its intended purpose was to make useful personal information available when needed, without requiring users to remember where they originally recorded it.

The proposed development direction was to evolve its manual Keep and Ask experience into a system capable of building and maintaining structured personal memory over time.

This describes the predecessor project's historical ambition. GREGOIR's current product purpose is defined exclusively by `PRODUCT.md`.

The product must prioritise:

- Accuracy over the appearance of intelligence.
- Evidence over unsupported inference.
- User control over opaque automation.
- Reliable memory over impressive demonstrations.
- Long-term usefulness over short-term novelty.

2. Core architectural principles

2.1 Local-first

Personal information should remain under the user's control.

Local storage is the current foundation. Any future storage change must demonstrate a measurable benefit and preserve data integrity, portability, backup and recovery.

This predecessor architecture did not approve cloud accounts, synchronisation or external processing. This historical restriction does not define GREGOIR's current interoperability model or prohibit appropriately governed external AI connections. Current decisions are governed by `PRODUCT.md` and `ENGINEERING.md`.

2.2 Automatic, but controllable

The intended product should eventually reduce the need for users to manually organise every useful detail.

Automatic processing must not mean uncontrolled processing. Users must be able to understand, correct, restrict and delete information held about them.

2.3 Evidence before answers

A stored memory should retain enough provenance to explain where it came from.

Gregoir must distinguish:

- What the user explicitly said.
- What was extracted from their statements.
- What was inferred.
- What remains uncertain.
- What has changed over time.

An answer must not present an uncertain inference as an established fact.

2.4 Preserve history

New information should not silently erase meaningful historical information.

Gregoir should be able to distinguish a changed fact from a contradiction, correction or temporary circumstance.

2.5 Incremental engineering

The existing application should be extended through measurable, testable stages.

A wholesale rewrite is not justified merely because the target architecture is more ambitious. Existing functionality must be preserved unless evidence supports changing it.

2.6 Cost-conscious development

The architecture must not depend on paid APIs, subscriptions, hosted AI or other recurring costs before the product has demonstrated a sustainable reason to incur them.

The predecessor architecture did not approve external AI services or paid processing dependencies. GREGOIR's current approach to external AI interoperability is defined by `PRODUCT.md`. Mandatory paid inference and paid processing dependencies remain subject to the current product's cost constraints.

3. Existing application and current baseline

The current application is a working local-first JavaScript application.

Its established characteristics include:

- Vanilla JavaScript using ES5-compatible patterns and IIFEs.
- DOM-based interface.
- "window.Gregoir" application namespace.
- Local persistence using "localStorage".
- Existing storage key "gregoir.v1".
- Existing Keep and Ask workflows.
- Fixed rooms and user-created rooms.
- Structured capture and extraction.
- Deterministic Ask retrieval and answering.
- Backup, restore and recovery functionality.
- Automated unit and browser tests.

At the time this reference was written, the live schema version was 3. The native conversation and message archive had been implemented, and the `conversations` and `messages` collections supported source-independent preservation of original message evidence. The `memories`, `memorySources` and `memoryRelations` collections were recorded as empty at that historical checkpoint.

These statements describe the predecessor project's recorded state and must not be treated as a verified description of the current GREGOIR repository or database. Current schema versions, collection contents and implementation status must be established from the repository and applicable verification results.

The application now provides a separate conversation archive interface. Users can create conversations and add messages while preserving their original text, including whitespace and line breaks. Conversation-local participants and message attribution are represented separately from quoted speakers.

The current application is not yet the complete personal memory system described in this architecture. It does not yet provide automatic memory extraction, a complete accepted-memory lifecycle, deletion-aware governance or general-purpose retrieval over accumulated conversation evidence.

The existing implementation is the foundation for those later capabilities. The target architecture must not be confused with functionality that has not yet been implemented.

The canonical technical specification defines the detailed fields, validation rules, identity handling, temporal behaviour, governance and lifecycle requirements.

No additional persistent collection should be introduced without an explicit architectural decision.

5. Predecessor architectural layers

The predecessor personal-memory design proposed six cooperating layers.

These layers are preserved as historical design reasoning. They are not a complete description of GREGOIR's architecture, which also includes Context Governance, Action Governance, agent identity, permissions, approvals and accountability.

Any proposed reuse must be assessed against the current four foundations in `PRODUCT.md` and the technical boundaries in `ENGINEERING.md`.

5.1 Original evidence

Preserve the source material from which information originates.

Evidence must retain sufficient context to support later verification and interpretation.

5.2 Candidate extraction

Identify potentially useful information from source material.

Extraction must distinguish direct statements from inferred or interpreted information.

A candidate is not automatically an approved or permanent memory.

5.3 Stored memory

Represent information in a structured, retrievable form.

Memories should support correction, updates, uncertainty, historical validity and source attribution.

5.4 Relationships and governance

Represent connections between memories and enforce their lifecycle and usage restrictions.

This includes privacy, scope, confidence, correction, expiry and deletion requirements.

5.5 Retrieval and context assembly

Find relevant memories for a user's question or task.

Retrieval must consider evidence, relevance, time, scope and uncertainty rather than relying on superficial keyword similarity alone.

5.6 Answering

Present useful answers grounded in retrieved information.

The answering layer must preserve the distinction between known information, missing information and uncertain conclusions.

6. Types of memory

The target system should accommodate several useful categories.

- Episodic memory: events, experiences and things that happened.
- Semantic memory: facts, preferences and established knowledge.
- Relational memory: connections between people, places, events and other memories.
- Procedural memory: recurring methods, routines and ways of doing things.
- Working memory: temporary context needed to support an active task or interaction.

These are conceptual categories, not permission to create additional storage collections.

Procedural and more advanced working-memory capabilities can be introduced when their requirements and value have been established.

7. Memory lifecycle and behaviour

A mature memory lifecycle should support:

1. Receiving authorised source information.
2. Preserving the original evidence.
3. Extracting candidate information.
4. Identifying relevant existing memories.
5. Detecting duplicates, changes and contradictions.
6. Creating or updating memories.
7. Maintaining provenance and relationships.
8. Applying privacy and usage restrictions.
9. Retrieving relevant information when needed.
10. Correcting, expiring or deleting information safely.

The system must not assume that every statement is permanent, universally applicable or equally reliable.

A person's circumstances can change. Memories must therefore support temporal interpretation rather than treating every stored value as timeless.

Identity must also be handled carefully. Similar names, relationships or references must not automatically be treated as proof that two references concern the same person.

8. Ingestion and retrieval strategy

The first implementation priority is a reliable, understandable memory-processing pipeline.

The initial conversation archive must be source-independent and usable without external platform integrations. Gregoir must support conversations created directly within the application, including information deliberately entered or pasted by the user.

External platform imports are optional future adapters. The core conversation and message model must not depend on any particular provider's export format, account, API or data structure.

Processing should be deterministic wherever practical.

The system should:

- Preserve original evidence.
- Make extraction outcomes inspectable.
- Avoid creating duplicate memories unnecessarily.
- Recognise corrections and changed information.
- Preserve conflicting evidence instead of silently choosing a winner.
- Support safe retries.
- Avoid partially applying failed operations.
- Make retrieval explainable through source attribution.

More advanced semantic retrieval, local models or other processing approaches may be considered later.

No particular AI model, embedding system or external service is approved by this architecture.

Any such proposal must demonstrate measurable improvements against the existing deterministic baseline and pass the relevant cost, privacy, reliability and performance requirements.

9. Answering and trust

The existing deterministic Ask system is an important foundation and must remain protected.

The target architecture should improve the information available to Ask without replacing reliable retrieval with an opaque answer-generation process.

Answers should:

- Use relevant stored information.
- Preserve source attribution.
- Respect temporal context.
- Distinguish facts from inference.
- Communicate uncertainty.
- Avoid inventing missing personal details.
- Avoid exposing information outside its permitted scope.

When Gregoir cannot establish an answer from available evidence, it should say so.

10. Storage and data safety

At the time this reference was written, the existing localStorage implementation was the production baseline.

Subsequent GREGOIR development has introduced a dedicated IndexedDB domain repository, which has been implemented and independently tested in real browsers. It remains separate from the live application's LocalStorage persistence.

This implementation does not establish that a production migration has been approved or completed.

Any future storage transition must be supported by evidence and include:

- A defined migration process.
- Preservation of existing user data.
- Validation before committing migrated data.
- Rollback or recovery capability.
- Backup compatibility.
- Failure and interruption testing.
- Clear user-facing outcomes.

There must not be two competing authoritative stores.

Storage decisions must be based on measured requirements rather than assumptions about future scale.

### Portable memory and interoperability

The predecessor project distinguished application backups from a separately designed portable memory archive.

That distinction remains relevant, but this document is not the authority for GREGOIR's portable archive format or implementation.

Current format decisions, package structure, integrity rules, canonicalisation, identity requirements, compatibility issues and validation limitations are maintained in `ENGINEERING.md`, Section 8.

Current implementation sequencing and completion requirements are maintained in `ROADMAP.md`.

The existence of a portable archive specification or independent validation does not establish that production import, export, restore or migration is complete.

This historical architecture does not authorise changes to the current archive specification or its implementation.

11. Privacy, control and deletion

Personal memory creates significant responsibility.

The system must support clear boundaries around:

- What information is stored.
- Why information is stored.
- Where information originated.
- How information is used.
- Which information is temporary.
- Which information can be corrected or deleted.
- Whether information is restricted from particular uses.

Deletion and revocation must be treated as lifecycle operations, not merely removal of a visible interface item.

Where information is derived from multiple sources, the system must be able to identify affected memories and apply the appropriate deletion or restriction rules.

The detailed requirements belong in the canonical record specification.

12. Reliability and performance

Reliability is a core product capability.

A memory system that occasionally loses, corrupts or misrepresents personal information is not acceptable.

Development must include:

- Unit tests for data and processing rules.
- Browser tests for complete user workflows.
- Import and restore validation.
- Failure and rollback testing.
- Regression tests for existing Keep and Ask behaviour.
- Realistic performance measurements.
- Verification of recovery and deletion behaviour.

Performance should be measured against realistic personal archives.

Optimisation must address demonstrated bottlenecks rather than introducing unnecessary infrastructure.

13. Evaluation

The predecessor project identified several distinct levels of evaluation. These remain historical evaluation principles and do not define GREGOIR's current completion criteria.

These must remain distinct:

1. Application regression: existing functionality continues to work.
2. Ask regression: established retrieval and answering behaviour remains correct.
3. Personal-memory evaluation: the new memory lifecycle correctly stores, updates, retrieves and governs personal information.
4. External research benchmarks: research datasets and published evaluations provide additional evidence, but do not replace testing against the requirements of the product being evaluated.

The predecessor project's Ask regression suite and its separate 50-question diagnostic corpus must not be combined into one misleading score. This historical evaluation distinction does not replace the current GREGOIR verification and completion requirements.

Evaluation must identify individual failure categories, not conceal weaknesses behind an aggregate result.

14. Predecessor architectural boundaries

The following boundaries record the predecessor project's historical decisions. They are retained to explain the reasoning behind its proposed development direction, not to establish current GREGOIR approvals or restrictions.

Preserved principles

- Preserve original evidence.
- Maintain source attribution and provenance.
- Distinguish facts from inference.
- Preserve meaningful historical information.
- Apply explicit privacy and lifecycle controls.
- Prefer measurable engineering decisions.
- Protect existing data and functionality during changes.

Historical proposals

- Structured personal-memory storage.
- Candidate extraction and controlled memory updates.
- Temporal history and memory relationships.
- Retrieval across accumulated personal information.
- Local language models and advanced semantic retrieval.
- More advanced identity resolution and background processing.
- A future transition from LocalStorage to another storage architecture.

These proposals do not constitute current implementation commitments.

Current product capabilities, approved architecture, security requirements, technical constraints and delivery priorities are defined by `PRODUCT.md`, `ENGINEERING.md` and `ROADMAP.md`.

No historical preserve, extend, defer or not-approved statement in this section overrides those documents.

15. Document authority

This section records the predecessor project's historical documentation structure. It is not the current GREGOIR documentation hierarchy.

GREGOIR maintains four governing root documents and a separate working completion checklist:

- `README.md` provides the project overview and documentation entry point.
- `PRODUCT.md` defines the product vision, intended capabilities and governing principles.
- `ENGINEERING.md` defines architecture, technical constraints, engineering standards and implementation requirements.
- `ROADMAP.md` defines implementation sequence, priorities, current status and verified completion criteria.
- `GREGOIR-COMPLETION-CHECKLIST.md` tracks verified work and outstanding completion criteria. It is an execution tracker, not a separate product or engineering authority.

Supporting specifications, research, evaluations, archive documentation and historical design references may remain in the repository where they preserve useful technical detail or evidence.

They must not create competing governing authorities or override the four root documents.

Historical documents, including this reference, provide context and reusable design principles only. Any proposed reuse must be checked against current GREGOIR requirements and implementation status.

16. Historical architectural conclusion

The predecessor Gregoir project sought to evolve a local-first personal memory companion into a structured system for preserving, retrieving and maintaining evidence-grounded personal information.

Its architectural reasoning concerning original evidence, provenance, temporal information, memory relationships, retrieval, privacy and lifecycle management is retained as historical supporting material.

GREGOIR has a broader and separately governed product definition. Its purpose, architecture, technical constraints, implementation sequence and completion requirements are established by the current root documentation.

This document does not establish GREGOIR's final architecture, approve implementation work or authorise changes to the current product.

Its continuing value is as a record of earlier design reasoning that may be consulted where relevant and where consistent with current governing decisions.
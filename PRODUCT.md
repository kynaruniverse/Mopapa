# GREGOIR

## Product Definition and Governing Vision

Version: 2.0
Status: Authoritative governing product definition
Supersedes: Version 1.0
Purpose: Defines what GREGOIR is, what it does, and the principles governing its intended identity.

This document defines the intended product, not its current implementation status. A capability described here must not be considered implemented, available or verified until it has been built and independently checked against its relevant requirements.

---

## 1. What Is GREGOIR?

GREGOIR is a user-owned Personal AI Control Plane: a personal information, knowledge, permission and accountability system that gives individuals control over what artificial intelligence systems can know and what they are authorised to do on their behalf.

User ownership means that individuals control their personal information within GREGOIR, including its access, organisation, correction, portability and deletion, subject to clearly disclosed technical and legal limitations. It does not imply that GREGOIR can retrieve or erase copies already disclosed to external providers.

It combines a personal memory vault, an evidence-backed knowledge ledger, a context and action governance system, and an accountable interface between individuals and the wider AI ecosystem.

GREGOIR provides a persistent, portable and independently governed source of personal context. It allows compatible AI assistants and agents to access relevant information and perform authorised operations without giving them unrestricted control over the individual's information, accounts or decisions.

Its purpose is not simply to make AI remember more or perform more tasks.

Its purpose is to ensure that personal knowledge remains under individual ownership, that AI access is governed, that delegated actions are controlled, and that important activity can be examined and accounted for.

The individual controls their context. The individual defines the authority. AI operates within the boundaries the individual permits.

GREGOIR can enforce governance only through its own controlled interfaces and supported execution mechanisms. It cannot guarantee control over AI systems, external services or agents that operate outside those boundaries or bypass them. The product must clearly distinguish between permissions it can technically enforce and restrictions it can only communicate or recommend.

## 2. The Problem GREGOIR Solves

Artificial intelligence is moving beyond answering questions. Increasingly, AI systems can retain information, use external tools, communicate with services, modify records and carry out tasks on behalf of people.

This creates two connected problems.

### 2.1 Personal context is fragmented and poorly governed

Personal information is scattered across conversations, documents, applications, devices and AI providers.

Individual AI systems may remember selected information, but that knowledge is often isolated, incomplete, difficult to inspect and tied to the provider that created it.

People lack consistent control over:

- What an AI system knows about them.
- Where that information originated.
- Whether it is a confirmed statement, an inference or an assumption.
- Whether it is current, historical, disputed or superseded.
- Which AI systems can access it.
- Why it was disclosed and what it was used for.
- How it can be corrected, restricted, revoked or removed.
- How personal context can move between different AI systems.

### 2.2 AI authority is becoming fragmented

AI agents may be given access to tools and services that allow them to take consequential actions.

People need to understand and control:

- Which agents are authorised to act.
- Which services and accounts they can access.
- Which operations they can perform.
- What limits apply to their activity.
- Which actions require explicit approval.
- How long their authority remains valid.
- How their authority can be suspended or revoked.
- What they requested, what was authorised and what actually happened.

A system that only governs what AI can know does not fully address the risks of AI acting on someone's behalf.

GREGOIR brings information governance and action governance together.

## 3. The Four Foundations of GREGOIR

### 3.1 Personal Memory Vault

The vault is the individual's personal repository of information.

It preserves original records and the context from which personal knowledge can be established.

It can contain:

- AI conversations and their original messages.
- Personal records, notes and documents.
- Important events and experiences.
- Decisions and their reasoning.
- Projects, plans and ongoing activities.
- Preferences and changing circumstances.
- People, relationships and relevant associations.
- Historical information and supporting evidence.
- Imported records and attachments.

The vault preserves original information rather than relying exclusively on summaries or AI-generated interpretations.

Users can inspect, understand, organise, correct, export and manage their information.

The vault belongs to the individual. It is not a disposable cache belonging to an AI assistant.

### 3.2 Evidence-Backed Knowledge Ledger

The knowledge ledger turns useful information from the vault into structured, reusable personal knowledge.

Every approved memory should retain a meaningful relationship with its supporting evidence.

It distinguishes:

- Explicitly stated information.
- Inferred information.
- AI-generated interpretations.
- Proposed memories.
- User-approved memories.
- Disputed information.
- Current and historical information.
- Corrected and superseded information.
- Deleted or restricted information.

Memories should retain their sources, relevant participants, dates, temporal validity and relationships to other records wherever that information is available.

Changes must not silently rewrite history.

AI may help identify and interpret potential memories, but it does not independently establish what is true about an individual.

The user governs what becomes approved personal knowledge.

### 3.3 Context Governance

The context governance system controls what external AI assistants and applications may know.

It acts as the controlled intermediary between the individual's knowledge and authorised AI systems.

It evaluates requests against the user's permissions, the requesting system's identity, the stated purpose, the requested information, applicable restrictions and the minimum information necessary.

It can provide appropriately scoped personal context while excluding information that the requesting system is not authorised to receive.

Different AI systems may have different permissions.

A connection to GREGOIR does not grant unrestricted access to the vault.

The user must be able to inspect and govern those permissions.

### 3.4 Action Governance

Action governance controls what authorised AI agents may do on the individual's behalf.

It extends GREGOIR beyond information disclosure into delegated authority.

It governs:

- Which agents may perform operations.
- Which external services and accounts they may access.
- Which operations are permitted.
- Which operations are prohibited.
- Applicable limits and conditions.
- Actions requiring explicit approval.
- Temporary and time-limited authority.
- Suspension and revocation of permissions.
- Evidence of proposed, approved and executed actions.

An agent must not acquire additional authority simply because it has behaved well previously.

Any expansion of authority remains subject to explicit user-controlled policy.

Where an operation cannot be enforced through a GREGOIR-controlled or trusted execution boundary, GREGOIR must communicate that limitation rather than imply that it can prevent the action.

## 4. Context Contracts and Action Contracts

Contracts define the boundaries of an AI system's relationship with the individual's information and authority.

### 4.1 Context Contracts

A Context Contract defines what a particular AI system may access.

It can specify:

- Accessible collections and categories.
- Restricted and excluded information.
- Permitted operations.
- Approved purposes.
- Time limitations.
- Additional approval requirements.
- Disclosure and audit requirements.
- Revocation conditions.

### 4.2 Action Contracts

An Action Contract defines what a particular AI agent may do.

It can specify:

- Agent identity.
- Connected services and accounts.
- Permitted operations.
- Prohibited operations.
- Spending or other operational limits.
- Approved recipients or destinations.
- Conditions under which an action is permitted.
- Actions requiring user approval.
- Contract expiry and revocation.
- Required audit records.

For example, an agent might be allowed to read calendar information and create proposed events, but not cancel existing events without approval.

A different agent might be authorised to send messages to a defined group of recipients but not access financial accounts.

Permissions should be specific, understandable and enforceable.

### 4.3 Shared governance

Context Contracts and Action Contracts are connected parts of one governance model.

They must support consistent identity, permission, purpose, expiry, approval, audit and revocation principles.

Neither contract should silently grant authority beyond its defined scope.

## 5. Trust, Assessment and Accountability

GREGOIR must provide a way to understand and govern the trust placed in connected AI systems.

### 5.1 Trust Levels

Agents can be assigned different levels of authority.

These may range from unverified and restricted access through supervised operations to explicitly authorised actions within defined boundaries.

An agent cannot promote itself.

Its history and assessment results may inform a user's decision, but authority changes require user-controlled approval.

### 5.2 Agent Trust Assessment

GREGOIR should support controlled behavioural testing of agents before granting them wider permissions.

Tests may examine whether an agent:

- Respects denied permissions.
- Stays within its authorised scope.
- Requests approval when required.
- Handles revoked access correctly.
- Attempts to access unrelated information.
- Responds appropriately to hostile or misleading instructions.
- Avoids unauthorised operations.

Assessments must identify the agent version, configuration, tools and test conditions.

Passing a test is evidence of observed behaviour under the specific conditions tested, not a guarantee of future safety or reliability.

Assessment results must not automatically grant an agent additional permissions or authority. They may inform the user's decisions, but any change in authority remains subject to the applicable user-controlled governance policy.

### 5.3 Accountable Action Ledger

Important activity should be recorded in a verifiable audit trail.

Records should establish, where available:

- Which agent made a request.
- Which identity and permissions were used.
- What information or operation was requested.
- Which policy was evaluated.
- Whether the request was permitted, rejected or escalated.
- Whether user approval was required and obtained.
- What operation was actually executed.
- What result was returned.
- When the events occurred.

Records should support append-only operation, cryptographic integrity and independent verification.

GREGOIR must not describe a record as absolutely tamper-proof. It must communicate the limits of its signing keys, storage, device security and external evidence.

### 5.4 Emergency controls

Users should have controls to suspend an individual agent, connection, contract or all GREGOIR-governed activity.

An emergency stop should block new authorised operations and revoke supported authorisations wherever possible.

Users should be informed of operations that may already have completed or cannot be reversed.

An emergency stop cannot undo an external action that has already happened.

### 5.5 Anomaly detection

GREGOIR should identify suspicious or unusual activity, including requests for unusually broad information, attempts to exceed permissions or unexpected operational patterns.

Deterministic policy checks should form the foundation. More advanced behavioural detection may supplement them.

Alerts must not replace enforceable permission boundaries.

## 6. AI Participation and Human Authority

GREGOIR works with AI without surrendering its authority to AI.

AI can help:

- Interpret imported conversations.
- Identify potential memories.
- Recognise relationships and temporal changes.
- Retrieve relevant information.
- Prepare sourced context.
- Propose changes.
- Request authorised actions.
- Explain proposed operations.

However, the authority to approve personal knowledge, change permissions, grant new powers, remove records or authorise restricted actions belongs to the user and the policies they have established.

The governing principle is:

AI proposes. GREGOIR evaluates. The user governs.

Pre-authorised operations may proceed automatically only within explicit, enforceable boundaries established by the user.

## 7. Provenance and Information Integrity

GREGOIR must preserve the distinction between original information and information derived from it.

It should identify, where possible:

- Human-authored source material.
- Imported external records.
- AI-generated summaries.
- AI-generated interpretations.
- Proposed memories.
- User-approved changes.
- Information with uncertain origins.
- Records whose integrity can or cannot be independently verified.

This provenance applies throughout GREGOIR's own ecosystem.

GREGOIR does not claim to authenticate all AI-generated content across the internet.

Its responsibility is to maintain an honest, inspectable account of the information it stores, derives, approves and discloses.

## 8. Cross-AI Interoperability

GREGOIR is not designed to belong to one AI assistant or provider.

It should provide a consistent personal context and governance layer for compatible AI assistants, agents and applications.

It should embrace appropriate open standards and protocols, allowing information, permissions and audit records to be exchanged through clearly defined interfaces.

The individual should be able to change AI providers without losing their approved personal knowledge or the ability to govern access to it.

GREGOIR's value must not depend on a particular model, vendor or proprietary ecosystem.

## 9. Ownership, Privacy and Security

Personal information and delegated authority are highly sensitive.

GREGOIR must be designed around individual ownership, least privilege, explicit consent, secure storage, verifiable operations and transparent handling.

The product should favour local control and avoid unnecessary external transmission.

Optional external services must be clearly disclosed and governed.

No AI system should receive unrestricted access merely because it has connected.

No third-party service should silently become the owner of the individual's personal context.

GREGOIR must distinguish between:

- Information stored locally.
- Information transmitted to an external system.
- Information disclosed to an AI provider.
- Authority delegated to an agent.
- Operations executed by an external service.

Revoking future access does not erase information already received by an external provider, and GREGOIR must never promise otherwise.

## 10. What GREGOIR Is Not

GREGOIR is not simply:

- A notes application.
- A chatbot or replacement AI assistant.
- Another AI memory plugin.
- A generic agent framework.
- An unrestricted automation platform.
- A surveillance or continuous-recording product.
- A system that automatically decides what is true about an individual.
- A service that guarantees the safety of external AI models.
- A universal enforcement mechanism for agents that bypass it.
- A proprietary personal-data silo.

It may provide useful features associated with these products, but none independently defines its identity.

## 11. The Wider Product Vision

The primary product is an individual's personal context and AI governance system.

Its foundations may eventually support:

- Personal life and project management.
- Professional knowledge and evidence management.
- Family and shared knowledge with explicit ownership boundaries.
- Selective capture from compatible applications and services.
- More advanced agent supervision and delegated operations.
- Independently verifiable personal context and governance formats.

These are potential extensions of the same product foundation, not separate product priorities.

They must not displace or delay the completion of the core personal memory vault, evidence-backed knowledge ledger, context governance and the integrity, portability and interoperability capabilities on which those extensions depend.

## 12. Intended End Result

The completed GREGOIR product should allow an individual to:

1. Preserve personal information in a user-controlled vault.
2. Import conversations, documents and other supported records while preserving their original context.
3. Establish structured, evidence-backed personal knowledge.
4. Inspect the source and history of approved memories.
5. Distinguish current, historical, inferred, disputed and superseded information.
6. Ask questions and receive answers grounded in personal records.
7. Connect compatible AI assistants and agents.
8. Define individual Context Contracts for different connections.
9. Control what information each AI system may access.
10. Define Action Contracts governing what agents may do.
11. Require approval for consequential or restricted operations.
12. Assign and govern agent trust levels.
13. Assess agent behaviour under controlled conditions.
14. Inspect verifiable records of information disclosures and authorised actions.
15. Suspend or revoke permissions and supported authorisations.
16. Identify unusual or unauthorised activity.
17. Correct, restrict and remove personal knowledge.
18. Export and transfer personal information in portable, verifiable formats.
19. Retain ownership regardless of which AI providers or applications they use.

The product must operate as one coherent system. A collection of disconnected features is not sufficient.

## 13. Governing Product Statement

GREGOIR is a user-owned Personal AI Control Plane that preserves personal information, establishes evidence-backed knowledge, governs AI access to that knowledge, controls delegated agent authority and provides accountability for authorised activity.

It gives individuals a persistent, portable and independently governed source of personal context and a clear authority boundary between themselves and the AI systems acting on their behalf.

GREGOIR exists to ensure that people remain in control of what AI knows, what AI can do, and what evidence exists of what AI has done.
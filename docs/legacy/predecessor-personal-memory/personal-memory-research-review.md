# Legacy Personal Memory Research Review

**Status:** Historical research review from the predecessor Gregoir Personal Memory Companion project.

**Original review date:** 19 November 2026.

**Repository of origin:** https://github.com/kynaruniverse/Gregoir

**Current relevance:** Retained research concerning long-term conversational memory, evidence preservation, retrieval, provenance, temporal reasoning, memory governance and evaluation. Findings may inform GREGOIR where they support the current product direction.

**Authority:** This document is supporting research, not the current GREGOIR product definition, engineering specification or implementation roadmap. Research recommendations and historical approval statements do not authorise implementation.

**Review requirement:** Benchmark availability, published findings, dataset licences, external links and technical recommendations must be rechecked before being relied upon for new work.

---

1. Purpose

This document preserves research into long-term conversational memory, personal information management, evidence preservation, provenance, retrieval, temporal reasoning, memory governance, local execution and evaluation.

It originates from the predecessor Gregoir Personal Memory Companion project.

Its purpose within GREGOIR is to preserve useful research findings, identify relevant technical principles, record limitations and provide traceable sources for future engineering decisions.

It does not define what GREGOIR should become. That responsibility belongs to `PRODUCT.md`.

It does not establish the current architecture, approve technical decisions or define implementation order. Those responsibilities belong to `ENGINEERING.md` and `ROADMAP.md`.

The research must inform decisions without turning every published technique into a product requirement.

This document distinguishes:

- Published research findings.
- Benchmark capabilities and limitations.
- Research-derived architectural principles.
- Potential relevance to GREGOIR.
- Technical decisions recorded in the current engineering documentation.
- Features that have actually been implemented.

A benchmark result is not proof that GREGOIR will achieve equivalent performance. Research systems frequently use different models, hardware, prompts, datasets and evaluation methods.

Historical recommendations and approval statements must not be treated as current implementation authority.

2. Research relevance to GREGOIR

GREGOIR's current product purpose is defined in `PRODUCT.md`.

This research remains relevant where it helps inform:

- Preservation of original personal information and evidence.
- Creation and management of evidence-backed knowledge.
- Attribution of statements to their actual sources and subjects.
- Temporal reasoning and changes in personal circumstances.
- Retrieval of relevant information across separate conversations.
- Appropriate use of personal context.
- Context permissions and governance.
- Delegated AI authority and accountability.
- Inspection, correction, restriction and deletion.
- Independent evaluation of system behaviour.

The research must be considered in the context of GREGOIR's wider purpose as a user-owned Personal AI Control Plane.

A benchmark or research system that addresses only memory retrieval may provide useful evidence without defining the wider product.

Research relevance does not automatically establish implementation priority.

3. Historical economic and privacy constraints

3.1 Economic constraints

The predecessor project established a zero-recurring-cost development requirement.

The following were not approved without a separate explicit decision:

- Paid AI APIs.
- Hosted language-model inference.
- Paid embedding or reranking services.
- Paid vector databases.
- Paid database hosting.
- Paid cloud storage.
- Paid subscriptions or metered developer services.
- Hidden paid fallbacks.
- External services that introduce unavoidable usage charges.

Permitted areas of investigation included:

- Free and appropriately licensed open-source software.
- Deterministic algorithms.
- Local processing.
- Free benchmark datasets, subject to their individual licences and conditions.
- Existing free development and CI allowances.
- User-controlled imports and exports.

Free software does not mean free operation. Hardware, battery use, storage, maintenance, compatibility and licensing must be considered.

These historical constraints remain useful context. Current economic and technical requirements are governed by `PRODUCT.md`, `ENGINEERING.md` and `ROADMAP.md`.

3.2 Historical privacy assumptions

The predecessor project favoured local-first processing and user-controlled information capture.

Its assumptions included:

- Personal information remaining on the user's device by default.
- No mandatory cloud processing.
- No mandatory synchronisation.
- No mandatory account requirement.
- No automatic access to other Android applications.
- External information sources requiring explicit authorisation.

These statements describe the predecessor project's research assumptions. They are not a complete specification of GREGOIR's current interoperability model.

GREGOIR's current privacy, security, information access and external integration boundaries are governed by `PRODUCT.md` and `ENGINEERING.md`.

Any proposed external source, AI integration or processing arrangement must be assessed against those current requirements, including its security, permission and cost implications.

4. Benchmark research

4.1 LoCoMo

Primary sources

- https://aclanthology.org/2024.acl-long.747/
- https://github.com/snap-research/LoCoMo

LoCoMo evaluates very long-term conversational memory.

The published dataset describes conversations averaging approximately 600 turns and 16,000 tokens, extending across as many as 32 sessions.

It includes question answering, event summarisation and multimodal dialogue tasks.

Its question categories cover:

- Single-hop factual recall.
- Multi-hop reasoning.
- Temporal reasoning.
- Open-domain questions.
- Adversarial questions.

What it reveals

A memory system must connect information across separate conversations, understand event chronology and distinguish supported answers from unsupported questions.

It also demonstrates that long context windows and ordinary retrieval do not automatically solve long-range temporal and causal reasoning.

Limitations

LoCoMo is a benchmark built from constructed conversational scenarios, not a representative sample of every real personal-memory use case.

Its multimodal tasks were not an immediate requirement for the predecessor project. Their relevance to GREGOIR must be assessed against the current product definition and roadmap.

Potential GREGOIR relevance

Use LoCoMo as a major external retrieval and reasoning evaluation source. Prioritise text, chronology, multi-session recall and abstention initially.

4.2 LongMemEval

Primary source

- https://github.com/xiaowu0162/LongMemEval

LongMemEval evaluates long-term memory in assistant conversations.

Its central capabilities include:

- Information extraction.
- Multi-session reasoning.
- Temporal reasoning.
- Knowledge updates.
- Abstention when evidence is unavailable.

The Oracle, S and M resources serve different diagnostic purposes.

- Oracle: evidence is supplied, allowing interpretation and reasoning to be examined separately from retrieval.
- S: tests retrieval over a substantial history containing relevant and irrelevant material.
- M: tests retrieval at a larger history scale.

What it reveals

A system can fail because it did not preserve information, failed to retrieve it, misunderstood the retrieved evidence or answered beyond what the evidence supports.

These failure types must be measured separately.

Potential GREGOIR relevance

Keep the existing Oracle subset separate from retrieval evaluation. Add S and M evaluation only after the ingestion and retrieval interfaces can support a meaningful comparison.

The predecessor project's 50-question note evaluation is a separate historical evaluation set. Do not combine its scores with LongMemEval results. Any future GREGOIR comparison must preserve the distinctions between datasets, tasks and evaluation methods.

4.3 TimlMemBench

Primary sources

- https://aclanthology.org/2026.findings-emnlp.507/
- https://github.com/lyirs/TimlMemBench

TimlMemBench evaluates governed use of long-term memory.

Its nine dimensions are:

1. Write.
2. Revoke.
3. Supersede.
4. Preserve.
5. Scope.
6. Provenance.
7. Boundary.
8. Activation.
9. Proactive.

The published package describes 208 reviewed samples, 1,566 sessions, 1,715 questions and 1,821 governance or activation cases.

The 1,821 figure is the combined count of governance and activation cases, not the question count.

It provides two distinct evaluation tracks:

- Canonical-pool control, where systems receive a common prepared memory pool.
- Raw-native evaluation, where systems must ingest the original sessions themselves.

The dataset uses synthetic identities and situations.

What it reveals

A memory can be factually correct but still be inappropriate to use.

Information may have been revoked, superseded, restricted to a context or rendered irrelevant.

A system must also know when not to surface information.

Potential GREGOIR relevance

Treat memory governance as a core architectural requirement, not an optional privacy feature.

Prioritise the raw-native evaluation because it tests the entire ingestion and memory lifecycle.

4.4 HaluMem

Primary sources

- https://aclanthology.org/2026.emnlp-main.220/
- https://github.com/MemTensor/HaluMem

HaluMem evaluates hallucination at three separate operational stages:

- Memory extraction.
- Memory updating.
- Memory question answering.

The published research describes HaluMem-Medium and HaluMem-Long, with approximately 15,000 memory points and 3,500 questions.

Its histories extend beyond one million tokens.

What it reveals

Incorrect memories can be introduced during extraction, reinforced during updates and later presented as facts in answers.

End-to-end answer accuracy alone cannot identify where the error originated.

Potential GREGOIR relevance

Create independent evaluation gates for:

- Correct source capture.
- Correct memory extraction.
- Correct update decisions.
- Correct retrieval.
- Correct answer generation.

Measure false memories, omissions and unsupported claims separately.

4.5 HorizonBench

Primary source

- https://arxiv.org/abs/2604.17283

HorizonBench evaluates personalisation when preferences evolve over long periods.

Its research describes 360 simulated users, 4,245 evaluation items and six-month conversational histories averaging approximately 4,300 turns.

It examines preference changes and the ability to track updated user state.

What it reveals

Systems can continue using an earlier preference after a later event has changed the user's circumstances.

The research identifies belief-update failure as a significant problem.

Limitations

The benchmark uses simulated users and generated histories. Its results should not be treated as direct evidence of performance with real people.

A life event does not necessarily prove that a preference has changed.

Potential GREGOIR relevance

Represent preferences with time, context and evidence. Distinguish explicit changes from uncertain inferences. Ask for confirmation when a change cannot safely be established.

4.6 MemArena and MemArena-L

Primary sources

- https://arxiv.org/abs/2608.02613
- https://arxiv.org/html/2608.02613

MemArena investigates on-device personal memory assistants in an ego-centric, multi-session environment.

Its research describes 50 simulated agents over 15 days, approximately 10.3 million dialogue-text tokens overall and multiple recall, reasoning and trustworthiness evaluation dimensions.

MemArena-L is the long-horizon benchmark component.

The paper evaluates open-weight readers and different memory backends, including retrieval baselines and memory systems.

One important finding is that permission-aware access remains difficult even when retrieval quality is otherwise strong.

What it reveals

On-device execution does not remove the need for careful memory governance.

A system can retrieve information accurately but disclose it incorrectly, or fail to disclose information that it is permitted to use.

Potential GREGOIR relevance

This is a high-priority benchmark for the eventual local-first product.

Investigate its permission and trustworthiness tasks, but do not assume its tested hardware or models are suitable for ordinary Android devices.

The research describes code and benchmark release plans. Verify the actual availability, licence and reproducibility of the relevant materials before depending on them.

4.7 GroupMemBench

Primary source

- https://arxiv.org/abs/2605.14498

GroupMemBench evaluates memory across multi-party conversations.

It focuses on:

- Group dynamics.
- Speaker-grounded belief tracking.
- Audience-adapted language.
- Knowledge updates.
- Ambiguous terms.
- Temporal reasoning.
- Abstention.

Its findings indicate that speaker attribution and multi-user knowledge updates remain difficult.

What it reveals

A statement's speaker is not necessarily the person it concerns.

The system must not merge every statement in a group conversation into a single undifferentiated user profile.

Potential GREGOIR relevance

Preserve participant identity and message authorship separately from the subject of a memory.

Audience and visibility must be explicit in any GREGOIR capability that supports shared or multi-person contexts.

4.8 MemoryAgentBench

Primary source

- https://arxiv.org/abs/2507.05257

MemoryAgentBench evaluates four competencies:

- Accurate retrieval.
- Test-time learning.
- Long-range understanding.
- Selective forgetting.

It uses incremental multi-turn interaction rather than only static completed histories.

What it reveals

Memory quality must be tested while new information is arriving and existing knowledge is changing.

Selective forgetting must be evaluated as a controlled behaviour, not simply as deletion of old information.

Potential GREGOIR relevance

Test repeated ingestion, updates, corrections, revocation and retrieval across successive interactions.

4.9 LoCoMo-Conv

Primary source

- https://aclanthology.org/2026.findings-emnlp.1289/

LoCoMo-Conv reformulates memory questions into natural conversational contexts.

It evaluates:

- Dialog queries.
- Implicit queries.
- Counterfactual queries.
- Composed queries.

The research finds that conventional question-answering benchmarks can miss retrieval failures in implicit and composed conversation.

It also finds that better retrieval does not automatically produce better responses.

What it reveals

A companion must identify relevant history even when the user does not explicitly ask a memory question.

It must also recognise false premises and combine multiple memories without losing their evidence.

Potential GREGOIR relevance

Create a separate conversational-use evaluation set. Include natural, indirect requests and false recollections.

4.10 LoCoMo-Plus

Primary sources

- https://aclanthology.org/2026.acl-long.1150/
- https://github.com/xjtuleeyf/Locomo-Plus

LoCoMo-Plus evaluates cognitive memory beyond factual recall.

It examines whether systems retain and apply implicit constraints, goals and values when a later situation calls for them.

What it reveals

Remembering a fact is not always sufficient. The system may need to retain the reason or constraint that makes the fact relevant.

Potential GREGOIR relevance

Preserve important context when supported by evidence.

Do not turn inferred motives, emotions or values into established personal facts. Such interpretations require explicit provenance and uncertainty.

4.11 BEAM

Primary source

- https://proceedings.iclr.cc/paper_files/paper/2026/hash/d7f0cfa0fe759b033d5262e1bb7d4065-Abstract-Conference.html

BEAM evaluates long-term memory over coherent conversations reaching up to 10 million tokens.

Its dataset contains 100 conversations and 2,000 validated questions.

The paper also proposes LIGHT, using episodic memory, working memory and a scratchpad.

What it reveals

Even very large context windows can struggle with long histories.

A layered memory approach can help, but this does not establish that every system needs a complex multi-agent architecture.

Potential GREGOIR relevance

Use BEAM as a later scalability and long-context research reference. Do not make its scale an initial product requirement.

4.12 MemoryArena agentic evaluation

Primary source

- https://proceedings.mlr.press/v306/he26am.html

MemoryArena also evaluates how accumulated experience affects later actions across interdependent tasks.

It connects memory acquisition, memory use and task outcomes.

What it reveals

A system can perform well at static memory question answering and still fail to apply what it learned in a later situation.

Potential GREGOIR relevance

Treat task-oriented memory as a later-stage capability. GREGOIR should not become an autonomous task agent merely to improve a benchmark score. Its role as a control plane for external agents remains distinct from independently carrying out tasks.

4.13 DolphinBench

Primary source

- https://arxiv.org/html/2609.24971

DolphinBench examines agent memory through a long-horizon evaluation framework, including the trade-off between capability, latency and cost.

What it reveals

Memory quality must be considered alongside operational efficiency.

Potential GREGOIR relevance

Use cost, latency and resource consumption as evaluation dimensions if local model execution is eventually investigated.

Do not introduce an agentic task framework into the initial product.

5. Research synthesis: what the benchmarks collectively reveal

The research points to several distinct failure classes.

5.1 Capture failures

- Important information is never preserved.
- The wrong message or conversation is stored.
- Speaker attribution is lost.
- Original timestamps or sequence are changed.
- Duplicate imports create repeated records.

5.2 Extraction failures

- A hypothetical statement becomes a fact.
- Assistant-generated text becomes a user belief.
- A temporary intention becomes a permanent preference.
- A statement about another person becomes a statement about the user.
- A causal or emotional interpretation is invented.
- An important qualification is removed during summarisation.

5.3 Update failures

- An outdated preference remains active.
- A new fact incorrectly overwrites a historical fact.
- A contradiction is silently resolved.
- A correction is ignored.
- A revoked memory remains available for use.
- Consolidation destroys important distinctions.

5.4 Retrieval failures

- Relevant evidence is missed.
- Irrelevant memories dominate results.
- Multiple sessions are not connected.
- The wrong person or entity is matched.
- Historical information is confused with current information.
- A relevant constraint is missed because the user did not explicitly ask for it.

5.5 Governance failures

- Private information is used in the wrong context.
- Information about another person is attributed to the user.
- A restricted memory is surfaced.
- A deleted memory reappears through another source.
- A user correction is not respected.
- The system reveals more personal information than the request requires.

5.6 Answer failures

- An answer is plausible but unsupported.
- The system gives an answer despite insufficient evidence.
- A source is cited but does not support the claim.
- Uncertainty is hidden.
- The answer ignores a relevant historical change.
- Retrieved evidence is correct but interpreted incorrectly.

These failure classes should become separate evaluation categories.

6. Architectural research

6.1 Episodic memory

Episodic memory preserves events and their context.

It should answer questions such as:

- What happened?
- When did it happen?
- Who was involved?
- What was discussed?
- What evidence supports the event?

Original messages should remain available independently of any summary or extracted memory.

6.2 Semantic memory

Semantic memory represents information that can be retrieved as facts, preferences or enduring knowledge.

Examples:

- A current preference.
- A person's occupation.
- A recurring constraint.
- A known relationship.

Semantic records must remain linked to evidence and time.

6.3 Relational memory

Relational memory represents connections between people, subjects, events and facts.

A structured relationship model is useful, but it does not require a dedicated graph database.

A small set of validated relationship records may provide the required capabilities.

6.4 Procedural memory

Procedural memory represents learned ways of completing tasks or applying preferences.

Example:

- A user prefers a particular sequence when carrying out a recurring task.

This is a possible later capability. It should not be implemented until the basic memory lifecycle is reliable.

6.5 Working memory and context assembly

The system needs a temporary representation of what matters to the current interaction.

This is distinct from permanent memory.

The response process should retrieve only the evidence needed for the current request, subject to scope and permission checks.

A working context must not silently become permanent memory.

6.6 Consolidation

Consolidation can reduce duplication and organise information.

However, consolidation must never destroy original evidence.

It must preserve:

- Source references.
- Historical distinctions.
- Conflicting evidence.
- User corrections.
- Memory scope.
- Deletion and revocation decisions.

Consolidation should be deterministic where possible and reviewable where uncertain.

7. Architecture systems reviewed

MemGPT

https://arxiv.org/abs/2310.08560

Useful idea: separate limited working context from longer-term memory.

Caution: its agent-managed context architecture should not be adopted unless a specific GREGOIR requirement justifies its additional complexity.

Mem0

https://arxiv.org/abs/2504.19413

Useful ideas: memory extraction, consolidation, retrieval and relational representations.

Caution: published implementations and evaluations use model-based processing and infrastructure that cannot be assumed free or locally practical.

Zep and Graphiti

https://github.com/getzep/graphiti

Useful idea: temporal relationships, historical facts and explicit changes in validity.

Caution: adopting a full temporal graph stack would add complexity and operational requirements. GREGOIR can assess the temporal data principles without adopting the full infrastructure.

A-MEM

https://proceedings.neurips.cc/paper_files/paper/2025/hash/19909c36f51abc4856b4560aff3d36d6-Abstract-Conference.html

Useful idea: interconnected memory notes and evolving links.

Caution: automatic link creation and memory rewriting require strong evidence controls.

MemoryBank

https://arxiv.org/abs/2305.10250

Useful idea: selective retention and memory management.

Caution: age-based forgetting must not become a substitute for explicit deletion, revocation or retention rules.

8. Research-derived architecture principles

The reviewed research identifies several architectural patterns that may be relevant to GREGOIR.

These patterns are research findings, not a competing target architecture or an approval to implement additional systems.

The research commonly distinguishes:

1. Authorised information sources.
2. Original evidence preservation.
3. Memory formation and validation.
4. Episodic, semantic and relational information.
5. Memory governance and lifecycle.
6. Search and retrieval indexes.
7. Temporary context assembly.
8. Evidence-grounded responses.
9. User inspection and control.

The research also supports keeping separate:

- Original information.
- Extracted interpretations.
- User-confirmed information.
- Inferences.
- Temporary working context.
- Derived indexes.

A derived index or summary should not become the sole authoritative record when original evidence must be preserved.

Procedural memory and advanced proactive behaviour are additional research areas. Their relevance and implementation priority must be assessed against the current GREGOIR product definition and roadmap.

The current GREGOIR architecture is defined by `ENGINEERING.md`, not this research-derived list.

9. Local-first and storage research

9.1 localStorage

MDN documentation:

https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API

localStorage is synchronous. Large serialisation, reads and writes can block application execution.

It is appropriate for relatively small application state, but a large conversation archive creates different requirements.

9.2 IndexedDB

MDN documentation:

https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API

IndexedDB provides:

- Asynchronous operations.
- Structured object storage.
- Object stores and indexes.
- Transactional updates.
- Support for larger amounts of structured data and binary objects.

It is a stronger candidate for a substantial local conversation archive.

However, it does not guarantee permanent data retention.

Browser quotas, eviction and private-browsing behaviour vary.

Further documentation:

https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria

9.3 Storage recommendation

Do not begin a migration immediately.

The existing application has working persistence, validation, recovery and backup behaviour. These should not be discarded.

The current storage implementation, isolated IndexedDB work and verified benchmark results are recorded in `ENGINEERING.md`.

Historical benchmark results must remain attributed to their original test configurations and workflows.

A benchmark result does not establish a universal browser storage limit, prove suitability for physical Android devices or independently approve a production storage migration.

Any storage recommendation must be based on the current engineering evidence, representative workloads and verified recovery requirements.

The existing storage implementation, recovery behaviour and backup compatibility must be considered alongside any alternative. A migration proposal requires a separate evidence-based review and explicit approval.

Before deciding, measure:

- Expected conversation volume.
- Typical message size.
- Save and read performance.
- Search latency.
- Storage growth.
- Backup and restore time.
- Quota behaviour.
- Mobile browser compatibility.
- Recovery after interruption.
- Migration and rollback reliability.

Do not maintain two competing authoritative stores.

If migration is approved, there must be one clearly defined source of truth and a verified migration path from the existing "gregoir.v1" data.

9.4 Local model research

Technologies worth evaluating later:

- https://github.com/mlc-ai/web-llm
- https://huggingface.co/docs/transformers.js
- https://onnxruntime.ai/

These demonstrate possible local inference approaches.

They do not establish that an appropriate model will run reliably on all ordinary Android devices.

Evaluation must include:

- Device memory requirements.
- Model download size.
- Battery and processing consumption.
- Browser compatibility.
- Offline operation.
- Licensing and redistribution terms.
- Extraction accuracy.
- False-memory rate.
- Update accuracy.
- Performance on real devices.

This research review does not approve a local model for integration. Any future proposal must be assessed against the current product requirements, engineering constraints, actual device performance, resource consumption and licensing conditions.

9.5 Deterministic memory processing

The research supports investigating which capabilities can be achieved without language models.

Potential capabilities include:

- Message preservation.
- Stable identity and duplicate detection.
- Timestamp normalisation without inventing missing dates.
- Rule-based classification.
- Explicit user-confirmed preference updates.
- Structured entity references.
- Lexical and field-based retrieval.
- Provenance validation.
- Deterministic lifecycle transitions.

Deterministic processing will not solve every extraction or conversational reasoning task.

It is nevertheless a valuable foundation because it is inspectable, predictable and does not create inference costs.

10. Research-derived capability areas

The original six areas identified in the predecessor research did not cover all failure modes revealed by later research.

The following list is a research checklist of capabilities and risks to assess as GREGOIR develops. It is not a set of approved product requirements, an implementation commitment or a competing architecture.

Any item adopted must be justified and prioritised through `PRODUCT.md`, `ENGINEERING.md` and `ROADMAP.md`.

1. Original evidence preservation.
2. Source attribution.
3. Temporal understanding.
4. Entity resolution.
5. Episodic memory.
6. Semantic memory.
7. Relational memory.
8. Preference evolution.
9. Knowledge updates.
10. Memory scope and permissions.
11. Selective memory formation.
12. Consolidation.
13. Retrieval activation.
14. Context assembly.
15. Uncertainty and abstention.
16. Memory inspection and correction.
17. Deletion and forgetting.
18. Processing reliability.
19. Evaluation and observability.
20. User-controlled import and export.
21. Duplicate and retry safety.
22. Historical version preservation.
23. Multi-party attribution where applicable.
24. Explicit distinction between current, historical, disputed and unsupported information.
25. Protection against deleted or revoked information being reintroduced.
26. Resource and storage limits.
27. Rebuildable search indexes.
28. Transparent processing status and failure reporting.

11. Research-derived distinctions for personal memory models

The predecessor research identified several concepts that should remain distinguishable when designing a personal memory model.

The following are proposed conceptual distinctions, not a declaration of the current GREGOIR production schema or approved lifecycle enums.

Memory lifecycle

The proposed memory lifecycle contains five states:

- Candidate: a proposed memory awaiting assessment.
- Active: a memory eligible for use when its evidence and governance permit.
- Historical: a memory that applies to an earlier period or has been superseded for a particular purpose.
- Uncertain: a memory whose interpretation or evidential status requires caution.
- Dismissed: a proposed memory rejected by the user.

Evidence state

Evidence assessment is independent from lifecycle state.

The proposed evidence states are:

- Supported.
- Partially supported.
- Unsupported.
- Disputed.
- Unverified.

Temporal validity

A fact may have been true at an earlier time but no longer be current.

A later fact may supersede an earlier fact for a particular purpose or period. The original evidence and historical validity must not be silently overwritten.

Governance and operations

The following are not ordinary memory lifecycle states:

- Revoked: permission to use information has been withdrawn.
- Deleted: a deletion operation has removed information under the applicable deletion policy.
- Restricted: information is subject to a limitation on permitted use or context.

Deletion is an operation, not a lifecycle state.

Revocation changes permitted use. It must not be confused with deletion.

Restriction is a governance rule, not evidence that a memory is false or inactive.

These distinctions have different implications for retrieval, retention, export, recovery and future ingestion.

Their application to GREGOIR must be assessed against `PRODUCT.md`, `ENGINEERING.md`, `ROADMAP.md` and the actual implemented data model. The historical proposals in this section do not establish that these states or operations have been implemented.

12. Evaluation research

The research reviewed in this document identifies several distinct areas of evaluation:

- Source capture and evidence preservation.
- Memory extraction and updating.
- Retrieval and source attribution.
- Temporal reasoning and preference evolution.
- Permission and governance compliance.
- Answer correctness and abstention.
- Deletion, revocation and selective forgetting.
- Processing reliability and resource consumption.

These dimensions must not be collapsed into a single answer-accuracy score.

A system can retrieve the correct information and still use it inappropriately. It can produce a correct answer despite having introduced an incorrect intermediate memory. It can also fail to preserve evidence even when its final answer happens to be correct.

The detailed historical evaluation methods, benchmark crosswalk, diagnostic corpus, test requirements and evaluation sequence are preserved in `personal-memory-evaluation.md`.

That document remains a supporting historical evaluation reference. Current evaluation priorities and implementation requirements are governed by `ENGINEERING.md` and `ROADMAP.md`.

External benchmark datasets must be checked for availability, version, licence, redistribution conditions and suitability before use.

Research findings do not establish that GREGOIR has achieved the corresponding capabilities or benchmark results.

13. Research implications and implementation boundaries

The reviewed research supports several principles:

Preserve original evidence.

- Retain original source information.
- Maintain meaningful source attribution.
- Preserve historical distinctions.
- Avoid replacing original evidence with summaries.

Maintain clear knowledge boundaries.

- Distinguish original statements from interpretations.
- Distinguish confirmed information from uncertain information.
- Preserve the difference between current and historical facts.
- Keep temporary context separate from persistent knowledge.

Govern information use.

- Consider permissions and scope before retrieval or disclosure.
- Preserve corrections and restrictions.
- Distinguish deletion from revocation.
- Prevent inappropriate reintroduction of removed information.

Evaluate independently.

- Measure capture, extraction, updating, retrieval and answering separately.
- Test governance and privacy failures independently.
- Include failure and recovery behaviour.
- Measure operational costs and resource constraints.

Avoid unnecessary complexity.

- Do not assume that a vector database, graph database or multi-agent architecture is required.
- Do not assume that local model inference is suitable for ordinary Android hardware.
- Do not introduce paid dependencies without an explicit decision.
- Do not replace deterministic behaviour without evidence that a proposed alternative improves the product.
- Do not treat benchmark performance as a substitute for real implementation verification.

These are research-derived principles, not a new implementation sequence.

The current product boundaries and implementation priorities remain governed by `PRODUCT.md`, `ENGINEERING.md` and `ROADMAP.md`.

14. Research limitations

This review combines peer-reviewed publications, conference papers, preprints, benchmark repositories and technical documentation.

Not all research has the same evidence status.

- Peer-reviewed papers provide stronger publication scrutiny than unreviewed preprints, but do not guarantee reproducibility.
- Synthetic benchmarks provide controlled evaluation but cannot fully represent real human conversations.
- Results using large hosted models do not establish that equivalent performance is achievable on local mobile hardware.
- Benchmark scores are not directly comparable across different datasets and evaluation methods.
- Repository availability does not guarantee that a dataset is licensed for redistribution or commercial use.
- Research systems may rely on infrastructure, models or operational costs that are unsuitable for GREGOIR.

Future engineering decisions must assess these limitations and record relevant decisions in the current governing documentation.

15. Research conclusion

The research supports the importance of evidence preservation, reliable personal knowledge, temporal reasoning, appropriate information use and independent evaluation.

It demonstrates that long-term memory is not simply a retrieval problem.

Failures can occur during capture, extraction, updating, attribution, retrieval, governance and answering. These failures must be understood and evaluated separately.

The research does not establish that GREGOIR requires a hosted LLM, vector database, dedicated graph database, multi-agent architecture or any particular research system.

The strongest reusable principles are:

- Preserve original evidence.
- Keep extracted interpretations distinguishable from original information.
- Retain source, time, subject and scope.
- Make changes and corrections traceable.
- Distinguish historical truth from current validity.
- Govern information use independently of retrieval quality.
- Keep derived indexes rebuildable.
- Ground answers in supporting evidence.
- Evaluate each important operation independently.
- Consider privacy, security, interoperability and operational cost.

These findings support GREGOIR's direction as a user-owned Personal AI Control Plane. They do not independently define its product scope or approve additional implementation.

The current product definition, engineering decisions and implementation sequence remain governed by `PRODUCT.md`, `ENGINEERING.md` and `ROADMAP.md`.

Research recommendation: use these findings to inform decisions when the corresponding capability is reached in the current roadmap. Do not create a competing architecture or implementation programme from this historical research document.

---

15.1 Research verification addendum - 19 November 2026

This addendum records additional source verification and qualifications identified during the architecture review.

MemArena-L dataset details:

The dataset card reports:

- 50 simulated agents.
- 15 simulated days.
- 13,343 sessions.
- 137,279 conversational turns.
- Approximately 10.3 million tokens.
- Approximately 401 sessions and 4,186 turns per agent on average.
- Evaluation covering recall, reasoning and trustworthiness, including permission-aware access.

Sources:
- https://github.com/dereksodo/MemArena-Bench/blob/main/docs/DATASET_CARD.md
- https://arxiv.org/abs/2608.02613

The dataset card and a mirrored dataset README report different evaluation-instance totals. One reports 1,523 and the other 1,579. Treat this as unresolved metadata until the released dataset version is inspected directly. Do not use either figure as an unquestioned benchmark total.

GroupMemBench:

The published research reports that its strongest evaluated system achieved 46.0% average accuracy, with 27.1% on knowledge updates and 37.7% on term ambiguity.

These results reinforce the need to preserve speaker identity, conversational structure and ambiguous terminology rather than flattening multi-party information into one profile.

Source:
- https://arxiv.org/abs/2605.14498

HorizonBench:

The benchmark contains 4,245 items from 360 simulated users, with six-month histories averaging approximately 4,300 turns and 163,000 tokens.

The research reports persistent preference-update failures, including cases where systems continue selecting an earlier preference.

This supports temporal preference evaluation. It does not justify automatically inferring a preference change from a life event without sufficient evidence.

Source:
- https://arxiv.org/abs/2604.17283

HaluMem:

The research evaluates memory extraction, memory updating and memory question answering separately. Its datasets contain approximately 15,000 memory points and 3,500 questions, with histories averaging approximately 1,500 and 2,600 turns in the two variants.

Source:
- https://aclanthology.org/2026.emnlp-main.220/

LoCoMo-Conv:

The benchmark distinguishes dialog, implicit, counterfactual and composed queries. It reports that implicit and composed conversational requests expose retrieval gaps not adequately represented by ordinary question-answering tests.

Source:
- https://aclanthology.org/2026.findings-emnlp.1289/

LoCoMo-Plus:

The benchmark tests whether systems retain and apply implicit constraints across long histories. Its findings support retaining evidence-backed context, but do not justify turning inferred motives, emotions or values into established facts.

Source:
- https://aclanthology.org/2026.acl-long.1150/

BEAM:

BEAM contains 100 conversations and 2,000 validated questions, with generated histories reaching up to 10 million tokens. Its LIGHT architecture uses episodic memory, working memory and a scratchpad.

This is a scalability and architecture reference, not a requirement to adopt its architecture.

Source:
- https://proceedings.iclr.cc/paper_files/paper/2026/hash/d7f0cfa0fe759b033d5262e1bb7d4065-Abstract-Conference.html

DolphinBench:

DolphinBench evaluates memory through task completion and requires accuracy, latency and cost to be considered together.

It is relevant to future resource-efficiency evaluation, but does not justify making GREGOIR an autonomous task agent. Agent execution remains subject to the product's control-plane and action-governance boundaries.

Source:
- https://arxiv.org/abs/2609.24971

Local browser inference:

Transformers.js documents WebGPU support at approximately 85% global browser availability as of March 2026.

This is an API compatibility estimate, not a guarantee of model compatibility, available GPU memory, acceptable inference speed or suitability for Android devices.

Any future local model evaluation must measure actual device performance, model size, memory consumption, battery impact and licence conditions.

Source:
- https://huggingface.co/docs/transformers.js/guides/webgpu

Research interpretation:

These findings are consistent with principles documented for GREGOIR. They do not independently authorise new production capabilities, a local model, a storage migration or a change to deterministic Ask.

15.2 Portable archive and independent verification standards

This subsection preserves the standards research that informed the predecessor project's portable archive investigation.

The current portable archive format decisions are recorded in `ENGINEERING.md`, Section 8.

The following standards remain relevant to understanding those decisions.

BagIt, RFC 8493:

https://www.rfc-editor.org/rfc/rfc8493

BagIt defines a hierarchical package convention containing payload files, metadata and checksum manifests. It is published as an informational RFC, not an Internet Standards Track specification.

The current GREGOIR portable archive specification records BagIt 1.0 package structure.

JSON Canonicalization Scheme, RFC 8785:

https://www.rfc-editor.org/rfc/rfc8785

JCS defines deterministic JSON serialization for cryptographic operations. It uses the I-JSON subset, deterministic property ordering and UTF-8 output. It is an informational RFC rather than an Internet Standards Track specification.

The current portable archive specification records RFC 8785 as its canonical JSON method.

JCS supports repeatable hashing while leaving the original JSON representation available separately. Its constraints, including number representation and preservation of Unicode strings without normalisation, remain relevant when validating records.

ITU-T X.590, JSON Signature Scheme:

https://www.itu.int/rec/T-REC-X.590-202310-I/en

ITU-T X.590 defines a method for signing and countersigning JSON objects while retaining JSON as the data representation. It is an in-force ITU-T Recommendation.

Its inclusion here records historical standards research. It does not mean that X.590 has been selected for the current portable archive format.

Integrity model:

The current portable archive format records SHA-512 as its default file and record integrity algorithm.

It uses record digests and BagIt manifests.

A hash chain or Merkle tree is not required by the current format.

Signatures are optional and are not required for archive validity.

Security interpretation:

A hash can establish correspondence with a previously established digest. A digital signature can establish that a particular private key signed covered data.

Neither proves that a source statement is true or that the person named in a message actually authored it. Key ownership and trust must be treated as separate questions.

These distinctions remain important when interpreting archive verification results.

Current portable archive implementation status and outstanding conformance issues are recorded in `ENGINEERING.md` and `ROADMAP.md`.

This historical research subsection does not authorise changes to the portable format, production backup, signature-key management, MCP access or external processing.

16. Primary research and technical source index

Research or documentation| Primary source
LoCoMo| https://aclanthology.org/2024.acl-long.747/
LongMemEval| https://github.com/xiaowu0162/LongMemEval
TimlMemBench| https://aclanthology.org/2026.findings-emnlp.507/
HaluMem| https://aclanthology.org/2026.emnlp-main.220/
HorizonBench| https://arxiv.org/abs/2604.17283
MemArena| https://arxiv.org/abs/2608.02613
GroupMemBench| https://arxiv.org/abs/2605.14498
MemoryAgentBench| https://arxiv.org/abs/2507.05257
LoCoMo-Conv| https://aclanthology.org/2026.findings-emnlp.1289/
LoCoMo-Plus| https://aclanthology.org/2026.acl-long.1150/
BEAM| https://proceedings.iclr.cc/paper_files/paper/2026/hash/d7f0cfa0fe759b033d5262e1bb7d4065-Abstract-Conference.html
MemoryArena agentic benchmark| https://proceedings.mlr.press/v306/he26am.html
DolphinBench| https://arxiv.org/html/2609.24971
MemGPT| https://arxiv.org/abs/2310.08560
Mem0| https://arxiv.org/abs/2504.19413
A-MEM| https://proceedings.neurips.cc/paper_files/paper/2025/hash/19909c36f51abc4856b4560aff3d36d6-Abstract-Conference.html
Graphiti| https://github.com/getzep/graphiti
localStorage documentation| https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API
IndexedDB documentation| https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API
Browser storage quotas| https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
WebLLM| https://github.com/mlc-ai/web-llm
Transformers.js| https://huggingface.co/docs/transformers.js
ONNX Runtime| https://onnxruntime.ai/
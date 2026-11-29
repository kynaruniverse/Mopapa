# Mopapa Documentation

This folder contains the authoritative documentation for Mopapa's development into a local-first Personal Memory Companion.

## Start here

Read the documents in this order:

1. [Personal Memory Architecture](personal-memory-architecture.md)  
   Product purpose, target capabilities, architectural principles and boundaries.

2. [Personal Memory Record Specification](personal-memory-record-specification.md)  
   Canonical technical authority for the proposed data model, evidence, provenance, identity, temporal handling, governance, deletion, backup, restore and validation.

3. [Personal Memory Build Plan](personal-memory-build-plan.md)  
   Implementation roadmap, outstanding decisions, approval gates, acceptance criteria and verified engineering history.

4. [Personal Memory Research Review](personal-memory-research-review.md)  
   Supporting research and design rationale. Research findings do not independently authorise implementation.

5. [Personal Memory Evaluation](personal-memory-evaluation.md)  
   Evaluation strategy, existing deterministic Ask regression coverage and the separate 50-question diagnostic benchmark.

## Document authority

Each master document has a distinct responsibility:

- **Product direction and architectural principles:** `personal-memory-architecture.md`
- **Technical data and lifecycle requirements:** `personal-memory-record-specification.md`
- **Implementation sequencing, acceptance criteria and approval:** `personal-memory-build-plan.md`
- **Supporting research evidence:** `personal-memory-research-review.md`
- **Evaluation fixtures, methods and results:** `personal-memory-evaluation.md`

If documents disagree, do not guess which version is correct. Record the specific conflict and resolve it in the appropriate master document.

The record specification governs technical data requirements. The build plan governs implementation sequencing and approval.

## Current project position

Mopapa is an existing local-first JavaScript application being developed towards a Personal Memory Companion.

The current application and the proposed target architecture must not be confused.

The live application uses schema version 3 under its existing `mopapa.v1` storage key. The schema supports the native conversation and message archive. Only `conversations` and `messages` may contain records during Stage 2. The `memories`, `memorySources` and `memoryRelations` collections remain empty.

Stage 2 native, source-independent conversation and message preservation is implemented and verified. It includes schema-v2-to-v3 migration, archive operations, exact-text message preservation, backup export and restore compatibility, and unit and browser regression coverage.

The verified implementation is recorded at commit `8abf8389b36edd6bde89a6710f3943d87e19f5b3`. GitHub Actions run `46249882269` and its job `141305477448` succeeded. The automated results were 615/615 unit tests and 109/109 browser tests. Vercel reported a successful deployment.

The representative archive benchmark passed the 10-conversation/100-message and 100-conversation/2,000-message workloads in CI Chromium. The 500-conversation/10,000-message workload exceeded the browser storage quota. This is a measured scalability boundary, not a supported archive limit and not, by itself, approval for an IndexedDB migration.

The user also completed the Android Incognito archive verification: conversation creation, three-message entry, reload, reopening, exact-text preservation including whitespace and line breaks, and backup download all passed. This was a functional verification, not a real-device performance benchmark.

Stage 2 does not include automatic memory extraction, accepted personal-memory creation, external platform imports, conversation or message deletion, external AI processing, paid services, cloud synchronisation or replacement of deterministic Ask.

## Development rules

- Preserve existing working functionality unless evidence justifies a change.
- Keep original source evidence distinct from extracted memories.
- Require traceable evidence for personal-memory claims.
- Treat uncertainty, permissions, deletion and recovery as core engineering requirements.
- Do not silently discard, overwrite or reintroduce personal information.
- Test the complete operation, including failure and recovery paths.
- Check existing tests before adding new ones.
- Record only implementation and verification results that have actually been checked.
- Do not treat a documented proposal as approval to implement it.

## Documentation maintenance

Mopapa has six authoritative master documents:

1. This README, for navigation and current project status.
2. `personal-memory-architecture.md`, for product direction and architectural principles.
3. `personal-memory-record-specification.md`, for canonical technical requirements.
4. `personal-memory-build-plan.md`, for implementation sequencing, acceptance criteria and verified progress.
5. `personal-memory-research-review.md`, for supporting research and design rationale.
6. `personal-memory-evaluation.md`, for evaluation fixtures, methods and results.

These documents are the complete primary documentation set. Do not create additional specifications, competing roadmaps or duplicate decision registers.

### Supporting engineering reference

`storage-architecture.md` is retained as a supporting engineering reference.

It records the existing localStorage implementation, measured performance, limitations and the conditions under which a future storage review may be justified.

It is not a separate product roadmap and does not approve a storage migration. Its existing measurements must not be treated as proof of performance for a future large conversation archive.

### Historical documentation

The older architecture decisions, data model, identity, governance, deletion, backup, implementation audit, module map, build log and schema reconciliation documents have been retired from the active documentation set.

Their useful technical requirements have been reconciled into the six master documents. Their historical commits remain available in Git history.

Do not recreate these retired documents or use historical next-work instructions as current implementation guidance.

### Current status

The six-master-document structure is complete. Historical-document reconciliation is complete.

Stage 1 storage and schema implementation is complete and verified.

Stage 2 native conversation and message preservation is complete and verified. The live application uses schema version 3 under the existing `mopapa.v1` localStorage key. Only conversations and messages may contain records during Stage 2; the other three personal-memory collections remain empty.

The verified Stage 2 implementation, test results, archive benchmark and Android functional check are recorded in the build plan, evaluation specification and storage architecture reference.

The next work is a design-only review of a separate portable memory archive format. This does not change the existing Mopapa backup format and does not authorise production implementation.

Automatic memory extraction, accepted-memory creation, deletion-aware archive management, external platform imports, IndexedDB migration, paid services, external AI processing and cloud synchronisation remain subject to their own design and approval gates.
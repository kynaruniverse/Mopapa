# Mopapa Roadmap

**Status:** Active delivery tracker  
**Rule:** A capability is not complete merely because it has been designed or documented.

## 1. Status definitions

| Status | Meaning |
|---|---|
| Proposed | Identified but not sufficiently specified or approved |
| Ready | Requirements are clear enough to implement |
| Building | Implementation is in progress |
| Verified | Implemented and passed its required checks |
| Blocked | Cannot proceed until a dependency or decision is resolved |
| Deferred | Deliberately postponed |

Only use **Verified** when the relevant implementation and tests have been checked.

## 2. Verified foundations

The following capabilities have an implementation and test history.

| Capability | Status | Notes |
|---|---|---|
| Local-first application foundation | Verified | Vanilla JavaScript application |
| Keep and Ask modes | Verified | Existing application functionality |
| Rooms and custom rooms | Verified | Existing room functionality |
| Entries, tags and dated items | Verified | Existing memory-entry functionality |
| Task completion | Verified | Existing task functionality |
| Pins, keepsakes and resurfacing | Verified | Existing application functionality |
| Local persistence | Verified | Uses `localStorage` and `mopapa.v1` |
| Native conversation archive foundation | Verified | Conversations and messages are represented in the current data model |
| Deterministic Ask foundation | Verified | Matching, source selection and abstention tests |
| 50-question Ask evaluation corpus | Verified | Exact source-set and repeatability checks |
| Automated unit and browser test suites | Verified | Last recorded baseline below |

### Last recorded verification baseline

Commit:

`c2622b0796bafee95a820ed99eded9cfbfdae0ac`

- Ask answer criteria: 42/42.
- Clarification: 1/1.
- Abstention: 7/7.
- Exact source sets: 50/50.
- Required sources retrieved: 50/50.
- Repeatability: 50/50.
- Unit tests: 675/675.
- Structured scenarios: 16/16.
- Browser tests: 110/110.

These results apply to that commit. Recheck the current branch before relying on them as the latest baseline.

## 3. Immediate programme

The next work should turn the existing product direction into functioning user capabilities.

### Priority 1: Inspect and strengthen the conversation archive

**Status:** Ready

- Trace the complete archive data flow.
- Verify how conversations and messages are created, stored, displayed and retrieved.
- Confirm source identifiers and timestamps are preserved.
- Identify missing validation and failure handling.
- Add regression tests for real archive operations.
- Avoid duplicating existing tests.
- Establish exactly what the current archive can and cannot guarantee.

**Completion condition:** The archive's actual behaviour is verified end to end, with important failure cases covered.

### Priority 2: Candidate memory extraction

**Status:** Proposed

- Identify useful candidate memories from preserved source information.
- Retain the exact source and relevant context.
- Distinguish explicit statements from inferred interpretations.
- Preserve dates and temporal context.
- Avoid duplicate or unsupported candidates.
- Keep candidates separate from approved memories.
- Do not feed unapproved candidates into Ask learning.

**Completion condition:** Candidate extraction is inspectable, source-backed, testable and cannot silently create confirmed memories.

### Priority 3: Memory lifecycle and governance

**Status:** Proposed

- Define candidate, approved, corrected, superseded and deleted states.
- Allow users to inspect and correct memory content.
- Retain provenance through changes.
- Handle conflicting information without destructive merging.
- Define expiry and retention behaviour.
- Make deletion outcomes understandable and testable.

**Completion condition:** Users can understand and control the lifecycle of their information.

### Priority 4: Evidence relationships and temporal reasoning

**Status:** Proposed

- Link memories to their source conversations and messages.
- Distinguish people, events, preferences and other relevant entities.
- Represent when information was recorded and when it applies.
- Detect changes and conflicting statements.
- Avoid presenting old information as current without supporting evidence.

**Completion condition:** Relationships and changes can be represented without losing original evidence.

### Priority 5: Ask integration

**Status:** Building

- Extend deterministic retrieval to approved memory records.
- Preserve exact source attribution.
- Improve retrieval without weakening abstention.
- Handle changes and temporal validity.
- Test ambiguous, conflicting and unsupported questions.
- Retain repeatability across the evaluation corpus.

**Completion condition:** Ask can use the expanded memory model while remaining evidence-based and predictable.

### Priority 6: Deletion, recovery and portable interoperability

**Status:** Proposed

- Complete the required storage and recovery failure tests.
- Define deletion behaviour for local records and derived memories.
- Prevent imports from silently restoring deleted information.
- Keep the frozen portable archive v0.2 package under `tests/fixtures/portable-archive/`.
- Use the independent validation workflow to extract and validate its schemas, vectors and BagIt fixture.
- Avoid maintaining duplicate unpacked copies unless application code or direct tests need them.
- Resolve the stale vector digest in the packaged conformance document.
- Keep format validity separate from application import compatibility.
- Implement import/export only after the format and application compatibility requirements are resolved.

**Completion condition:** Backup, recovery, deletion and portable transfer have explicit and tested behaviour.

## 4. Schema v4 work

**Status:** Deferred pending evidence and prioritisation.

Existing schema-v4 design and validation work must be preserved, but production migration is not the immediate next task.

Before implementation:

- Complete the required fault-injection tests.
- Establish production structural and semantic validation.
- Verify cross-references.
- Test migration and rollback failure paths.
- Establish realistic storage and performance limits.
- Resolve compatibility with the portable archive format.
- Demonstrate why the existing schema cannot meet the required functionality.

Do not migrate merely to reach a higher schema number.

## 5. Documentation consolidation

**Status:** Building

The maintained documentation target is four root files:

1. `README.md`
2. `PRODUCT.md`
3. `ENGINEERING.md`
4. `ROADMAP.md`

The existing supporting documents are retained temporarily while their useful decisions and requirements are transferred.

After transfer:

- Preserve executable schemas, tests and fixtures.
- Preserve useful benchmark evidence where it supports a real decision.
- Retire duplicate or obsolete narrative documents.
- Retain the versioned portable archive package as a technical test fixture, not as a maintained narrative document.
- Do not remove it until its technical contents have been preserved and its validation requirements remain independently reproducible.
- Remove stale references to retired files.
- Keep no more than four maintained narrative documentation files unless an exceptional technical need is justified.

## 6. Explicitly deferred work

- IndexedDB migration without measured need.
- Production schema-v4 migration before its acceptance requirements are met.
- Mandatory cloud sync or user accounts.
- Paid APIs or hosted AI inference.
- LLM-based replacement of deterministic Ask.
- Complex autonomous memory graphs without demonstrated value.
- External AI integrations before local memory governance is reliable.

## 7. Delivery process

Each implementation batch should follow this sequence:

1. Identify one meaningful capability or defect.
2. Inspect existing implementation and tests.
3. Define the expected behaviour and failure cases.
4. Make a coherent, bounded set of changes.
5. Add or update tests.
6. Run the available checks.
7. Push the changes.
8. Verify the exact commit and CI result.
9. Update this roadmap only when the status is supported by evidence.

Do not mark a feature Verified because its code has been pushed. Verification requires passing checks and review of the relevant implementation.

## 8. Next action

Start with Priority 1: inspect and strengthen the existing conversation archive.

The aim is to establish a reliable source-preservation foundation before building candidate extraction and the memory lifecycle on top of it.
# Historical Gregoir Schema v4 Migration and Backup Test Matrix

**Status:** Historical schema-v4 test-design proposal
**Original date:** 30 November 2026
**Scope:** Proposed schema-v3-to-v4 migration, first-run dataset creation, application-backup export and restore, recovery, rollback and record preservation.
**Related historical documents:** `schema-v4-migration-contract.md`, `schema-v4-semantic-validation.md` and `schema-v4-metadata.schema.json`
**Authority:** Historical technical reference only. This matrix does not define current GREGOIR acceptance criteria, establish test coverage or implementation status, authorise production changes or create a delivery commitment.

This document preserves a proposed acceptance-test design developed for the predecessor Gregoir application.

Its test cases, expected outcomes, execution order and approval gates describe the historical schema-v4 proposal. They are not evidence that the proposed functionality has been implemented, that the tests exist or pass, or that the requirements have been approved for GREGOIR.

The current production application remains on schema v3. Current product requirements are governed by `PRODUCT.md`, current architecture and technical decisions by `ENGINEERING.md`, and implementation priorities and sequencing by `ROADMAP.md`.

Any future reuse of this matrix must first be assessed against the current governing documents, actual repository implementation and existing regression coverage.

## 1. Historical purpose and scope

The original matrix was designed to convert the proposed schema-v3-to-v4 migration and application-backup contracts into observable acceptance tests.

The following scope records the intended coverage of that historical proposal. It does not define an approved GREGOIR implementation scope or current release requirements.

It covers:

- First-run schema-v4 dataset creation.
- Migration of an existing schema-v3 dataset.
- Schema-v3 application-backup restore into schema v4.
- Schema-v4 application-backup export and restore.
- Storage, recovery-copy, rollback and concurrency failure outcomes.
- Preservation of existing records and application state.

It does **not** specify or test portable archive import/export. Those workflows have separate identity, conflict and all-or-nothing rules. It does not authorise production code, a new storage engine, a registry size limit, or a change to the existing storage key.

## 2. Test oracle and evidence rules

Every test must capture the following before the operation:

1. Exact raw value stored under `gregoir.v1`, including whether the key is absent.
2. Parsed active dataset and schema version, where parsing is possible.
3. In-memory dataset snapshot.
4. Last-known storage baseline and write-authority state, where observable.
5. Existing recovery-copy inventory and the exact content of any relevant recovery copy.
6. The operation's user-visible result and machine-readable outcome, where defined.

After the operation, capture the same state again.

### 2.1 Comparison rules

- For a failed precondition or pre-write failure, the primary raw value must remain byte-for-byte identical to the starting raw value.
- For a verified rollback, the primary raw value must equal the exact original raw value, not merely parse to an equivalent object.
- For a verified commit, the persisted raw value must equal the candidate serialization exactly, and parsing it must pass complete schema-v4 validation.
- Existing schema-v3 record objects must be deeply equal before and after migration. Do not compare only selected known fields.
- Unknown record properties, nested governance values, whitespace, timestamps, quote offsets, participant data, origin metadata, IDs and message sequence values must be included in preservation assertions.
- UUID comparisons may use the canonical case-insensitive comparison rule, but the stored string itself must not be rewritten.
- A recovery copy is evidence of preserved data, not evidence that the primary value was restored.
- A test must not classify an uncertain primary write as a verified rollback unless the exact previous raw value is read back successfully.

### 2.2 Fault injection

Tests must be able to cause each named failure at the relevant boundary without depending on timing luck. Use controlled test doubles or existing test seams for randomness, storage operations, recovery-copy operations, write-authority changes and validation outcomes.

Fault injection must not alter production behaviour merely to make a test pass. The production implementation must use the real existing storage and recovery mechanisms.

### 2.3 Outcome vocabulary

| Outcome | Meaning |
|---|---|
| `committed` | Candidate persisted, exact read-back succeeded, and complete validation passed |
| `rejected` | Input or candidate invalid; no replacement committed |
| `blocked` | Preconditions such as secure randomness or write authority are unavailable; no migration write occurred |
| `conflict` | Baseline or write authority changed; newer data was not overwritten |
| `rolled_back` | Candidate commit failed and exact restoration of the original raw value was verified |
| `recovery_required` | The primary state could not be established as safely restored; writes are blocked pending recovery |

These are acceptance meanings, not a mandate for the final internal API names. Callers must be able to distinguish the outcomes without parsing display text.

## 3. Schema-v3-to-v4 migration matrix

The source fixture for successful migration must be a valid schema-v3 dataset containing representative existing data, including multiple conversations and messages, conversation-local participants, quoted-speaker spans, timestamps, origin metadata, governance data and unknown record-level properties.

| ID | Starting state / stimulus | Expected primary storage | Expected in-memory state | Required result |
|---|---|---|---|---|
| M01 | Valid schema-v3 dataset; all preconditions pass; secure UUIDv4 generated | One complete schema-v4 value at the existing `gregoir.v1` key | Candidate becomes active only after exact read-back and complete validation | `committed` |
| M02 | Valid schema-v3 dataset with no conversations or messages | Schema v4 with valid dataset ID and empty registry | Same application data plus the two required metadata properties | `committed` |
| M03 | Valid schema-v3 dataset with large and varied records | Complete schema-v4 value, no partial collections | Every existing record deeply equal to its source counterpart | `committed` |
| M04 | Stored value is malformed JSON | Exact original raw value unchanged | Original safe state retained; no candidate activated | `rejected` |
| M05 | JSON parses but schema-v3 validation fails | Exact original raw value unchanged | No schema-v4 candidate activated | `rejected` |
| M06 | Stored schema version is unsupported or newer than this application supports | Exact original raw value unchanged | No migration attempted | `rejected` |
| M07 | Secure random API unavailable | Exact original raw value unchanged; no recovery copy created solely for this failure | Existing schema-v3 dataset remains available under supported behaviour | `blocked` |
| M08 | Secure random API throws or returns unusable bytes | Exact original raw value unchanged; no recovery copy created solely for this failure | Existing schema-v3 dataset remains active; no weak fallback ID | `blocked` |
| M09 | Generated identifier has invalid UUIDv4 version or variant bits | Exact original raw value unchanged | No candidate activated | `blocked` |
| M10 | Candidate schema-v4 validation fails | Exact original raw value unchanged | Original in-memory dataset retained | `rejected` |
| M11 | Candidate serialization fails before recovery preservation | Exact original raw value unchanged | Original in-memory dataset retained | `rejected` |
| M12 | Existing recovery-copy mechanism cannot preserve the exact original raw value | Exact original raw value unchanged; no migration write | Original in-memory dataset retained | `blocked` |
| M13 | Recovery copy is reported successful but exact recovery-copy verification fails | Exact original raw value unchanged; no migration write | Original in-memory dataset retained | `blocked` |
| M14 | Primary baseline changes before the pre-write recheck | Newer primary value remains untouched | Do not activate migration candidate or conceal conflict by updating baseline | `conflict` |
| M15 | Write authority is lost before migration begins | Exact original raw value unchanged | Original in-memory dataset retained | `blocked` |
| M16 | Write authority is lost after recovery-copy preservation but before primary write | Original primary value remains unchanged | Original in-memory dataset retained; recovery copy may remain as an additional copy | `blocked` |
| M16a | Primary baseline changes after recovery-copy preservation but before primary write | Competing primary value remains untouched | Original in-memory dataset retained; do not overwrite the competing value | `conflict` |
| M17 | Writable-tab coordination denies migration before primary write | Exact original raw value unchanged | Original in-memory dataset retained | `blocked` |
| M18 | A competing tab changes primary storage after the initial read and before the final baseline check | Competing value remains untouched | Candidate not activated | `conflict` |
| M19 | Primary write throws and original raw value is subsequently restored and exactly verified | Exact original raw value | Original in-memory dataset retained | `rolled_back` |
| M20 | Primary write throws; rollback write also throws; original value cannot be verified | Do not claim original value is restored | Recovery-blocked state; do not continue ordinary writes | `recovery_required` |
| M21 | Primary write returns but exact read-back differs from the candidate | If the exact original raw value is present, classify as `rolled_back`. If another value is present, do not blindly overwrite it; preserve the observed value and classify according to whether a safe conflict is established or recovery is required | Candidate must not become active; newer competing data must not be overwritten | `rolled_back`, `conflict` or `recovery_required`, determined by verified storage state |
| M22 | Candidate read-back matches but persisted schema-v4 validation fails | Attempt restoration only if the primary still contains the exact candidate and write authority remains valid; verify exact restoration. If the primary has changed, do not overwrite it | Candidate must not become active; preserve any competing primary value | `rolled_back` if exact restoration verifies; otherwise `conflict` or `recovery_required` |
| M23 | Candidate write succeeds, exact read-back succeeds and complete persisted validation succeeds | Exact candidate serialization | Candidate and last-known baseline updated only after all checks pass | `committed` |
| M24 | Reload after M23 | Exact schema-v4 value remains stored | Loader reconstructs the same dataset ID, registry and records | `committed`; reload valid |
| M25 | Reload after M19 | Exact schema-v3 value remains stored | Application loads the original schema-v3 dataset and may retry migration under fresh validation | Prior operation remains `rolled_back` |
| M26 | Reload after M20 | Primary state is not assumed safe | Recovery-blocked handling takes precedence; no ordinary write path | `recovery_required` |

## 4. Record-preservation acceptance matrix

Run these assertions against successful migration (M01/M03) and any successful schema-v3 backup restore.

| ID | Fixture property | Required assertion |
|---|---|---|
| P01 | Conversation and message IDs | Every ID remains exactly unchanged |
| P02 | Message text with leading/trailing whitespace, line breaks and Unicode | Exact string equality; no trimming or normalisation |
| P03 | Original and normalised timestamp fields | Exact values and types preserved |
| P04 | Timestamp precision, source timezone and timestamp status | Exact values preserved |
| P05 | Conversation-local participants and author references | Exact nested structures preserved |
| P06 | Quoted-speaker records | Exact IDs, attribution, relationships and parent quote references preserved |
| P07 | Quote offsets | Exact integer values preserved using existing UTF-16 code-unit semantics |
| P08 | Governance objects | All known and unknown nested properties preserved |
| P09 | Origin metadata | Exact values and nullable fields preserved |
| P10 | Unknown record-level properties | Unknown properties, nesting and values preserved |
| P11 | Message sequence and conversation boundaries | Exact values and relationships preserved |
| P12 | Root application data other than the two v4 additions | Existing supported properties preserved according to the migration contract |
| P13 | UUID casing in already-valid supplied metadata during v4 restore | Original casing preserved; comparison may canonicalise without rewriting |

A successful migration must add only the schema-v4 metadata required by the contract. It must not use a record-cleaning or reconstruction path that drops unknown record properties.

## 5. First-run dataset creation matrix

| ID | Starting state / stimulus | Expected primary storage | Expected application state | Required result |
|---|---|---|---|---|
| F01 | No existing dataset; secure UUIDv4 generation succeeds | One complete valid schema-v4 dataset | Ordinary operations enabled only after valid creation | `committed` |
| F02 | No existing dataset; secure randomness unavailable | No schema-v4 dataset persisted | Blocking setup error; no ordinary dataset operations | `blocked` |
| F03 | No existing dataset; secure randomness fails, user selects retry, fresh randomness succeeds | One complete dataset with newly generated valid UUIDv4 | Operations enabled after successful validation | First attempt `blocked`; retry `committed` |
| F04 | No existing dataset; candidate validation or serialization fails before any primary write | No dataset persisted | Setup remains incomplete; report validation or serialization failure | `rejected` |
| F05 | No existing dataset; initial storage write or verification fails | No dataset may be presented as successfully created; determine whether the primary value is absent, committed or uncertain | Setup remains incomplete; recovery-blocked if the storage outcome cannot be established safely | `rolled_back` or `recovery_required`, according to verified storage state |
| F06 | Existing valid schema-v4 dataset loaded while secure randomness is unavailable | Existing value unchanged | Preserve existing dataset ID; do not require a new ID for ordinary operations | Existing dataset remains valid |

## 6. Application backup export matrix

| ID | Starting state / stimulus | Expected backup | Expected active dataset |
|---|---|---|---|
| BEX01 | Valid schema-v4 dataset with empty registry | Complete backup includes schema version, exact dataset ID, empty registry and all existing data | Unchanged |
| BEX02 | Valid schema-v4 dataset with active registry entries | Every registry entry and field included exactly | Unchanged |
| BEX03 | Valid schema-v4 dataset with suppressed entries | Suppressed entries included; no compaction or omission | Unchanged |
| BEX04 | Dataset contains unknown record-level properties | Backup preserves them exactly | Unchanged |
| BEX05 | Dataset or registry fails complete validation | Export is rejected; no successful backup is offered | Unchanged |
| BEX06 | Export is repeated | Dataset ID and registry remain stable; export does not create a new dataset identity | Unchanged |

Export must not mutate the active dataset, generate a new dataset ID, compact the registry or alter record provenance.

## 7. Application backup restore matrix

### 7.1 Schema-v4 backup restore

| ID | Starting state / stimulus | Expected primary storage | Expected in-memory state | Required result |
|---|---|---|---|---|
| R4-01 | Valid schema-v4 backup; all preconditions pass | Exact complete candidate committed and read back | Supplied dataset ID, registry and records active exactly | `committed` |
| R4-02 | Valid backup contains active and suppressed registry entries | Both states restored exactly | Semantic invariants pass | `committed` |
| R4-03 | Valid backup contains uppercase UUID strings | Supplied strings preserved exactly | Canonical comparison used only for identity comparison | `committed` |
| R4-04 | Backup contains duplicate portable identities under UUID case variants | Existing primary unchanged | Existing in-memory dataset retained | `rejected` |
| R4-05 | Backup has invalid dataset ID, registry entry or contradictory active/suppressed mapping | Existing primary unchanged | Existing in-memory dataset retained | `rejected` |
| R4-06 | Backup uses unsupported future schema version | Existing primary unchanged | Existing in-memory dataset retained | `rejected` |
| R4-07 | Recovery-copy preservation fails | Existing primary unchanged | Existing in-memory dataset retained | `blocked` |
| R4-08 | Candidate write fails; rollback verifies exact old raw value | Exact old raw value restored | Previous dataset remains active | `rolled_back` |
| R4-09 | Candidate write fails; rollback cannot be verified | Primary state uncertain; do not claim restoration | Recovery-blocked; ordinary writes disabled | `recovery_required` |
| R4-10 | Candidate write and exact read-back succeed but complete persisted validation fails | Attempt exact rollback | Candidate not accepted as active | `rolled_back` or `recovery_required` |
| R4-11 | Reload after successful restore | Exact restored candidate remains stored | Dataset ID and registry match backup exactly | Valid reload |

### 7.2 Schema-v3 backup restore

| ID | Starting state / stimulus | Expected primary storage | Expected in-memory state | Required result |
|---|---|---|---|---|
| R3-01 | Valid schema-v3 backup; secure ID generation and guarded replacement succeed | Complete schema-v4 candidate with new ID and empty registry | Restored schema-v3 records preserved exactly inside schema v4 | `committed` |
| R3-02 | Valid schema-v3 backup; secure randomness unavailable | Existing primary unchanged | Existing active dataset retained | `blocked` |
| R3-03 | Invalid schema-v3 backup | Existing primary unchanged | Existing active dataset retained | `rejected` |
| R3-04 | Schema-v3 candidate validation or serialization fails before replacement | Existing primary unchanged | Existing active dataset retained | `rejected` |
| R3-05 | Guarded replacement fails but exact rollback succeeds | Exact old primary restored | Previous dataset remains active | `rolled_back` |
| R3-06 | Guarded replacement fails and rollback cannot be verified | Primary state uncertain | Recovery-blocked; ordinary writes disabled | `recovery_required` |
| R3-07 | Restore same schema-v3 backup again as a separate successful restore | New secure dataset ID generated for the new restore operation | Do not claim the ID is the source backup's historical identity | `committed` |

A schema-v3 backup restore creates a new local dataset identity. It must not reuse an ID from unrelated current storage or infer an identity that the backup never contained.

## 8. Cross-cutting negative assertions

For every rejected, blocked or conflicted operation:

- No partial schema-v4 candidate may become the active in-memory dataset.
- No partial record or registry state may be persisted.
- A newer competing primary value must never be overwritten to force the operation through.
- A failed secure-randomness check before any primary write must not create a recovery incident.
- A failed recovery-copy check must prevent the replacement write.
- A recovery copy must never be described as proof that primary rollback succeeded.
- The application must not silently clear storage, discard data, regenerate an existing dataset ID or rewrite record IDs.
- The result must state which dataset remains active, or that primary state is uncertain and recovery is required.
- No ordinary write may proceed while recovery-blocked.

## 9. Historical proposed test execution order

The original proposal identified the following order for building and executing its implementation test suite.

This sequence is historical test-design guidance. It is not a current GREGOIR implementation plan, approved delivery sequence or evidence that any stage has been completed.

1. Pure schema-v4 metadata structural and semantic validation tests.
2. Schema-v3 migration candidate construction and record-preservation tests, without storage writes.
3. Secure identity generation success and failure tests.
4. Migration precondition and no-write failure tests.
5. Recovery-copy preservation and verification tests.
6. Verified commit and exact read-back tests.
7. Verified rollback and recovery-required tests.
8. Concurrency and write-authority conflict tests.
9. First-run dataset creation tests.
10. Schema-v3 and schema-v4 backup export/restore tests.
11. Reload and end-to-end regression tests.
12. Existing application, unit and browser regression suites.

A later stage must not be treated as passed merely because earlier pure validation tests pass.

## 10. Historical proposed acceptance evidence

The original proposal specified the following evidence requirements for each matrix row.

They are preserved as historical test-design criteria, not as evidence that the tests or acceptance records currently exist.

- Stable test ID.
- Fixture identifier or deterministic fixture-generation description.
- Injected fault and exact injection point, if applicable.
- Expected and observed outcome.
- Before/after primary raw-value comparison.
- Before/after in-memory state comparison.
- Recovery-copy result and verification evidence.
- Relevant test-run result.

Any unimplemented or untestable row must be marked **not tested**, not assumed to pass.

The acceptance report must list all failed, skipped and not-tested rows. A passing aggregate test count must not conceal a missing failure-path test.

## 11. Historical design-gate exit criteria

The original schema-v4 proposal used Gate B as a design-review milestone.

The following criteria are preserved to explain the proposed gate's intended purpose. Gate B is not a current GREGOIR roadmap stage or an active approval process.

1. The migration and backup contracts, metadata schema, semantic validation contract and this matrix agree.
2. Every matrix row has an unambiguous expected result.
3. No unresolved design decision changes the root metadata shape, identity rules, record preservation, transaction boundary or recovery outcome.
4. The existing storage and recovery implementation has been mapped to every required fault-injection point.
5. Benchmark evidence is reviewed separately; it does not substitute for correctness tests.
6. Any remaining limitations are explicitly recorded and accepted.

Passing this design gate does not authorise production implementation. Production implementation requires a separate explicit approval after the full test design and implementation plan are reviewed.

## 12. Historical approval boundary

This document preserves a test-design and acceptance proposal from the predecessor Gregoir application.

It does not authorise:
- Changes to `js/store.js` or other production files.
- Schema-v4 migration or first-run production behaviour.
- Backup export or restore changes.
- Portable archive import/export.
- Registry limits or storage architecture changes.
- Changes to recovery-copy policy.

The matrix does not establish that any proposed test has been implemented, passed, failed or remains outstanding.

The current production application remains on schema v3. Any future proposal to reuse these tests or requirements must be reviewed against `PRODUCT.md`, `ENGINEERING.md`, `ROADMAP.md`, the actual implementation and existing regression coverage.

No historical test case, acceptance outcome or design-gate criterion in this document independently authorises production implementation.
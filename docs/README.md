# Documentation Index

This directory contains supporting technical records, historical design material, research and implementation evidence for GREGOIR.

The current product and engineering authorities are maintained at the repository root.

## Governing root documents

| File | Responsibility |
|---|---|
| `README.md` | Project overview and navigation |
| `PRODUCT.md` | GREGOIR product definition and governing vision |
| `ENGINEERING.md` | Current technical architecture, security model and engineering standards |
| `ROADMAP.md` | Implementation stages, delivery priorities and outstanding work |

These four documents have distinct responsibilities and take precedence over historical proposals and predecessor-product documentation.

## Execution tracker

`GREGOIR-COMPLETION-CHECKLIST.md` records significant verified implementation milestones, supporting evidence and remaining completion criteria. It is not a live repository-status dashboard.

It is a tracking document, not a separate product or engineering authority. When it conflicts with the governing documents, `PRODUCT.md`, `ENGINEERING.md` and `ROADMAP.md` take precedence.

## Supporting technical references

### Storage

The `storage/` directory contains historical storage implementation material:

- `storage/storage-architecture.md`: historical storage implementation, measurements, limitations and migration considerations.

The current storage architecture and technical decisions are governed by `ENGINEERING.md`. Historical benchmark results must be interpreted according to their original test environments, dates and limitations.

`ENGINEERING.md` also documents the separate IndexedDB domain repository in `js/store/indexeddb-domain-repository.js`. This is distinct from the IndexedDB archive repository and is not the live application persistence system.

### Schema-v4 research and design

The `schema-v4/` directory contains historical schema-v4 proposals, validation work and implementation evidence:

- `schema-v4/schema-v4-fault-injection-implementation-map.md`
- `schema-v4/schema-v4-metadata.schema.json`
- `schema-v4/schema-v4-migration-contract.md`
- `schema-v4/schema-v4-migration-test-matrix.md`
- `schema-v4/schema-v4-registry-benchmark-protocol.md`
- `schema-v4/schema-v4-registry-benchmark-report-2026-11-30.md`
- `schema-v4/schema-v4-semantic-validation.md`
- `schema-v4/schema-v4-test-coverage-baseline.md`

Schema v4 is not the current production data model. These documents are retained as technical evidence and must not be interpreted as authorisation to migrate production data.

The current live application remains on schema v3.

A separately tested IndexedDB archive repository supports strict schema-v3 validation. It is an isolated implementation and test foundation, not the live archive persistence system. The live archive UI continues to use the existing application store and its schema-v3 collections in `gregoir.v1`. No production migration to IndexedDB has been completed.

Schema-v4 proposals and benchmark fixtures must not be confused with either the live schema-v3 application or the isolated IndexedDB repository.

### Legacy predecessor personal-memory design

The `legacy/predecessor-personal-memory/` directory preserves documents originating during the predecessor Gregoir Personal Memory Companion project:

- `legacy/predecessor-personal-memory/personal-memory-architecture.md`
- `legacy/predecessor-personal-memory/personal-memory-build-plan.md`
- `legacy/predecessor-personal-memory/personal-memory-evaluation.md`
- `legacy/predecessor-personal-memory/personal-memory-record-specification.md`
- `legacy/predecessor-personal-memory/personal-memory-research-review.md`

They are retained because they contain useful technical work concerning:

- Original conversation and message preservation.
- Evidence provenance.
- Candidate memory extraction.
- Memory lifecycle and relationships.
- Temporal information.
- Identity and attribution.
- Retrieval and evaluation.
- Data integrity, backup and recovery.
- Published research and benchmark findings.

These documents are historical supporting references, not current GREGOIR product specifications or implementation authorities.

Their personal-memory concepts may inform the Personal Memory Vault and Evidence-Backed Knowledge Ledger foundations where they remain relevant. They must be reviewed against the current GREGOIR architecture before implementation.

Their historical approval statements, stage numbers, roadmap priorities and product descriptions do not constitute current approval.

## Portable archive

The portable archive v0.2 package is maintained at:

`tests/fixtures/portable-archive/gregoir-portable-archive-spec-0.2.zip`

The package preserves the proposed portable format, schemas, canonicalisation vectors and minimal BagIt fixture.

An independent validation workflow has checked the package. That validation is limited to the checks performed by the workflow and does not establish complete production-format conformance.

The previously identified vector 001 digest discrepancy has been corrected. The independent validation workflow now checks that the digest in `CONFORMANCE.md` matches the expected-vector file. The corrected package passed that workflow. This confirms the checks performed by the workflow, not complete production-format or application-level import/export conformance.

The package describes a proposed portable format. It does not mean that GREGOIR currently implements complete portable archive import or export.

## Documentation authority and change control

When documents conflict:

1. `PRODUCT.md` governs product purpose, principles and boundaries.
2. `ENGINEERING.md` governs current architecture and technical decisions.
3. `ROADMAP.md` governs implementation sequence and verified progress.
4. The running implementation and passing tests establish what is actually implemented.
5. Supporting documents provide evidence and historical context only.

`README.md` provides project overview and navigation. `GREGOIR-COMPLETION-CHECKLIST.md` tracks execution but does not override the governing authorities.

A historical design must not silently become a current requirement.

Before reusing an older proposal, verify that it remains consistent with GREGOIR's current product definition, engineering constraints, security model and roadmap.

Preserve useful research and technical evidence. Retire or replace superseded material only after its relevant content has been reviewed and accounted for.
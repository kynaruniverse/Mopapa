
# Documentation Index

This directory contains supporting technical records, historical design material, research and implementation evidence for GREGOIR.

The current product and engineering authorities are maintained at the repository root.

## Current authoritative documents

| File | Responsibility |
|---|---|
| `README.md` | Project overview and navigation |
| `PRODUCT.md` | GREGOIR product definition and governing vision |
| `ENGINEERING.md` | Current technical architecture, security model and engineering standards |
| `ROADMAP.md` | Implementation stages, verified progress and outstanding work |
| `GREGOIR-COMPLETION-CHECKLIST.md` | Working execution tracker for verified batches and remaining completion criteria |

The completion checklist is a tracking document, not a separate product or engineering authority. When it conflicts with the governing documents, `PRODUCT.md`, `ENGINEERING.md` and `ROADMAP.md` take precedence according to their defined responsibilities.

These root documents take precedence over historical proposals and predecessor-product documentation.

## Supporting technical references

### Existing storage

- `storage-architecture.md`: historical storage implementation, measurements, limitations and migration considerations.

The current storage architecture and technical decisions are governed by `ENGINEERING.md`. Historical benchmark results must be interpreted according to their original test environments, dates and limitations.

### Schema-v4 research and design

The following files preserve schema-v4 proposals, validation work and implementation evidence:

- `schema-v4-fault-injection-implementation-map.md`
- `schema-v4-metadata.schema.json`
- `schema-v4-migration-contract.md`
- `schema-v4-migration-test-matrix.md`
- `schema-v4-registry-benchmark-protocol.md`
- `schema-v4-registry-benchmark-report-2026-11-30.md`
- `schema-v4-semantic-validation.md`
- `schema-v4-test-coverage-baseline.md`

Schema v4 is not the current production data model. These documents are retained as technical evidence and must not be interpreted as authorisation to migrate production data.

The current live application remains on schema v3.

A separately tested IndexedDB archive repository supports strict schema-v3 validation. It is an isolated implementation and test foundation, not the live archive persistence system. The live archive UI continues to use the existing application store and its schema-v3 collections in `mopapa.v1`. No production migration to IndexedDB has been completed.

Schema-v4 proposals and benchmark fixtures must not be confused with either the live schema-v3 application or the isolated IndexedDB repository.

### Legacy personal-memory design

The following documents originated during the predecessor Mopapa Personal Memory Companion project:

- `personal-memory-architecture.md`
- `personal-memory-build-plan.md`
- `personal-memory-evaluation.md`
- `personal-memory-record-specification.md`
- `personal-memory-research-review.md`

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

### Superseded GREGOIR planning documents under review

The following documents contain earlier GREGOIR product and transformation planning material:

- `Gregoir Product Definition and Governing Vision.md`
- `Gregoir Product Transformation and Build Roadmap.md`

They are not current governing authorities.

Their earlier governing-status statements and recommendations are superseded by the maintained root documents:

- `PRODUCT.md`
- `ENGINEERING.md`
- `ROADMAP.md`

They are retained temporarily for individual review. Their useful material must be assessed before deciding whether each document should be deleted, merged into a current authority, or retained as clearly labelled historical material.

Until that review is complete, they must not be used to establish current product requirements, engineering decisions or implementation priorities.

## Portable archive

The portable archive v0.2 package is maintained at:

`tests/fixtures/portable-archive/mopapa-portable-archive-spec-0.2.zip`

The package preserves the proposed portable format, schemas, canonicalisation vectors and minimal BagIt fixture.

An independent validation workflow has checked the package. That validation is limited to the checks performed by the workflow and does not establish complete production-format conformance.

A known discrepancy remains between the digest printed in the packaged `CONFORMANCE.md` for vector 001 and the corresponding expected-vector file. This remains an outstanding issue recorded in `ENGINEERING.md`.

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

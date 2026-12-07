Documentation Index

This directory contains supporting technical records, historical design material, research and implementation evidence for GREGOIR.

The current product and engineering authorities are maintained at the repository root.

Current authoritative documents

File| Responsibility
"README.md"| Project overview and navigation
"PRODUCT.md"| GREGOIR product definition and governing vision
"ENGINEERING.md"| Current technical architecture, security model and engineering standards
"ROADMAP.md"| Implementation stages, verified progress and outstanding work
"GREGOIR-COMPLETION-CHECKLIST.md"| Working execution tracker for verified batches and remaining completion criteria

The completion checklist is a tracking document, not a separate product or engineering authority. When it conflicts with the governing documents, "PRODUCT.md", "ENGINEERING.md" and "ROADMAP.md" take precedence according to their defined responsibilities.

These documents take precedence over historical proposals and predecessor-product documentation.

Supporting technical references

Existing storage

- "storage-architecture.md": historical storage implementation, measurements, limitations and migration considerations.

Schema-v4 research and design

- "schema-v4-*.md": proposed schema-v4 structures, migration requirements, validation, test coverage and benchmark evidence.

Schema v4 is not the current production data model. These documents are retained as technical evidence and must not be interpreted as authorisation to migrate production data.

The current live application remains on schema v3. A separately tested IndexedDB archive repository now supports strict schema-v3 validation, but it is not connected to the live archive UI and has not received migrated production data. Schema-v4 proposals and benchmark fixtures must not be confused with this implementation.

Legacy personal-memory design

The following documents originated during the predecessor Mopapa Personal Memory Companion project:

- "personal-memory-architecture.md"
- "personal-memory-build-plan.md"
- "personal-memory-evaluation.md"
- "personal-memory-record-specification.md"
- "personal-memory-research-review.md"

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

Portable archive

The portable archive v0.2 package is maintained under:

"tests/fixtures/portable-archive/"

Its schemas, canonicalisation vectors and minimal BagIt fixture provide independently validated format evidence.

The package describes a proposed portable format. It does not mean that GREGOIR currently implements portable archive import or export.

Documentation authority and change control

When documents conflict:

1. "PRODUCT.md" governs product purpose, principles and boundaries.
2. "ENGINEERING.md" governs current architecture and technical decisions.
3. "ROADMAP.md" governs implementation sequence and verified progress.
4. The running implementation and passing tests establish what is actually implemented.
5. Supporting documents provide evidence and historical context only.

A historical design must not silently become a current requirement.

Before reusing an older proposal, verify that it remains consistent with GREGOIR's current product definition, engineering constraints, security model and roadmap.

Preserve useful research and technical evidence. Retire or replace superseded material only after its relevant content has been reviewed and accounted for.
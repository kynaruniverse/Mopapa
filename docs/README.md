# Retained Technical References

The four root documents are the maintained project documentation:

- `README.md`: project overview and navigation.
- `PRODUCT.md`: product definition and constraints.
- `ENGINEERING.md`: current architecture and technical decisions.
- `ROADMAP.md`: implementation priorities and verified progress.

This directory contains supporting technical records retained while their requirements, evidence and implementation relevance are reconciled.

## Supporting references

- `storage-architecture.md`: historical storage implementation, measurements and limitations.
- `schema-v4-*.md`: proposed schema-v4 design, migration requirements, validation and benchmark evidence. Schema v4 is not the production data model.
- `personal-memory-*.md`: earlier architecture, record, research, build and evaluation material. These are supporting historical sources, not competing authorities.

## Portable archive

The frozen portable archive v0.2 package is maintained under:

`tests/fixtures/portable-archive/`

Its schemas, canonicalisation vectors and minimal BagIt fixture are validated by the independent portable archive workflow.

The package describes a proposed portable format. It does not mean that Mopapa currently implements portable archive import or export.

## Authority

When a supporting document conflicts with the current application, inspect the implementation and tests.

The root `PRODUCT.md`, `ENGINEERING.md` and `ROADMAP.md` govern current product direction, engineering decisions and implementation sequencing.

Historical proposals do not authorise implementation. Preserve useful requirements and evidence before retiring any supporting document.
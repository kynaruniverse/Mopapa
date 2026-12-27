# 33A-3A application notes

Apply this bundle to `main` as one documentation/specification commit. Do not include the real ChatGPT export.

## New files

Copy all files from this bundle to the repository root, preserving their paths.

## Required additions to existing documentation

### `ENGINEERING.md`

In section 4.4.4, replace the stale sentence that says the domain database is version 4 with:

> Its database is `gregoir-domain-vault`, version 5. It creates four object stores: `records`, `indexEntries`, `metadata` and `assets`. The `assets` store contains binary asset Blobs and asset-collection metadata. The database version is a storage implementation detail, not a portable archive format version.

Immediately after the current domain repository capability description, add:

> The canonical domain model is version 2 and defines seven collections: `sources`, `knowledge`, `evidence`, `governance`, `system`, `conversations` and `messages`. The `assets` object store is separate from these seven domain record collections. The asset service stores original Blob bytes with SHA-512 metadata and collection membership. Ordinary asset uploads currently enforce 16 MiB per file, 32 MiB per collection and 100 files per collection. These limits do not define the separate portable archive limits.

After the ChatGPT conversation import description, add:

> The ChatGPT UI currently imports `conversations.json`; it does not yet import a complete ChatGPT export ZIP or preserve all associated binary assets through that UI. The parser preserves the source conversation graph, including nodes without messages, and retains source payload fields in canonical conversation/message records. Full export fidelity, attachment mapping and unsupported multimodal handling remain open until the portable archive importer is implemented and validated against the real export structure.

Add a new subsection titled `Portable archive design boundary` stating that format 1.0 covers only the IndexedDB domain vault and its original assets, not legacy `gregoir.v1` LocalStorage data; cite `docs/PORTABLE-ARCHIVE-FORMAT-1.0.md` as the normative contract; and state that no production archive exporter or restore implementation is delivered by 33A-3A.

### `ROADMAP.md`

In the current-state baseline, update the domain database description to version 5 with four stores and record the seven domain collections plus separate asset storage. Add a new roadmap entry:

> **33A-3 — Portable domain-vault archive:** 33A-3A freezes and independently validates the format contract; 33A-3B implements bounded-memory export; 33A-3C implements inspection and atomic restore; 33A-3D completes adversarial, recovery and physical-device verification. This archive covers the IndexedDB domain vault and its assets only. It is not a full application backup while legacy LocalStorage features remain active.

Do not mark 33A-3A complete until its workflow passes on the pushed commit.

### `GREGOIR-COMPLETION-CHECKLIST.md`

Update the recorded current domain database facts from version 4/three stores to version 5/four stores. Add unchecked 33A-3A exit items:

- [ ] Normative portable archive format 1.0.0 document added.
- [ ] Descriptor, collection, asset metadata and record-integrity schemas added.
- [ ] Synthetic ChatGPT export fixtures cover graph-only nodes, multimodal content and `ready`, `created` and `failed` library states.
- [ ] Independent BagIt and JSON Schema validation passes.
- [ ] Engineering and roadmap documentation accurately distinguish the domain vault from legacy LocalStorage.
- [ ] Real ChatGPT export remains private and is not committed to the repository.

Record that the real export has been inspected as a private compatibility reference. Do not include its contents or any personal conversation text in this tracker.

## Important

The schema fixture is intentionally a small synthetic contract fixture. It is not proof that production GREGOIR record validation, whole-archive restore atomicity, large-file streaming or Android quota behaviour has been implemented. Those belong to later 33A-3 stages.

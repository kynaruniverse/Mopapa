GREGOIR

A Personal AI Control Plane.

GREGOIR is a user-owned system designed to give people control over what AI systems know, what AI systems are authorised to do, and what evidence exists of what they have done.

Its purpose is to provide a dependable control layer between people and the growing range of AI assistants, tools and agents they use.

GREGOIR is being developed around four foundations:

1. Personal Memory Vault: preserve original information, conversations, documents, events and decisions.
2. Evidence-Backed Knowledge Ledger: maintain structured knowledge with provenance, temporal validity, relationships and a traceable history.
3. Context Governance: control what information AI systems may access, for what purpose, within what scope and for how long.
4. Action Governance: control what AI agents may do, under what authority, with what approval requirements and what accountability.

GREGOIR's governing principle is:

«GREGOIR exists to ensure that people remain in control of what AI knows, what AI can do, and what evidence exists of what AI has done.»

## Current development position

GREGOIR is being developed by transforming an existing local-first JavaScript application.

The existing application provides a foundation that includes:

- Manual information capture and memory entries.
- Keep and Ask workflows.
- Built-in and custom rooms.
- Tags, dated entries and tasks.
- Pins, keepsakes and resurfacing.
- Deterministic Ask retrieval, source-backed answers and abstention.
- Ask aliases and learning support.
- Native conversation and message preservation.
- Local persistence, backup, restore and recovery safeguards.
- Automated unit and browser testing.

These are existing application capabilities. They must not be confused with the complete GREGOIR product vision.

The following capabilities remain development objectives rather than completed product functionality:

- A complete portable personal memory vault.
- Governed candidate memory extraction and lifecycle management.
- Comprehensive evidence provenance and temporal knowledge handling.
- Reliable cross-source retrieval and context assembly.
- Context Contracts and controlled disclosure to external AI systems.
- Action Contracts and governed agent execution.
- Agent trust assessment and accountable action records.
- Emergency revocation and enforcement controls.
- Production-ready integrations across web, desktop and Android.

See "ROADMAP.md" for verified progress and implementation sequencing.

Significant implementation verification milestones are recorded in "GREGOIR-COMPLETION-CHECKLIST.md". For the current repository commit and its latest verification results, consult GitHub Actions. The engineering and roadmap documents distinguish implementation milestones from ongoing repository verification.

The repository contains separate IndexedDB archive and domain-repository foundations, both tested independently. The domain runtime is connected to application startup and currently supports Vault Sources, including user-authored notes and a tested ChatGPT JSON conversation import workflow. The import is performed locally in the browser, with preview and explicit confirmation before conversation and message records are committed. The live legacy archive UI uses a Promise-based service boundary, but that service still delegates to synchronous localStorage. The live application has not migrated its archive data or general production persistence to IndexedDB.


## Product boundaries

GREGOIR is intended to remain:

- User-owned and privacy-first.
- Local-first by default.
- Evidence-led and transparent.
- Deterministic wherever permissions, persistence and enforcement require dependable behaviour.
- Independent of mandatory paid APIs or hosted inference.
- Interoperable rather than dependent on one AI provider.
- Governed by explicit user authority.

GREGOIR must not claim to control actions that bypass its enforcement boundary. An agent with direct external credentials may act outside GREGOIR unless those operations are routed through a trusted control point.

Access to information does not automatically grant authority to perform actions.

## Running the existing application

The current application is a vanilla JavaScript project.

There is no application build step or package installation requirement.

1. Open the repository.
2. Open "index.html" in a compatible browser or use the Spck preview.
3. Use the application locally.

The current primary persistence uses browser "localStorage".

## Backups and recovery

Use the application's backup functionality regularly and before making major changes.

Exported backups may contain personal information. Store them somewhere safe.

Restoring a supported backup replaces the data currently saved in that browser and requires confirmation.

## Privacy and storage

The existing application stores data locally in the browser. It does not automatically synchronise data between devices.

Anyone with access to the same browser profile may potentially access its stored data.

GREGOIR cannot remotely erase copies that have already been exported or stored elsewhere.

The existing browser storage implementation is not yet the final multi-platform storage architecture.

## Engineering

The project currently uses:

- HTML
- CSS
- Vanilla JavaScript
- Browser localStorage
- GitHub Actions for automated validation

The existing application retains its historical "window.Gregoir" namespace and "gregoir.v1" storage key. These are implementation identifiers, not the current product name.

The visible application interface still contains predecessor Gregoir branding. The GREGOIR user-visible rebrand remains outstanding. Internal compatibility identifiers must not be bulk-renamed.

## Main code locations

| Location | Purpose |
|---|---|
| `index.html` | Application entry point and script loading order |
| `js/store.js` | Existing persistence and store operations |
| `js/memory/` | Memory-entry functionality |
| `js/ask/` | Deterministic Ask functionality |
| `js/ui/` | User interface |
| `js/main.js` | Application initialisation |
| `tests/run.js` | Unit and functional tests |
| `tests/browser.js` | Browser tests |
| `.github/workflows/` | Automated validation |

The existing JavaScript architecture is being evolved incrementally. A wholesale rewrite or storage migration must not be undertaken without evidence, an approved design and migration safeguards.

## Project documentation

The four governing root documents define the current project:

| File | Authority |
|---|---|
| `README.md` | Project overview and navigation |
| `PRODUCT.md` | GREGOIR's product definition, purpose, principles and boundaries |
| `ENGINEERING.md` | Current architecture, technical decisions, security and engineering standards |
| `ROADMAP.md` | Implementation stages, delivery priorities and outstanding work |

### Execution tracker

`GREGOIR-COMPLETION-CHECKLIST.md` records significant verified implementation milestones, supporting evidence and outstanding completion criteria.

It is an execution tracker, not a governing authority. It does not override `PRODUCT.md`, `ENGINEERING.md` or `ROADMAP.md`.

Supporting technical records are retained under `docs/`. They provide historical evidence, research and technical material but do not override the current root documents.

The implementation and its tests determine what is actually working. A documented proposal is not an implemented feature.

## Development principles

- Preserve original evidence.
- Make provenance and uncertainty visible.
- Keep the user in control of permissions and decisions.
- Apply least-privilege access.
- Separate information access from action authority.
- Make revocation and failure behaviour explicit.
- Preserve useful existing functionality, but do not allow legacy data or compatibility requirements to constrain a better architecture.
- Test security, integrity and failure cases, not just successful workflows.
- Avoid paid APIs, subscriptions and hosted inference as mandatory dependencies.
- Prefer measurable implementation progress over speculative features.

## Repository

Source code and development history:

https://github.com/kynaruniverse/Mopapa

# Mopapa

**A Personal Memory Companion.**

Mopapa is a local-first application for preserving personal information, organising memories and retrieving saved information with supporting evidence.

The long-term goal is a user-owned, verifiable memory layer that people can inspect, correct and eventually use with other AI tools.

Mopapa prioritises evidence, user control, privacy and reliable retrieval over opaque automation.

## Current functionality

The application currently includes:

- Keep and Ask modes.
- Built-in rooms and custom rooms.
- Memory entries and tags.
- Dated entries and tasks.
- Task completion.
- Pinned items and keepsakes.
- Resurfacing of saved information.
- Deterministic Ask retrieval.
- Source-backed answers and abstention.
- Ask aliases and learning support.
- A native conversation archive foundation.
- Local persistence and backup/recovery functionality.

Not all planned memory capabilities are implemented.

Automatic candidate memory extraction, approved memory lifecycle management, advanced evidence relationships, temporal memory reasoning and portable archive import/export remain future implementation work.

## Running Mopapa

Mopapa is a vanilla JavaScript application.

There is no application build step or package installation requirement.

1. Open the repository.
2. Open `index.html` in a compatible browser or use the Spck preview.
3. Use the application locally.

The application uses browser `localStorage` for its current primary persistence.

### Backups and recovery

Use **Back up data** regularly and before changing devices or making major edits.

Keep exported backup files somewhere safe because they may contain personal information.

Use **Restore backup** to restore a supported backup. Restoring replaces the data currently saved in that browser and requires confirmation.

### Privacy and storage

Data is stored locally in the browser. It is not automatically synchronised between devices.

Anyone with access to the same browser profile may potentially access its stored data.

Exported backups are files you control. Mopapa cannot remotely erase copies you have exported or stored elsewhere.

Browser-local storage is not a substitute for a secure, synchronised account system.

## Development

The project uses:

- HTML
- CSS
- Vanilla JavaScript
- Browser localStorage
- GitHub Actions for automated validation

JavaScript modules use the project's existing IIFE conventions and expose functionality through `window.Mopapa`.

There is no Node.js build pipeline required for the application itself.

### Main code locations

| Location | Purpose |
|---|---|
| `index.html` | Application entry point and script loading order |
| `js/store.js` | Persistence and store operations |
| `js/memory/` | Memory-entry functionality |
| `js/ask/` | Deterministic Ask functionality |
| `js/ui/` | User interface |
| `js/main.js` | Application initialisation |
| `tests/run.js` | Unit and functional tests |
| `tests/browser.js` | Browser tests |
| `.github/workflows/` | Automated checks |

## Tests

The automated unit and functional test suite can be run from the repository root with:

```sh
node tests/run.js
```

Browser smoke tests and additional validation are run through the GitHub Actions workflows.

## Project documentation

Mopapa maintains four authoritative documentation files.

| File | Purpose |
|---|---|
| `PRODUCT.md` | Product purpose, principles, intended behaviour and constraints |
| `ENGINEERING.md` | Architecture, technical decisions, data integrity and engineering constraints |
| `ROADMAP.md` | Completed work, verification status, outstanding implementation and priorities |
| `README.md` | Project overview and starting point |

The code and passing tests determine what is actually implemented. A documented proposal is not an implemented feature.

## Product principles

- User-owned information.
- Local-first operation.
- Original evidence must be preserved.
- Answers should identify their supporting sources.
- Uncertainty and conflicting information must be handled honestly.
- Users must be able to inspect and govern their memories.
- Core functionality must not depend on paid APIs or hosted inference.
- Deterministic retrieval must remain testable and reproducible.

## Current limitations

Mopapa is still under active development.

The existing application is not yet a complete automatic personal memory system.

In particular:

- Candidate memory extraction is not implemented as a complete user-governed workflow.
- The proposed memory lifecycle is not complete.
- Advanced temporal and relational memory reasoning is not complete.
- Portable archive import/export is not implemented in the application.
- Schema-v4 production migration has not been approved or completed.
- External AI integrations are not implemented.

See `ROADMAP.md` for the current delivery priorities.

## Development direction

The immediate priority is to strengthen the existing conversation archive and source-preservation foundation.

The next stages are candidate extraction, memory governance, evidence relationships, temporal reasoning and improved Ask integration.

The objective is to turn the proposed capabilities into functioning, tested product features rather than continue expanding the documentation.

## Repository

Source code and development history:

https://github.com/kynaruniverse/Mopapa
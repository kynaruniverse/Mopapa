
# Mopapa

Mopapa is a local-first Personal Memory Companion. It combines the existing Keep and deterministic Ask experience with a native conversation archive that preserves original messages, authorship information and timestamps.

The conversation archive is separate from Keep. Messages are stored as original evidence and are not automatically converted into personal memories. External platform imports, automatic memory extraction and cloud synchronisation are not currently available.

## Run

Open `index.html` in a modern browser or use SPCK's preview. Mopapa stores its application data locally in that browser.

Use **Back up data** regularly and before changing devices or making major edits. The existing JSON backup contains the complete supported Mopapa dataset, including conversations and messages. Use **Restore backup** to replace the data currently saved in that browser. Restoring requires confirmation. Keep exported files somewhere safe because they may contain personal information.

## Asking questions

Ask questions in ordinary language about entries saved in Mopapa. Answers are based on saved entries, and matching entries can be shown as sources so you can check what the answer came from.

When several saved entries could match a question, select the entry you meant if Mopapa offers that choice. Mopapa can learn supported aliases and confirmed source choices on the device. You can review and clear the available Ask learning data in the learning interface.

The conversation archive preserves original messages. It does not currently make those messages available to the existing deterministic Ask system as extracted personal memories.

## Privacy and data

Mopapa uses browser-local storage. Data is not synchronised between devices by this storage mechanism. Anyone with access to the same browser profile may be able to access the stored data.

Exported backups are files you control. Store them securely because they may contain personal information. Mopapa cannot remotely erase files you have exported or copied elsewhere.

## Status and limitations

Mopapa is a prototype. The native conversation archive is implemented, but automatic memory extraction, external platform imports, deletion-aware archive management, cross-device synchronisation and external AI integrations are not available.

Browser storage is local and is not a substitute for a secure, synchronised account system. Do not assume that reminders or notifications will be delivered. Keep regular backups.

## Storage architecture

Mopapa currently uses browser localStorage as its primary storage mechanism. The reasons for retaining it, its limitations, benchmark evidence and the conditions for reconsidering IndexedDB are documented in [Storage Architecture Decision](docs/storage-architecture.md).

## Tests

Run the automated test suite from the repository root:

```sh
node tests/run.js
```

The repository's CI workflow is intended to run tests on pushes. A successful local test run does not, by itself, establish that a deployment is working.

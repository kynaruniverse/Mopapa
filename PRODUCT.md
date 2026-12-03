# Mopapa Product Definition

**Status:** Active product definition  
**Product:** Personal Memory Companion

## 1. What Mopapa is

Mopapa is a user-owned, local-first personal memory companion.

Its purpose is to help people preserve information from their lives and conversations, organise it into usable memories, and retrieve it later with clear evidence showing where an answer came from.

Mopapa is intended to become a dependable personal memory layer that people can inspect, correct, manage and eventually use with other AI tools.

It is not intended to be another generic notes application, an autonomous AI assistant, or a system that silently decides what a person should remember.

## 2. The problem

Useful information becomes difficult to retrieve as it accumulates across notes, tasks, conversations and different periods of a person's life.

Conventional search depends heavily on remembering the original wording or where information was stored. AI memory systems can introduce a different problem: they may summarise, distort, merge or confidently retrieve information without making its origin clear.

Mopapa aims to address both problems:

- Preserve information in a form the user can inspect.
- Make useful information easier to retrieve.
- Retain the evidence behind remembered facts.
- Distinguish what is known from what is uncertain.
- Allow the user to correct and govern their own information.

## 3. Product principles

These principles are non-negotiable unless explicitly reconsidered and approved.

### User ownership

The user's information belongs to the user. The product should not require an account, remote service or proprietary cloud to provide its core functionality.

### Evidence before interpretation

Original source information must remain available. Derived memories and answers must not silently replace or rewrite their sources.

### Provenance

Where information came from must be traceable. A stored statement must not be presented as independently verified merely because it exists in Mopapa.

### Honest uncertainty

Mopapa must distinguish between:

- Information directly supported by a source.
- Information inferred from multiple sources.
- Information that may have changed.
- Conflicting information.
- Information that cannot be established.

When evidence is insufficient or ambiguous, Mopapa should say so rather than manufacture an answer.

### User control

Users must be able to inspect, correct and remove information. Memory formation, retention and deletion must have understandable rules.

### Local-first operation

Core functionality must work locally without paid APIs, hosted inference or mandatory network services.

### Deterministic core

Retrieval, matching, validation and evidence selection should be reproducible and testable. An LLM must not become an opaque replacement for the evidence and reasoning model.

### Cognitive support, not cognitive replacement

Mopapa should reduce the effort required to organise and retrieve information without taking understanding or control away from the user.

## 4. Current product scope

The current application includes:

- Keep and Ask modes.
- Built-in rooms and custom rooms.
- Memory entries and tags.
- Dated entries and tasks.
- Task completion.
- Pinned items and keepsakes.
- Resurfacing of saved information.
- A pet interface.
- Deterministic Ask retrieval with source entries.
- Ask aliases and learning support.
- A native conversation archive foundation.
- Local persistence and backup/recovery functionality.

The precise implementation status and limitations are maintained in `ENGINEERING.md` and `ROADMAP.md`.

## 5. Intended product capabilities

The following describe the intended direction. They must not be treated as implemented merely because they are described here.

### Conversation preservation

Preserve conversations and messages with their source identity, timestamps and relationships.

### Memory formation

Identify useful candidate memories from user-approved information. Candidate extraction must not silently turn uncertain statements into facts.

### Memory lifecycle

Support inspection, approval, correction, supersession, expiry and deletion.

### Evidence relationships

Connect memories to their source messages and relevant entities while retaining the distinction between a source and an interpretation.

### Temporal understanding

Distinguish when something was said, when it was true, when it changed and whether it remains current.

### Reliable retrieval

Retrieve relevant information using deterministic, testable methods. Answers should identify supporting sources and abstain when the evidence is inadequate.

### Portable interoperability

Allow users to export and verify their information in a documented, portable format. Future interoperability must not compromise ownership or deletion expectations.

## 6. Explicit constraints

Mopapa must not introduce any of the following without a deliberate product decision:

- Paid APIs or metered services.
- Mandatory hosted AI inference.
- Mandatory accounts or cloud synchronisation.
- Silent external transmission of personal information.
- Unreviewable automatic memory formation.
- Unsupported claims of authorship or identity.
- Destructive merging of conflicting information.
- Automatic deletion based only on the absence of a record from an imported archive.
- An LLM replacing deterministic evidence selection.
- Unnecessary dependencies or architectural complexity.

## 7. Product decision rule

A proposed feature should be accepted only when it improves the user's ability to preserve, understand, retrieve or govern personal information without weakening ownership, evidence, privacy or reliability.

The simplest implementation that meets those requirements is preferred.

## 8. Authority

This file defines the product's purpose, principles, intended behaviour and constraints.

`ENGINEERING.md` defines technical decisions and implementation details.

`ROADMAP.md` defines delivery status and planned work.

`README.md` is the entry point for users and contributors.
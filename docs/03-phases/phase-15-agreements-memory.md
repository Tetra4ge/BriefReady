[← v2 phase plan](README-v2.md)

# Phase 15 — Signed Briefs, Scope Sentinel and Project Memory (Round 3 improvements 2 and 3)

> **Before you start:** read the [handover](handover-after-phase-10.md). It gives the folder layout, how to add code, and what Phases 9 and 10 built differently. No phase tags exist, so do not wait for one.

|                |                                                                                                                                                                                           |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Branch**     | `phase-15-agreements-memory`                                                                                                                                                              |
| **Window**     | Mon 14 Dec → Thu 17 Dec 12:00 IST                                                                                                                                                         |
| **Depends on** | Phase 12 (reconciler, gateway), Phase 13 (portal, approvals, notifier)                                                                                                                    |
| **Unblocks**   | Phase 16                                                                                                                                                                                  |
| **Specs**      | `ARCHITECTURE-v2.md` sections 6.5 and 7.1; `data-model-v2.md` sections 2.6 and 4; `guard-multisource-spec.md` R5; `ARCHITECTURE-v2.md` sections 6.6 and 9; `data-model-v2.md` section 2.8 |
| **Parts**      | Part 1: Signed Brief Versions and the Scope Sentinel (Round 3 improvement 2); Part 2: Project Memory and Honest Proposals (Round 3 improvement 3)                                         |

## Overview

Part 1 (improvement 2) turns the brief into an agreement: client signature in the portal, immutable signed versions, version diffs, and a scope sentinel that turns later changes into evidence-backed change requests. Part 2 (improvement 3) gives each workspace a memory that answers only with the client's real words, plus a proposal drafter whose estimates come only from the freelancer's own past projects. The two parts can run in parallel.

| Part | Scope                                                                | Window                            |
| ---- | -------------------------------------------------------------------- | --------------------------------- |
| 1    | Signed Brief Versions and the Scope Sentinel (Round 3 improvement 2) | Mon 14 Dec → Wed 16 Dec 20:00 IST |
| 2    | Project Memory and Honest Proposals (Round 3 improvement 3)          | Tue 15 Dec → Thu 17 Dec 12:00 IST |

Build each part on the phase branch, and tag `phase-15-part-N` when a part's exit gate passes.

## Phase exit gate

`phase-15` tagged when:

- briefs can be signed, signed versions are immutable, and post-signature changes become change requests;
- memory search, past projects, honest proposals and near-duplicate flags work on the demo workspace.

---

## Part 1 — Signed Brief Versions and the Scope Sentinel (Round 3 improvement 2)

### 1. Goal

Turn the brief into an **agreement**:

1. The freelancer sends a brief version for signature through the portal.
2. The client reviews it and signs by typing their name.
3. The signed version becomes immutable.
4. From then on, every new message, call or portal answer is checked by the **scope sentinel**.
5. Anything that adds, removes or changes a signed point becomes a **change request**, with the client's exact words as evidence and a note of what it affects.
6. Accepting a change request creates a new draft version, which needs a new signature.

### 2. Deliverables

1. **Brief versioning:**
   - The composer (Phase 12) already creates draft versions.
   - Add the ability to list versions, view any version, and compare two versions side by side.
   - The diff shows changed fields, added and removed checklist entries, and new Not-covered items.
   - Each changed field links to the item versions behind it.
2. **Send for signature:**
   - only from status `ready`;
   - creates an approval of kind `brief_send`;
   - on approval, a portal link of type "sign" is created for that exact version (its content hash is stored on the link);
   - project status moves to `awaiting_signature`.
3. **Portal signing page:**
   - shows the brief as the client will agree to it, including the "Not covered until confirmed" section and "Your standard terms";
   - "Agree and sign": the client types their full name and ticks "I agree this brief describes the project";
   - an optional comment box (a comment becomes a client source, and is analysed like any answer).

   On signing, the database function checks that the version is still the one linked (its content hash), sets the version to `signed`, and records the name and time. The project moves to `signed`, and `brief.signed` is written.

   **Legal note:** this is a record of agreement for project clarity, not a legally verified e-signature. Say so in the UI and docs.

4. **Signed-brief export:**
   - print or save as PDF (reusing v1's print stylesheet);
   - plus a "signature block" listing the signer's name, the time, the version number and the content hash.
5. **Scope sentinel graph** (`backend/agents`), triggered for every ingested source on a project with a signed version:

   | Node                 | Kind                  | Does                                                                                                                                                                                                                                                                                                                               |
   | -------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | Load signed snapshot | code                  | signed field values and checklist entries, with item version ids                                                                                                                                                                                                                                                                   |
   | Classify findings    | LLM (strong) + code   | for each verified finding from the new source touching a signed slot: addition, removal, change, clarification; code checks with R3–R5 (same tokens = clarification or confirmation; change wording required for "change"; new checklist elements not in the snapshot = addition; explicit negation of a signed element = removal) |
   | Impact note          | LLM (standard) + code | one or two sentences on what the change affects (for example "Adds a page; signed scope had 4 pages"), using only facts from the snapshot and the evidence; code rejects notes with numbers or dates not present in either                                                                                                         |
   | Raise                | code                  | change request rows + approval of kind `change_request` (to tell the client it was noticed, optional) + `changerequest.raised`                                                                                                                                                                                                     |

6. **Change request handling:**
   - Each change request shows the client's words (evidence), the signed value, the kind, and the impact note.
   - Actions:
     - **accept:** a new draft version, project back to `ready`, and the item updated through R5 (unsigned path);
     - **reject:** the item stays at the signed value; optionally draft a reply to the client for approval;
     - **ask for clarification:** adds a question.
   - Each decision is audited and writes `changerequest.decided`.
7. **Dashboard signals:** a project badge "1 change request", plus a filter for projects with open change requests.
8. **Tests:**
   - immutability;
   - hash check on signing;
   - a sentinel fixture set (at least 12 cases: 3 additions, 3 removals, 3 changes, 3 clarifications, all from team-written messages);
   - the accept and reject flows;
   - version diff correctness.

### 3. Detailed steps

#### Step 1. Versions and diff (Mon)

1. API: list versions; get a version; diff two versions. The diff is computed in core as a pure function from two snapshots.
2. UI:
   - a versions panel in the Brief tab;
   - a side-by-side diff with highlighted changes;
   - each change links to its item history.

#### Step 2. Signature flow (Mon–Tue)

1. The send-for-signature service and its approval.
2. The sign link type on the portal, plus the signing page.
3. The database function for signing, with the version hash check. Test: if the freelancer edits a field after sending, signing fails with "This brief changed; ask for the latest link", and a new link is needed.
4. Notifications to the freelancer on signature (notifier).

#### Step 3. Sentinel (Tue–Wed)

1. The sentinel graph and its consumer (on `source.ingested` for signed projects; it runs after the analysis graph, as a second activity in the same analysis-starter workflow, so the order is deterministic).
2. Fixtures and tests first, then the prompts.
3. Change request UI: a list, a detail view with evidence and the signed value side by side, and actions.

#### Step 4. Export and polish (Wed)

1. The signed export with the signature block.
2. Dashboard badges and filters.
3. Run through the demo script:
   - sign `ex-bakery`;
   - the client sends "Can we also add a blog?";
   - a change request appears;
   - accept;
   - a new draft version;
   - send for signature again.

### 4. Behaviour specifications

| Situation                                                | Expected                                                                           |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Client signs                                             | Version `signed`, immutable; project `signed`; freelancer notified                 |
| Freelancer edits after sending                           | Signing fails with a clear message                                                 |
| "Can we also add a blog?" after signing                  | Change request, kind addition, slot features, impact note mentions signed features |
| "Actually make it 22 December" after signing 20 December | Change request, kind change; item stays 20 December until accepted                 |
| "Just confirming, 20 December, right?"                   | Clarification; no change request; evidence added (R3)                              |
| "We don't need the order page any more"                  | Change request, kind removal                                                       |
| Accept a change                                          | New draft version; project `ready`; the diff shows the change                      |

### 5. Acceptance criteria

- [ ] Signing works through the portal with the hash check.
- [ ] Signed versions cannot be modified (database test).
- [ ] The sentinel fixture set passes, and its precision and recall are reported on the Trust page (Phase 16).
- [ ] The accept, reject and clarification flows work, and are audited.
- [ ] The UI and docs state that the signature is a record of agreement, not a legally verified e-signature.

### 6. Pitfalls

- **False alarms.** A clarification flagged as a change annoys users. Code checks (same tokens, change wording) must agree before a change request is raised; ambiguous cases become a question instead.
- **Moving targets.** Never let a signed snapshot reference mutable data. The snapshot stores values plus item version ids, and is fully self-contained.

### 7. Exit gate

`phase-15-part-1` tagged: briefs can be signed, signed versions are immutable, and post-signature changes reliably become evidence-backed change requests.

---

## Part 2 — Project Memory and Honest Proposals (Round 3 improvement 3)

### 1. Goal

Give each workspace a memory that only ever answers with **the client's real words**, and a proposal drafter whose estimates are **honest**:

- **Ask your project.** Search everything the client ever said in this project, by meaning, and get quotes with their source and timestamp, never a generated answer.
- **Similar past projects.** Find the freelancer's own completed projects most like this one.
- **Proposal drafter.** A phased scope built only from Confirmed items. An effort estimate appears only when there are enough of the freelancer's own past projects to base it on; otherwise it says "no estimate".
- **Duplicate and near-duplicate detection** for sources.

### 2. Deliverables

1. **Embedding pipeline:**
   - Choose an embedding model available through an API you already use, or an open model run locally in the workers. Check the current model names, dimensions, prices and multilingual support, and record the choice.
   - The vector dimension matches the Phase 10 table, or add a migration.
   - **Embeddings activity** in the workers, triggered by `source.ingested` (segments), `items.changed` (Confirmed item summaries) and `brief.signed` (signed snapshots, as one text per section).
   - Batching and rate limiting.
   - Idempotent per entity and model (skip if already embedded with the same model and content hash).
2. **Memory search** (API):
   - project-scoped and workspace-scoped (owner and editor only);
   - query text → embedding → nearest segments with a similarity score;
   - combined with keyword search (Postgres full-text search on segment text) as a hybrid ranking, because exact words like "Petpooja" matter;
   - results return segments with source, speaker, timestamp and the item they support, if any.
3. **Ask your project UI:**
   - a search box in the project;
   - results as quote cards ("Client, Call 3 Dec, 12:41") that open the source at the segment.

   No LLM-written answer text appears. Optionally, an LLM may _rank_ or _group_ results, never rephrase them.

4. **Past projects:**
   - a screen to record completed projects: title, project types, scope summary and actual effort hours (entered by the freelancer);
   - "Mark project closed" pre-fills one from a signed brief and asks for the actual hours;
   - stored in `past_project` and embedded.
5. **Proposal drafter graph:**
   - Available when readiness reaches the workspace threshold (default 70%) or by explicit request.
   - **Input:** Confirmed items, the signed or current brief, standard terms, similar past projects (top 5 by similarity, same project type).
   - **Nodes:**
     - phase planner (LLM standard): groups Confirmed scope into delivery phases, citing item ids; code checks every phase element maps to a Confirmed item;
     - estimate (code only, no LLM): needs at least 3 similar past projects with similarity above a configured threshold;
       - if met: the median and the range (minimum to maximum) of their effort, scaled by scope size only if the scope-count difference is explicit and shown;
       - if not met: "No estimate: fewer than 3 similar past projects";
     - writer (LLM standard): a proposal document draft using only the phases, Confirmed facts, Not-covered items and standard terms; code checks no new numbers, dates or prices appear beyond those present in its inputs;
     - approval: proposal drafts need approval before any sending (ADR-011).
   - **Output:** a proposal draft with sections:
     - understanding;
     - scope by phase;
     - not included until confirmed;
     - timeline (only the confirmed deadline);
     - estimate (with its basis or "no estimate");
     - terms.
   - Exportable through the print stylesheet.
6. **Near-duplicate detection:**
   - on `source.ingested`, compare the new source's segments to existing ones in the project;
   - if over 90% of the new source's segments have a near-identical match (similarity above a configured threshold), flag the source "Looks like a repeat of {source}" in the UI;
   - never merge automatically.
7. **Tests:**
   - search returns exact-keyword matches even when embeddings miss them;
   - the estimate rules (0, 2, 3 and 5 past projects; low similarity);
   - the writer's no-new-numbers check;
   - workspace isolation (vectors never cross workspaces, enforced by row-level security on `embedding`).

### 3. Detailed steps

#### Step 1. Embeddings (Tue)

1. Choose the model and check its dimension. Migrate if it differs from Phase 10's placeholder.
2. Embeddings activity with batching, retries and idempotency, plus a backfill command for existing projects.
3. Index according to pgvector's current guidance for the expected size.

#### Step 2. Search (Tue–Wed)

1. Full-text search configuration for segment text (an English configuration; record limits for other languages).
2. Hybrid ranking:
   - take the top 20 from vectors and the top 20 from keywords;
   - merge by reciprocal rank;
   - return the top 10.
3. API route and UI.

#### Step 3. Past projects and estimate (Wed)

1. CRUD for past projects, plus the closing flow.
2. Similarity: embed the scope summary; filter by project type; apply the threshold.
3. The estimate function as pure code, with exhaustive tests.

#### Step 4. Proposal drafter (Wed–Thu)

1. The graph with its checks, approvals and export.
2. Demo data:
   - the seed gains five past projects for the demo workspace, clearly marked as demo data;
   - the demo shows both cases: one project type with enough history (estimate shown with its basis) and one without ("no estimate").

### 4. Behaviour specifications

| Situation                                        | Expected                                                         |
| ------------------------------------------------ | ---------------------------------------------------------------- |
| Search "payment" in `ex-restaurant` project      | Quote cards: "Payments by UPI and card" with source and position |
| Search "Petpooja"                                | Exact keyword hit first                                          |
| Estimate with 2 similar past projects            | "No estimate: fewer than 3 similar past projects"                |
| Estimate with 4                                  | Median and range, listing the 4 projects used                    |
| Writer adds "₹60,000" not in any input           | Rejected by check; regenerated once, else template used          |
| Workspace B searches                             | Never sees workspace A's vectors                                 |
| Same chat export re-uploaded with one extra line | Flagged as a likely repeat; not merged                           |

### 5. Acceptance criteria

- [ ] Memory search works with hybrid ranking and opens the source at the segment.
- [ ] Every proposal fact maps to a Confirmed item, and every estimate shows its basis or says "no estimate".
- [ ] The near-duplicate flag works and never merges automatically.
- [ ] The isolation tests pass.

### 6. Pitfalls

- **Generated answers in search.** The value is the client's real words. Do not add a chat-style answer box.
- **Invented estimates.** No past projects means no estimate. This honesty is the feature.
- **Re-embedding cost.** Key embeddings by content hash and model; never re-embed unchanged text.

### 7. Exit gate

`phase-15-part-2` tagged: memory search, past projects, the proposal drafter with honest estimates, and near-duplicate flags all work on the demo workspace.

[← Documentation home](../README.md)

# BriefReady v2 — Phase Plan (Phases 9–16)

Phases 0–8 built v1: a stateless tool that turns one pasted request into a verified brief. It works locally, with about 280 tests.

Phases 9–16 turn it into **BriefReady v2**, an event-driven, multi-agent requirements platform:

- projects that remember every source;
- a real backend (database, API, event bus, durable workflows, workers);
- a client portal that closes the loop;
- a live discovery-call coach;
- signed brief versions with scope-change detection;
- project memory with honest proposals.

These documents contain **no code**. They describe what to build, in what order, how each part must behave, and how to prove each part is done.

---

## 1. Read these first

| Document                                                                         | Why                                                                   |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| [ARCHITECTURE-v2](../02-technical/ARCHITECTURE-v2.md)                            | The whole system: services, agents, real-time design, security        |
| [Decisions (ADRs)](../02-technical/decisions-v2.md)                              | Why each technology was chosen, including keeping the TypeScript core |
| [Codebase structure and migration map](../02-technical/codebase-structure-v2.md) | Where every current file moves and where every new part lives         |
| [Data model](../02-technical/data-model-v2.md)                                   | The Postgres schema, row-level security and state machines            |
| [Events](../02-technical/events-v2.md)                                           | The event envelope, topics, catalogue, producer and consumer rules    |
| [Multi-source guard](../02-technical/guard-multisource-spec.md)                  | G1, G2 and G7 extended; G8–G10 and the reconciler rules R1–R6         |

The v1 specs (`TRD.md`, `data-contracts.md`, `assumption-guard-spec.md`, `rules-checklists-lexicon.md`, `llm-prompt-spec.md`, `ui-design-system.md`) stay binding for everything v2 does not change.

---

**Phases 9 to 16 are built** (phase 16 has no cloud release: nothing is deployed). See [limitations](../limitations.md) and the [runbook](../runbook.md).

## 2. Phase list

Eight phases, numbered on from v1's 0–8. Most phases have two or three **parts**: each part keeps its own goal, deliverables, steps, acceptance criteria and exit gate, and the phase is done when all its parts are.

| Phase                                                                            | Branch                                  | Parts                                                                                                   | Round                    |
| -------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------ |
| [9 Platform foundation](phase-9-platform-foundation.md)                          | `phase-9-platform-foundation`           | 1 Monorepo restructure · 2 Local platform                                                               | 2                        |
| [10 Data model and API](phase-10-data-api.md)                                    | `phase-10-data-api`                     | 1 Database and domain model · 2 API, authentication and workspaces                                      | 2                        |
| [11 Event pipeline and ingestion](phase-11-events-ingestion.md)                  | `phase-11-events-ingestion`             | 1 Event backbone · 2 Extractor and segmenter                                                            | 2                        |
| [12 LLM gateway and agent runtime](phase-12-agent-runtime.md)                    | `phase-12-agent-runtime`                | single part                                                                                             | 2                        |
| [13 Live app and client loop](phase-13-live-app-client-loop.md)                  | `phase-13-live-app-client-loop`         | 1 Realtime gateway and web app v2 · 2 Client portal loop                                                | 2                        |
| [14 Live discovery-call coach](phase-14-live-discovery-call.md)                  | `phase-14-live-discovery-call`          | single part                                                                                             | 3 (improvement 1)        |
| [15 Signed briefs, scope sentinel and memory](phase-15-agreements-memory.md)     | `phase-15-agreements-memory`            | 1 Brief versions and scope sentinel · 2 Project memory and proposals                                    | 3 (improvements 2 and 3) |
| [16 Hardening, evaluation and release](phase-16-hardening-evaluation-release.md) | `phase-16-hardening-evaluation-release` | 1 Observability, security, resilience · 2 Evaluation v2 and Trust page · 3 Cloud release and submission | 2 and 3                  |

```mermaid
flowchart LR
  P9[9 Platform foundation] --> P10[10 Data and API] --> P11[11 Events and ingestion] --> P12[12 Agent runtime]
  P10 --> P13[13 Live app and client loop]
  P12 --> P13
  P12 --> P14[14 Live call]
  P13 --> P14
  P13 --> P15[15 Agreements and memory]
  P12 --> P15
  P13 --> P16[16 Hardening, evaluation, release]
  P14 --> P16
  P15 --> P16
```

---

## 3. Schedule (IST)

The Round 2 deadline is fixed at **Sun 13 Dec, 10:00**. Round 3 runs from **Wed 16 Dec, 10:00** to **Fri 18 Dec, 10:01**, and the days between the rounds are build days.

### Gate R2-0 — v1 live first (Fri 11 Dec, by 14:00)

Before any v2 work is merged to `main`, finish v1's open items from `docs/round-2-progress.md`:

1. record the example answers with a real key;
2. deploy;
3. run the acceptance checklist on production.

From then on, v1 is the safety net (ADR-007). v2 work happens on phase branches and merges only when its exit gate passes.

### Round 2 build

| Phase                                                      | Window                                                                                |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 9 Platform foundation                                      | Fri 11:00 – 20:00 (Part 2 from 13:00)                                                 |
| 10 Data model and API                                      | Fri 16:00 – Sat 12:00 (Part 2 from Fri 20:00)                                         |
| 11 Event pipeline and ingestion                            | Fri 20:00 – Sat 20:00 (Part 2 from Sat 06:00)                                         |
| 12 Agent runtime                                           | Sat 06:00 – Sun 00:00                                                                 |
| 13 Live app and client loop                                | Sat 08:00 – Sun 04:00 (Part 2 from Sat 14:00)                                         |
| 16 Round 2 slice: hardening, evaluation, deploy and submit | Evaluation from Fri 15:00; hardening Sat 22:00 – Sun 05:00; release Sun 03:00 – 08:30 |

**Checkpoints:**

- **Sat 12:00 — "spine":** a message added through the API produces events, segments and a persisted analysis visible in the database.
- **Sat 20:00 — "loop":** the web app shows a project updating live, and a portal answer confirms an item.
- **Sun 07:00 — code freeze, tag `round-2`:**
  - v2 deployed with the loop working;
  - Quick analyse still live;
  - acceptance checklist passed.

**If behind at the Sat 20:00 checkpoint, cut in this order** (each cut keeps the same contracts, so it can be restored for Round 3):

1. OCR and audio-file extraction (Phase 11 Part 2): keep text messages, PDF and DOCX.
2. Debezium (Phase 11 Part 1): run the polling relay.
3. The follow-up workflow (Phase 13 Part 2): keep portal links.
4. Email sending: show the portal link to copy instead.

Never cut the guard, row-level security, idempotent consumers or Quick analyse.

### Between rounds and Round 3

| Phase                                                                      | Window                                            |
| -------------------------------------------------------------------------- | ------------------------------------------------- |
| 14 Live call (improvement 1)                                               | Sun 13 Dec 12:00 – Tue 15 Dec 20:00               |
| 15 Agreements and memory (improvements 2 and 3)                            | Mon 14 Dec – Thu 17 Dec 12:00 (parts in parallel) |
| 16 Round 3 slice: chaos and load tests, improvement metrics, final release | Mon 14 Dec – Fri 18 Dec 09:30                     |

Code freeze for Round 3 is Fri 18 Dec 06:00.

---

## 4. The three improvements to promise in the Round 2 submission

The Round 3 brief on the hackathon page asks teams to deliver "the three improvements promised during Round 2". The Round 2 PDF should therefore name these, and keep the names unchanged through Round 3:

1. **Live discovery-call coach.** Two-channel live transcription, guard-verified findings with timestamps, a decision radar and next-question coaching during the call (Phase 14).
2. **Signed brief and scope sentinel.** Versioned briefs signed by the client in the portal; every later message is checked against the signed version, and changes become change requests with evidence (Phase 15, Part 1).
3. **Project memory and honest proposals.** Searchable evidence across all sources; a proposal drafter whose estimates come only from the freelancer's own past projects, or say "no estimate" (Phase 15, Part 2).

The v1 improvements (quote verification, vague and missing detection, ranked questions) are now the foundation. Present them as delivered in Round 2.

This choice is the team's. Confirm it against the full requirements in the official WhatsApp group before writing the PDF.

---

## 5. Rules of the v2 build

All rules in `CLAUDE.md` still apply:

- branch per phase, named by its technical name, with commits prefixed by it;
- the test is written before the code;
- no test calls a real model;
- specs change before code.

In addition:

1. **Quick analyse never breaks.** Every phase's exit gate includes the v1 end-to-end suite passing.
2. **Contracts first.** Every new payload, event and table is added to its spec document and to `shared/contracts` before any service uses it.
3. **One implementation of the truth.** The guard, rules and segmenter live only in `shared/core`. No service, and no Python code, reimplements them.
4. **The model proposes, code decides.** This holds in every agent graph: LLM nodes produce proposals, and code nodes decide.
5. **Every state change writes its event in the same transaction.** No direct publishing.
6. **Every consumer is idempotent and tested with duplicate delivery.**
7. **Nothing reaches a client without a human approval** (ADR-011).
8. **Honest output.** No invented numbers, estimates or progress. Recorded, demo, degraded and estimated outputs are always labelled.
9. **Verify third-party details on build day.** Model names, SDK option names, limits, prices and free tiers change. Each phase lists what to verify. Record the verified values in `docs/disclosures.md`.
10. **Disclose.** `docs/disclosures.md` lists every provider, library, licence and the AI assistance used in building, as the hackathon rules require.

---

## 6. Definition of done for v2 (Round 3)

- Projects with multi-source evidence work end to end in the cloud.
- The portal loop works.
- The live call works on a real browser call with a measured latency.
- Signed briefs and change requests work.
- Memory search and the proposal drafter work.
- The guard extension (G8–G10, R1–R6) is fully tested.
- The Trust page shows measured v2 metrics with baselines.
- The status page shows healthy services.
- Chaos and load tests have been run and recorded.
- Quick analyse is unchanged.

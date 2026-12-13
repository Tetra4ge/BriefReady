[← Documentation home](../README.md)

# BriefReady v2 — Architecture Decision Records

Each record states the decision, the context it was made in, the options considered and the consequences. A decision changes only by adding a new record that supersedes the old one. Never edit an accepted record in place.

| ADR | Decision                                                                                                               | Status                                                                 |
| --- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 001 | Keep the TypeScript engines as a shared core package; build backend services in TypeScript; Python only for extraction | Accepted                                                               |
| 002 | Monorepo with npm workspaces and a task runner                                                                         | Accepted                                                               |
| 003 | Postgres (Supabase) as the system of record, with row-level security and pgvector                                      | Accepted                                                               |
| 004 | Transactional outbox with Debezium into Redpanda                                                                       | Accepted                                                               |
| 005 | Temporal for durable workflows and timers; LangGraph.js inside agent runs                                              | Accepted                                                               |
| 006 | Live call audio bypasses the event bus                                                                                 | Accepted                                                               |
| 007 | v1 stays deployed and becomes "Quick analyse"                                                                          | Accepted                                                               |
| 008 | One segmentation implementation; evidence is always (segment, span)                                                    | Accepted                                                               |
| 009 | Contracts are defined once in Zod and exported as JSON Schema for Python                                               | Accepted                                                               |
| 010 | Provider-agnostic LLM gateway; Groq primary, a second provider as fallback                                             | Accepted                                                               |
| 011 | Nothing reaches a client without a human approval                                                                      | Accepted                                                               |
| 012 | Storage of client data is opt-in per workspace, with consent and retention                                             | Accepted (supersedes v1 rule 4 "nothing stored" for project mode only) |

---

## ADR-001 — TypeScript core, TypeScript services, Python for extraction only

**Context.** The v1 codebase already implements these in TypeScript, about 6,700 lines in total, with roughly 280 unit and integration tests and 20 planted-fabrication fixtures:

- text normalisation, sentence indexing and span mapping;
- the rules engine;
- checklists;
- the Assumption Guard G1–G7;
- the gap engine and consistency checker;
- question ranking;
- composers and exporters;
- all data contracts.

The first v2 architecture draft proposed Python services.

**Options.**

1. Rewrite the engines in Python and build Python services.
2. Keep the engines in TypeScript, build Node services, and add Python only where Python is clearly better.
3. Run the TypeScript engines behind an internal HTTP service called from Python services.

**Decision.** Option 2.

- The engines move unchanged into `shared/core`.
- The API, realtime gateway and workers are Node.js and TypeScript.
- Python runs only inside the ingest extractor: PDF, DOCX, email, chat export, OCR and audio-file transcription.

**Consequences.**

- One implementation of the truth. The guard is never duplicated, and the existing tests keep protecting it.
- Temporal and LangGraph both offer TypeScript SDKs. Confirm their current versions before installing.
- The Python extractor produces _plain text plus structure_, never segments or labels. Segmentation and every rule stay in the core (ADR-008).
- Contracts reach Python through generated JSON Schema (ADR-009).

---

## ADR-002 — Monorepo

**Context.** v2 has several deployables that share contracts and engines: web, API, realtime gateway, workers and the extractor.

**Decision.**

- **Workspaces:** one repository with npm workspaces, because the project already uses npm and Node 24.
- **Task runner:** Turborepo (check its current version and npm-workspaces support) for cached builds, tests and lint across packages.
- **Python:** the extractor lives in `backend/extractor` with its own dependency manager (uv or Poetry; choose one and record it).

**Consequences.**

- One pull request can change a contract and all its users together.
- CI builds only what changed.
- Path aliases change from the single `@/` alias to package names (`@briefready/core`, `@briefready/db`, …). Phase 9 performs the move without changing behaviour.

---

## ADR-003 — Postgres on Supabase as the system of record

**Context.** v2 needs:

- relational integrity across projects, sources, items, versions and audit;
- row-level security for tenants;
- vectors for project memory;
- file storage and authentication.

**Decision.**

- **Database:** Postgres with the pgvector extension.
- **Cloud:** hosted on Supabase, which also supplies Auth and Storage.
- **Local:** runs through the Supabase CLI local stack (verify its current commands and the containers it starts).
- **Migrations:** live in `backend/db/supabase/migrations` and are applied by CI.

**Options rejected.**

- Neon plus separate auth and storage: more vendors.
- A separate vector database: a synchronisation problem at this scale.

**Consequences.**

- Debezium (ADR-004) needs logical replication enabled on the database. Confirm that Supabase allows a replication slot for an external connector on your plan.
- Fallback if it doesn't: the polling relay.

---

## ADR-004 — Outbox, Debezium and Redpanda

**Context.** Writing a row and publishing an event separately ("dual writes") loses events when one of the two fails.

**Decision.**

- Every state change writes its event into an `outbox` table in the **same transaction**.
- **Debezium Server** reads committed outbox rows from the write-ahead log and publishes them to **Redpanda** (Kafka API), routed by event type and keyed by project id.
- A **TypeScript polling relay** with the identical topic and payload contract is the fallback. It is switched on by configuration.

**Consequences.**

- No lost events, and no events for rolled-back changes.
- Consumers must be idempotent, because delivery is at least once.
- Three extra stateful components (Redpanda, Debezium, a replication slot) must be monitored.

---

## ADR-005 — Temporal for durability, LangGraph.js for reasoning

**Context.** Some work waits for hours or days ("wait 48 hours for the client's answers, then draft a nudge"). Some work is a multi-step LLM graph needing checkpoints and human approval.

**Decision.**

- **Temporal** (TypeScript SDK) owns the durable, long-running workflows and timers:
  - the client loop;
  - follow-ups;
  - call wrap-up;
  - retention;
  - nightly evaluation.
- Each **agent run** (a LangGraph.js graph) executes as a Temporal **activity**, with its own checkpoints.

**Consequences.**

- Temporal gives retries, timeouts and a visibility UI. LangGraph gives typed graph state and interrupt points.
- The dividing line: Temporal decides _when and whether_ work happens; LangGraph decides _how an agent reasons_ within one run.

---

## ADR-006 — Live audio bypasses the bus

**Decision.** Browser audio frames travel over a WebSocket directly to the realtime gateway and its STT bridge. Only **final transcript segments** become events on Redpanda.

**Consequences.**

- The lowest possible latency.
- No large volume of short-lived audio data on the log.
- Audio is never needed for replaying the event history.

---

## ADR-007 — v1 stays live as "Quick analyse"

**Context.**

- The v1 tool (paste → result, nothing stored) works.
- The Round 2 deadline is fixed.
- v2 adds accounts and storage.

**Decision.**

- The v1 route (`/analyse`) stays as **Quick analyse**: anonymous, stateless, unchanged behaviour.
- v2 adds **Projects** behind sign-in.
- Quick analyse gains one button, "Save as project", which creates a project from the pasted text after sign-in.

**Consequences.**

- There is always a working demo path, even if a v2 service is down.
- Progress across rounds is visible: v1 is the base, v2 is the extension.

---

## ADR-008 — One segmentation implementation; evidence = (segment, span)

**Decision.**

- Every source becomes plain text with structure hints (pages, messages, speakers, timestamps, confidence).
- The TypeScript **segmenter** in `shared/core` turns that into segments, reusing the v1 sentence indexer.
- Evidence always points to `(segment id, start, end)`, relative to the segment text.
- Source-level positions are derived, never stored as the primary key of evidence.

**Consequences.**

- The guard runs per source exactly as v1 runs per request.
- Cross-source logic works on segment ids, never on raw character offsets across documents.

---

## ADR-009 — Contracts once, exported for Python

**Decision.**

- Zod schemas in `shared/contracts` are the single source of truth.
- A build step exports JSON Schema for the event payloads and extractor messages (check Zod's current JSON Schema export feature).
- Python data models are generated from that JSON Schema (check a current generator such as datamodel-code-generator).
- CI fails if the generated files are stale.

---

## ADR-010 — LLM gateway

**Context.** v1 switched from Gemini to Groq (`openai/gpt-oss-120b`) during the build. v2 adds several workloads with different latency and quality needs.

**Decision.**

- A provider-agnostic gateway package does:
  - model routing by workload;
  - structured output with validation and one repair retry;
  - a circuit breaker per model;
  - a fallback model, then rules-only;
  - token and cost accounting;
  - optional redaction of personal details.
- Groq remains the primary provider. Add one second provider as the fallback.
- Confirm every model name and limit on build day.

---

## ADR-011 — Human approval before anything reaches a client

**Decision.** Every outbound action is created as a _draft_ and requires an explicit approval by a workspace member:

- portal links;
- recap emails;
- follow-ups;
- change requests;
- proposals.

Agent graphs pause at an interrupt until approved.

---

## ADR-012 — Storing client data in project mode

**Context.** v1 rule 4 said nothing is stored. Projects cannot work without storage.

**Decision.**

- **Quick analyse** keeps the v1 rule: nothing stored.
- **Project mode** stores sources and derived data, with:
  - a visible notice;
  - a per-workspace retention setting;
  - call consent records;
  - audio deleted after transcription by default;
  - an audited hard delete.

Data-protection law (for example India's DPDP Act, 2023) should be reviewed for the real product; this record is a design requirement, not legal advice.

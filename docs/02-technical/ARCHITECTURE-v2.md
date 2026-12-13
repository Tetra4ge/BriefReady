# BriefReady v2 — System Architecture

**Status (revised 11 Dec after reviewing the built v1 codebase):** replaces the single-call architecture in `TRD.md` sections 1–5. The guard, rules, checklists and lexicon specs remain valid and are reused as engines inside this system.

**One line:** BriefReady v2 is an event-driven, multi-agent requirements platform. It follows a client project from the first vague message, through a live discovery call and the client's own answers, to a signed brief. It also watches for scope changes after sign-off. Every fact is backed by verified evidence from a named source.

> **Verify before building.** Provider names, model names, SDK options, free tiers, WebSocket limits and pricing change often. Every third-party detail in this document is a starting point, to be confirmed in that provider's current docs on build day.

---

## 1. Why this is not "a UI calling an API"

| A chatbot wrapper                 | BriefReady v2                                                                                                                              |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| One prompt, one answer, forgotten | Persistent projects: every source, item, question and brief version stored and versioned                                                   |
| Text in, text out                 | Five input channels: pasted text, files (PDF, DOCX, chat exports, screenshots), voice notes, **live calls**, and **client portal answers** |
| The model decides what is true    | The model proposes; deterministic engines decide. Every claim is tied to a character span or transcript timestamp, and verified            |
| Stops after giving questions      | Closes the loop: sends a portal link, ingests answers, re-verifies, moves items to Confirmed, re-plans questions, schedules follow-ups     |
| No awareness of change            | A scope sentinel compares every new message against the signed brief and raises change requests                                            |
| Synchronous request               | Event-driven pipeline: queues, idempotent workers, retries, dead-letter queue, real-time push to every open screen                         |
| Black box                         | Agent timeline and audit log: every agent step, tool call, guard action and model call is traced and visible                               |

---

## 2. System context

```text
                         ┌──────────────────────────────┐
  Freelancer (browser) ──►        Web app (Next.js)     │◄── Realtime updates (WebSocket)
                         └──────────────┬───────────────┘
                                        │ HTTPS (REST) + WebSocket
  Client (browser) ── portal link ──────┤
                                        ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                               BACKEND PLATFORM                               │
│                                                                              │
│  API service ──► Postgres (+ outbox) ──► Debezium (CDC) ──► Event bus (Redpanda)
│      │                                                         │             │
│      │                ┌────────────────────────────────────────┼───────────┐ │
│      ▼                ▼                ▼               ▼       ▼           │ │
│  Realtime gateway   Ingest workers   Agent runtime   Notifier  Temporal    │ │
│  (audio + push)     (parse, OCR,     (LangGraph      (email,   (follow-ups,│ │
│      │               transcribe)      state machine)  links)    expiry)    │ │
│      ▼                                     │                               │ │
│  STT bridge ──► streaming STT provider     ├──► LLM gateway ──► LLM providers
│                                            └──► Engines (guard, rules,     │ │
│                                                 gaps, ranker, composer)    │ │
│                └───────────────────────────────────────────────────────────┘ │
│  Object storage (files, audio)  ·  pgvector (semantic memory)  ·  Telemetry   │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Services

Each service is a separately deployable container with its own health check. The existing v1 engines (text, rules, guard, gaps, questions, composers, contracts) move into one shared TypeScript package, `@briefready/core`, used by the web app, the API and the workers, so the logic stays written once and keeps its ~280 tests. Python is used only in the ingest extractor, where its document, OCR and audio libraries are the best fit. See `decisions-v2.md` ADR-001 and `codebase-structure-v2.md`.

| #   | Service                                  | Runtime                                                                                                                               | Responsibility                                                                                                                                                                                         | Scales by                      |
| --- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ |
| S1  | **Web app**                              | Next.js (Vercel)                                                                                                                      | UI, auth session, server-rendered pages, portal pages                                                                                                                                                  | Platform                       |
| S2  | **API service**                          | Node.js (TypeScript), Fastify                                                                                                         | REST API, authentication, authorisation, validation, rate limits; writes state and outbox events in one transaction                                                                                    | Instances                      |
| S3  | **Event relay**                          | Debezium Server (change data capture) with the Outbox Event Router; fallback: a TypeScript polling relay with the same event contract | Streams new outbox rows from the Postgres write-ahead log into Redpanda topics, routed by event type and keyed by project id                                                                           | One connector per database     |
| S4  | **Realtime gateway**                     | Node.js (TypeScript), WebSocket server                                                                                                | Two jobs: (a) receives live-call audio and forwards it to the STT bridge; (b) pushes domain events to subscribed browser sessions                                                                      | Instances with sticky sessions |
| S5  | **STT bridge**                           | TypeScript module inside the realtime gateway                                                                                         | One streaming session per call channel to the speech-to-text provider; turns interim and final results into transcript segments                                                                        | Per call                       |
| S6  | **Ingest workers**                       | Python extractor + TypeScript segmenter                                                                                               | Parse PDF and DOCX; parse WhatsApp and email exports; OCR screenshots; transcribe uploaded audio; split into segments; store files                                                                     | Queue depth                    |
| S7  | **Agent runtime**                        | TypeScript, Temporal workers running LangGraph.js graphs                                                                              | Runs the agent graphs (section 6), with checkpoints in Postgres, human-approval interrupts and retries                                                                                                 | Queue depth                    |
| S8  | **LLM gateway**                          | TypeScript package used by S7 and S4                                                                                                  | Model routing, structured output, schema validation, retries, circuit breaker, fallback model, token and cost accounting, PII redaction                                                                | —                              |
| S9  | **Notifier**                             | TypeScript Temporal activity + event consumer                                                                                         | Sends email (portal links, recaps, follow-up drafts once approved); signs portal links                                                                                                                 | Queue depth                    |
| S10 | **Scheduler and long-running workflows** | Temporal (server + TypeScript workers)                                                                                                | Durable timers and workflows: "wait for client answers, nudge after 48 h", portal link expiry, retention deletion, nightly evaluation, call wrap-up. Survives restarts and retries steps automatically | Temporal workers by task queue |
| S11 | **Evaluation service**                   | TypeScript runner (extends the existing `eval/`) + CI job                                                                             | Offline evaluation on the labelled dataset; publishes the metrics the Trust page reads                                                                                                                 | CI                             |

Technology choices are starting points; confirm the current versions and limits:

- **Database:** Postgres with the `pgvector` extension, managed through Supabase or Neon.
- **Event bus:** Redpanda (Kafka API). See section 3.1 for the full technology map.
- **Storage:** S3-compatible object storage (Supabase Storage or Cloudflare R2).
- **Hosting:** web on Vercel; backend containers on Railway, Render or Fly.io. Long-lived WebSockets need a container host, not serverless functions.
- **Local development:** everything runs with one Docker Compose file.

### 3.1 Technology by component (best fit for each job)

| Job                                        | Technology                                                                                                     | Why this one                                                                                                                                                                    | Not this, because                                                                                                                      |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Event bus (domain events between services) | **Redpanda** (Kafka API)                                                                                       | Kafka-compatible, so standard Kafka clients and tools work; runs as a single container locally; replayable, ordered per partition (partition key = project id), consumer groups | Redis Streams works but is less standard for event sourcing and replay; full Apache Kafka is heavier to run locally                    |
| Outbox relay                               | **Debezium Server** with the Outbox Event Router                                                               | Reads committed rows straight from the Postgres write-ahead log, so the relay never polls and never publishes a rolled-back change                                              | A polling worker is simpler but adds delay and load; it is kept only as the fallback                                                   |
| Scheduler, timers, long waits              | **Temporal**                                                                                                   | Durable workflows: a "wait 48 h for the client" step survives deploys and crashes; built-in retries, timeouts and visibility UI                                                 | Kafka has no native delayed delivery; cron jobs lose state on restart                                                                  |
| Agent orchestration (inside a run)         | **LangGraph**                                                                                                  | Typed state, checkpoints, human-approval interrupts for LLM graphs                                                                                                              | Temporal handles durable steps between runs; LangGraph handles the reasoning graph within a run. Each graph run is a Temporal activity |
| Live audio path                            | **Direct WebSocket → STT bridge** (no bus)                                                                     | Lowest latency; audio frames are too frequent and short-lived for a log                                                                                                         | Pushing raw audio through Redpanda adds latency and storage for no benefit. Only _final_ transcript segments are published as events   |
| Push to browsers                           | **WebSocket gateway** + **Redis pub/sub** fan-out                                                              | The gateway consumes Redpanda events and fans them out to every instance holding a user's socket                                                                                | Browsers cannot consume Kafka topics directly                                                                                          |
| Primary database                           | **Postgres** + **pgvector** (Supabase)                                                                         | Relational integrity, row-level security, triggers, vectors in the same transaction                                                                                             | A separate vector database adds a sync problem at this scale                                                                           |
| Cache, rate limits, presence               | **Redis**                                                                                                      | Fast ephemeral state                                                                                                                                                            | —                                                                                                                                      |
| Object storage                             | **S3-compatible** (Supabase Storage or Cloudflare R2)                                                          | Files and call audio, pre-signed uploads                                                                                                                                        | —                                                                                                                                      |
| API, realtime and workers                  | **Node.js + TypeScript** (Fastify for HTTP)                                                                    | Reuses the existing TypeScript engines and tests unchanged; Temporal and LangGraph both have TypeScript SDKs                                                                    | Rewriting the guard in Python would create two implementations of the truth                                                            |
| Document, OCR and audio extraction         | **Python** (a queue consumer, no web server)                                                                   | Best libraries for PDF, DOCX, OCR and audio                                                                                                                                     | Extraction only: segmentation and every rule stay in the TypeScript core                                                               |
| Frontend                                   | **Next.js** on Vercel                                                                                          | Already planned                                                                                                                                                                 | —                                                                                                                                      |
| Observability                              | **OpenTelemetry** → Grafana stack (or a hosted equivalent); **Langfuse** for LLM traces; **Sentry** for errors | One trace from API to topic to worker to model call                                                                                                                             | —                                                                                                                                      |

**Topic design (Redpanda):**

- one topic per event family (`sources`, `calls`, `items`, `questions`, `briefs`, `notifications`);
- key = project id, so one project's events stay in order;
- a dead-letter topic per family;
- event schemas versioned, and validated on produce and consume (a schema registry can be added later; check Redpanda's built-in schema registry support).

**Operational honesty:**

- Redpanda, Debezium and Temporal add three stateful systems. All three run in the local Docker Compose file, so the whole platform starts with one command.
- Each has a fallback that keeps the same contracts:
  - a polling relay instead of Debezium;
  - Temporal's local dev server instead of a hosted cluster.
- **Debezium needs Postgres logical replication** (write-ahead log level `logical` and a replication slot). Confirm your Postgres host allows it before relying on it.
- Monitor replication-slot lag: an unconsumed slot makes the database keep write-ahead log files and grow its disk use.
- **Hosted options and free credits change.** At the time of writing, Redpanda Cloud and Temporal Cloud both offer trial credits; confirm the current terms before depending on them during judging.

---

## 4. Domain model

### 4.1 Core entities

| Entity        | Key fields                                                                                                                                            | Notes                                                   |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Workspace     | id, name, plan                                                                                                                                        | Tenant boundary; every row below carries `workspace_id` |
| Member        | workspace, user, role (owner, editor, viewer)                                                                                                         | Authorisation                                           |
| Client        | workspace, display name, contact email (optional)                                                                                                     | Contact details are encrypted at the column level       |
| Project       | workspace, client, title, status (discovery, awaiting client, ready, signed, in delivery, closed), project types, active checklist                    | State machine in section 7.1                            |
| Source        | project, kind (message, file, voice note, call, portal answer, email), origin metadata, received at, status (pending, ingested, failed), content hash | Immutable after ingest                                  |
| Segment       | source, index, text, speaker (you, client, unknown), start and end time (calls and audio), char offsets within source                                 | The unit of evidence                                    |
| Item          | project, slot, label, summary, reason, origin (model, rule, checklist, user), current version                                                         | One row per decision finding                            |
| ItemVersion   | item, label, summary, changed by (agent or user), cause event id                                                                                      | Full history; "why did this change?"                    |
| Evidence      | item version, segment, start, end, quote, match method (exact, normalised, trimmed), verified at                                                      | Spans are relative to the segment                       |
| RuleHit       | segment, kind, term, span, slot, severity, dismissed                                                                                                  | From the rules engine                                   |
| Tension       | project, rule id, evidence pair, status (open, resolved)                                                                                              |                                                         |
| Question      | project, slot or tension, text, text source, score, tier, status (draft, approved, sent, answered, dismissed), asked via (portal, call, manual)       |                                                         |
| PortalLink    | project, token hash, question set, expires at, opened at, submitted at                                                                                | The plain token is never stored                         |
| PortalAnswer  | portal link, question, answer text                                                                                                                    | Each answer also becomes a Source                       |
| BriefVersion  | project, number, status (draft, sent, signed, superseded), snapshot, signed by, signed at, content hash                                               | Immutable once signed                                   |
| ChangeRequest | project, against brief version, kind (addition, removal, change, clarification), evidence, impact note, status (open, accepted, rejected)             | From the scope sentinel                                 |
| Call          | project, started at, ended at, consent recorded at, channels, provider, status                                                                        |                                                         |
| AgentRun      | project, graph name, trigger event, status, started at, finished at, cost and tokens, checkpoint ref                                                  |                                                         |
| AgentStep     | run, node, input digest, output digest, duration, tool calls, guard actions                                                                           | Feeds the agent timeline                                |
| AuditEvent    | actor, action, entity, before and after digests, at                                                                                                   | Append-only                                             |
| Outbox        | id, aggregate, event type, payload, created at, published at                                                                                          | Transactional outbox                                    |
| Embedding     | workspace, entity type, entity id, vector, model                                                                                                      | Semantic memory (section 9)                             |

### 4.2 Integrity rules enforced in the database

- **Row-level security** on every table, keyed by workspace membership. The portal uses a separate, narrowly scoped role.
- **Signed brief versions** cannot be updated (enforced by a trigger). Changes create a new version or a change request.
- **Evidence** must reference a segment of a source in the same project (foreign key plus a check through a trigger).
- **Uniqueness:** one active item per (project, slot, evidence fingerprint), so repeated events cannot create duplicates.
- **Idempotency keys:** on Source (content hash) and on every event consumer.

---

## 5. Event-driven pipeline

### 5.1 Event catalogue

| Event                              | Producer                        | Main consumers                                       |
| ---------------------------------- | ------------------------------- | ---------------------------------------------------- |
| `source.created`                   | API, portal, call end           | Ingest workers                                       |
| `source.ingested` (segments ready) | Ingest workers                  | Agent runtime (analysis graph)                       |
| `call.segment.final`               | STT bridge                      | Agent runtime (live coach graph), Realtime push      |
| `analysis.completed`               | Agent runtime                   | Realtime push, Notifier (optional)                   |
| `items.changed`                    | Agent runtime, API (user edits) | Question planner, Brief composer, Realtime push      |
| `questions.replanned`              | Agent runtime                   | Realtime push                                        |
| `portal.submitted`                 | API (portal)                    | Creates Source → pipeline restarts for those answers |
| `brief.signed`                     | API                             | Scope sentinel arming, Notifier                      |
| `changerequest.raised`             | Scope sentinel                  | Realtime push, Notifier                              |
| `followup.due`                     | Scheduler                       | Agent runtime (follow-up drafter)                    |

### 5.2 Delivery guarantees

1. **Transactional outbox:** a state change and its event are written in one database transaction. The event relay publishes them afterwards, so no event is lost and no event is published for a rolled-back change.
2. **At-least-once delivery** through Redpanda consumer groups, with offsets committed only after processing. **Every consumer is idempotent**: it records processed event ids and skips repeats.
3. **Retries** with exponential backoff and jitter. After five failures, the event moves to a **dead-letter stream**. An admin page lists dead letters with a replay button.
4. **Ordering:** events for one project are processed in order, because the stream is partitioned by project id. Different projects are processed in parallel.
5. **Back-pressure:** if the agent queue is long, live-call extraction drops to a lower frequency rather than lagging behind.

### 5.3 Flow: a new message arrives

```text
User pastes a message
 → API: validate, store Source (pending), write outbox "source.created"            [1 transaction]
 → Relay publishes → Ingest worker: normalise, segment, rules pre-pass, store Segments + RuleHits
 → "source.ingested" → Agent runtime: analysis graph (section 6.2)
     intake → extract → GUARD → reconcile against existing items → gaps → tensions → plan questions
 → writes ItemVersions, Evidence, Questions, AgentSteps; outbox "items.changed", "questions.replanned"
 → Realtime gateway pushes diffs → every open screen updates without reload
```

---

## 6. Agent system

### 6.1 Principles

- **Graphs, not free-roaming agents.** Each workflow is a state machine (LangGraph) with typed state, explicit nodes and explicit edges. Agents are LLM nodes with a narrow job and a strict output schema.
- **Code nodes hold the truth.** Guard, rules, gap engine, ranker and composer are deterministic code nodes. An LLM node can never write a label straight to the database; its output must pass through the guard node first.
- **Checkpointing:** graph state is saved after every node, so a crashed worker resumes where it stopped.
- **Human-in-the-loop interrupts:** nothing is sent to a client (portal link, recap, follow-up, change request) without an explicit approval click. The graph pauses at an interrupt node until then.
- **Bounded tools:** agents call only listed tools (search project memory, read segments, read signed brief). They have no shell, no web access, and no other projects.

### 6.2 Graph 1: Source analysis (runs per ingested source)

| Node                | Type                    | Does                                                                                                                                                                                                                                                             | Output                           |
| ------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Intake router       | LLM (small) + rules     | Classifies the source (new request, reply, change, chit-chat), detects project types, language                                                                                                                                                                   | Route + types                    |
| Extractor           | LLM                     | Evidence-first extraction over the new segments only, with existing open slots as context                                                                                                                                                                        | Proposed findings                |
| Guard               | Code                    | G1–G7 over the proposals, with spans resolved inside segments                                                                                                                                                                                                    | Verified findings + guard report |
| Reconciler          | LLM + code              | Compares verified findings with existing items: **confirms** (adds evidence), **resolves** (Unclear to Confirmed if evidence is concrete and passes G2 and G3), **contradicts** (raises a tension), **changes** (raises a change request if the brief is signed) | Item transitions                 |
| Gap analyst         | Code                    | Coverage of active slots, rule-hit coverage                                                                                                                                                                                                                      | Missing and Unclear items        |
| Consistency checker | Code                    | Tension rules T1–T4 across **all** sources, not just this one                                                                                                                                                                                                    | Tensions                         |
| Question planner    | LLM writes + code ranks | Writes or refreshes questions for open slots; ranks them; retires answered ones                                                                                                                                                                                  | Ranked questions                 |
| Brief composer      | Code                    | Recomposes the draft brief from Confirmed items                                                                                                                                                                                                                  | Draft BriefVersion               |

**Reconciler safety rule:** a transition to Confirmed requires new verified evidence that passes G2 and G3 on its own. The reconciler can propose; the guard decides.

### 6.3 Graph 2: Live call coach (runs during a call)

| Node           | Type               | Trigger                                            | Does                                                                                                                      |
| -------------- | ------------------ | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Window builder | Code               | Every final transcript segment                     | Keeps a rolling window of the last N segments plus the open-slot list                                                     |
| Live extractor | LLM (fast tier)    | Every 3 final segments or 15 s, whichever is first | Proposes findings with quotes from the window                                                                             |
| Guard          | Code               | After extraction                                   | Verifies quotes against transcript segments; attaches timestamps                                                          |
| Radar updater  | Code               | After guard                                        | Updates slot states; emits radar diff events                                                                              |
| Coach          | Code + LLM         | After radar update                                 | Picks the highest-ranked open question that has not been asked yet. The LLM may rephrase it for speech (at most 20 words) |
| Asked detector | Code + LLM (small) | On freelancer segments                             | Detects when the freelancer asked a suggested question, and marks it "asked on call"                                      |
| Call wrap-up   | LLM + code         | On call end                                        | Full-transcript reconciliation pass, recap draft, remaining questions, portal link draft (all awaiting approval)          |

### 6.4 Graph 3: Client loop (portal and follow-ups)

1. The freelancer approves questions, and a **portal link** is created (signed token, expiry, question set).
2. The client opens the link and answers. Each answer becomes a Source with speaker "client" and goes through Graph 1.
3. Items move to Confirmed when the answer passes the guard. Readiness updates live.
4. If the questions stay unanswered past the follow-up delay, the scheduler emits `followup.due`. The **follow-up drafter** writes a polite nudge containing only the still-open Ask-first questions, which waits for approval.

### 6.5 Graph 4: Scope sentinel (after sign-off)

1. Triggered for every new Source on a project with a signed brief.
2. The reconciler classifies each verified finding against the signed snapshot:
   - **clarification**: same scope, more detail;
   - **addition**: new deliverable, page or feature;
   - **removal**;
   - **change**: a different value for a signed field, such as deadline or budget.
3. Additions, removals and changes create a **ChangeRequest**. It cites the new evidence and the signed field it affects, and carries an impact note.
4. The freelancer accepts or rejects. Accepting creates a new BriefVersion draft, which needs a new sign-off.

### 6.6 Graph 5: Proposal drafter (on demand, after readiness passes a threshold)

- Builds a phased scope from Confirmed items only.
- **Optional estimate:** uses semantic memory (section 9) to find the freelancer's own similar past projects and their recorded effort. It shows a range with the explanation "based on N of your past projects". With no history, it says "no estimate: not enough past projects" and never invents numbers.
- Output: a proposal document draft. Export to PDF goes through the existing composer.

### 6.7 Model routing (LLM gateway)

| Workload                                      | Tier                             | Reason                              |
| --------------------------------------------- | -------------------------------- | ----------------------------------- |
| Live extractor, intake router, asked detector | Fast / low-latency tier          | Real-time budget                    |
| Extractor, question planner                   | Standard tier                    | Quality on long text                |
| Reconciler, scope sentinel                    | Strongest affordable tier        | Comparisons have the highest stakes |
| Fallback (any tier failing)                   | Alternate model, then rules-only | Never a dead end                    |

The gateway also handles:

- schema-constrained output, with validation and one repair retry;
- a circuit breaker per model (open after repeated failures, half-open probes);
- token and cost accounting per AgentRun;
- optional **PII redaction** before sending text out. Phone numbers, emails and names from the Client record are replaced with placeholders and restored afterwards. Quotes are verified against the original text, so this does not affect the guard.

---

## 7. State machines

### 7.1 Project

```text
discovery ──(questions sent)──► awaiting client ──(answers ingested)──► discovery
discovery ──(readiness ≥ threshold, user marks ready)──► ready
ready ──(brief sent)──► awaiting signature ──(client signs in portal)──► signed
signed ──(change request accepted)──► ready (new brief version)
signed ──(user starts work)──► in delivery ──► closed
```

### 7.2 Item label transitions (who may do what)

| From → To                     | Agent (with guard)                                | User                            |
| ----------------------------- | ------------------------------------------------- | ------------------------------- |
| Missing → Unclear             | Yes (verified mention)                            | Yes                             |
| Missing / Unclear → Confirmed | Only with new verified evidence passing G2 and G3 | Yes (marked "confirmed by you") |
| Confirmed → Unclear           | Yes (contradiction or new vague evidence)         | Yes                             |
| Any → removed                 | Guard only (invalid evidence)                     | Yes (hide)                      |

### 7.3 Question

draft → approved → sent (portal, email or asked on call) → answered (linked to the answering Source) or dismissed.

---

## 8. Real-time live call design

### 8.1 Audio capture (browser)

- **Two channels:**
  - **Freelancer:** the microphone, captured with the browser's media devices API.
  - **Client:** the meeting tab's audio, captured by sharing a browser tab with audio (supported in Chromium-based browsers; confirm current support for each browser and OS).
- **Speakers come free.** Because the channels are separate, the system knows who spoke without speaker diarization.
- **Audio format:** an audio worklet converts each channel to 16 kHz mono 16-bit PCM and sends small frames (about 100 ms each) over one WebSocket, tagged by channel. Confirm the STT provider's expected format.
- **Works with any meeting tool in a browser tab** (Google Meet, Zoom web, Teams web). For desktop meeting apps, the fallback is the microphone channel only, with diarization from the STT provider if available.
- **Consent first.** Before capture starts, a consent step is shown. The freelancer confirms the client agreed to transcription, and the consent time is stored on the Call.

### 8.2 Streaming path

```text
Browser (2 channels) ──WS──► Realtime gateway ──► STT bridge ──► STT provider (streaming)
                                                     │  interim results → push to browser as live captions
                                                     └  final results  → Segment rows + "call.segment.final"
                                                                            → Live coach graph (6.3)
                                                                            → radar diff → push to browser
```

### 8.3 Latency budget (design targets, to be measured)

| Stage                              | Target                                                                  |
| ---------------------------------- | ----------------------------------------------------------------------- |
| Speech to final transcript segment | about 1–2 s (provider-dependent)                                        |
| Window trigger                     | up to 15 s by design (batching saves cost)                              |
| Live extraction call               | under 3 s on the fast tier                                              |
| Guard + radar update + push        | under 200 ms                                                            |
| **Speech to radar update**         | **under 20 s at worst, typically a few seconds after the batch closes** |

These are targets for design, not measurements. Publish the measured values on the Trust page.

### 8.4 Resilience

- WebSocket heartbeat and automatic reconnect with resume. Frames are buffered for up to 10 s client-side during a reconnect.
- If the STT provider fails, the bridge switches to a backup provider if one is configured. Otherwise the browser records locally, and the audio is uploaded on call end for batch transcription.
- If the LLM is slow, the radar shows "catching up" and processes the backlog in larger windows.

### 8.5 STT provider options (verify on build day)

| Option                        | Why consider it                                                                    |
| ----------------------------- | ---------------------------------------------------------------------------------- |
| Gemini Live API transcription | One provider for speech and language                                               |
| Sarvam speech-to-text         | Advertises code-mixed Indian-language support (Hinglish, Tanglish) and diarization |
| Deepgram streaming            | Mature streaming API; free starting credit at the time of writing                  |

Choose one primary and one backup behind the STT bridge's adapter interface.

---

## 9. Semantic project memory

- **Embeddings** are made for:
  - segments;
  - Confirmed items;
  - signed brief snapshots;
  - closed projects' recorded effort (entered by the freelancer).
- **Uses:**
  - **Ask your project:** "what did the client say about payments?" returns matching segments with sources and timestamps. This is retrieval only: answers are quotes, not generated claims.
  - **Similar past projects** for the proposal estimate (6.6).
  - **Duplicate-source detection:** the same message pasted twice is recognised by content hash and near-duplicate similarity.
- Stored in Postgres with `pgvector`. Each workspace is isolated by row-level security. The embedding model is set by configuration.

---

## 10. Security and privacy

| Area                      | Measure                                                                                                                                                                                        |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication            | Managed auth (Supabase Auth or equivalent) with email magic link and Google sign-in; short-lived access tokens verified by the API                                                             |
| Authorisation             | Role checks in the API plus Postgres row-level security as a second line                                                                                                                       |
| Client portal             | Unguessable signed token (only its hash stored), expiry, single project, question-scoped writes, rate-limited, no login needed                                                                 |
| Data at rest              | Provider encryption; column-level encryption for client contact fields                                                                                                                         |
| Data in transit           | TLS everywhere, including WebSockets                                                                                                                                                           |
| Data sent to AI providers | Minimum necessary; optional PII redaction; provider and model listed in the privacy page                                                                                                       |
| Retention                 | Per-workspace setting. Call audio is deleted after transcription by default; transcripts and sources are kept until the project is deleted, or for N days. Hard delete cascades and is audited |
| Consent                   | Recorded per call; the portal shows a privacy notice to the client                                                                                                                             |
| Abuse                     | Rate limits per user, per IP and per portal token; upload size and type limits; malware-safe parsing (no macros, no external fetches during parsing)                                           |
| Prompt injection          | Sources are treated as data, with delimited input and schema-bound output, and the guard enforces truth. Agents have no tools that act externally without human approval                       |
| Secrets                   | Held only in the host's secret store; never in the client bundle (CI check)                                                                                                                    |
| Audit                     | Append-only audit log of every state change and every outbound message                                                                                                                         |

Legal note: consent and data-protection obligations (for example India's DPDP Act, 2023) apply to call recording and personal data. Treat this as a design requirement to review, not legal advice.

---

## 11. Reliability and observability

- **Health checks:**
  - liveness and readiness for each service;
  - a `/status` page showing the queue depth, dead letters, provider circuit-breaker states and the last evaluation run.
- **Degradation ladder:**
  1. primary model;
  2. fallback model;
  3. rules-only engines.

  Live call: primary STT, then backup STT, then local recording with batch transcription. Every downgrade is visible in the UI.

- **Tracing:**
  - OpenTelemetry traces span from the API request to the event, the worker, the agent nodes and the model call;
  - an LLM tracing tool (for example Langfuse; check its current hosting options) records prompts, outputs and cost per AgentRun.

  Traces never include raw client text when redaction is on.

- **Errors:** error tracking (for example Sentry) on web and backend.
- **Metrics:**
  - per-stage latency;
  - queue depth;
  - guard action counts;
  - model cost per project;
  - live-call speech-to-radar latency.
- **Agent timeline UI:** the AgentRun and AgentStep tables are rendered as a timeline on each project. It shows each node, its duration, the guard actions and the cost. This is the judges' window into the system.

---

## 12. API surface (summary)

| Group           | Endpoints (described, not specified as code)                                                               |
| --------------- | ---------------------------------------------------------------------------------------------------------- |
| Projects        | Create, list, get, update status, delete                                                                   |
| Sources         | Add message; upload file (pre-signed upload, then confirm); list; get segments                             |
| Items           | List with evidence; override label; add assumption; history of an item                                     |
| Questions       | List ranked; edit; approve; mark asked; dismiss                                                            |
| Portal          | Create link (from approved questions); public get (token); public submit (token)                           |
| Briefs          | Get draft; create version; send for signature; sign (portal); list versions; diff two versions             |
| Change requests | List; accept; reject                                                                                       |
| Calls           | Start (returns WebSocket ticket); end; get transcript; get recap                                           |
| Memory          | Search project memory                                                                                      |
| Agent runs      | List runs and steps for a project                                                                          |
| Admin           | Dead letters list and replay; status                                                                       |
| Realtime        | One WebSocket per session: subscribe to project channels; call audio sub-channel with a short-lived ticket |

All responses use the shapes in an updated `data-contracts.md`. Errors use one envelope with a stable code and a trace id.

---

## 13. Frontend architecture (changes from v1)

- **Routes:**
  - projects dashboard;
  - project workspace (Review, Questions, Brief, Checklist, Sources, Timeline);
  - live call screen;
  - versions and change requests;
  - client portal (public);
  - Trust page;
  - status page.
- **Data layer:** a server-state library (for example TanStack Query) for REST data, plus a realtime client that applies pushed diffs to the cache. No page reloads.
- **Live call screen:**
  - live captions in two colours (you and client);
  - a decision radar (all active slots as tiles turning green, amber or red as evidence arrives);
  - an "Ask next" coach card;
  - a "catching up" indicator;
  - an end-call button leading to the recap.
- **Evidence viewer:** works across sources. Clicking evidence opens the source at the right segment. For calls, it jumps to the timestamp and plays the snippet, if audio is retained.
- **Brief diff view:** a side-by-side comparison of two brief versions, with change-request links.

---

## 14. Deployment topology

| Component                                        | Hosting                                                                    | Notes                                                                                                 |
| ------------------------------------------------ | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Web app                                          | Vercel                                                                     | Preview deploys per pull request                                                                      |
| API, realtime gateway, workers, relay, scheduler | One container image, different start commands, on a container host         | Realtime needs long-lived connections and sticky routing                                              |
| Postgres + pgvector + auth + storage             | Supabase (or Neon + separate auth and storage)                             | Migrations through a migration tool in CI                                                             |
| Redpanda                                         | Docker locally; Redpanda Cloud Serverless in the cloud                     | Event bus (Kafka API)                                                                                 |
| Debezium Server                                  | Container next to the backend                                              | Outbox change data capture into Redpanda                                                              |
| Temporal                                         | Dev server locally; Temporal Cloud or a self-hosted container in the cloud | Durable workflows and timers                                                                          |
| Redis                                            | Managed Redis                                                              | Realtime fan-out between gateway instances, rate limits, presence, cache                              |
| Telemetry                                        | Hosted tracing and error tools                                             | Free tiers where available                                                                            |
| CI/CD                                            | GitHub Actions                                                             | Lint, type-check, unit, integration (Docker Compose services), evaluation smoke, build images, deploy |

**Environments:** local (Compose), preview (per pull request; web only, pointing at a staging backend), staging, production.

---

## 15. Testing strategy (additions to `test-plan.md`)

- **Contract tests:** every event payload is validated against its schema at both producer and consumer.
- **Idempotency tests:** deliver each event twice; the database state is identical.
- **Chaos tests:**
  - kill a worker mid-graph and check it resumes from the checkpoint;
  - make the LLM fail and check the fallback;
  - make the STT fail and check the backup or local recording.
- **Live-call replay tests:** recorded audio fixtures are streamed at real-time speed through the gateway. Assert the final radar state and the latency percentiles.
- **Portal security tests:** expired token, reused token, wrong project, rate limit.
- **Scope sentinel fixtures:** a signed brief plus follow-up messages with known classifications (addition, change, clarification).
- **Load test:** at least 20 concurrent analyses and 3 concurrent live calls on staging. Record the results.

---

## 16. What to build when (fixed Round 2 deadline: Sun 13 Dec, 10:00 IST)

The architecture is complete; the delivery is tiered so a **working spine always exists**.

| Tier                                 | Contents                                                                                                                                                                                                                                                                                     | Target                                 |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| **T1 — Platform spine**              | Postgres schema with RLS, auth, projects, sources (message + file), ingest worker, outbox + Debezium + Redpanda (polling relay as fallback), analysis graph (intake, extractor, guard, reconciler, gaps, planner, composer), realtime push, agent timeline, Docker Compose, deployed backend | **Round 2 (must)**                     |
| **T2 — Client loop**                 | Portal links, portal answers as sources, readiness updates live, approval interrupts, notifier email                                                                                                                                                                                         | **Round 2 (must)**                     |
| **T3 — Live call**                   | Two-channel capture, STT bridge, live coach graph, radar, recap                                                                                                                                                                                                                              | Round 2 stretch; Round 3 improvement 1 |
| **T4 — Sign-off and scope sentinel** | Brief versions, portal signature, change requests, diff view                                                                                                                                                                                                                                 | Round 3 improvement 2                  |
| **T5 — Memory and proposal**         | pgvector memory search, proposal drafter with honest estimate, Hinglish STT option                                                                                                                                                                                                           | Round 3 improvement 3                  |
| **T6 — Hardening**                   | Chaos tests, load test, status page, dead-letter replay UI, Trust page metrics including live latency                                                                                                                                                                                        | Continuous                             |

The three improvements named in the Round 2 PDF should be T3, T4 and T5. That puts the most ambitious work in Round 3, where judges score "improvement across rounds".

---

## 17. Mapping to the judging criteria

| Criterion (Round 3 list on Unstop)   | Where it is shown                                                                                                                    |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Product functionality                | Full loop: message → analysis → portal → answers → signed brief → change requests; live call                                         |
| Technical implementation             | Event-driven services, outbox, idempotent workers, agent graphs with checkpoints, deterministic guard, real-time audio pipeline, RLS |
| Originality                          | Verified-evidence requirements engine; two-channel live call coach; scope sentinel against a signed brief                            |
| User experience                      | Live radar, coach card, one-click evidence, portal for clients with no login                                                         |
| Improvement across rounds            | Tiered roadmap; Round 3 delivers T3–T5 as named improvements                                                                         |
| Completion and reliability           | Degradation ladder, chaos and replay tests, status page, measured metrics                                                            |
| Practical value and future potential | Saves freelancers and agencies the clarification cycle; prevents scope disputes; clear path to integrations (email inbox, CRM)       |

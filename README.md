<div align="center">

# BriefReady

### _Turn vague, multi-source client requests into a clear, evidence-backed brief — without guessing._

**Receipts, not guesses.** Nothing becomes a fact unless the client said it.

<!-- Core Stack Icons -->

[![Next.js](https://img.shields.io/badge/Next.js-16.5.1-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.3.1-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9.3-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Fastify](https://img.shields.io/badge/Fastify-5.12.9-000000?style=for-the-badge&logo=fastify&logoColor=white)](https://fastify.dev/)
[![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://www.python.org/)
[![Groq](https://img.shields.io/badge/Groq-gpt--oss--120b%20%2F%20Whisper-F55036?style=for-the-badge&logo=openai&logoColor=white)](https://groq.com/)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20RLS-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![Redpanda](https://img.shields.io/badge/Redpanda-Kafka_API-E2401B?style=for-the-badge&logo=apachekafka&logoColor=white)](https://redpanda.com/)
[![Temporal](https://img.shields.io/badge/Temporal-Workflows-141414?style=for-the-badge&logo=temporal&logoColor=white)](https://temporal.io/)
[![Turborepo](https://img.shields.io/badge/Turborepo-Monorepo-EF4444?style=for-the-badge&logo=turborepo&logoColor=white)](https://turbo.build/)
[![License: MIT](https://img.shields.io/badge/License-MIT-F5B700?style=for-the-badge)](LICENSE)

[Docs Home](docs/README.md) · [Architecture](docs/architecture.md) · [Assumption Guard](docs/assumption-guard.md) · [Local Dev](docs/local-development.md) · [Evaluation](docs/evaluation.md) · [Limitations](docs/limitations.md) · [Disclosures](docs/disclosures.md) · [Round 2 Progress](docs/round-2-progress.md)

</div>

---

## Table of Contents

- [1. Try It in 30 Seconds](#1-try-it-in-30-seconds)
- [2. Problem, Vision & Core Principle](#2-problem-vision--core-principle)
- [3. Complete Technology Stack (Icons & Matrix)](#3-complete-technology-stack-icons--matrix)
- [4. High-Level v2 Platform Architecture](#4-high-level-v2-platform-architecture)
- [5. Multi-Source Ingestion & Event Backbone](#5-multi-source-ingestion--event-backbone)
- [6. Temporal Debounced Analysis & LLM Gateway](#6-temporal-debounced-analysis--llm-gateway)
- [7. The 10-Node Agent Analysis Graph](#7-the-10-node-agent-analysis-graph)
- [8. Assumption Guard (G1–G10) & Reconciler (R1–R6)](#8-assumption-guard-g1g10--reconciler-r1r6)
- [9. Quick Analyse (v1) User Flow & Workspace UI](#9-quick-analyse-v1-user-flow--workspace-ui)
- [10. Redpanda Topics, Security, Privacy & Performance](#10-redpanda-topics-security-privacy--performance)
- [11. The Three Named Improvements & Metrics](#11-the-three-named-improvements--metrics)
- [12. Monorepo Structure](#12-monorepo-structure)
- [13. Getting Started (Run Locally)](#13-getting-started-run-locally)
- [14. Phase Roadmap & Implementation Status](#14-phase-roadmap--implementation-status)
- [15. Complete Documentation Map](#15-complete-documentation-map)
- [16. License](#16-license)

---

## 1. Try It in 30 Seconds

1. Run **Quick Analyse** (`npm run dev:web` — no Docker required) and open `http://localhost:3000`.
2. Click **See the guard catch a fake quote** to watch four planted mistakes get caught in the built-in Guard Demo.
3. Or open **Analyse a request** (`/analyse`), select one of the **7 example requests** (or paste your own), and click **Analyse request**.
4. Open the **Guard** badge to inspect every verification action, then copy ranked questions from the **Questions** tab.

Without a `GROQ_API_KEY`, BriefReady automatically degrades to deterministic **rules-only mode** and announces it clearly on screen.

| Workspace (Two-Way Highlighting & Findings)                            | Guard Report (Four Caught Mistakes in Demo)                                    |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| ![The request beside its labelled findings](docs/images/workspace.png) | ![The guard report listing four caught mistakes](docs/images/guard-report.png) |

_Both screenshots show the built-in demo, which uses a hand-written reply with planted mistakes._

### Screenshots

Captured from the running app with the recorded **Bakery website** example, so no live model call is involved. The blue banner in these shots is the app saying so.

| Landing page                                                                   | Paste a request or pick an example                                                            |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| ![The landing page with the illustrated finding list](docs/images/landing.png) | ![The input page with the message box and seven example chips](docs/images/analyse-input.png) |

| Review: Confirmed, Unclear, Missing with the client's quote               | Ranked questions, ready to copy                                                           |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| ![The review tab with labelled finding cards](docs/images/review-tab.png) | ![The questions tab with Ask first, Next and Later groups](docs/images/questions-tab.png) |

| Brief: Confirmed items only, the rest "To be confirmed"                      | Trust page: what is measured and what is not yet                |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------- |
| ![The brief tab with Overview and Scope sections](docs/images/brief-tab.png) | ![The trust page with measurement cards](docs/images/trust.png) |

---

## 2. Problem, Vision & Core Principle

Freelancers and small studios receive client requirements scattered across WhatsApp chats, emails, PDFs, DOCX files, screenshots, and voice notes. Messages like _"Build a modern website quickly, make it look professional and cheap"_ sound actionable yet settle almost nothing—leaving pages, features, content ownership, deadlines, budget, and acceptance criteria unstated.

Traditional forms create client friction, while naive AI brief writers silently fill gaps with confident guesses that surface later as scope creep, unpaid rework, and disputes.

### BriefReady's Solution: _"The Model Proposes, Code Decides"_

An LLM reads messy language well, but it cannot be the final judge of truth. Every finding passes deterministic TypeScript verification before anything is shown or written to a brief:

- **Confirmed** — explicitly committed by the client, backed by an exact code-verified quote.
- **Unclear** — vague, approximate, conflicting, or containing an unsupported detail added by the model.
- **Missing** — checklist decisions the client never mentioned, computed deterministically rather than guessed.
- **Evidence-only Brief & Checklist** — built strictly from **Confirmed** items (`"To be confirmed"` everywhere else).
- **Ranked, Copy-Ready Questions** — prioritised by quote-blocking impact, ready for Plain Text, Markdown, WhatsApp, or Email.

### The Workflow, End to End

![BriefReady workflow in five stages: capture, prepare, propose, verify, deliver, with the client-answer loop underneath](docs/images/workflow.svg)

1. **Capture** — a request arrives as pasted text (Quick Analyse) or as uploaded files (v2 project).
2. **Prepare** — plain code extracts text, splits it into numbered sentences, and runs the wording rules.
3. **Propose** — the model suggests findings, each with an exact client quote. If the AI is unavailable, the app drops to rules-only mode and says so.
4. **Verify** — the Assumption Guard checks every quote and claim, the reconciler merges sources, and the gap finder marks unmentioned checklist slots as Missing. Code can downgrade or remove a finding but never upgrade one.
5. **Deliver** — the review, the Confirmed-only brief and checklist, and the ranked questions.

The loop at the bottom (client answers re-entering as a new source, and Change Requests once a brief is signed) belongs to the v2 platform. The client-portal pieces are still being built; see the [roadmap](#14-phase-roadmap--implementation-status) for what is done.

---

## 3. Complete Technology Stack (Icons & Matrix)

### Monorepo, Build & Languages

[![Turborepo](https://img.shields.io/badge/Turborepo-2.11-EF4444?style=flat-square&logo=turborepo&logoColor=white)](https://turbo.build/)
[![npm](https://img.shields.io/badge/npm_Workspaces-11.19-CB3837?style=flat-square&logo=npm&logoColor=white)](https://www.npmjs.com/)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D24-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9.3-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![uv](https://img.shields.io/badge/uv-Python_Pkg_Mgr-DE5FE9?style=flat-square&logo=uv&logoColor=white)](https://docs.astral.sh/uv/)

### Frontend (`frontend/web`)

[![Next.js](https://img.shields.io/badge/Next.js-16.5.1-000000?style=flat-square&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.3.1-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.3.3-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Radix UI](https://img.shields.io/badge/Radix_UI-Primitives-161618?style=flat-square&logo=radixui&logoColor=white)](https://www.radix-ui.com/)
[![Lucide](https://img.shields.io/badge/Lucide-1.89.0-F56565?style=flat-square&logo=lucide&logoColor=white)](https://lucide.dev/)
[![Zustand](https://img.shields.io/badge/Zustand-5.1.0-443E38?style=flat-square&logo=react&logoColor=white)](https://zustand-demo.pmnd.rs/)
[![Google Fonts](https://img.shields.io/badge/Poppins_%26_Inter-Fonts-4285F4?style=flat-square&logo=googlefonts&logoColor=white)](https://fonts.google.com/)

### Backend API, Database & Auth (`backend/`)

[![Fastify](https://img.shields.io/badge/Fastify-5.12.9-000000?style=flat-square&logo=fastify&logoColor=white)](https://fastify.dev/)
[![Swagger](https://img.shields.io/badge/OpenAPI_%2F_Swagger-Auto_Docs-85EA2D?style=flat-square&logo=swagger&logoColor=black)](https://swagger.io/)
[![Zod](https://img.shields.io/badge/Zod-4.6.7-3E67B1?style=flat-square&logo=zod&logoColor=white)](https://zod.dev/)
[![Supabase](https://img.shields.io/badge/Supabase-Auth_%2B_Storage_%2B_DB-3FCF8E?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Kysely_%2B_RLS-4169E1?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Redis](https://img.shields.io/badge/Redis-ioredis_5.11-DC382D?style=flat-square&logo=redis&logoColor=white)](https://redis.io/)
[![JWT](https://img.shields.io/badge/jose-JWT_Auth-000000?style=flat-square&logo=jsonwebtokens&logoColor=white)](https://github.com/panva/jose)

### Events, Workflows & Observability

[![Redpanda](https://img.shields.io/badge/Redpanda-Kafka_API-E2401B?style=flat-square&logo=apachekafka&logoColor=white)](https://redpanda.com/)
[![KafkaJS](https://img.shields.io/badge/KafkaJS-2.2.4-231F20?style=flat-square&logo=apachekafka&logoColor=white)](https://kafka.js.org/)
[![Debezium](https://img.shields.io/badge/Debezium-Outbox_CDC-009639?style=flat-square&logo=debezium&logoColor=white)](https://debezium.io/)
[![Temporal](https://img.shields.io/badge/Temporal-1.28-141414?style=flat-square&logo=temporal&logoColor=white)](https://temporal.io/)
[![OpenTelemetry](https://img.shields.io/badge/OpenTelemetry-Tracing-425CC7?style=flat-square&logo=opentelemetry&logoColor=white)](https://opentelemetry.io/)
[![Jaeger](https://img.shields.io/badge/Jaeger-Trace_UI-60D0E4?style=flat-square&logo=jaeger&logoColor=black)](https://www.jaegertracing.io/)
[![Docker](https://img.shields.io/badge/Docker-Local_Platform-2496ED?style=flat-square&logo=docker&logoColor=white)](https://www.docker.com/)

### AI / LLM & Document Extraction

[![Groq](https://img.shields.io/badge/Groq-openai%2Fgpt--oss--120b-F55036?style=flat-square&logo=openai&logoColor=white)](https://groq.com/)
[![Whisper](https://img.shields.io/badge/Groq_Whisper-whisper--large--v3--turbo-412991?style=flat-square&logo=openai&logoColor=white)](https://groq.com/)
[![Pydantic](https://img.shields.io/badge/Pydantic-2.6%2B-E92063?style=flat-square&logo=pydantic&logoColor=white)](https://docs.pydantic.dev/)
[![pypdf](https://img.shields.io/badge/pypdf-PDF_Extract-EC1C24?style=flat-square&logo=adobeacrobatreader&logoColor=white)](https://pypdf.readthedocs.io/)
[![python-docx](https://img.shields.io/badge/python--docx-DOCX_Extract-2B579A?style=flat-square&logo=microsoftword&logoColor=white)](https://python-docx.readthedocs.io/)
[![Pillow](https://img.shields.io/badge/Pillow-Image_OCR-3776AB?style=flat-square&logo=python&logoColor=white)](https://pillow.readthedocs.io/)

### Testing, Linting & CI

[![Vitest](https://img.shields.io/badge/Vitest-5.1.2-6E9F18?style=flat-square&logo=vitest&logoColor=white)](https://vitest.dev/)
[![Playwright](https://img.shields.io/badge/Playwright-1.66.0-2EAD33?style=flat-square&logo=playwright&logoColor=white)](https://playwright.dev/)
[![Axe Core](https://img.shields.io/badge/Axe_Core-4.14.1-005A9C?style=flat-square&logo=accessibility&logoColor=white)](https://www.deque.com/axe/)
[![pytest](https://img.shields.io/badge/pytest-8.0%2B-0A9EDC?style=flat-square&logo=pytest&logoColor=white)](https://docs.pytest.org/)
[![ESLint](https://img.shields.io/badge/ESLint-10.16.0-4B32C3?style=flat-square&logo=eslint&logoColor=white)](https://eslint.org/)
[![Prettier](https://img.shields.io/badge/Prettier-3.10.2-F7B93E?style=flat-square&logo=prettier&logoColor=black)](https://prettier.io/)
[![Ruff](https://img.shields.io/badge/Ruff-Python_Lint-D7FF64?style=flat-square&logo=ruff&logoColor=black)](https://docs.astral.sh/ruff/)
[![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-CI-2088FF?style=flat-square&logo=githubactions&logoColor=white)](https://github.com/features/actions)

| Layer                  | Technologies                                                                                                                                            | Purpose in BriefReady                                                                                         |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **Frontend**           | Next.js `16.5.1`, React `19.3.1`, Tailwind CSS `4.3.3`, Radix UI, Lucide, Zustand `5.1.0`, Supabase SSR                                                 | Landing, Quick Analyse (`/analyse`), `/trust`, `/how-it-works`, sign-in, DLQ admin                            |
| **API & Auth**         | Fastify `5.12.9`, Swagger/OpenAPI, `fastify-type-provider-zod`, `jose`, Redis (`ioredis`)                                                               | Multi-tenant REST API (`:4000/docs`), JWT checks, rate limiting, caching                                      |
| **Database**           | Supabase (Postgres, Auth, Storage, Mailpit), Kysely `0.29.9`, `pg`, `kysely-codegen`                                                                    | Tenant-isolated schema with RLS (`br_member`, `br_internal`, `br_portal`) & transactional `public.outbox`     |
| **Events & Workflows** | Redpanda (`:19092`), KafkaJS, Debezium / Polling Relay, Temporal (`:17233`), OTEL + Jaeger                                                              | Ordered per-`project_id` event backbone, DLQ isolation, durable debounced workflows, distributed traces       |
| **AI & Extraction**    | Groq (`openai/gpt-oss-120b` + `openai/gpt-oss-20b` fallback + `whisper-large-v3-turbo`), Python (`pypdf`, `python-docx`, `Pillow`, `pydantic`, `httpx`) | Strict JSON Schema proposals, file/email/WhatsApp/OCR/audio extraction, gateway routing/breaker/redaction     |
| **Shared Core**        | `shared/contracts` (Zod + JSON Schema export), `shared/config`, `shared/core`                                                                           | Deterministic rules, TypeScript segmenter, multi-source guard (`G7`–`G10`), reconciler (`R1`–`R6`), composers |

---

## 4. High-Level v2 Platform Architecture

![BriefReady v1 single-request flow](frontend/web/public/architecture.svg)

```mermaid
flowchart TB
    subgraph Client["Client & Browser"]
        Web["frontend/web (Next.js 16 + Zustand :3000)"]
        Preview["Browser Rule Preview (S-06, <100 ms)"]
        LocalTerms["localStorage: Standard Terms Only"]
    end

    subgraph Edge["API & Security Layer"]
        API["backend/api (Fastify + OpenAPI :4000)"]
        Auth["backend/auth (Supabase JWT / jose)"]
        Redis["Redis (:16379) - Rate Limit & Cache"]
    end

    subgraph Data["Data & Transactional Outbox"]
        PG["Supabase Postgres (:54322) - RLS Roles"]
        Storage["Supabase Storage (:54321) - Uploads"]
        Outbox["public.outbox Table"]
        Debezium["Debezium CDC / Polling Relay"]
    end

    subgraph Bus["Event Backbone (Redpanda :19092)"]
        Kafka["br.sources | br.calls | br.analysis | br.client | br.briefs | br.system (+ *.dlq)"]
    end

    subgraph Processing["Workers, Extractors & AI Runtime"]
        Router["source-router Consumer"]
        PyExt["backend/extractor (Python: PDF, DOCX, EML, WhatsApp, OCR, Whisper)"]
        TSSeg["segmenter Consumer (TS: shared/core/src/segmenter)"]
        Starter["analysis-starter Consumer"]
        Temporal["Temporal (:17233) - analysisStarterWorkflow"]
        Agents["backend/agents (10-Node Analysis Graph)"]
        Gateway["backend/llm (Routing, Redaction, Circuit Breaker, Cost Accounting)"]
        Groq["Groq API (gpt-oss-120b / gpt-oss-20b / whisper-large-v3-turbo)"]
    end

    subgraph Obs["Observability"]
        OTEL["OTEL Collector (:14318)"]
        Jaeger["Jaeger UI (:16686)"]
    end

    Web --> Preview
    LocalTerms --> Web
    Web --> API
    API --> Auth
    API --> Redis
    API --> PG
    API --> Storage
    PG --> Outbox --> Debezium --> Kafka

    Kafka --> Router
    Router --> PyExt --> TSSeg --> Kafka
    Kafka --> Starter --> Temporal --> Agents
    Agents --> Gateway --> Groq
    Agents --> PG

    API -.-> OTEL
    Debezium -.-> OTEL
    Agents -.-> OTEL
    OTEL --> Jaeger
```

---

## 5. Multi-Source Ingestion & Event Backbone

BriefReady accepts raw text, PDFs, DOCX files, `.eml` emails, WhatsApp exports, images (OCR), and audio recordings. By design (**ADR-008**), **Python extracts text & structure hints** while **TypeScript performs deterministic segmentation and rule detection**. Raw client text never rides on Kafka—only event IDs and metadata keyed by `project_id`.

```mermaid
flowchart LR
    subgraph Sources["Incoming Client Sources"]
        S1["Pasted Text / Notes"]
        S2["PDF (pypdf)"]
        S3["DOCX (python-docx)"]
        S4["EML Email"]
        S5["WhatsApp Export (.txt)"]
        S6["Images / Screenshots (Pillow OCR)"]
        S7["Audio Voice Notes (Groq Whisper)"]
    end

    Upload["Fastify API + Supabase Storage"]
    DB["Postgres Source Row + public.outbox (Same Tx)"]
    Relay["Debezium / Polling Relay"]
    Topic["Redpanda: br.sources (key: project_id)"]
    Router["source-router Consumer"]
    Extract["backend/extractor (X-Internal-Secret Auth)"]
    Seg["TypeScript Segmenter (shared/core/src/segmenter)"]
    Ingested["Event: source.ingested"]
    DLQ["Dead-Letter Queue (br.sources.dlq, 30d)"]

    S1 --> Upload
    S2 --> Upload
    S3 --> Upload
    S4 --> Upload
    S5 --> Upload
    S6 --> Upload
    S7 --> Upload

    Upload --> DB --> Relay --> Topic --> Router
    Router -->|File / Image / Audio| Extract --> Seg
    Router -->|Plain Text| Seg
    Seg --> Ingested
    Router -.->|Failure| DLQ
    Extract -.->|Failure| DLQ
    Seg -.->|Failure| DLQ
```

---

## 6. Temporal Debounced Analysis & LLM Gateway

When multiple messages or files arrive together (for example, 5 portal answers in 2 seconds), Temporal's `analysisStarterWorkflow` debounces them for **3 seconds** before invoking a single idempotent `analyzeSources` activity through the hardened LLM gateway (`backend/llm/src/gateway.ts`).

```mermaid
sequenceDiagram
    actor Client
    participant Consumer as analysis-starter Consumer
    participant WF as Temporal: analysisStarterWorkflow
    participant Act as Activity: analyzeSources
    participant Graph as backend/agents: runAnalysisGraph
    participant GW as backend/llm: createLlmGateway
    participant Redact as Redaction Session
    participant Breaker as Circuit Breaker
    participant Primary as Groq (openai/gpt-oss-120b)
    participant Fallback as Groq (openai/gpt-oss-20b)

    Client->>Consumer: source.ingested (burst of 5 sources)
    loop For each source
        Consumer->>WF: Signal: sourceIngested(sourceId)
    end
    WF->>WF: Debounce sleep (3,000 ms until quiet)
    WF->>Act: analyzeSources(projectId, sourceIds batch)
    Act->>Graph: runAnalysisGraph(input, gateway)

    Graph->>GW: callStructured(workload, prompt, ZodSchema)
    GW->>Redact: Redact PII / clientName placeholders
    GW->>Breaker: allow(primary)?
    alt Primary allowed
        GW->>Primary: Attempt 1 (+ 1 JSON repair retry on schema error)
        alt Primary succeeds
            Primary-->>GW: Valid JSON + token usage
            GW->>Breaker: recordSuccess()
            GW->>GW: Record AccountingRecord & costEstimateUsd
            GW->>Redact: restoreValue(data)
            GW-->>Graph: ok: true, usedFallback: false
        else Primary fails / timeout
            GW->>Breaker: recordFailure()
            GW->>Fallback: Fallback attempt (+ 1 retry)
            alt Fallback succeeds
                Fallback-->>GW: Valid JSON + token usage
                GW->>Redact: restoreValue(data)
                GW-->>Graph: ok: true, usedFallback: true
            else Both unavailable / circuit open
                GW-->>Graph: ok: false, unavailable: true (degraded)
            end
        end
    end
```

---

## 7. The 10-Node Agent Analysis Graph

Implemented in [`backend/agents/src/analysis-graph.ts`](backend/agents/src/analysis-graph.ts), every run records step timings, prompt versions, guard counts, and token/cost accounting:

```mermaid
flowchart TD
    N1["1. load_context: Load new sources, segments & existing project state"]
    N2["2. intake_router (LLM fast + keyword hints): Detect ProjectType, intent & language"]
    N3["3. resolve_checklist (Code): Expand active slots (never shrinks)"]
    N4["4. extractor (LLM standard): Propose findings with segmentId & exact quotes"]
    N5["5. guard (Code: guardSourceFindings): Verify quotes, claims & vagueness"]
    N6["6. reconcile_classify (LLM strong): Classify overlapping Confirmed slots"]
    N7["7. reconciler (Code R1-R6): Emit transitions, tensions & change requests"]
    N8["8. gaps_and_tensions (Code): Compute missing slots & raised tensions"]
    N9["9. question_planner (Code): Score & tier open questions (preserves user edits)"]
    N10["10. composer (Code): Build Confirmed-only brief snapshot & readiness %"]

    N1 --> N2
    N2 -->|Gateway unavailable| Deg["Degraded Mode: Keyword hints only, skip LLM nodes"]
    Deg --> N3
    N2 -->|OK| N3
    N3 --> N4
    N4 -->|Gateway unavailable| N5
    N4 -->|OK| N5
    N5 --> N6
    N6 --> N7 --> N8 --> N9 --> N10
```

| Workload / Node      | Role                                                                                                                             | Degraded Behaviour                                   |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `intake_router`      | Merges keyword type hints with LLM-detected project types, intent (`new_request`, `reply`, `change`, `small_talk`), and language | Falls back to keyword hints & marks `degraded: true` |
| `resolve_checklist`  | Resolves union of `universal` (10 slots) + project-type checklists; never drops already-active slots                             | Always deterministic                                 |
| `extractor`          | Proposes `{ slot, label, summary, reason, quotes: [{ segmentId, quote }] }`                                                      | Skipped in degraded mode                             |
| `guard`              | Runs deterministic multi-source quote & claim verification (`guardSourceFindings`)                                               | Always runs (produces counts)                        |
| `reconcile_classify` | Classifies overlapping `Confirmed` slots as `same`, `different`, `change`, or `clarification`                                    | Skipped when no overlaps or degraded                 |
| `reconciler`         | Applies rules `R1`–`R6` respecting `isBriefSigned` (raises Change Requests if signed)                                            | Always deterministic                                 |
| `question_planner`   | Ranks open slots (`weight * (1.2 if unclear else 1)`); preserves `userEdited` questions                                          | Always deterministic                                 |
| `composer`           | Writes Confirmed summaries or `"To be confirmed"` + `readinessPercent`                                                           | Always deterministic                                 |

---

## 8. Assumption Guard (G1–G10) & Reconciler (R1–R6)

The Assumption Guard verifies every model claim in plain TypeScript (`shared/core/src/guard/` for single-source v1 and `shared/core/src/guard-v2/` for multi-source v2). It can **keep, repair, downgrade, remove, or add** items—and can **never upgrade** a label.

```mermaid
flowchart TD
    In["Proposed Findings (Single or Multi-Source)"] --> G7["G7: Source & Slot Validity (Registry & Active Checklist)"]
    G7 -->|Unknown slot| Rem7["Remove (G7 removed)"]
    G7 -->|Valid slot| G1["G1: Quote Location (Exact -> Anywhere -> Normalised -> Trimmed)"]
    G1 -->|Not found / <2 or >200 chars / >2 sentences| Rem1["Remove (G1 removed)"]
    G1 -->|Found / Repaired| CheckLabel{"Proposed Label == confirmed?"}

    CheckLabel -->|No - unclear| Merge["Duplicate Merge (Unclear > Confirmed > Missing)"]
    CheckLabel -->|Yes| G2["G2: Claim Support (Numbers, Spoken Words, Dates, Amounts, Links, Tech)"]

    G2 -->|Unsupported token| Down2["Downgrade to Unclear"]
    G2 -->|Supported| G3["G3: Vague Term / Non-Explicit Date / Vague Amount Override"]

    G3 -->|Severity 2 or undismissed vague hit| Down3["Downgrade to Unclear"]
    G3 -->|Clean| Merge

    Down2 --> Merge
    Down3 --> Merge

    Merge --> G4["G4: Missing Integrity (Missing cannot have findable evidence)"]
    G4 --> G5["G5: Coverage Completion (Empty Active Slots -> Missing)"]
    G5 --> Multi["v2 Multi-Source Guard (G7-G10) & Reconciler (R1-R6)"]
    Multi --> G6["G6 (Composers): Confirmed-Only Brief & Checklist"]
```

### Multi-Source Guard (`G7`–`G10`) & Reconciler (`R1`–`R6`)

- **`shared/core/src/guard-v2/multisource.ts`:** Extends verification across multiple ingested sources & segments (`segmentId` ownership, spoken number/date equivalence for audio transcripts, multi-source quote verification).
- **`shared/core/src/guard-v2/reconciler.ts`:** Handles incoming updates against existing project items across 6 deterministic rules (`R1`–`R6`), emitting `transitions`, `tensions` (contradictions), and `changeRequests` when a brief is already signed.
- **20 v1 Planted-Fabrication Fixtures** (`tooling/testing/fixtures/`) + **10 Multi-Source Planted Fixtures** verify guard integrity offline.

---

## 9. Quick Analyse (v1) User Flow & Workspace UI

For instant single-request analysis without signing in or running Docker, `/analyse` provides a calm charcoal (`#2B2B2B`) & warm yellow (`#F5B700`) workspace with WCAG 2.1 AA contrast and colour + icon + text labels:

```mermaid
flowchart LR
    A["Input (/analyse): Paste 10-6,000 chars or 1 of 7 Examples"] --> B["Instant Browser Rule Preview (S-06, 1.3 ms)"]
    A --> C["POST /api/analyze (Groq or Rules-Only Fallback)"]
    B --> D["40/60 Split Workspace"]
    C --> D
    D --> E["Left Pane: Sentence-Numbered Request + Two-Way Highlights"]
    D --> F1["Review Tab: Unclear / Missing / Confirmed + Overrides + Assumptions"]
    D --> F2["Questions Tab: Ask First (3) / Next (4) / Later + Plain / MD / WhatsApp / Email"]
    D --> F3["Brief Tab: Confirmed-Only + Not Covered + Standard Terms + Print/PDF"]
    D --> F4["Checklist Tab: Confirmed Deliverables"]
```

- **Two-way highlighting:** Clicking any card or source chip scrolls the request pane and pulses the exact quote; clicking a highlighted span selects its card.
- **Client-side live re-composition:** Manual label overrides (`S-04`), user assumptions (`S-03`), inline edits (`F-11`), and saved Standard Terms (`S-02`, browser `localStorage` only) update the brief, checklist, and readiness meter instantly.
- **7 Built-in Examples:** Bakery website, Gym app, Skincare branding, Invoice automation, Very vague request, Architecture firm (triggers tensions `T1` & `T4`), Restaurant ordering.

---

## 10. Redpanda Topics, Security, Privacy & Performance

### 10.1 Event Topics (`infra/redpanda/topics.json`)

```mermaid
flowchart LR
    Outbox["Postgres Outbox"] --> T1["br.sources (6 partitions, 7d)"]
    Outbox --> T2["br.calls (6 partitions, 1d)"]
    Outbox --> T3["br.analysis (6 partitions, 7d)"]
    Outbox --> T4["br.client (3 partitions, 7d)"]
    Outbox --> T5["br.briefs (3 partitions, 30d)"]
    Outbox --> T6["br.system (1 partition, 7d)"]
    T1 -.-> DLQ["*.dlq Dead-Letter Topics (30d retention)"]
    T2 -.-> DLQ
    T3 -.-> DLQ
    T4 -.-> DLQ
    T5 -.-> DLQ
    T6 -.-> DLQ
```

### 10.2 Security & Privacy Controls

- **No Raw Text in Kafka or Logs:** Events carry only IDs and metadata keyed by `project_id`; server logs omit request text entirely.
- **Row-Level Security (Supabase):** Database access is scoped through `br_member`, `br_internal`, and `br_portal` roles (`backend/db/tests/security.db.test.ts`).
- **PII Redaction in LLM Gateway:** `createRedactionSession` masks sensitive identifiers / client names before calling Groq and restores them locally after validation.
- **Internal Auth:** Python extractor routes require `X-Internal-Secret` authentication.
- **Browser Hardening:** Strict CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, ESLint ban on `dangerouslySetInnerHTML`, and IP rate limiting (`10 / 10 min` for Quick Analyse; Redis-backed for v2 API).
- **Prompt-Injection Defence:** Client text is fenced inside request markers and bound to strict Zod output schemas; the Assumption Guard enforces labels regardless of instructions inside the request.

### 10.3 Spot-Checked Performance (6,000-char Input, Apple M5 Node)

- **Browser-side wording preview (`S-06`):** `1.3 ms` (median of 5 runs; budget `< 100 ms`)
- **Rules + Guard + Gaps + Questions + Brief:** `2.6 ms` (median of 5 runs; budget `< 50 ms`)

---

## 11. The Three Named Improvements & Metrics

| Improvement                                     | What It Does                                                                                                                                  | Measured Status (`eval/results/latest.json`)                                                                         |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **1. Quote Verification (Assumption Guard)**    | Verifies quotes, repairs formatting, downgrades unsupported claims, removes invented evidence                                                 | **20 / 20 (100%)** planted fakes caught (`M2`, fixtures written alongside guard); `M1`/`M3` pending labelled dataset |
| **2. Vague-Term & Missing-Decision Detection**  | Lexicon, date/amount patterns, and 5 project-type checklists (`universal`, `website`, `mobile_app`, `design_branding`, `software_automation`) | Not measured yet (`M4`/`M5` pending labelled dataset)                                                                |
| **3. Prioritised, Copy-Ready Client Questions** | Ranks gaps by quote-blocking weight, vague terms, and tensions (`T1`–`T4`); copies as Plain Text, Markdown, WhatsApp, or Email                | Not measured yet (`M6a`/`M6b` pending labelled dataset)                                                              |

---

## 12. Monorepo Structure

```text
BriefReady/
├── README.md                          # High-level end-to-end overview (this file)
├── package.json                       # Turborepo scripts & workspace definitions
├── turbo.json                         # Task pipeline configuration
├── vitest.eval.config.mts             # Evaluation runner config
├── frontend/
│   └── web/                           # Next.js 16 App Router (/, /analyse, /trust, /how-it-works, /signin, DLQ admin)
├── backend/
│   ├── api/                           # Fastify 5 HTTP API, OpenAPI/Swagger, Redis rate limits
│   ├── auth/                          # Supabase JWT verification (jose)
│   ├── db/                            # Supabase migrations, Kysely queries, RLS tests, outbox
│   ├── events/                        # Redpanda codec, polling relay, idempotent consumers, registry
│   ├── extractor/                     # Python extractor (PDF, DOCX, EML, WhatsApp, OCR, Groq Whisper)
│   ├── llm/                           # LLM gateway (routing, circuit breaker, redaction, cost accounting, Groq)
│   ├── agents/                        # Versioned prompts, 10-node analysis graph, Phase 13-15 scaffolds
│   ├── workers/                       # Temporal worker (analysisStarterWorkflow) & Kafka consumers
│   ├── observability/                 # OpenTelemetry tracing helpers
│   └── realtime/                      # Live updates (Phase 13 scaffold)
├── shared/
│   ├── contracts/                     # Zod schemas + JSON Schema export for Python
│   ├── config/                        # Checklists, slots, lexicon, patterns, templates, examples, app.json
│   └── core/                          # Pure logic: text, rules, segmenter, guard (v1), guard-v2, gaps, questions, compose, export, pipeline
├── tooling/
│   ├── eslint-config/                 # Shared ESLint presets & package boundary rules
│   ├── testing/                       # Seed scripts, fixtures & shared test helpers
│   └── tsconfig/                      # Strict TypeScript base configs
├── infra/                             # Local Docker platform (Postgres, Supabase, Redpanda, Debezium, Temporal, Redis, OTEL/Jaeger)
├── eval/                              # Evaluation runner, labelling guide & results
└── docs/                              # Product, technical, ADR, phase (0-16) & quality specs
```

---

## 13. Getting Started (Run Locally)

### Prerequisites

- **Node.js `>= 24`** and **npm `11+`**
- **Docker Desktop** (~8 GB RAM) — _only for the full v2 platform_
- **`uv`** (Python `3.11+`) — _only for the Python file/audio extractor_

### 1. Install & Configure Groq

```bash
npm install
cp frontend/web/.env.example frontend/web/.env.local   # Add GROQ_API_KEY (optional)
```

Leave `GROQ_MODEL` blank to use the default `openai/gpt-oss-120b` from `shared/config/src/app.json`.

### 2. Quick Analyse Only (v1, No Docker)

```bash
npm test                     # Unit and integration tests (no model calls)
npm run dev:web              # Next.js at http://localhost:3000
```

### 3. Full v2 Platform (Docker Required)

```bash
npm run platform:up          # Starts Postgres, Supabase Auth/Storage/Mailpit, Redpanda, Debezium, Temporal, Redis, OTEL/Jaeger
npm run platform:seed        # Loads demo data (sign in as demo-owner@example.test; magic link at http://127.0.0.1:54324)
npm run test:db              # Runs database, RLS, API, event & Temporal activity tests
npm run dev                  # Starts platform + web (:3000), API (:4000/docs), and workers
```

### 4. Python File & Audio Extractor (Optional)

```bash
cd backend/extractor
uv sync --dev
# uses backend/.env.local, written by `npm run platform:up` (add GROQ_API_KEY there for Whisper audio)
npm run dev --workspace=@briefready/extractor
```

### Root Commands (`package.json`)

| Command                                                       | Action                                                                                 |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `npm run dev` / `npm run dev:web`                             | Start full platform + apps / Quick Analyse web only                                    |
| `npm run build`                                               | Build all workspaces via Turborepo                                                     |
| `npm test` / `npm run test:db`                                | Offline unit & integration tests / DB, RLS & event tests                               |
| `npm run test:e2e`                                            | Playwright browser & Axe accessibility tests (`npx playwright install chromium` first) |
| `npm run lint` / `npm run typecheck` / `npm run format:check` | Static checks across all workspaces                                                    |
| `npm run schemas` / `npm run schemas:check`                   | Export JSON Schemas & regenerate Python Pydantic models                                |
| `npm run record` / `npm run eval`                             | Record live Groq example outputs / run evaluation harness                              |
| `npm run platform:up` / `status` / `down` / `reset`           | Manage the local Docker platform                                                       |

Local service UIs: **Web** `:3000` · **API Docs** `:4000/docs` · **Mailpit** `:54324` · **Redpanda Console** `:18080` · **Temporal UI** `:18233` · **Jaeger UI** `:16686`. See [docs/local-development.md](docs/local-development.md) for full details.

---

## 14. Phase Roadmap & Implementation Status

```mermaid
flowchart LR
    P07["Phases 0-7: v1 Core, Guard, Studio, Trust (Done - tagged)"] --> P8["Phase 8: Polish & Deploy (Partial - undeployed)"]
    P8 --> P9["Phase 9: Monorepo & Docker Platform (Done)"]
    P9 --> P10["Phase 10: Data, Auth & Fastify API (Done - PR #4)"]
    P10 --> P11["Phase 11: Redpanda, Extractor & Segmenter (Done - PR #5)"]
    P11 --> P12["Phase 12: LLM Gateway, Guard v2, Agents & Temporal (Done - PR #6)"]
    P12 --> P13["Phase 13: Live App & Client Loop (Scaffold)"]
    P13 --> P14["Phase 14: Live Discovery Call (Scaffold)"]
    P14 --> P15["Phase 15: Agreements & Memory (Scaffold)"]
    P15 --> P16["Phase 16: Hardening, Eval & Release (Planned)"]
```

- **Completed:** Phases 0–7 (tagged `phase-0`…`phase-7`), Phases 9–12 (PRs #4, #5, #6).
- **Partial (Round 2 operational items):** Phase 8 (not deployed yet; no live Groq recorded outputs or labelled eval dataset yet — see [docs/round-2-progress.md](docs/round-2-progress.md)).
- **Scaffolded / Next:** Phases 13–15 (`backend/realtime`, `backend/agents/src/scaffolds.ts`: `follow_up`, `live_coach`, `wrap_up`, `scope_sentinel`, `proposal`) and Phase 16 (hardening, eval & release).

---

## 15. Complete Documentation Map

| Area                     | Document                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Overview & Setup**     | [docs/README.md](docs/README.md) · [docs/local-development.md](docs/local-development.md) · [docs/round-2-progress.md](docs/round-2-progress.md)                                                                                                                                                                                                                            |
| **Architecture & Trust** | [docs/architecture.md](docs/architecture.md) · [docs/assumption-guard.md](docs/assumption-guard.md) · [docs/evaluation.md](docs/evaluation.md) · [docs/limitations.md](docs/limitations.md) · [docs/disclosures.md](docs/disclosures.md)                                                                                                                                    |
| **Product & Specs**      | [PRD](docs/01-product/PRD.md) · [TRD](docs/02-technical/TRD.md) · [Data Contracts](docs/02-technical/data-contracts.md) · [Guard Spec](docs/02-technical/assumption-guard-spec.md) · [Rules & Lexicon](docs/02-technical/rules-checklists-lexicon.md) · [LLM Prompt Spec](docs/02-technical/llm-prompt-spec.md) · [UI Design System](docs/02-technical/ui-design-system.md) |
| **Quality**              | [Test Plan](docs/04-quality/test-plan.md) · [Acceptance Checklist](docs/04-quality/acceptance-checklist.md) · [Eval Labelling Guide](eval/labelling-guide.md)                                                                                                                                                                                                               |
| **Phases (v1 & v2)**     | [docs/03-phases/README-v2.md](docs/03-phases/README-v2.md) (`phase-0` through `phase-16`)                                                                                                                                                                                                                                                                                   |

---

## 16. License

Licensed under the [MIT License](LICENSE).

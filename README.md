# BriefReady

> Turn a vague project request into a clear, editable brief, without guessing.

BriefReady reads one pasted client request and labels every point **Confirmed**, **Unclear** or **Missing**. Confirmed and Unclear points carry a quote that code has verified in the original text. The gaps become a ranked list of questions ready to send.

**Live app:** not deployed yet. Run it locally with the steps below.

| Workspace | Guard report |
|---|---|
| ![The request beside its labelled findings](docs/images/workspace.png) | ![The guard report listing four caught mistakes](docs/images/guard-report.png) |

*Both screenshots show the built-in demo, which uses a hand-written reply with planted mistakes.*

## Try it in 30 seconds

1. On the landing page, choose **See the guard catch a fake quote** to watch four planted mistakes get caught.
2. Or choose **Analyse a request** (`/analyse`), pick an example and choose **Analyse request**.
3. Open the **Guard** badge, then copy the questions from the **Questions** tab.

Without an AI key the app still runs, using wording rules only, and says so on screen.

## The three improvements

| Improvement | What it does | Measured |
|---|---|---|
| Quote verification (Assumption Guard) | Locates every quote, downgrades unsupported claims, removes invented evidence | 20 of 20 planted fakes caught (fixtures written alongside the guard) |
| Vague-term and missing-decision detection | Word list, date and amount patterns, and a decision checklist per project type | Not measured yet |
| Prioritised, copy-ready questions | Ranks gaps by how much they block a quote; copies as text, Markdown, WhatsApp or email | Not measured yet |

## How it works

![Request, wording rules, AI proposal, guard, then questions, brief and checklist](frontend/web/public/architecture.svg)

More in [architecture](docs/architecture.md) and [Assumption Guard](docs/assumption-guard.md).

**Built with:** Next.js, React, TypeScript, Tailwind CSS, Radix UI, Zod, Zustand, Groq (`openai/gpt-oss-120b`).

## Run it locally

Needs **Node 24 or later**, **Docker Desktop** (~8 GB RAM) for the full v2 platform, and **`uv`** (Python 3.11+) for the Python extractor.

### 1. Install and configure Groq

```bash
npm install
cp frontend/web/.env.example frontend/web/.env.local   # add GROQ_API_KEY for AI results
```

`GROQ_MODEL` is optional: leave it blank to use the default `openai/gpt-oss-120b` from `shared/config/src/app.json`, or set another Groq model that supports Strict JSON Schema structured outputs.

### 2. Run Quick analyse only (v1, no Docker)

```bash
npm test                     # Unit and integration tests (no model calls)
npm run dev:web              # Next.js at http://localhost:3000
```

### 3. Run the full v2 platform (Docker required)

```bash
npm run platform:up          # Starts Postgres, Supabase Auth/Storage, Redpanda, Debezium, Temporal, Redis, OTEL/Jaeger
npm run platform:seed        # Loads demo data (sign in at /signin as demo-owner@example.test; link arrives at http://127.0.0.1:54324)
npm run test:db              # Runs database, RLS, API, and event backbone tests against the platform
npm run dev                  # Starts platform + web (http://localhost:3000), API (http://localhost:4000/docs), and workers
```

To run the Python file/audio extractor alongside the platform:

```bash
cd backend/extractor
uv sync --dev
cp .env.example .env.local   # set SUPABASE_SECRET_KEY (and GROQ_API_KEY for audio)
npm run dev --workspace=@briefready/extractor
```

## Tools & infrastructure (how each piece is used)

| Tool / Service | Where it runs | Purpose in BriefReady |
|---|---|---|
| **Redpanda (Kafka API)** | Docker (`localhost:19092`, Console `:18080`) | Event bus (`br.sources`, `br.analysis`, `br.client`, `br.calls`, `br.briefs`, `br.system`, plus `*.dlq`). Carries event IDs/metadata keyed by `project_id` (never raw client text) so projects stay ordered and failures isolate to DLQs. |
| **Debezium / Polling Relay** | Docker (`:18085`) / `backend/events` | Streams committed rows from `public.outbox` in Postgres WAL to Redpanda so no event is lost or emitted on a rolled-back transaction. |
| **Supabase (Postgres, Auth, Storage, Mailpit)** | Docker (`127.0.0.1:54321–54324`) | Tenant-isolated database with Row-Level Security (`br_member`, `br_internal`, `br_portal`), magic-link auth, uploaded file storage, and local email inbox. |
| **Redis** | Docker (`localhost:16379`) | Rate limiting and short-lived caching for `backend/api`. |
| **Temporal** | Docker (`localhost:17233`, UI `:18233`) | Durable workflow orchestration for multi-step agent runs, debounced analysis, and client follow-up loops (Phases 12–13). |
| **OpenTelemetry + Jaeger** | Docker (`:14318`, UI `:16686`) | Distributed trace context (`trace_parent`) propagated from HTTP requests through the outbox and Kafka consumers. |
| **Groq (`openai/gpt-oss-120b` & Whisper)** | `backend/llm`, `backend/extractor` | Strict JSON Schema proposal generation (`openai/gpt-oss-120b`) and batch audio transcription (`whisper-large-v3-turbo`). |
| **TypeScript Segmenter & Python Extractor** | `shared/core/src/segmenter`, `backend/extractor` | Python extracts text + structure hints (PDF, DOCX, EML, WhatsApp exports, OCR, audio); TypeScript segments & runs rules deterministically (ADR-008). |

| Command | What it does |
|---|---|
| `npm test` | Unit and integration tests in every package (no model calls) |
| `npm run test:db` | Database, RLS, API, and event tests against the running local platform |
| `npm run platform:status` / `down` / `reset` | Inspect, stop, or wipe the local Docker platform |
| `npm run test:e2e` | Browser and accessibility tests (first: `npx playwright install chromium`) |
| `npm run lint`, `npm run typecheck`, `npm run format:check` | Code checks |
| `npm run record` | Records real AI answers for the examples (needs a key) |
| `npm run eval` | Runs the evaluation and writes `eval/results/` |
| `npm run schemas` | Exports JSON Schema and regenerates the Python models (needs `uv` once there are schemas) |

Every command runs from the repository root through Turborepo. More details in [local development](docs/local-development.md).

## Project structure

```
frontend/
  web             Next.js: landing, trust, how it works, Quick analyse, sign-in, dead-letter admin

backend/
  api             HTTP API for projects (v2)
  db              database schema, security rules and queries
  auth            sign-in token checks
  events          event codec, polling relay, idempotent consumer framework, registry
  workers         Temporal worker (analysis queue) and Redpanda event consumers
  llm             LLM gateway (routing, circuit breaker, redaction, accounting)
  observability   tracing helpers
  extractor       Python text extraction (PDF, DOCX, EML, WhatsApp, OCR, audio)
  realtime        live updates (Phase 13)
  agents          analysis graph, versioned prompts, and Phase 13–15 scaffolds

shared/           used by both sides
  contracts       every data shape, defined once
  config          checklists, word lists, templates, examples
  core            text, rules, guard, gaps, questions, composers, pipeline

tooling/          development only: testing helpers, TypeScript and lint presets
infra/            the local platform (Docker)
eval/             evaluation runner, labelling guide, results
docs/             product, technical, phase and quality documents
```

## Documentation

[Overview](docs/README.md) · [Evaluation](docs/evaluation.md) · [Limitations and roadmap](docs/limitations.md) · [Disclosures](docs/disclosures.md) · [Plan versus built](docs/round-2-progress.md)

## Licence

[MIT](LICENSE)

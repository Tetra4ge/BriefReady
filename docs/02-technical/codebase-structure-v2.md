[← Documentation home](../README.md)

# BriefReady v2 — Target Codebase Structure and Migration Map

This document describes:
- where every part of the v2 system lives;
- how each file in the current repository moves;
- the rules that keep the structure clean.

Phase 9 performs the move. Later phases add the new packages and apps in the places named here.

---

## 1. Principles

1. **Apps deploy, packages are shared.** Anything with its own process or URL is an app or a service. Anything imported by two or more of them is a package.
2. **Dependencies point inward.**
   - Apps may import packages.
   - Packages may import lower packages, never apps.
   - `contracts` imports nothing internal.
   - `core` imports only `contracts` and `config`.
3. **One home per concept.** One segmenter, one guard, one event catalogue, one database schema, one LLM gateway.
4. **No behaviour change during the move.** Phase 9 only moves files and rewires imports; all existing tests must pass unchanged, apart from import paths.
5. **Every package has:**
   - a README stating its purpose, what it may import, and its public entry points;
   - its own test folder;
   - its own lint and type-check task.

---

## 2. Target tree

```text
briefready/
├── apps/
│   ├── web/                         Next.js app (moved from the repository root)
│   │   ├── src/app/
│   │   │   ├── (marketing)/         landing page, how it works, trust
│   │   │   ├── analyse/             Quick analyse (v1 tool, unchanged behaviour)
│   │   │   ├── (app)/               signed-in area
│   │   │   │   ├── projects/        dashboard
│   │   │   │   └── projects/[id]/   workspace, sources, timeline, versions, call
│   │   │   ├── p/[token]/           client portal (public, no sign-in)
│   │   │   ├── status/              system status page
│   │   │   └── api/                 v1 analyse and health routes (Quick analyse only)
│   │   ├── src/components/          existing components, regrouped by feature
│   │   ├── src/features/            new v2 feature modules (projects, sources, call, portal, versions, timeline)
│   │   ├── src/state/               v1 stores (Quick analyse) + v2 query and realtime clients
│   │   ├── public/
│   │   └── tests/e2e/               Playwright suites (moved from tests/e2e)
│   ├── api/                         Fastify HTTP API (new)
│   │   ├── src/routes/              one folder per resource group
│   │   ├── src/plugins/             auth, rate limit, error envelope, request context, tracing
│   │   ├── src/services/            application services: one per use case, transaction + outbox
│   │   └── tests/                   route and service tests against real Postgres in containers
│   ├── realtime/                    WebSocket gateway + STT bridge (new)
│   │   ├── src/push/                event-to-browser fan-out
│   │   ├── src/call/                audio sessions, STT adapters, segment writer
│   │   └── tests/
│   └── workers/                     Temporal workers and Redpanda consumers (new)
│       ├── src/workflows/           client loop, follow-up, call wrap-up, retention, nightly eval
│       ├── src/activities/          agent runs, notifier, segmenter, embeddings
│       ├── src/consumers/           event consumers that start workflows or project read models
│       └── tests/
├── services/
│   └── extractor/                   Python: PDF, DOCX, email, chat export, OCR, audio file transcription
│       ├── extractor/               package code
│       ├── generated/               models generated from JSON Schema (never edited by hand)
│       └── tests/
├── packages/
│   ├── contracts/                   Zod schemas: v1 contracts + v2 API, event and extractor shapes; JSON Schema export
│   ├── config/                      JSON configuration (moved from src/config) + loader and validation
│   ├── core/                        engines moved from src/lib: text, rules, checklists, guard, gaps, questions,
│   │                                compose, export, pipeline, trust; + new segmenter, multi-source guard, reconciler
│   ├── db/                          schema, migrations, row-level security policies, query layer, seed data
│   ├── events/                      event catalogue, producer, consumer framework, idempotency, dead letters, relay fallback
│   ├── llm/                         LLM gateway: providers (Groq, fallback), routing, circuit breaker, redaction, cost
│   ├── agents/                      LangGraph.js graphs: analysis, live coach, wrap-up, scope sentinel, proposal, follow-up
│   ├── auth/                        token verification, session helpers, role checks (shared by api, realtime, web server code)
│   ├── observability/               tracing, structured logging, metrics helpers (shared)
│   ├── testing/                     fixtures, builders, container helpers, recorded model outputs
│   └── tsconfig/ and eslint-config/ shared compiler and lint presets
├── infra/
│   ├── compose/                     local platform definition (one command starts everything)
│   ├── debezium/                    connector configuration
│   ├── redpanda/                    topic definitions and retention
│   ├── temporal/                    namespace and search-attribute setup
│   ├── otel/                        collector configuration
│   └── deploy/                      container build files and host configuration per service
├── eval/                            evaluation (existing) + multi-source and live-call replay sets
├── docs/                            existing docs + v2 specs and phases
├── .github/workflows/               CI split per package with change detection
└── root files                       workspace definition, task-runner config, licence, README, CLAUDE.md, AGENTS.md
```

---

## 3. Migration map: current path → v2 path

| Current path | v2 path | Notes |
|---|---|---|
| `src/app/*` | `apps/web/src/app/*` | `/analyse` stays; landing, trust and how-it-works go into a `(marketing)` route group, which keeps the same URLs |
| `src/app/api/analyze`, `src/app/api/health` | `apps/web/src/app/api/...` | Quick analyse keeps its own route; the v2 API lives in `apps/api` |
| `src/components/*.tsx` | `apps/web/src/components/` regrouped into `analyse/`, `workspace/`, `review/`, `questions/`, `brief/`, `checklist/`, `marketing/`, `shell/`, `ui/` | Fill the empty README-only folders that already exist; delete those placeholder READMEs once real files land |
| `src/state/*` | `apps/web/src/state/quick/` | v1 stores stay for Quick analyse; v2 adds `state/query/` and `state/realtime/` |
| `src/lib/contracts/*` | `packages/contracts/src/v1/` | Re-exported unchanged; v2 shapes go in `packages/contracts/src/v2/` |
| `src/config/*` | `packages/config/` | Includes `recorded/`, `demo.json`, `guard-rules.json` |
| `src/lib/text`, `rules`, `checklists`, `guard`, `gaps`, `questions`, `compose`, `export`, `pipeline`, `trust.ts` | `packages/core/src/<same name>` | Pure code; no framework imports allowed |
| `src/lib/llm/*` | `packages/llm/src/` | The Groq provider and prompt move here; the v1 pipeline imports them through the package |
| `src/lib/server/*` | `apps/web/src/server/` (Quick analyse) and `packages/observability`, `apps/api/src/plugins` (shared parts) | Rate limit and security headers are reused by `apps/api` through a shared helper |
| `src/lib/utils` | `packages/core/src/utils` | |
| `tests/unit`, `tests/integration` | Beside the package they test, for example `packages/core/tests/` | Snapshot files move with their tests |
| `tests/e2e` | `apps/web/tests/e2e` | |
| `tests/fixtures`, `tests/helpers` | `packages/testing/` | Shared by every package's tests |
| `tests/live` | `packages/llm/tests/live` | Still excluded from CI |
| `eval/*` | `eval/*` (stays) | The runner imports `@briefready/core` instead of relative paths |
| `public/*` | `apps/web/public/*` | |
| Root configuration files for the framework, linter, formatter and test runner | `apps/web/` (app-specific) and root (shared) | One base TypeScript config in `packages/tsconfig` |
| `.github/workflows/ci.yml` | Split into a workflow that runs affected packages only, plus a full nightly run | The key-leak check stays for `apps/web` |
| `docs/*` | `docs/*` (stays) | v2 specs added beside v1 specs |

---

### Deviations found during the move (Phase 9)

| Planned | Done | Reason |
|---|---|---|
| The prompt builder and reply parser move to `packages/llm` | They are in `packages/core/src/model` | The v1 pipeline calls both, and the prompt reads the checklists and prepared text. `core` may not import `llm` and `llm` may not import `core`; both pieces are pure code |
| The provider interface lives with the provider | `ProviderError`, `Prompt` and `LlmProvider` are in `packages/contracts` | Both `core` and `llm` need them |
| `core` has one entry point | It has one subpath per engine (`@briefready/core/text`, `/rules`, `/pipeline/analyze`, …) | Callers changed only their import path |
| Boundary rules apply to each package | They apply to `src/`, not tests | Tests use the shared helpers in `packages/testing`, which sit above `core` |
| `core` lists `testing` as a development dependency | It does not | The task runner rejects the cycle; the test task lists the fixtures as inputs instead |

### Deviations found while building Phase 10

| Planned | Done | Reason |
|---|---|---|
| Migrations in `packages/db/migrations` | `packages/db/supabase/migrations` | The Supabase CLI requires it |
| The seed lives in `packages/db` | `packages/testing/src/seed.ts` | It runs the v1 pipeline, and `db` may not import `core` |
| Write functions receive the events to write | Each writes its own | A caller cannot forget or mislabel them |
| A role plugin in the API | `inWorkspace` and `inProject` | The same check also opens the only transaction a use case gets |
| Upload links expire after 10 minutes | Confirming is refused after 10 minutes; Supabase's own link lasts longer | Supabase Storage does not set the lifetime per link |
| Events for workspace, client and project changes | Audit records only | `events-v2.md` defines no such events |

---

## 4. Package dependency rules

| Package | May import | Must not import |
|---|---|---|
| contracts | external validation library only | anything internal |
| config | contracts | everything else |
| core | contracts, config | db, events, llm, agents, any framework, any network or clock (time is injected) |
| db | contracts | core, llm, agents |
| events | contracts, db (outbox writer), observability | core, llm, agents |
| llm | contracts, config, observability | db, events, core |
| agents | contracts, config, core, llm | db (data comes in through activity inputs), events |
| auth | contracts | core, llm, agents |
| observability | nothing internal | — |
| testing | contracts, config, core, db | apps |
| apps | any package | other apps |

Enforce these with a lint rule that checks import boundaries (check the current options in the lint setup, for example an import-restriction rule per package). CI fails on any violation.

---

## 5. Naming and code-organisation rules

- **Files:** kebab-case. **Components:** PascalCase. **No default exports** in packages.
- **One use case per application service in `apps/api/src/services`** (for example "add message source", "approve questions", "sign brief"). Each service:
  - opens one transaction;
  - changes state;
  - writes outbox events;
  - commits.

  Route handlers only validate input, call one service and map the result.
- **Event consumers** live in `apps/workers/src/consumers`. Each is named after the event it consumes and the effect it has (for example "on source ingested, start analysis").
- **Workflows** contain no I/O. All I/O happens in activities, as Temporal requires (check the TypeScript SDK's determinism rules).
- **Agent graphs** in `packages/agents` receive all data as input and return proposals. They never write to the database.
- **Branches and commits** follow the existing project rules in `CLAUDE.md`: name each branch after the phase's technical name, prefix commits with it, write the test first, and never let a test call a real model.

---

## 6. What stays exactly as it is

- The behaviour of `/analyse` (Quick analyse), its API route, its tests and its end-to-end suites.
- The guard rules G1–G7, the rules engine and the gap engine. v2 *adds* rules (G8–G10) and a reconciler; it does not change existing outcomes.
- The 20 planted fixtures and their expected results.
- The evaluation runner and its result format. v2 adds metrics; it does not rename existing ones.

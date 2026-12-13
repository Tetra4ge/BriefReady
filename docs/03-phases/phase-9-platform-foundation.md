[← v2 phase plan](README-v2.md)

# Phase 9 — Platform Foundation

> **Built.** The folders were later regrouped into `frontend/`, `backend/`, `shared/` and `tooling/`. Where this plan says `apps/`, `packages/` or `services/`, it records what was planned at the time; do not recreate those folders. See the [handover](handover-after-phase-10.md).

|                |                                                                                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Branch**     | `phase-9-platform-foundation`                                                                                                                                            |
| **Window**     | Fri 11 Dec, 11:00–20:00 IST                                                                                                                                              |
| **Depends on** | Gate R2-0 in progress (v1 deploy can run in parallel on `main`)                                                                                                          |
| **Unblocks**   | Every other v2 phase                                                                                                                                                     |
| **Specs**      | `codebase-structure-v2.md` (primary), `decisions-v2.md` ADR-001, ADR-002, ADR-009; `ARCHITECTURE-v2.md` sections 3, 3.1, 14; `decisions-v2.md` ADR-003, ADR-004, ADR-005 |
| **Parts**      | Part 1: Monorepo Restructure; Part 2: Local Platform and Infrastructure                                                                                                  |

## Overview

Move the working v1 codebase into the monorepo layout with identical behaviour (Part 1). Then stand up the complete local platform behind one command (Part 2): Supabase, Redpanda, Debezium, Temporal, Redis, a mail catcher and tracing. Part 2 starts as soon as Part 1's workspace skeleton exists.

| Part | Scope                             | Window                                                              |
| ---- | --------------------------------- | ------------------------------------------------------------------- |
| 1    | Monorepo Restructure              | Fri 11 Dec, 11:00–16:00 IST                                         |
| 2    | Local Platform and Infrastructure | Fri 11 Dec, 13:00–20:00 IST (starts once Phase 9's skeleton exists) |

Build each part on the phase branch, and tag `phase-9-part-N` when a part's exit gate passes.

## Phase exit gate

`phase-9` tagged when:

- baseline checks are identical after the move;
- v1 production is rebuilt from the new layout and still live;
- the one-command platform is up, with the Debezium path proven;
- the local-development doc is verified on a clean machine.

---

## Part 1 — Monorepo Restructure

### 1. Goal

Move the working v1 codebase into the monorepo layout of `codebase-structure-v2.md` **without changing any behaviour**:

- every existing unit, integration, snapshot and end-to-end test passes;
- `/analyse` works exactly as before;
- the evaluation runner produces the same results file.

From the end of this phase, new apps and packages can be added without touching v1 code.

### 2. Why it matters for judging

- Judges see a professional repository: clear apps, shared packages and enforced boundaries.
- It also proves the v1 investment is reused, not thrown away. That supports "improvement across rounds".

### 3. Starting point (current repository)

- A single Next.js app at the repository root: `src/app`, `src/components`, `src/state`, `src/lib`, `src/config`.
- Tests in `tests/` (unit, integration, live, e2e, fixtures, helpers), with Vitest configs and a Playwright config at the root.
- `eval/` with a runner that imports from `src/lib`.
- One CI workflow running lint, format check, type-check, unit tests, build, the key-leak check and end-to-end tests.
- npm with a lockfile, Node 24.
- Empty placeholder component folders that contain only a README (`src/components/input`, `review`, `brief` and others).

### 4. Target state

The tree in `codebase-structure-v2.md` section 2, populated with:

- `frontend/web`;
- `shared/contracts`, `shared/config`, `shared/core`, `backend/llm`, `tooling/testing`, `tooling/tsconfig`, `tooling/eslint-config`.

Empty but scaffolded packages (README, build and test tasks wired, an empty public entry point):

- `backend/api`, `backend/realtime`, `backend/workers`;
- `backend/extractor`;
- `backend/db`, `backend/events`, `backend/agents`, `backend/auth`, `backend/observability`.

### 5. Deliverables

1. Root workspace definition listing `apps/*`, `packages/*` and (for task orchestration only) `services/*`.
2. Task-runner configuration with the pipelines build, lint, type-check, test, test-e2e and eval, with correct dependencies and caching. For example, the web build depends on the core build, and test depends on build only where a package's tests import built output.
3. `tooling/tsconfig`: base, library and Next.js presets. Strict mode as in v1.
4. `tooling/eslint-config`: the v1 rules plus an import-boundary rule implementing `codebase-structure-v2.md` section 4.
5. The moves listed in `codebase-structure-v2.md` section 3, each package with a README (purpose, may import, public entry points).
6. Zod-to-JSON-Schema export task in `shared/contracts`, and a Python model generation task in `backend/extractor` (empty schema set for now). CI checks that the generated files are up to date.
7. Updated CI:
   - an "affected" job that runs tasks only for changed packages and their dependents;
   - a nightly full run;
   - the key-leak check now targets `frontend/web`'s build output.
8. Updated root README "Project structure" and "Run it locally" sections. Every command now runs from the root through the task runner.
9. `docs/02-technical/codebase-structure-v2.md` updated with any deviation found during the move, and the reason for it.

### 6. Detailed steps

#### Step 1. Prepare (11:00–11:20)

1. Create the branch from the latest `main`, which includes the v1 deploy fixes from Gate R2-0 if they have merged.
2. Run the full v1 check suite once and save the outputs as the **baseline**:
   - lint, format check, type-check;
   - unit and integration tests;
   - build;
   - end-to-end tests;
   - evaluation.

   Record the test counts, the snapshot names and the evaluation results file hash in the pull request description.

3. List every path alias used in the code (the `@/` alias) and every relative import that crosses top-level folders. This list drives the rewiring.

#### Step 2. Create the workspace skeleton (11:20–12:00)

1. Create the `apps`, `packages`, `services` and `infra` folders, and a minimal package manifest for each package in the target tree.
   - Package names use the `@briefready/` scope.
   - Each manifest is private, with no publishing.
2. Add the root workspace definition and install, so the lockfile records the workspace links. Never edit the lockfile by hand.
3. Add the task-runner configuration (check its current configuration format in its docs).
4. Add the shared TypeScript presets and make every package extend one of them.

#### Step 3. Move the pure code into packages (12:00–13:30)

Move in dependency order, running the moved tests after each step:

1. `src/lib/contracts` → `shared/contracts/src/v1`.
   - Export everything from the package entry point under the same names, so callers only change their import path.
2. `src/config` → `shared/config`, including `recorded/`, `demo.json` and `guard-rules.json`.
   - The configuration loader and its validation move with it.
   - JSON files are read the same way as before. If the framework bundled JSON through imports, keep that mechanism, and check it still works from a package.
3. `src/lib/text`, `rules`, `checklists`, `guard`, `gaps`, `questions`, `compose`, `export`, `pipeline`, `trust.ts`, `utils` → `shared/core/src/...`.
   - The package entry point exports the same functions the app uses today.
   - Nothing in core may import the framework, the network or the clock. Fix any violation by injecting the dependency, which v1 already does for time.
4. `src/lib/llm` → `backend/llm`.
   - The Groq provider, prompt builder and parser.
   - The v1 pipeline in core receives the provider through its options, as it already does (`AnalyzeOptions.provider`), so core does not import `llm`.
5. `tests/fixtures`, `tests/helpers` → `tooling/testing`.
   - Fixtures keep their file names, so the snapshot and planted-fixture tests find them.
6. Unit tests move beside their package, for example the guard tests into `shared/core/tests`. Snapshot folders move with their test files.

#### Step 4. Move the web app (13:30–14:30)

1. Move `src/app`, `src/components`, `src/state`, `public` and the web-specific configuration into `frontend/web`:
   - framework config;
   - the `next-env` declaration;
   - the Playwright config;
   - the end-to-end tests.
2. Group components by feature as listed in the migration map. Fill the README-only placeholder folders with the real files, then remove the placeholders.
3. Put the marketing pages (landing, trust, how-it-works) in a `(marketing)` route group. Route groups do not change URLs; confirm in the installed framework's docs. As `AGENTS.md` warns, this framework version differs from older ones, so read the bundled docs in `node_modules/next/dist/docs/`.
4. Move `src/lib/server` (rate limit, security headers, health, the v1 analyse handler) into `frontend/web/src/server`. Leave a note in `backend/observability` and `backend/api` that the rate limiter and headers will be generalised in Phase 10.
5. Rewire imports from the `@/` alias to package names for moved code. Keep `@/` only for app-internal paths in `frontend/web`.
6. The framework may need to be told to transpile workspace packages that ship TypeScript source. Check the current option for that in the framework docs.

#### Step 5. Evaluation, scripts and CI (14:30–15:30)

1. Point the evaluation runner and its config at `@briefready/core`.
2. Recreate the npm scripts at the root as task-runner commands with the same names (`dev`, `build`, `test`, `test:e2e`, `lint`, `typecheck`, `format`, `format:check`, `eval`, `record`), so the README stays familiar.
3. Rewrite CI as two workflows:
   - **pull request and push:** install, then for affected packages lint, format check, type-check, test and build; the key-leak check on `frontend/web`; end-to-end tests when `frontend/web` or its dependencies changed;
   - **nightly:** everything, plus the evaluation smoke run.
4. Add the import-boundary lint rule and fix every violation it reports.
5. Add the JSON Schema export and the "generated files up to date" check (empty for now).

#### Step 6. Verify and merge (15:30–16:00)

1. Run every baseline check again and compare:
   - **Tests:** identical counts.
   - **Snapshots:** identical content; no snapshot may be re-recorded in this phase.
   - **Build:** passes.
   - **End-to-end:** passes.
   - **Evaluation:** the results file is byte-identical apart from timestamps and the version field.
2. Start the dev server and click through `/analyse` with two examples and the guard demo.
3. Open the pull request with the baseline comparison table, merge, and tag `phase-9-part-1`.

### 7. Behaviour specifications

| Check                                                                     | Expected                            |
| ------------------------------------------------------------------------- | ----------------------------------- |
| `/`, `/analyse`, `/trust`, `/how-it-works`, `/api/analyze`, `/api/health` | Same URLs, same responses           |
| Unit and integration test count                                           | Equal to the baseline               |
| Planted-fixture test                                                      | 20 of 20 as before                  |
| `npm run dev` at the root                                                 | Starts the web app on the same port |
| A package imports an app                                                  | Lint error                          |
| `core` imports the framework                                              | Lint error                          |

### 8. Edge cases

- **Snapshot paths.** Snapshot files record the test file path. Move them with their tests, and confirm the runner finds them rather than writing new ones. A newly written snapshot means something broke.
- **JSON imports.** Configuration files imported as JSON modules need the right module-resolution settings in the package's TypeScript preset.
- **Environment files.** `.env.local` moves to `frontend/web/.env.local` on each developer machine. **Never commit it.** Check the ignore rules cover the new location.
- **The `.superpowers` ledger and `test-results`** are tooling output: leave them at the root, and keep `test-results` ignored.

### 9. Acceptance criteria

- [ ] The baseline comparison is identical (tests, snapshots, evaluation output, end-to-end).
- [ ] Every package has a README and passes its own lint, type-check and test tasks.
- [ ] Import-boundary violations are zero.
- [ ] CI passes on the pull request, and the affected-only logic is demonstrated with a change to one package.
- [ ] The root README is updated.

### 10. Pitfalls

- **Changing code while moving it.** Resist every "while I'm here" fix. Log it and fix it in a later phase.
- **Big-bang move.** Move one package at a time and run its tests each time.
- **Framework transpilation of workspace packages.** If the web build cannot import TypeScript from a package, use the framework's documented option rather than pre-building with a custom script.

### 11. Exit gate

`phase-9-part-1` tagged on `main`, all baseline checks identical, and the v1 production deploy rebuilt from the new layout and still live.

---

## Part 2 — Local Platform and Infrastructure

### 1. Goal

One command starts the whole v2 platform on a developer laptop, with health checks and sensible defaults. A second command stops it and keeps data; a third wipes it. Every later phase develops and tests against this platform.

### 2. Components to run locally

| Component                                      | Purpose                                                   | Notes to verify on build day                                                                                                                                                  |
| ---------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase local stack                           | Postgres (with pgvector available), Auth, Storage, Studio | Check the Supabase CLI's current start command, the ports it uses, whether pgvector is enabled by default, and how to set the write-ahead log level to `logical` for Debezium |
| Redpanda (single node)                         | Event bus (Kafka API)                                     | Developer mode settings for a single node; memory limit suitable for a laptop                                                                                                 |
| Redpanda Console                               | Inspect topics, messages and consumer groups              | Optional but strongly recommended for debugging                                                                                                                               |
| Debezium Server                                | Outbox change data capture into Redpanda                  | Uses the Postgres connector with the outbox router; needs a replication slot and a publication                                                                                |
| Temporal (development server)                  | Durable workflows and timers, with its web UI             | The Temporal CLI's development server is the simplest option; check whether to run it as a container or a local binary                                                        |
| Redis                                          | Realtime fan-out, rate limits, presence, cache            |                                                                                                                                                                               |
| Mail catcher (for example Mailpit)             | Captures outgoing emails locally, with a web inbox        | No real email leaves a laptop                                                                                                                                                 |
| OpenTelemetry collector + a local trace viewer | Traces from every service                                 | An all-in-one local observability image (for example Grafana's LGTM image) or Jaeger; choose one                                                                              |
| Python extractor runtime                       | For Phase 11                                              | Runs as a container built from `backend/extractor`, or natively with its dependency manager                                                                                   |

### 3. Deliverables

1. `infra/compose/`: the compose definition for everything except the Supabase stack, which its CLI manages.
   - Named volumes, health checks, memory limits and a shared network.
   - Ports in a documented range that avoids the web app's port.
2. `infra/redpanda/`: topic definitions from `events-v2.md` section 2 (names, partitions, retention, dead-letter topics), plus a creation script that is safe to rerun.
3. `infra/debezium/`: connector configuration for the outbox table, plus a README on how it maps outbox columns to message key, id, type and payload.
4. `infra/temporal/`: the namespace (`briefready`) and any custom search attributes (project id, graph name), plus a setup step.
5. `infra/otel/`: collector configuration that receives OTLP and exports to the local viewer.
6. Root commands, run through the task runner:

   | Command           | What it does                                         |
   | ----------------- | ---------------------------------------------------- |
   | `platform:up`     | Start everything and wait for health                 |
   | `platform:down`   | Stop, keeping volumes                                |
   | `platform:reset`  | Stop and delete volumes, after a confirmation prompt |
   | `platform:status` | Health table                                         |
   | `platform:seed`   | Phase 10 seed                                        |
   | `dev`             | Platform up, then all apps in watch mode             |

7. `.env.example` files per app listing every new variable (URLs and ports for Postgres, Redpanda brokers, Temporal address, Redis, mail, collector, storage, auth keys), with descriptions and no values. Keep them in `apps/*` and `services/*`.
8. `docs/local-development.md`:
   - prerequisites (Docker or a compatible runtime, Node 24, Python version, Supabase CLI, Temporal CLI if used);
   - the first-run steps;
   - the URLs of every web UI (Supabase Studio, Redpanda Console, Temporal UI, mail inbox, trace viewer);
   - troubleshooting.

### 4. Detailed steps

#### Step 1. Supabase local stack (13:00–14:30)

1. Initialise the Supabase project folder inside `backend/db` (or at the root if the CLI requires it; record which), so migrations live with the schema package.
2. Start the stack and record the ports and the keys it prints (local, anonymous and service keys) in `apps/*/.env.local`. **Never commit them.**
3. Enable the `vector` extension through the first migration (Phase 10). Here, only confirm it is available.
4. Configure Postgres for logical replication:
   - the write-ahead log level;
   - enough replication slots and senders for Debezium.

   Find how the Supabase local stack exposes Postgres configuration. If it cannot be changed, record that, and plan the polling relay as the local default (`events-v2.md` section 7).

5. Create a dedicated database role for Debezium with replication rights, limited to the outbox table publication.

#### Step 2. Event bus (14:00–15:30)

1. Add Redpanda in developer mode with one broker and a memory cap, plus Redpanda Console.
2. Write the topic creation step from `events-v2.md` section 2 and run it after the broker is healthy. Rerunning it must not fail when topics already exist.
3. Verify:
   - produce a test message to `br.system` and read it back in the Console;
   - delete it, or let retention handle it.

#### Step 3. Debezium (15:30–17:00)

1. Add the Debezium Server container with:
   - the Postgres source connector;
   - the outbox event router (routing by event type to topic family, message key = project id, message id header = event id);
   - the Kafka-compatible sink pointed at Redpanda.

   Check the current Debezium Server configuration keys for the Kafka sink and the outbox router in Debezium's docs.

2. It depends on the outbox table, which Phase 10 creates. Until then, create a temporary outbox table in a scratch migration, test the path, then drop it.
3. Verify the end-to-end path:
   - insert an outbox row;
   - the message appears in the right topic with the right key and headers;
   - insert a row inside a transaction that rolls back, and confirm nothing is published.
4. Write down replication-slot monitoring: how to see slot lag in Studio or with a query (described, not scripted here), and what to do if the slot falls behind.

#### Step 4. Temporal, Redis, mail, tracing (16:30–18:30)

1. Add the Temporal development server, and create the namespace and search attributes. Open the Temporal UI to confirm.
2. Add Redis with persistence off (local only).
3. Add the mail catcher and confirm its inbox opens.
4. Add the collector and local trace viewer. Send a test trace from a throwaway script and confirm it is visible. Delete the script afterwards; it is not committed.

#### Step 5. Commands, health and docs (18:30–20:00)

1. `platform:up` starts the compose services and the Supabase stack, waits on each health check, creates topics if missing, applies migrations once Phase 10 adds them, and prints a table of service names, URLs and status.
2. `platform:status` prints the same table without starting anything.
3. Write `docs/local-development.md`.
4. Ask a teammate with a clean machine to follow the doc from scratch. Every question they ask becomes a doc fix.

### 5. Behaviour specifications

| Situation                        | Expected                                                              |
| -------------------------------- | --------------------------------------------------------------------- |
| `platform:up` on a clean machine | All services healthy; table printed                                   |
| `platform:up` twice              | Second run is a no-op with the same table                             |
| Redpanda fails health            | Command exits non-zero, naming the failed service and its log command |
| Laptop with 8 GB memory          | Platform runs; total memory caps documented                           |
| `platform:reset`                 | Asks for confirmation, then deletes volumes                           |

### 6. Acceptance criteria

- [ ] One command starts everything; every web UI listed in the docs opens.
- [ ] The Debezium path is proven, including the rollback case.
- [ ] Topics, including dead-letter topics, exist with the specified retention.
- [ ] The Temporal namespace exists.
- [ ] A trace from a test process is visible.
- [ ] A teammate completed the clean-machine run using only the doc.

### 7. Pitfalls

- **Port clashes** with the Supabase stack: list all ports in one table in the doc.
- **Apple Silicon.** Some images lack arm64 builds; confirm each image runs on the team's Macs.
- **Memory.** Redpanda, Temporal, Postgres and the observability stack together are heavy. Set memory caps and make the observability stack optional through a profile.
- **Replication slot left behind.** If Debezium is stopped for long, the slot retains the write-ahead log and disk use grows. `platform:down` keeps it; `platform:reset` drops it.

### 8. Exit gate

`phase-9-part-2` tagged: one-command platform up, Debezium path proven, documentation verified on a clean machine.

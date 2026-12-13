[← v2 phase plan](README-v2.md)

# Phase 16 — Hardening, Evaluation and Release

> **Before you start:** read the [handover](handover-after-phase-10.md). It gives the folder layout, how to add code, and what Phases 9 and 10 built differently. No phase tags exist, so do not wait for one.

|                |                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Branch**     | `phase-16-hardening-evaluation-release`                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Window**     | Round 2: Fri 11 Dec 15:00 → Sun 13 Dec 08:30 IST. Round 3: Mon 14 Dec → Fri 18 Dec 09:30 IST                                                                                                                                                                                                                                                                                                                                                |
| **Depends on** | Whatever exists in each round                                                                                                                                                                                                                                                                                                                                                                                                               |
| **Unblocks**   | Round 2 and Round 3 submissions                                                                                                                                                                                                                                                                                                                                                                                                             |
| **Specs**      | `ARCHITECTURE-v2.md` sections 10, 11, 15; `decisions-v2.md` ADR-012; v1 `phase-6-reliability-security-a11y.md` (still applies to the web app); v1 `phase-7-evaluation-trust.md` (method and honesty rules still apply); `guard-multisource-spec.md` section 8; `ARCHITECTURE-v2.md` section 14; v1 `phase-8-polish-deploy-submit.md` (smoke and submission steps still apply); v1 `04-quality/acceptance-checklist.md` plus section 6 below |
| **Parts**      | Part 1: Observability, Security and Resilience; Part 2: Evaluation v2 and the Trust Page; Part 3: Cloud Deployment, Release and Submission                                                                                                                                                                                                                                                                                                  |

## Overview

Part 1 makes the platform observable, secure and resilient, and proves it. Part 2 measures every v2 claim against a baseline and publishes it on the Trust page, starting with v1's open evaluation work. Part 3 runs everything in the cloud, with staging, production, tagged releases and a submission judges can verify in minutes. Each part has a Round 2 slice and a Round 3 slice.

| Part | Scope                                    | Window                                                                                                                            |
| ---- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Observability, Security and Resilience   | Part A: Sat 12 Dec 22:00 → Sun 13 Dec 05:00 IST. Part B: Wed 16 – Thu 17 Dec                                                      |
| 2    | Evaluation v2 and the Trust Page         | Part A: Fri 11 Dec 15:00 → Sun 13 Dec 03:00 IST (dataset work first). Part B: Mon 14 – Thu 17 Dec                                 |
| 3    | Cloud Deployment, Release and Submission | Staging from Sat 12 Dec 12:00 (rolling). Round 2 release: Sun 13 Dec 03:00–08:30 IST. Round 3 release: Fri 18 Dec 03:00–09:30 IST |

Build each part on the phase branch, and tag `phase-16-part-N` when a part's exit gate passes.

## Phase exit gate

Each round, the phase is done when:

- observability and security checks are in place (chaos and load results by Round 3);
- the Trust page shows only measured numbers;
- the tagged release is in production with the smoke suite green;
- the acceptance checklist is ticked;
- the submission is confirmed with a screenshot.

---

## Part 1 — Observability, Security and Resilience

### 1. Goal

Make the platform observable, secure and resilient, and **prove it**:

- **Observable:** traces, logs and metrics across every service; a public status page.
- **Secure:** a threat-model review; security headers; dependency and secret scanning; row-level security tests; portal hardening.
- **Resilient:** chaos tests (kill a worker mid-run, make a provider fail, drop the bus, cut the speech-to-text provider) and a load test, with the results recorded.

### 2. Round 2 part deliverables

1. **Tracing** with OpenTelemetry in every Node service and in the Python extractor:
   - automatic instrumentation for HTTP, Postgres, Redis and the Kafka client where available;
   - trace context in event headers (Phase 11), so one trace spans API → outbox → relay → consumer → Temporal activity → LLM call;
   - check the current OpenTelemetry SDK setup for Node and Python.
2. **Structured logs** in JSON lines, with trace id, span id, service, level and event type. **No client text** in logs; enforce this with a log-redaction helper and a test that scans log output during the integration suite.
3. **LLM tracing** to a dedicated tool (for example Langfuse; check its hosting options and free tier):
   - one trace per agent run, with node spans, prompt version, model, tokens and cost estimate;
   - prompt and output content sent only when the workspace's redaction is on and the content is redacted, or never; choose one and record it.
4. **Error tracking** (for example Sentry; check the free tier) for web, API, realtime, workers and extractor.
5. **Metrics** (collector to the chosen backend):
   - request rate, errors and latency per route;
   - consumer lag per group;
   - dead-letter count;
   - agent run duration and outcome;
   - guard actions per run;
   - circuit breaker states;
   - LLM tokens and cost;
   - realtime connections.
6. **Status page** (`/status`, public, no client data):
   - per service: up or down, from health checks;
   - event pipeline: lag and dead letters;
   - providers: circuit states;
   - last evaluation run date;
   - last deploy version.
7. **Security, minimum for Round 2:**
   - security headers on the API and the portal pages, matching v1's policy;
   - the key-leak check extended to every app's build output;
   - dependency audit for Node and Python;
   - secret scanning in CI (check GitHub's built-in option for public repositories);
   - the row-level security test suite from Phase 10 running in CI;
   - portal rate limits verified.

### 3. Round 3 part deliverables

1. **Threat model:** a document (`docs/security/threat-model.md`) listing assets, actors, entry points and threats per entry point, with the mitigation for each:

   | Entry point  | Main threats to cover                                                                  |
   | ------------ | -------------------------------------------------------------------------------------- |
   | API          | Broken access control, injection through filters, mass assignment, rate abuse          |
   | Portal       | Token guessing, enumeration, stored XSS in answers, abuse of answers to inject prompts |
   | Realtime     | Ticket replay, cross-project subscription, flooding                                    |
   | File upload  | Malicious files, zip bombs, oversized audio, polyglot files                            |
   | LLM          | Prompt injection from client text, data leakage across workspaces                      |
   | Email        | Header injection, spoofing                                                             |
   | Supply chain | Malicious packages, leaked keys                                                        |

2. **Fixes and tests** for every "missing" mitigation found.
3. **Chaos tests**, scripted and repeatable, each with an expected outcome and a recorded result:

   | Test                                 | Expected outcome                                                                   |
   | ------------------------------------ | ---------------------------------------------------------------------------------- |
   | Kill a worker during an analysis run | Temporal retries the activity on another worker; one set of item versions results  |
   | Stop Redpanda for 60 s               | The API keeps accepting writes (outbox grows); events flow after restart; no loss  |
   | Stop Debezium                        | Switch the config to the polling relay; events flow; no duplicates in effects      |
   | Groq returns errors                  | Breaker opens; fallback model used; with both down, degraded runs labelled         |
   | STT provider disconnects mid-call    | Backup takes over or local recording starts; the call continues                    |
   | Realtime gateway restart             | Clients reconnect and resume or refetch                                            |
   | Postgres failover or restart         | Services reconnect; in-flight requests fail cleanly with `INTERNAL` and a trace id |

4. **Load test** on staging, with a load tool such as k6 (check current usage) or a Node load script:
   - 20 concurrent users adding sources and overriding labels;
   - 3 concurrent live calls from replay fixtures;
   - record the p50 and p95 latencies, consumer lag, error rate and cost.

   Results go in `docs/evaluation.md` with the date and environment. No claims beyond what was measured.

5. **Data lifecycle:**
   - the retention workflow (daily) deletes sources and derived data older than the workspace's retention, with audit events;
   - "delete project" and "delete workspace" hard-delete with cascades and an audit entry;
   - an export of a project's data (JSON and the brief PDF) for the user.

### 4. Detailed steps (Round 2 part)

1. Add an observability package setup function used by every service at start (service name, version, environment, exporter endpoint from configuration).
2. Instrument, then verify one full trace in the local viewer: add a message, see API, relay, consumer, workflow, activity and LLM spans in one trace.
3. Add log redaction and the log-scanning test.
4. Connect LLM tracing and error tracking with environment-based switches (off in tests).
5. Build the status page from health endpoints plus a small status aggregator in the API (cached for 15 s).
6. Extend CI with the security checks.

### 5. Detailed steps (Round 3 part)

1. Write the threat model as a team in a 90-minute session, then file a task for every gap.
2. Script the chaos tests against the local platform first, then staging. Each script prints PASS or FAIL against the expected outcome and saves its output.
3. Run the load test on staging at a quiet time; record the results.
4. Implement retention, deletion and export, with tests.

### 6. Acceptance criteria

- [ ] **Round 2 part:** one end-to-end trace visible; no client text in logs (test); status page live; security checks in CI.
- [ ] **Round 3 part:** threat model written and its gaps closed or recorded in `docs/limitations.md`; chaos tests run with results saved; load test recorded; retention, deletion and export working.

### 7. Pitfalls

- **Logging client text by accident** through error messages that include request bodies. The redaction helper and log-scanning test exist for this.
- **Over-instrumentation cost.** Sample traces (for example 20% in production, 100% for errors).
- **Claiming resilience without evidence.** Only report chaos and load results that were actually run.

### 8. Exit gate

Round 2 part: before the Round 2 freeze. Round 3 part: before the Round 3 freeze, with the results files committed.

---

## Part 2 — Evaluation v2 and the Trust Page

### 1. Goal

Prove each v2 claim with a measurement against a baseline, and show the results on the Trust page. Everything follows v1's honesty rules:

- numbers come only from committed results files;
- unmeasured metrics say "Not measured yet";
- dataset sources are stated;
- held-out data is run once for published numbers.

**First, finish v1's open evaluation work** from `docs/round-2-progress.md`:

- collect and label the request set;
- run the held-out evaluation;
- publish the v1 metrics.

These are the Round 2 foundation numbers.

### 2. Datasets

| Set                  | Contents                                                                                                                                         | Who makes it                                                  | Used for                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- | ------------------------------------------------- |
| v1 request set       | At least 30 single requests, as in v1 Phase 7                                                                                                    | Team (collected with permission or written, labelled as such) | v1 metrics M1–M8                                  |
| Multi-source threads | At least 15 projects, each with 2–5 sources (message, follow-up, portal answers, a chat export), with gold labels per slot **after each source** | Team-written, realistic, labelled `written_hard_case`         | Reconciler accuracy, tension and change detection |
| Call replays         | At least 5 scripted two-channel recordings (from Phase 14), with gold radar outcomes and assent cases                                            | Team-recorded with consent                                    | Live-call accuracy and latency                    |
| Scope sentinel set   | At least 12 post-signature messages per kind group (from Phase 15), with gold classification                                                     | Team-written                                                  | Sentinel precision and recall                     |
| Planted fixtures     | The v1 20 + the 10 multi-source fixtures (Phase 12)                                                                                              | Team                                                          | Guard catch rate                                  |
| Search queries       | At least 20 queries over the multi-source threads, with the gold relevant segments                                                               | Team                                                          | Memory search quality                             |

Each set has a manifest with split (dev or held-out), source type and labeller initials. Two-labeller agreement is recorded where labels are judgements.

### 3. Metrics (added to v1's M1–M8)

| Id  | Metric                              | Improvement        | Definition                                                                                                 | Baseline                                            |
| --- | ----------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| V1  | Reconciliation accuracy             | foundation         | Share of (project, slot, after-source) labels matching gold across multi-source threads                    | "latest source wins" (a naive rule)                 |
| V2  | Contradiction detection recall      | foundation         | Share of gold contradictions raised as tensions                                                            | LLM-only (no reconciler code)                       |
| V3  | Speaker-rule catch rate             | foundation         | Share of planted "your words as client evidence" cases caught                                              | none                                                |
| V4  | Live radar slot accuracy            | 1 (live call)      | Share of gold end-of-call slot labels matched by the radar before wrap-up                                  | wrap-up-only (no live pass), to show the live value |
| V5  | Speech-to-radar latency p50 and p95 | 1                  | Measured on call replays at real-time speed                                                                | none                                                |
| V6  | Assent precision                    | 1                  | Share of "agreed on call" confirmations that are correct                                                   | none                                                |
| V7  | Sentinel precision and recall       | 2 (scope sentinel) | On the sentinel set, per kind and overall                                                                  | LLM-only classifier without code checks             |
| V8  | Change-request false-alarm rate     | 2                  | Clarifications wrongly raised as change requests                                                           | LLM-only                                            |
| V9  | Memory search recall at 5           | 3 (memory)         | Share of queries where a gold segment appears in the top 5                                                 | keyword-only search                                 |
| V10 | Proposal grounding                  | 3                  | Share of proposal statements traceable to a Confirmed item (two-reviewer check)                            | LLM-only proposal                                   |
| V11 | Estimate honesty                    | 3                  | Share of estimate outputs that correctly show "no estimate" when history is insufficient (synthetic cases) | none                                                |
| V12 | Pipeline reliability                | all                | Share of sources reaching `ingested` and an analysis run without error on the datasets                     | none                                                |

### 4. Deliverables

1. **Runner extensions in `eval/`:**
   - modes for multi-source threads (feed sources in order, capture labels after each);
   - call replay (drive the replay harness, capture the radar);
   - sentinel;
   - search;
   - proposal.

   Each mode reuses cached model outputs per (item, prompt version, model), as v1 does.

2. **Baseline implementations** for each "baseline" column, behind the runner, never in the product.
3. **Results files** in the v1 format, with the new metric ids; `latest.json` extended.
4. **Trust page v2:**
   - a section per named improvement;
   - each metric with value, baseline, method and dataset size;
   - "Not measured yet" where missing;
   - the guard rules G1–G10 and R1–R6 in plain words;
   - the chaos and load test results (Phase 16) with dates;
   - limitations.
5. **Nightly evaluation workflow** (Temporal, `maintenance` queue) on the dev split with recorded outputs. It writes a dated file and emits `evaluation.completed`. The held-out split is still run manually once per round.
6. `docs/evaluation.md` updated: datasets, methods, results and limitations, including the small dataset sizes and the team-written nature of most data.

### 5. Detailed steps

**Round 2 part:**

1. Finish the v1 dataset and labels, and run v1 held-out.
2. Write the multi-source threads (15) and gold labels; implement the thread mode; measure V1–V3 and V12 on the dev split during development, and on held-out once at Sun 02:00.
3. Update the Trust page with v1 metrics and V1–V3, V12.

**Round 3 part:**

1. Record the call replays (Phase 14) and measure V4–V6.
2. The sentinel set and V7–V8.
3. Search queries and V9; proposal reviews and V10; estimate cases and V11.
4. Final held-out run Thu 17 Dec; Trust page and README updated from `latest.json`.

### 6. Acceptance criteria

- [ ] Every metric on the Trust page comes from a committed results file with date, versions and dataset size.
- [ ] Each named improvement has at least two measured metrics with baselines by the Round 3 freeze.
- [ ] Datasets have manifests and labeller records; no web-scraped content.
- [ ] Unmeasured metrics show "Not measured yet".

### 7. Pitfalls

- **Tuning on held-out data.** Use dev for every threshold (assent window, confidence floor, similarity threshold).
- **Over-claiming from small sets.** State the sizes on the Trust page, and call the numbers indicative.
- **Baselines that are strawmen.** Each baseline must be what a reasonable simpler system would do. Describe it in one sentence on the page.

### 8. Exit gate

Round 2 part: v1 metrics and the multi-source metrics live on the Trust page by the Round 2 freeze. Round 3 part: all improvement metrics live by the Round 3 freeze.

---

## Part 3 — Cloud Deployment, Release and Submission

### 1. Goal

Run every v2 service in the cloud, with:

- staging and production environments;
- automated builds and migrations;
- a tagged release per round;
- a submission that judges can verify in minutes.

### 2. Environments

| Environment | Purpose                                                   | Data                                |
| ----------- | --------------------------------------------------------- | ----------------------------------- |
| Local       | Development (Phase 9)                                     | Seed                                |
| Preview     | Web app per pull request, pointing at the staging backend | Staging                             |
| Staging     | Full stack; chaos and load tests; the demo rehearsal      | Seed + test data                    |
| Production  | Judges and the public demo account                        | Demo workspace seed + real sign-ups |

### 3. Hosting map (verify each provider's current plans, limits and free credits on the day)

| Component                                                | Host                                                                                 | Notes                                                                                                         |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Web app                                                  | Vercel                                                                               | Existing v1 project; the root moves to `frontend/web` (set the project's root directory)                      |
| API, realtime gateway, workers, polling relay, extractor | A container host (for example Railway, Render or Fly.io)                             | One image per app, built by CI; realtime needs WebSocket support and sticky routing if more than one instance |
| Postgres, Auth, Storage                                  | Supabase project per environment                                                     | Enable pgvector; confirm logical replication for Debezium, else use the polling relay in that environment     |
| Redpanda                                                 | Redpanda Cloud Serverless, or a Redpanda container on the container host for staging | Check trial credits last through 18 Dec; topic creation through the same definitions as local                 |
| Debezium Server                                          | Container on the container host                                                      | Only where logical replication is allowed                                                                     |
| Temporal                                                 | Temporal Cloud (trial credits) or a self-hosted container for staging                | Namespace per environment                                                                                     |
| Redis                                                    | Managed Redis (for example Upstash) or the container host's Redis                    |                                                                                                               |
| Email                                                    | The chosen provider with a verified sending domain, or copy-link mode                |                                                                                                               |
| Tracing, errors, LLM tracing                             | Hosted free tiers                                                                    | Environment-specific keys                                                                                     |

### 4. Deliverables

1. **Container build files** per app in `infra/deploy`, from a slim Node 24 or Python base, as non-root users, with health checks.
2. **CI/CD:**
   - on merge to `main`: build images, run migrations against staging, deploy staging, run smoke tests;
   - on a release tag: promote the same images to production, run production migrations (backward-compatible first), deploy, run smoke tests.
3. **Migration safety:**
   - migrations must be backward-compatible with the previous release (expand, then contract in a later release), so a rollback never needs a down migration;
   - a migration that cannot be backward-compatible needs a planned maintenance window, recorded in the release notes.
4. **Secrets** in each host's secret store only; the variable list from every `.env.example`; a CI check that every required variable is documented.
5. **Smoke suite** (Playwright plus API checks) for staging and production:
   - v1 smoke checklist (Quick analyse, the examples, the guard demo, Trust page);
   - sign in with the demo account;
   - create a project, add a message, wait for Done;
   - approve questions, open the portal in a second browser context, answer, see the project update live;
   - status page all green.

   Round 3 adds: a replayed call through the gateway; sign a brief and raise a change request; memory search; proposal draft.

6. **Release notes and tags:**
   - `round-2` on Sun 13 Dec;
   - `round-3` on Fri 18 Dec;
   - a GitHub release for each, with changes, metrics (from `latest.json`), known limitations and the disclosure link.
7. **Judge access:**
   - the README "Try it" section offers three paths:
     - Quick analyse (no sign-in);
     - a shared read-only demo account with seeded projects (credentials shown on the landing page; the account is a viewer in the demo workspace, so judges cannot alter it);
     - "create your own account" for the full write flow.
   - Never share real client data in the demo workspace.
8. **Submission package** (per round):
   - updated project PDF (v1 design);
   - live link;
   - repository link;
   - anything else listed in the official WhatsApp group.

   The PDF must include:
   - the "plan versus built" table;
   - the architecture diagram v2;
   - the three named improvements with their metrics;
   - the demo paths;
   - limitations;
   - disclosures.

### 5. Detailed steps

#### Staging (from Sat 12:00, rolling)

1. Create the staging Supabase project, Redpanda, Temporal namespace and Redis, and record the URLs in the host's secrets.
2. Wire the CI deploy for each app as soon as it exists, so staging always runs the latest `main`.
3. Run the smoke suite after every staging deploy.

#### Round 2 release (Sun 03:00–08:30)

1. **03:00:** final merges; staging green.
2. **04:00:** create production resources (if not already), run migrations, deploy, seed the demo workspace.
3. **05:00:** production smoke suite on a laptop and a phone; the full acceptance checklist (section 6).
4. **06:00:** fix only blockers (severity 1).
5. **07:00:** code freeze; tag `round-2`; release notes.
6. **07:30:** update the README (live links, demo account, screenshots, metrics from `latest.json`), and update the PDF.
7. **08:00:** submit on Unstop; verify every link in a private window; save a screenshot of the confirmation.
8. **After submission:** no deploys unless production breaks. Hotfixes are tagged `round-2-hotfix-n` and noted in the README.

#### Round 3 release (Fri 18 Dec 03:00–09:30)

The same steps with the Round 3 smoke additions, the `round-3` tag and the Round 3 PDF. Submit by 09:30, leaving a buffer before 10:01.

### 6. v2 acceptance checklist (in addition to v1's)

**Round 2:**

- [ ] Quick analyse unchanged in production (v1 checklist passes).
- [ ] Sign-in works; the demo viewer account works and cannot modify data.
- [ ] Adding a message to a project produces a live analysis with verified evidence; the item history and timeline show the run.
- [ ] Portal loop works end to end; nothing is sent without approval.
- [ ] Events flow without loss; the dead-letter page is empty or explained.
- [ ] Status page green; one end-to-end trace visible in the tracing tool.
- [ ] Row-level security tests pass in CI; secrets are not exposed; security headers present.
- [ ] Trust page shows only measured numbers.
- [ ] Repository public, `round-2` tagged, README and disclosures updated, PDF submitted.

**Round 3 (additionally):**

- [ ] Live call demo works in production with a measured latency on the Trust page.
- [ ] Signing and change requests work.
- [ ] Memory search and proposals work; estimates honest.
- [ ] Chaos and load results recorded.
- [ ] `round-3` tagged and submitted.

### 7. Pitfalls

- **Free-tier sleep.** Some hosts sleep idle containers; the first request after sleep is slow, and WebSockets drop. Check each host's policy, and keep the judged services awake during judging windows (for example a scheduled health ping, where the host's terms allow it).
- **Trial credits running out mid-judging.** Check the balances on 15 Dec and 17 Dec.
- **Migrations that break the previous release.** Always expand first.
- **Demo account write access.** Judges should not be able to delete the demo; use the viewer role.

### 8. Exit gate

Each round: tagged release in production, smoke suite green, acceptance checklist ticked, submission confirmed with a screenshot.

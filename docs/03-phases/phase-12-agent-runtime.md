[← v2 phase plan](README-v2.md)

# Phase 12 — LLM Gateway and Agent Runtime

> **Before you start:** read the [handover](handover-after-phase-10.md). It gives the folder layout, how to add code, and what Phases 9 and 10 built differently. No phase tags exist, so do not wait for one.

|                |                                                                                                                                                                 |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Branch**     | `phase-12-agent-runtime`                                                                                                                                        |
| **Window**     | Sat 12 Dec 06:00 → Sun 13 Dec 00:00 IST                                                                                                                         |
| **Depends on** | Phase 11 (events and segments); the gateway work can start at once                                                                                              |
| **Unblocks**   | Phases 13, 14 and 15                                                                                                                                            |
| **Specs**      | `ARCHITECTURE-v2.md` section 6; `guard-multisource-spec.md` (primary for the guard and reconciler); `decisions-v2.md` ADR-005, ADR-010; v1 `llm-prompt-spec.md` |

## 1. Goal

Build the system's "brain" while keeping v1's principle: **the model proposes, code decides.**

- An **LLM gateway** serves every workload with routing, validation, fallbacks and cost tracking.
- **Temporal workers** run durable workflows.
- The **analysis graph** (LangGraph.js) runs whenever sources are ingested. It:
  - extracts from the new segments;
  - runs the multi-source guard;
  - reconciles with the project's existing items;
  - fills gaps;
  - checks tensions across sources;
  - re-plans questions;
  - recomposes the draft brief.
- Every step is recorded for the **agent timeline**.

## 2. Deliverables

1. **`backend/llm`, the LLM gateway:**
   - The provider interface from v1 (`generate(prompt, signal)`), extended with usage reporting (input and output tokens) and a stable error kind.
   - Providers:
     - **Groq** (moved from v1);
     - **one fallback provider**: choose one with structured JSON output and record it;
     - a **recorded provider** for tests and demos (moved from v1);
     - a **scripted provider** for tests, which returns a given sequence of replies.
   - Workload routing table (configuration):

     | Workload             | Tier     | Default timeout |
     | -------------------- | -------- | --------------- |
     | `extract`            | standard | 25 s            |
     | `reconcile_classify` | strong   | 20 s            |
     | `plan_questions`     | standard | 15 s            |
     | `live_extract`       | fast     | 4 s             |
     | `coach_phrase`       | fast     | 2 s             |
     | `asked_detect`       | fast     | 2 s             |
     | `wrap_up`            | standard | 30 s            |
     | `scope_classify`     | strong   | 20 s            |
     | `proposal`           | standard | 40 s            |

     Model names come from configuration. **Verify every name and limit on build day.**

   - **Structured output:** schema validation with the v2 contracts, and one repair retry (as in v1).
   - **Circuit breaker** per provider and model:
     - opens after 5 failures in 60 s;
     - half-open probe after 30 s;
     - on open, the call goes to the fallback model;
     - if that is open too, the call returns "unavailable" and the caller uses its rules-only path.
   - **Redaction** (workspace setting, default on):
     - replace emails, phone numbers and the client's display name with placeholders before sending;
     - restore placeholders in returned summaries.

     Quotes are still verified against original segments, so redaction cannot break the guard. A quote that contains a placeholder is mapped back to the original text before G1 runs.

   - **Accounting:** per call, record provider, model, workload, tokens, duration and outcome, and a cost estimate from a price table in configuration. The table is labelled with the date its prices were checked.
2. **`backend/agents`, graphs and prompts:**
   - analysis graph (this phase);
   - the scaffolds for live coach, wrap-up, scope sentinel, proposal and follow-up (filled in Phases 13–15);
   - **prompts** as versioned text files per workload, each with a prompt version string, written to the same evidence-first rules as v1's `llm-prompt-spec.md`.
3. **`shared/core` additions:**
   - the **multi-source guard** (G1, G2 and G7 extended; G8, G9, G10);
   - the **reconciler** rules R1–R6;
   - **project-level gap and tension functions** working over all of a project's items;
   - all pure, and tested with the cases in `guard-multisource-spec.md` section 8.
4. **`backend/workers`:**
   - Temporal worker process(es) with task queues `analysis`, `notify` and `maintenance`;
   - the **analysis-starter workflow**: debounced per project; collects `source.ingested` signals for 3 seconds, then runs one analysis activity for all new sources, then repeats if more arrived;
   - the **analysis activity**: runs the analysis graph and persists its result in one transaction;
   - consumers: on `source.ingested`, signal or start the analysis-starter workflow (workflow id = `analysis-<project id>`, signal-with-start semantics; check the TypeScript SDK's signal-with-start API).
5. **Agent timeline data:** an `agent_run` row per run and an `agent_step` row per node, with:
   - duration;
   - a one-line summary;
   - guard action counts;
   - model calls;
   - tokens;
   - cost estimate.
6. **Rules-only path:** if the gateway reports unavailable, the graph skips the LLM nodes, and the code nodes still run (rule-hit Unclear items, gap Missing items). The run is marked `degraded`, with the reason shown in the timeline.

## 3. Analysis graph specification

| Order | Node               | Kind                   | Input                                                                                                | Output                                                                                                                           | Notes                                                                                                                 |
| ----- | ------------------ | ---------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 1     | Load context       | code                   | project id, new source ids                                                                           | segments of new sources, rule hits, current items with evidence, active slots, signed brief (if any), user-edited questions      | read through activity input, not inside the graph                                                                     |
| 2     | Intake router      | LLM (fast) + rules     | new segments                                                                                         | project types (with quotes), source intent (new request, reply, change, small talk), language                                    | types pass G1 like v1; non-English triggers the v1 warning                                                            |
| 3     | Resolve checklist  | code                   | types (model + keyword hints), existing active slots                                                 | active slots (union, never shrinking unless the user removes a type)                                                             |                                                                                                                       |
| 4     | Extractor          | LLM (standard)         | numbered new segments with speaker labels, rule hits, open slots, current item summaries for context | proposed findings (slot, label, quotes with segment numbers, summary, reason, vague terms), dismissals, question texts           | same evidence-first prompt rules as v1; must cite segment numbers, not character offsets                              |
| 5     | Guard              | code                   | proposals, segments                                                                                  | verified findings, guard report entries                                                                                          | rules in the order of `guard-multisource-spec.md` section 4                                                           |
| 6     | Reconcile classify | LLM (strong), optional | verified findings for slots that already have a Confirmed item                                       | classification per finding (same, different, change, clarification)                                                              | only called when such findings exist; its output is checked by R3–R5 code                                             |
| 7     | Reconciler         | code                   | verified findings, classifications, current items, signed brief                                      | item transitions (new versions), tensions, change-request drafts (signed projects)                                               | rules R1–R6                                                                                                           |
| 8     | Gaps and tensions  | code                   | all items after reconciliation, all rule hits, active slots                                          | Missing items for empty slots, Unclear items for unexplained vague hits, tensions across sources                                 | v1 gap engine and consistency checker run at project level                                                            |
| 9     | Question planner   | code + LLM (standard)  | open slots, tensions, user-edited questions                                                          | ranked questions                                                                                                                 | v1 ranker; LLM writes new question text only for new or changed gaps; user-edited questions keep their text and order |
| 10    | Composer           | code                   | items                                                                                                | draft brief, checklist, readiness                                                                                                | v1 composers; a new draft brief version only if content changed                                                       |
| 11    | Persist            | code (activity)        | all outputs                                                                                          | rows + outbox events (`items.changed`, `questions.replanned`, `tensions.changed`, `brief.version.created`, `analysis.completed`) | one transaction; item versions record `agent_run_id` and the cause event                                              |

**Interrupts.** The analysis graph has none; it changes only the freelancer's own workspace data. Any client-facing output goes through an approval (ADR-011).

## 4. Detailed steps

### Step 1. Gateway (06:00–11:00)

1. Move the v1 provider code and tests into the package (done in Phase 9). Add usage reporting.
2. Add the fallback provider, with structured output requested in that provider's documented way.
3. Routing table and configuration.
4. Circuit breaker with tests, using the scripted provider and an injected clock.
5. Redaction with tests:
   - placeholders are consistent within one call;
   - restoration works;
   - quotes containing placeholders map back exactly.
6. Accounting, with the price table and the date it was checked.

### Step 2. Guard extension and reconciler in core (06:00–14:00, in parallel)

1. Write every test from `guard-multisource-spec.md` section 8 first.
2. Implement:
   - the per-source guard wrapper around the v1 guard (segments as sentences, a source as the request);
   - the extended G1 search order;
   - G7 author and speaker checks;
   - G8, G9 (the assent window, lexicon and hedges from configuration), G10;
   - G2 with multi-span support and spoken-number equivalence.
3. Implement the reconciler R1–R6 as a pure function: current items + verified findings + classifications → transitions.
4. Re-run all v1 guard tests and the 20 planted fixtures: they must be unchanged.
5. Add **10 new planted fixtures for multi-source cases**, two per category:
   - quote from the wrong source;
   - your own words as client evidence;
   - a fake assent;
   - low-confidence OCR confirmation;
   - a contradicting value presented as the same.

### Step 3. Prompts (10:00–13:00)

1. **Extractor prompt.** Same structure as v1 (system rules, slots, rule hits, numbered text), but:
   - segments are numbered across the new sources, with source labels and speaker tags (`[S12 | Call 3 Dec | client | 12:41]`);
   - the instructions forbid citing "you" segments as client statements except when describing what the client agreed to;
   - few-shot examples include one assent pair.
2. **Reconcile-classify prompt:** compare a new finding with the current Confirmed value for the same slot, and answer only same, different, change or clarification, with the words that show it.
3. **Question-planner prompt:** v1 question rules.
4. Each prompt has a version string recorded on every agent step.

### Step 4. Graph and activity (12:00–20:00)

1. Build the analysis graph with typed state matching the table in section 3. Code nodes call `shared/core` functions; LLM nodes call the gateway.
2. Checkpointing: the activity itself is the unit of retry. Configure LangGraph checkpointing in memory per run, because a failed activity reruns from the start of the graph. Persist happens only at the end, so reruns are safe. Record this decision.
3. The activity loads context, runs the graph and persists results in one transaction with outbox events. It is idempotent per (project, set of source ids): rerunning with the same sources produces no duplicate versions (compare fingerprints before writing).
4. The analysis-starter workflow with debounce and signal-with-start; a workflow test using Temporal's time-skipping test environment (check its current API).

### Step 5. Timeline and degraded mode (18:00–22:00)

1. Each node reports a step summary, for example "Guard: 23 quotes checked · 2 repaired · 1 removed (said by you)".
2. Degraded mode: simulate an open circuit and check that the run completes with code nodes only and is marked degraded.

### Step 6. End-to-end (20:00 → Sun 00:00)

1. With the local platform:
   - add the seven v1 examples as messages to seven projects;
   - add a follow-up message to two of them that confirms one Unclear slot and contradicts one Confirmed slot.
2. Check in Studio:
   - item versions;
   - evidence linked to segments;
   - the tension;
   - re-planned questions;
   - the agent runs and steps.
3. **Compare with v1:** for each example's first message, the v2 items must match the v1 result for the same recorded model output (same labels per slot). Any difference must be explained by a v2 rule.

## 5. Behaviour specifications

| Situation                                                                              | Expected                                                                                            |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| One message source ingested                                                            | One run; items match v1 for the same model output                                                   |
| Five portal answers in two seconds                                                     | One run covering all five (debounce)                                                                |
| Follow-up confirms "deadline 20 December"                                              | Deadline Unclear → Confirmed, with new evidence; questions re-planned without the deadline question |
| Follow-up says "launch 25 December" after 20 December was Confirmed, no change wording | Unclear + T4 tension                                                                                |
| Model cites a "you" segment for a budget                                               | Guard removes it (G8)                                                                               |
| Provider circuit open                                                                  | Fallback model used; if both open, degraded run                                                     |
| Activity crashes after the LLM calls but before persisting                             | Retry reruns the graph; no duplicate versions                                                       |
| User edited a question earlier                                                         | Re-plan keeps its text and position                                                                 |

## 6. Acceptance criteria

- [ ] All multi-source guard and reconciler tests pass. v1 guard tests and the 20 planted fixtures are unchanged, and the 10 new fixtures pass.
- [ ] Gateway tests (routing, breaker, fallback, redaction, accounting) pass with no real model calls.
- [ ] The analysis workflow debounces and is idempotent (tests).
- [ ] The end-to-end check in step 6 matches v1 on first messages, and shows the correct reconciliation on follow-ups.
- [ ] Agent runs and steps are recorded with tokens and cost estimates.

## 7. Pitfalls

- **Letting the reconciler's LLM decide.** Its classification is checked by code; code wins.
- **Non-deterministic workflow code.** All I/O and randomness belong in activities.
- **Prompt growth.** Context includes only summaries of existing items, not all past segments, so long projects do not blow the token budget. Phase 15's memory search is the way to pull older evidence.
- **Free-tier limits.** Groq's limits are shared by all users of one key (see `docs/limitations.md`). Debounce, cache intake results per source, and show degraded runs honestly.

## 8. Exit gate

`phase-12` tagged: sources trigger durable, debounced, idempotent analysis runs that persist verified, reconciled items, with a visible timeline and a working degraded mode.

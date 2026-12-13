[← Documentation home](../README.md) · Quality

# BriefReady — Test Plan

<details>
<summary><b>Contents</b></summary>

- [1. Test levels and tools](#1-test-levels-and-tools)
- [2. Unit tests](#2-unit-tests)
- [3. Integration tests](#3-integration-tests)
- [4. End-to-end tests (Playwright)](#4-end-to-end-tests-playwright)
- [5. Evaluation tests](#5-evaluation-tests)
- [6. Manual checks per gate](#6-manual-checks-per-gate)
- [7. Defect handling after Gate C](#7-defect-handling-after-gate-c)

</details>

This plan lists every test the Round 2 build needs, grouped by level. Each entry names the test case and its expected result. Unit and integration tests run in CI on every push. End-to-end tests run against preview and production deploys. The evaluation runs on demand (Phase 7).

---

## 1. Test levels and tools

| Level                                | Tool                              | Runs                                             | Network                                     |
| ------------------------------------ | --------------------------------- | ------------------------------------------------ | ------------------------------------------- |
| Unit                                 | Vitest                            | CI, every push                                   | None                                        |
| Integration (pipeline and API route) | Vitest with the recorded provider | CI, every push                                   | None                                        |
| Snapshot (composers, formatters)     | Vitest snapshots                  | CI, every push                                   | None                                        |
| End-to-end                           | Playwright                        | Against preview deploys and production at gates  | Live app (recorded examples where possible) |
| Evaluation                           | Evaluation runner                 | Manually, dev split during tuning, held-out once | Real model, cached                          |
| Manual                               | Checklists                        | Gates A–D                                        | Live app                                    |

Rule: no unit or integration test may call the real model. "Live" developer checks are kept in a separate test file that CI excludes.

---

## 2. Unit tests

### 2.1 Text layer (`lib/text`)

| Id    | Case                                   | Expected                                                             |
| ----- | -------------------------------------- | -------------------------------------------------------------------- |
| TX-01 | Curly quotes and apostrophes           | Normalised to straight; mapping back returns the curly originals     |
| TX-02 | Repeated spaces and tabs               | Collapsed in the normalised copy; spans map to the full original run |
| TX-03 | Windows line endings                   | Unified before indexing; positions consistent                        |
| TX-04 | Emoji inside a sentence                | Offsets correct in code units; highlight text equals the quote       |
| TX-05 | Non-Latin script                       | Indexed; no crash                                                    |
| TX-06 | Abbreviations "e.g.", "approx.", "Dr." | No sentence break                                                    |
| TX-07 | Bullet list lines                      | Each bullet a sentence                                               |
| TX-08 | Text with no punctuation               | One sentence                                                         |
| TX-09 | 6,000 characters                       | Completes quickly; index map length equals normalised length         |

### 2.2 Rules engine (`lib/rules`)

| Id    | Case                                             | Expected                             |
| ----- | ------------------------------------------------ | ------------------------------------ |
| RU-01 | "modern" vs "modernisation"                      | Only the whole word matches          |
| RU-02 | "nothing too fancy"                              | One hit, phrase wins over "fancy"    |
| RU-03 | "ASAP", "as soon as possible"                    | Time hits, deadline slot, severity 2 |
| RU-04 | "15 January 2027", "2027-01-15", "25/12"         | Explicit dates, not vague            |
| RU-05 | "03/04", "5.6"                                   | Ambiguous numeric, vague             |
| RU-06 | "before Diwali", "by Pongal"                     | Festival, vague                      |
| RU-07 | "next week", "in 10 days", "end of the month"    | Relative, vague                      |
| RU-08 | "mid-January", "by the 15th"                     | Partial, vague                       |
| RU-09 | "3/4 of the pages"                               | No date                              |
| RU-10 | "₹25,000", "Rs 25k", "2 lakh", "1.5L", "$500"    | Explicit amounts with correct values |
| RU-11 | "40–60k", "between 1 and 2 lakh", "around 25k"   | Ranges                               |
| RU-12 | "200 invoices a month", "3 outlets"              | No amount                            |
| RU-13 | "low budget" with "₹20,000" in the same sentence | Only the amount is a budget hit      |
| RU-14 | Type keywords on each example                    | Expected type hints                  |
| RU-15 | "web app"                                        | Software, not mobile                 |
| RU-16 | Performance at 6,000 characters                  | Under budget with CI margin          |

### 2.3 Checklists and gap engine

| Id    | Case                                                    | Expected                                                   |
| ----- | ------------------------------------------------------- | ---------------------------------------------------------- |
| CK-01 | Website                                                 | 13 slots                                                   |
| CK-02 | Mobile app                                              | 14 slots                                                   |
| CK-03 | Website + design                                        | 16 slots                                                   |
| CK-04 | No type                                                 | 11 slots including `project_type`                          |
| CK-05 | G7 activates `platforms` on a website                   | 14 slots                                                   |
| GP-01 | Empty model output, `ex-vague`                          | Unclear items from rule hits; Missing for every other slot |
| GP-02 | Vague hit overlapping a Confirmed item of the same slot | Attached; item downgraded                                  |
| GP-03 | Vague hit in a slot with an Unclear item elsewhere      | Attached as extra evidence; no new item                    |
| GP-04 | Accepted dismissal                                      | No item created; dismissal reported                        |
| GP-05 | Every example                                           | Every active slot has an item                              |

### 2.4 Assumption Guard

All 25 cases in [`assumption-guard-spec.md`](../02-technical/assumption-guard-spec.md) section 13, numbered GD-01 to GD-25 in table order, plus:

| Id    | Case                           | Expected                                   |
| ----- | ------------------------------ | ------------------------------------------ |
| GD-P1 | Never upgrades (property test) | No output label stronger than input        |
| GD-P2 | Quotes exact (property test)   | Original text at the span equals the quote |
| GD-P3 | Determinism                    | Same input, deep-equal output              |
| GD-P4 | Idempotence                    | Guarding guarded output changes nothing    |
| GD-F1 | 20 planted fixtures            | Each outcome as expected                   |

### 2.5 Consistency checker

| Id    | Case                                 | Expected                                           |
| ----- | ------------------------------------ | -------------------------------------------------- |
| TN-01 | `ex-architect`                       | T1 and T4                                          |
| TN-02 | `ex-bakery`                          | None                                               |
| TN-03 | `ex-gym-app`                         | No T2 (scope count under 5)                        |
| TN-04 | Two deadlines in different sentences | T4 on deadline                                     |
| TN-05 | Tension never changes labels         | Item labels identical with and without the checker |

### 2.6 Questions, composers, export

| Id        | Case                                                                    | Expected                                             |
| --------- | ----------------------------------------------------------------------- | ---------------------------------------------------- |
| QN-01     | Deterministic order on all examples                                     | Stable snapshot                                      |
| QN-02     | Ask first on `ex-vague`                                                 | Highest-weight blocking slots                        |
| QN-03     | Model question over 160 characters                                      | Template used                                        |
| QN-04     | Template `{wording}` fill                                               | Shortest vague phrase, quoted, at most 40 characters |
| QN-05     | No question for a Confirmed slot                                        | None                                                 |
| QN-06     | Tension raises its slot's question                                      | Higher position than without the tension             |
| BR-01     | Rule G6: only Unclear, Missing and assumption items                     | No confirmed field                                   |
| BR-02     | Confirmed values joined with source ids                                 | Correct                                              |
| BR-03     | "To be confirmed" with client wording                                   | Correct quote shown                                  |
| BR-04     | Not covered list                                                        | Equals the Missing slots in order                    |
| BR-05     | Standard terms and assumptions                                          | In their own sections only                           |
| CL-01     | Confirmed list "logo, business cards and five Instagram post templates" | Three entries                                        |
| CL-02     | No Confirmed items                                                      | Empty checklist                                      |
| RD-01     | Readiness with overrides                                                | Recomputed; assumptions excluded                     |
| EX-01..04 | Plain, Markdown, WhatsApp, email on two examples                        | Snapshots match                                      |
| EX-05     | WhatsApp text over 1,500 characters                                     | Trimmed to Ask first and Next with a follow-up line  |

### 2.7 Contracts and config

| Id    | Case                                                     | Expected                                        |
| ----- | -------------------------------------------------------- | ----------------------------------------------- |
| CF-01 | Every config file validates                              | Pass                                            |
| CF-02 | Cross-file references                                    | Every slot id exists; every slot has a template |
| CF-03 | Examples within length limits                            | Pass                                            |
| CT-01 | Every schema accepts a valid sample and rejects bad ones | Pass                                            |

### 2.8 Store (client)

| Id    | Case                                             | Expected                      |
| ----- | ------------------------------------------------ | ----------------------------- |
| ST-01 | Override, then reset                             | Label returns; marker removed |
| ST-02 | Add and remove assumption                        | Counts and readiness correct  |
| ST-03 | Edits survive tab switch; cleared on New request | Correct                       |
| ST-04 | Standard terms storage unavailable               | Feature hidden; no exception  |

---

## 3. Integration tests

| Id    | Case                                                                           | Expected                                                               |
| ----- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| IN-01 | Analyse `ex-bakery` with recorded provider                                     | 200; schema-valid; mode `full`; guard report filled                    |
| IN-02 | Each validation error (`EMPTY_INPUT`, `TOO_SHORT`, `TOO_LONG`, `INVALID_BODY`) | 400 with the code                                                      |
| IN-03 | Provider timeout                                                               | 200; mode `rules-only`; reason `provider_timeout`                      |
| IN-04 | Each other provider error                                                      | Matching degraded reason                                               |
| IN-05 | Invalid JSON then valid JSON                                                   | Retried once; mode `full`; `meta.retried` true                         |
| IN-06 | Invalid twice                                                                  | rules-only; `invalid_model_output`                                     |
| IN-07 | Example id with failing provider                                               | mode `recorded`                                                        |
| IN-08 | `demo: guard`                                                                  | mode `demo`; four plant entries; no provider call                      |
| IN-09 | Rate limit: 11th request in 10 minutes from one IP                             | 429 with retry-after                                                   |
| IN-10 | `FORCE_RULES_ONLY`                                                             | Provider never called                                                  |
| IN-11 | Hard-case suite (Phase 6 step 6)                                               | Every case schema-valid, no throw                                      |
| IN-12 | Logging                                                                        | No log entry contains any part of the request text (spy on the logger) |
| IN-13 | Health route                                                                   | Fields present; provider not called                                    |

---

## 4. End-to-end tests (Playwright)

| Id     | Flow                                    | Expected                                                                |
| ------ | --------------------------------------- | ----------------------------------------------------------------------- |
| E2E-01 | Pick `ex-bakery` → Analyse → Review     | Three label types visible                                               |
| E2E-02 | Click a Confirmed card                  | Matching text highlighted in the left pane                              |
| E2E-03 | Click a highlight                       | Card selected in Review                                                 |
| E2E-04 | Questions → copy WhatsApp               | Clipboard text starts with the greeting and contains numbered questions |
| E2E-05 | Brief tab                               | "To be confirmed" present; source chips present                         |
| E2E-06 | Override a label                        | Readiness text changes                                                  |
| E2E-07 | Guard demo link                         | Demo banner and four guard entries                                      |
| E2E-08 | Mobile viewport (390 × 844)             | Request/Results switch works; copy works                                |
| E2E-09 | Keyboard-only path to copying questions | Completes without the mouse                                             |
| E2E-10 | Trust page                              | Metric cards render values or "Not measured yet"                        |

Clipboard checks need clipboard permissions in the browser context. Check Playwright's current docs for how to grant them.

---

## 5. Evaluation tests

See Phase 7 for the full method. The metric functions themselves are unit-tested on a tiny dataset with known answers:

| Id    | Case                                              | Expected                      |
| ----- | ------------------------------------------------- | ----------------------------- |
| EV-01 | Recall and precision on a hand-made 3-request set | Known values                  |
| EV-02 | Vague-term matching with overlapping spans        | Counted once                  |
| EV-03 | Unsupported-claim sheet parsing                   | Correct rate per mode         |
| EV-04 | Runner reuses cached model output across modes    | One provider call per request |

---

## 6. Manual checks per gate

| Gate | Manual checks                                                           |
| ---- | ----------------------------------------------------------------------- |
| A    | Phase 1 acceptance list on production                                   |
| B    | Every example end to end; questions and brief present; plain copy works |
| C    | Phase 6 acceptance list; feature flags set for anything cut             |
| D    | Phase 8 smoke checklist on laptop and phone; acceptance checklist       |

---

## 7. Defect handling after Gate C

- **Severity 1** (workflow broken, wrong label shown as Confirmed, crash): fix immediately and redeploy.
- **Severity 2** (feature wrong but the workflow is intact): fix if the fix is small, else switch the feature off with its flag.
- **Severity 3** (cosmetic): fix during polish if worthwhile.
- Every fix gets a regression test before merging.

---

← [Phase 8 — Polish, Deploy and Submit](../03-phases/phase-8-polish-deploy-submit.md) &nbsp;·&nbsp; [Round 2 Acceptance Checklist (go / no-go)](../04-quality/acceptance-checklist.md) →

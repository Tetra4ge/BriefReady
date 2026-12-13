# BriefReady — Build Documentation (Round 2)

> **Receipts, not guesses.** Nothing becomes a fact unless the client said it.

BriefReady turns one pasted client request into an evidence-backed project brief. Every point in the request is labelled **Confirmed**, **Unclear** or **Missing**. Every Confirmed or Unclear point is backed by a quote that code has verified in the original text. The brief and checklist are built only from Confirmed facts, and the gaps become a ranked list of questions ready to send to the client.

This folder holds everything needed to build the Round 2 working prototype from scratch. It contains no source code: it describes what to build, how each part must behave, and how to tell that a part is done.

---

## 1. Milestones

The build passes through four gates, in order:

| Gate                  | What must be true                                              |
| --------------------- | -------------------------------------------------------------- |
| **A: MVP live**       | Public URL: paste → labelled items with verified quotes → copy |
| **B: Core complete**  | Full guard, gap detection, review workspace, brief, questions  |
| **C: Feature freeze** | No new features after this, only fixes, tests, docs, polish    |
| **D: Code freeze**    | Final deploy tagged `round-2`                                  |
| **Submission**        | Repository link, live link and updated project PDF submitted   |

The phases are built in parallel where the dependency graph allows (section 4).

---

## 2. What Round 2 is judged on

The build is shaped around the Round 2 rubric:

| Criterion                       | Points | What the build must show                                                                                                       |
| ------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------ |
| Core workflow runs end to end   | 30     | Any request a judge pastes goes all the way to copied questions without errors, including odd inputs                           |
| Technical depth and reliability | 25     | Verified quotes, a deterministic guard, schema validation, a rules-only fallback, tests and measured metrics                   |
| Progress against the plan       | 20     | Everything promised as "Must" in the Round 1 plan exists and works                                                             |
| The three named improvements    | 15     | Quote verification, vague-term and missing-decision detection, and prioritised copy-ready questions, each working and measured |
| Usability so far                | 10     | A first-time user succeeds without help; clear labels, examples, feedback on every action                                      |

Round 3 judges completion of the same three improvements, so their names never change.

---

## 3. Document map and reading order

### Product

| Document                                        | What it covers                                                     |
| ----------------------------------------------- | ------------------------------------------------------------------ |
| [Product requirements (PRD)](01-product/PRD.md) | What we build and why: features, user stories, acceptance criteria |

### Technical

| Document                                                                  | What it covers                                                                  |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| [Technical requirements (TRD)](02-technical/TRD.md)                       | Architecture, stack, repository structure, modules, API, security, deployment   |
| [Data contracts](02-technical/data-contracts.md)                          | Every data shape that crosses a module boundary, field by field                 |
| [Assumption Guard](02-technical/assumption-guard-spec.md)                 | The seven guard rules, matching algorithm, guard report                         |
| [Rules, checklists and lexicon](02-technical/rules-checklists-lexicon.md) | Checklists, slots, weights, vague terms, patterns, question templates, examples |
| [LLM prompt](02-technical/llm-prompt-spec.md)                             | What the model receives, what it must return, provider settings                 |
| [UI design system](02-technical/ui-design-system.md)                      | Brand, layout, screens, components, states, accessibility                       |

### Quality

| Document                                                   | What it covers                                                       |
| ---------------------------------------------------------- | -------------------------------------------------------------------- |
| [Test plan](04-quality/test-plan.md)                       | Unit, integration, end-to-end and evaluation tests, with named cases |
| [Acceptance checklist](04-quality/acceptance-checklist.md) | The final go / no-go list before submission                          |

The phase documents are listed in section 4. Files the build itself produces, such as `docs/disclosures.md` and `docs/limitations.md`, will sit in this folder beside these documents.

Reading order for anyone joining the build:

1. This README.
2. PRD sections 1–5, to understand the product.
3. TRD sections 1–4, for the architecture and repository structure.
4. [`data-contracts.md`](02-technical/data-contracts.md). Everything else depends on these shapes.
5. The phase document you are working on, plus the specification documents it references.

---

## 4. Phase overview and dependencies

| Phase | Name                                                                                   | Depends on                         | Produces                                                                                              |
| ----- | -------------------------------------------------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 0     | [Foundation](03-phases/phase-0-foundation.md)                                          | none                               | Repository, scaffold, tooling, deploy pipeline, contracts skeleton, config files                      |
| 1     | [Core pipeline](03-phases/phase-1-core-pipeline.md)                                    | 0                                  | Normaliser, sentence index, LLM adapter, analyse API, minimal UI, first deploy (Gate A)               |
| 2     | [Assumption Guard](03-phases/phase-2-assumption-guard.md)                              | 0, contracts                       | Guard rules G1–G7, guard report, unit tests                                                           |
| 3     | [Gap detection](03-phases/phase-3-gap-detection.md)                                    | 0, contracts                       | Rules engine (vague terms, dates, amounts, project type), checklists, gap engine, consistency checker |
| 4     | [Review workspace](03-phases/phase-4-review-workspace.md)                              | 1 (sample JSON is enough to start) | Two-pane workspace, evidence highlighting, item cards, filters, readiness meter, guard report panel   |
| 5     | [Draft studio](03-phases/phase-5-draft-studio.md)                                      | 2, 3, 4                            | Question ranking, brief, checklist, inline editing, copy formats, print export, standard terms        |
| 6     | [Reliability, security, accessibility](03-phases/phase-6-reliability-security-a11y.md) | 1–5                                | Rules-only fallback, error model, rate limiting, headers, instant rule preview, accessibility pass    |
| 7     | [Evaluation and trust](03-phases/phase-7-evaluation-trust.md)                          | 2, 3                               | Labelled test set, evaluation runner, metrics files, Trust page, guard demo mode                      |
| 8     | [Polish, deploy, submit](03-phases/phase-8-polish-deploy-submit.md)                    | all                                | Final UI polish, docs in repository, tagged release, submission                                       |

```mermaid
flowchart LR
    P0[0 Foundation] --> P1[1 Core pipeline] --> P4[4 Review workspace] --> P5[5 Draft studio]
    P0 --> P2[2 Assumption Guard] --> P5
    P0 --> P3[3 Gap detection] --> P5
    P5 --> P6[6 Reliability] --> P8[8 Submit]
    P2 --> P7[7 Evaluation and trust]
    P3 --> P7
    P7 --> P8
```

Phases 2, 3 and 4 run in parallel because they depend only on the data contracts fixed in Phase 0. Phase 4 starts against sample JSON files instead of the live API. Phase 7 dataset work can start early; its runner needs Phases 2 and 3.

---

## 5. Rules of the build

1. **Contracts first.** The shapes in [`data-contracts.md`](02-technical/data-contracts.md) are agreed and committed in Phase 0. Any change to them is a deliberate, announced change to that file first, then to the code.
2. **Deploy early, deploy often.** The app is live on a public URL by Gate A and redeployed after every merged change. The main branch is always deployable.
3. **The model proposes, code decides.** No label, quote, Missing item or brief field reaches the user without passing deterministic code. Never fix a correctness problem only by editing the prompt.
4. **Nothing stored.** Pasted client text is never written to disk, a database or logs.
5. **Every module is testable without the network.** The LLM is reached only through the adapter, and every other module is a pure function over data.
6. **Scope discipline.** Anything not marked Must or Should in the PRD waits for Round 3. After Gate C, only fixes.
7. **Honest output.** No fake progress animations, no invented numbers on the Trust page, and recorded or demo outputs are always labelled.
8. **Disclose.** The repository's `docs/disclosures.md` names the LLM provider and model, the libraries and their licences, any starter template, and any AI-generated code.

---

## 6. Definition of done for Round 2

The build is done when every item in [`04-quality/acceptance-checklist.md`](04-quality/acceptance-checklist.md) is ticked. In short:

- The live URL runs the full workflow on all seven example requests and on unseen text.
- The guard demo visibly removes a planted fake quote.
- The Trust page shows real measured metrics from the evaluation runner, each with its baseline.
- The rules-only fallback works when the AI provider is switched off.
- The repository is public, tagged `round-2`, with README, architecture notes, disclosures and evaluation results.
- The updated project PDF, live link and repository link are submitted.

---

## 7. Glossary

| Term             | Meaning                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------ |
| Request          | The single block of client text the user pastes                                                              |
| Slot             | One decision a brief needs (for example deadline, pages, budget). Slots come from checklists                 |
| Checklist        | The set of slots that applies to a project type. The universal checklist always applies                      |
| Item             | One finding about one slot, with a label, a summary, evidence and a reason                                   |
| Evidence         | A quote from the request (or the client's reply), with exact character positions                             |
| Confirmed        | The client clearly stated it, and the quote supports it                                                      |
| Unclear          | The client mentioned it, but too vaguely to act on                                                           |
| Missing          | The client did not mention it at all                                                                         |
| Assumption       | Something the user (the builder) adds themselves. Always shown separately and never counted as a client fact |
| Assumption Guard | Deterministic code that verifies evidence and enforces labels after the model runs                           |
| Guard report     | The list of everything the guard checked, repaired, downgraded, removed or added                             |
| Rules engine     | Deterministic detectors for vague terms, dates, amounts and project-type hints                               |
| Gap engine       | Code that guarantees every checklist slot ends up with an item                                               |
| Tension          | Two parts of the request that pull against each other (for example "simple" alongside eight features)        |
| Readiness        | Confirmed slots divided by active slots, shown as "4 of 13 decisions confirmed"                              |
| Standard terms   | The user's own default terms (for example revision rounds), saved only in their browser                      |
| Rules-only mode  | The degraded mode that runs without the AI provider                                                          |

---

## 8. BriefReady v2 (Phases 9–16)

v1 (Phases 0–8) is the stateless Quick analyse tool. v2 turns it into an event-driven, multi-agent platform: projects with multi-source evidence, a real backend, a client portal, a live discovery-call coach, signed briefs with a scope sentinel, and project memory. Start with the [v2 phase plan](03-phases/README-v2.md).

| Document                                                       | What it covers                                                                              |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| [v2 phase plan](03-phases/README-v2.md)                        | Phases 9–16, schedule, cut order, the three Round 3 improvements, rules of the v2 build     |
| [Architecture v2](02-technical/ARCHITECTURE-v2.md)             | Services, technology map, agents, real-time call design, security, deployment               |
| [Decisions v2](02-technical/decisions-v2.md)                   | Architecture decision records (why TypeScript core, Redpanda, Debezium, Temporal, Supabase) |
| [Codebase structure v2](02-technical/codebase-structure-v2.md) | Target monorepo tree and the file-by-file migration map from today's code                   |
| [Data model v2](02-technical/data-model-v2.md)                 | Postgres schema, row-level security, state machines, seed                                   |
| [Events v2](02-technical/events-v2.md)                         | Event envelope, topics, catalogue, producer and consumer rules                              |
| [Multi-source guard](02-technical/guard-multisource-spec.md)   | G1, G2, G7 extended; G8–G10; reconciler rules R1–R6                                         |

# BriefReady — Build Documentation (Round 2)

BriefReady turns one pasted client request into an evidence-backed project brief. Every point in the request is labelled **Confirmed**, **Unclear** or **Missing**. Every Confirmed or Unclear point is backed by a quote that code has verified in the original text. The brief and checklist are built only from Confirmed facts, and the gaps become a ranked list of questions ready to send to the client.

This folder holds everything needed to build the Round 2 working prototype from scratch. It contains no source code: it describes what to build, how each part must behave, and how to tell that a part is done.

---

## 1. Deadline and time budget

| Milestone | Date and time (IST) | Meaning |
|---|---|---|
| Build starts | Fri 11 Dec, 07:30 | Repository created, first commit |
| **Gate A: MVP live** | Fri 11 Dec, 18:00 | Public URL: paste → labelled items with verified quotes → copy |
| **Gate B: Core complete** | Sat 12 Dec, 14:00 | Full guard, gap detection, review workspace, brief, questions |
| **Gate C: Feature freeze** | Sat 12 Dec, 23:00 | No new features after this, only fixes, tests, docs, polish |
| **Gate D: Code freeze** | Sun 13 Dec, 07:00 | Final deploy tagged `round-2` |
| **Submission** | Sun 13 Dec, by 08:30 | Repository link, live link and updated project PDF submitted |
| Official Round 2 deadline | Sun 13 Dec, 10:00 | Hard stop, with no buffer after it |

The phases are built in parallel where the dependency graph allows (section 4). Each phase document names its own time box.

---

## 2. What Round 2 is judged on

The build is shaped around the Round 2 rubric:

| Criterion | Points | What the build must show |
|---|---|---|
| Core workflow runs end to end | 30 | Any request a judge pastes goes all the way to copied questions without errors, including odd inputs |
| Technical depth and reliability | 25 | Verified quotes, a deterministic guard, schema validation, a rules-only fallback, tests and measured metrics |
| Progress against the plan | 20 | Everything promised as "Must" in the Round 1 plan exists and works |
| The three named improvements | 15 | Quote verification, vague-term and missing-decision detection, and prioritised copy-ready questions, each working and measured |
| Usability so far | 10 | A first-time user succeeds without help; clear labels, examples, feedback on every action |

Round 3 (16–18 Dec) judges completion of the same three improvements, so their names never change.

---

## 3. Document map and reading order

```text
briefready-build-docs/
├── README.md                          ← you are here: overview, timeline, rules of the build
├── 01-product/
│   └── PRD.md                         ← what we build and why: features, user stories, acceptance criteria
├── 02-technical/
│   ├── TRD.md                         ← architecture, stack, repository structure, modules, API, security, deployment
│   ├── data-contracts.md              ← every data shape that crosses a module boundary, field by field
│   ├── assumption-guard-spec.md       ← the seven guard rules, matching algorithm, guard report
│   ├── rules-checklists-lexicon.md    ← decision checklists, slots, weights, vague-term lexicon, date and amount patterns, question templates, example requests
│   ├── llm-prompt-spec.md             ← what the model receives, what it must return, provider settings
│   └── ui-design-system.md            ← brand, layout, screens, components, states, accessibility
├── 03-phases/
│   ├── phase-0-foundation.md
│   ├── phase-1-core-pipeline.md
│   ├── phase-2-assumption-guard.md
│   ├── phase-3-gap-detection.md
│   ├── phase-4-review-workspace.md
│   ├── phase-5-draft-studio.md
│   ├── phase-6-reliability-security-a11y.md
│   ├── phase-7-evaluation-trust.md
│   └── phase-8-polish-deploy-submit.md
└── 04-quality/
    ├── test-plan.md                   ← unit, integration, end-to-end and evaluation tests, with named cases
    └── acceptance-checklist.md        ← the final go / no-go list before submission
```

Reading order for anyone joining the build:

1. This README.
2. PRD sections 1–5, to understand the product.
3. TRD sections 1–4, for the architecture and repository structure.
4. `data-contracts.md`. Everything else depends on these shapes.
5. The phase document you are working on, plus the specification documents it references.

---

## 4. Phase overview and dependencies

| Phase | Name | Time box (IST) | Depends on | Produces |
|---|---|---|---|---|
| 0 | Foundation | Fri 07:30–10:00 | none | Repository, scaffold, tooling, deploy pipeline, contracts skeleton, config files |
| 1 | Core pipeline | Fri 10:00–17:00 | 0 | Normaliser, sentence index, LLM adapter, analyse API, minimal UI, first deploy (Gate A) |
| 2 | Assumption Guard | Fri 12:00–Sat 00:00 | 0, contracts | Guard rules G1–G7, guard report, unit tests |
| 3 | Gap detection | Fri 13:00–Sat 10:00 | 0, contracts | Rules engine (vague terms, dates, amounts, project type), checklists, gap engine, consistency checker |
| 4 | Review workspace | Fri 13:00–Sat 12:00 | 1 (sample JSON is enough to start) | Two-pane workspace, evidence highlighting, item cards, filters, readiness meter, guard report panel |
| 5 | Draft studio | Sat 08:00–Sat 20:00 | 2, 3, 4 | Question ranking, brief, checklist, inline editing, copy formats, print export, standard terms |
| 6 | Reliability, security, accessibility | Sat 12:00–Sat 23:00 | 1–5 | Rules-only fallback, error model, rate limiting, headers, instant rule preview, accessibility pass |
| 7 | Evaluation and trust | Fri 15:00 (dataset) → Sun 03:00 | 2, 3 | Labelled test set, evaluation runner, metrics files, Trust page, guard demo mode |
| 8 | Polish, deploy, submit | Sat 22:00–Sun 08:30 | all | Final UI polish, docs in repository, tagged release, submission |

Dependency graph:

```text
Phase 0 ──► Phase 1 ──► Phase 4 ──┐
   │                              ├──► Phase 5 ──► Phase 6 ──► Phase 8
   ├──────► Phase 2 ──────────────┤
   └──────► Phase 3 ──────────────┘
                 └──► Phase 7 (dataset work starts on Friday, runner after Phases 2 and 3)
```

Phases 2, 3 and 4 run in parallel because they depend only on the data contracts fixed in Phase 0. Phase 4 starts against sample JSON files instead of the live API.

---

## 5. Rules of the build

1. **Contracts first.** The shapes in `data-contracts.md` are agreed and committed in Phase 0. Any change to them is a deliberate, announced change to that file first, then to the code.
2. **Deploy early, deploy often.** The app is live on a public URL by Gate A and redeployed after every merged change. Never be more than two hours away from a working deploy.
3. **The model proposes, code decides.** No label, quote, Missing item or brief field reaches the user without passing deterministic code. Never fix a correctness problem only by editing the prompt.
4. **Nothing stored.** Pasted client text is never written to disk, a database or logs.
5. **Every module is testable without the network.** The LLM is reached only through the adapter, and every other module is a pure function over data.
6. **Scope discipline.** Anything not marked Must or Should in the PRD waits for Round 3. After Gate C, only fixes.
7. **Honest output.** No fake progress animations, no invented numbers on the Trust page, and recorded or demo outputs are always labelled.
8. **Disclose.** The repository's `docs/disclosures.md` names the LLM provider and model, the libraries and their licences, any starter template, and any AI-generated code.

---

## 6. Definition of done for Round 2

The build is done when every item in `04-quality/acceptance-checklist.md` is ticked. In short:

- The live URL runs the full workflow on all seven example requests and on unseen text.
- The guard demo visibly removes a planted fake quote.
- The Trust page shows real measured metrics from the evaluation runner, each with its baseline.
- The rules-only fallback works when the AI provider is switched off.
- The repository is public, tagged `round-2`, with README, architecture notes, disclosures and evaluation results.
- The updated project PDF, live link and repository link are submitted before 08:30 on Sunday.

---

## 7. Glossary

| Term | Meaning |
|---|---|
| Request | The single block of client text the user pastes |
| Slot | One decision a brief needs (for example deadline, pages, budget). Slots come from checklists |
| Checklist | The set of slots that applies to a project type. The universal checklist always applies |
| Item | One finding about one slot, with a label, a summary, evidence and a reason |
| Evidence | A quote from the request (or the client's reply), with exact character positions |
| Confirmed | The client clearly stated it, and the quote supports it |
| Unclear | The client mentioned it, but too vaguely to act on |
| Missing | The client did not mention it at all |
| Assumption | Something the user (the builder) adds themselves. Always shown separately and never counted as a client fact |
| Assumption Guard | Deterministic code that verifies evidence and enforces labels after the model runs |
| Guard report | The list of everything the guard checked, repaired, downgraded, removed or added |
| Rules engine | Deterministic detectors for vague terms, dates, amounts and project-type hints |
| Gap engine | Code that guarantees every checklist slot ends up with an item |
| Tension | Two parts of the request that pull against each other (for example "simple" alongside eight features) |
| Readiness | Confirmed slots divided by active slots, shown as "4 of 13 decisions confirmed" |
| Standard terms | The user's own default terms (for example revision rounds), saved only in their browser |
| Rules-only mode | The degraded mode that runs without the AI provider |

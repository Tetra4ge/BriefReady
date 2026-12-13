[← Documentation home](README.md)

# Architecture

**The model proposes, code decides.** An AI model reads the language. Plain code decides what may be shown as Confirmed, what is Missing, which words are vague, which question comes first and what enters the brief.

```mermaid
flowchart LR
  R[Client request] --> N[Normalise and index sentences]
  N --> W[Wording rules]
  W --> L[AI proposal<br/>Groq]
  L --> P[Parse and validate<br/>one retry]
  P --> G[Assumption Guard<br/>G1 to G7]
  G --> A[Gap engine and conflict checks]
  A --> Q[Question ranker]
  A --> C[Brief, checklist, readiness]
  W -. AI unavailable .-> G
```

If the AI is unavailable, slow, blocked or returns something unreadable, the guard runs on an empty proposal and the result is marked rules-only.

## Layers

| Layer          | Runs on            | Code                                                                             | Responsibility                                                                                      |
| -------------- | ------------------ | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Screens        | Browser            | `frontend/web/src/components`, `frontend/web/src/app`                            | Input, review workspace, draft studio, Trust and How it works pages                                 |
| Client state   | Browser            | `frontend/web/src/state`                                                         | Result plus the user's overrides, assumptions and edits; nothing is persisted except standard terms |
| API            | Server             | `frontend/web/src/app/api`, `frontend/web/src/server`                            | Validate, rate-limit, run the pipeline, log without request text                                    |
| Pipeline       | Server             | `shared/core/src/pipeline`                                                       | Calls the modules in order and chooses full or rules-only mode                                      |
| Text and rules | Server and browser | `shared/core/src/text`, `shared/core/src/rules`                                  | Exact positions, vague words, dates, amounts, project-type hints                                    |
| AI layer       | Server             | `backend/llm`, `shared/core/src/model`                                           | Prompt, provider adapter, response parsing                                                          |
| Trust layer    | Server             | `shared/core/src/guard`, `shared/core/src/gaps`                                  | Assumption Guard, full checklist coverage, conflicts                                                |
| Outputs        | Server and browser | `shared/core/src/questions`, `shared/core/src/compose`, `shared/core/src/export` | Ranking, brief, checklist, copy formats                                                             |
| Configuration  | Bundled JSON       | `shared/config/src`                                                              | Slots, checklists, lexicon, patterns, templates, examples                                           |
| Evaluation     | Developer machine  | `eval`                                                                           | Dataset, runner and the results files the Trust page reads                                          |

The same text, rules and composer code runs in the browser, which is why vague words are highlighted before the server answers and the brief updates as soon as you change a label.

## One analysis

1. The API validates the body and applies the rate limit.
2. The text is cleaned of invisible characters, then frozen. All positions refer to it.
3. Rules find vague words, dates and amounts.
4. The model is called once, with one retry if the reply cannot be read.
5. The guard checks every quote and claim.
6. The gap engine gives every active decision a finding.
7. Questions are ranked, and the brief and checklist are composed from Confirmed findings.

Nothing about the request is stored. The full specification is in the [TRD](02-technical/TRD.md).

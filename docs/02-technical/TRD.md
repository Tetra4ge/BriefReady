[← Documentation home](../README.md) · Technical

# BriefReady — Technical Requirements Document (TRD)

<details>
<summary><b>Contents</b></summary>

- [1. Architecture overview](#1-architecture-overview)
- [2. Technology stack](#2-technology-stack)
- [3. Repository structure](#3-repository-structure)
- [4. Module specifications](#4-module-specifications)
- [5. API specification](#5-api-specification)
- [6. Configuration and environment](#6-configuration-and-environment)
- [7. Error handling model](#7-error-handling-model)
- [8. Security and privacy requirements](#8-security-and-privacy-requirements)
- [9. Performance budgets](#9-performance-budgets)
- [10. Observability](#10-observability)
- [11. Testing strategy (summary)](#11-testing-strategy-summary)
- [12. Deployment](#12-deployment)
- [13. Coding standards](#13-coding-standards)

</details>

This document defines how BriefReady is built: architecture, stack, repository structure, module responsibilities, interfaces, the API, configuration, error handling, security, performance, testing and deployment. Data shapes are defined in [`data-contracts.md`](data-contracts.md). The guard, rules and prompt have their own specification documents.

---

## 1. Architecture overview

### 1.1 Principles

1. **The model proposes, code decides.** The LLM reads language. Deterministic code decides what may be shown as Confirmed, what is Missing, which terms are vague, which question comes first, and what enters the brief.
2. **Pure core, thin edges.** Everything except the LLM adapter and the HTTP route is a pure function over data. It is testable offline and deterministic.
3. **One request, one model call.** An analysis makes at most two LLM calls (one plus one retry), so cost and latency stay predictable.
4. **No persistence on the server.** No database, no file writes, no request logging.
5. **Shared logic.** The rules engine and composers run on both server and browser (for the instant preview and client-side recomposition after edits).

### 1.2 Layers

| Layer                   | Runs on                      | Responsibility                                                                            |
| ----------------------- | ---------------------------- | ----------------------------------------------------------------------------------------- |
| Presentation            | Browser                      | Input, analysing state, review workspace, draft studio, Trust page, How-it-works page     |
| Client state            | Browser                      | Current request, analysis result, user edits, overrides, assumptions, standard terms      |
| API                     | Server (serverless function) | Validate request, apply rate limit, run the pipeline, return the result                   |
| Pipeline (orchestrator) | Server                       | Calls the modules in order, measures timings, decides between full and rules-only mode    |
| Normaliser and indexer  | Server + browser             | Freeze the original text, build the normalised copy, the index map and the sentence index |
| Rules engine            | Server + browser             | Vague terms, dates, amounts, project-type hints, with exact positions                     |
| LLM layer               | Server                       | Prompt builder, provider adapter, response parsing and schema validation                  |
| Trust layer             | Server                       | Assumption Guard (G1–G7), gap engine, consistency checker                                 |
| Output layer            | Server + browser             | Question ranker, brief composer, checklist composer, readiness, copy formatters           |
| Configuration           | Bundled JSON                 | Checklists, slots, weights, lexicon, patterns, question templates, examples               |
| Evaluation              | Developer machine and CI     | Test set, runner, metrics files consumed by the Trust page                                |

### 1.3 Request lifecycle (one analysis)

| Step | Module              | Input                                                              | Output                                                                                |
| ---- | ------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| 1    | API route           | HTTP body                                                          | Validated AnalyzeRequest or an error response                                         |
| 2    | Rate limiter        | Client IP                                                          | Allow or 429                                                                          |
| 3    | Normaliser          | Raw text                                                           | NormalisedText (original, normalised, index map)                                      |
| 4    | Sentence indexer    | NormalisedText                                                     | SentenceIndex (numbered sentences with positions)                                     |
| 5    | Rules engine        | Original text, sentences                                           | RuleHits (vague terms, dates, amounts) and type hints                                 |
| 6    | Checklist resolver  | Type hints                                                         | Candidate active checklist (final after model types)                                  |
| 7    | Prompt builder      | Sentences, rule hits, candidate checklist                          | Provider request                                                                      |
| 8    | LLM adapter         | Provider request                                                   | Raw JSON text, or a provider error                                                    |
| 9    | Response parser     | Raw JSON                                                           | ModelOutput (schema-valid), or a parse error that triggers one retry, then rules-only |
| 10   | Checklist resolver  | Model project types plus hints                                     | Final active checklist                                                                |
| 11   | Assumption Guard    | ModelOutput, original text, sentences, rule hits, active checklist | Guarded items, guard report                                                           |
| 12   | Gap engine          | Guarded items, active checklist                                    | Items with full slot coverage                                                         |
| 13   | Consistency checker | Items, rule hits                                                   | Tensions                                                                              |
| 14   | Question ranker     | Items, tensions, model question texts, templates, weights          | Ranked questions                                                                      |
| 15   | Composers           | Items                                                              | Brief, checklist, readiness                                                           |
| 16   | API route           | All of the above                                                   | AnalysisResult JSON                                                                   |

In rules-only mode, steps 7–9 are skipped, and step 11 runs with an empty ModelOutput (only rule-hit Unclear items and gap-engine Missing items are produced).

---

## 2. Technology stack

| Concern                    | Choice                                                                  | Notes                                                                                      |
| -------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Language                   | TypeScript in strict mode                                               | One language end to end                                                                    |
| Framework                  | Next.js, current stable major, App Router, `src` directory              | UI and API in one repository; serverless route keeps the key private                       |
| Styling                    | Tailwind CSS                                                            | Design tokens from [`ui-design-system.md`](ui-design-system.md) set in the Tailwind theme  |
| Accessible primitives      | Radix UI (Tabs, Dialog, Tooltip, Dropdown Menu, Toggle Group)           | Keyboard and screen-reader support built in                                                |
| Icons                      | Lucide icon set                                                         | Consistent line icons                                                                      |
| Fonts                      | Poppins (headings) and Inter (body) through the framework's font loader | Self-hosted at build time, no layout shift                                                 |
| Client state               | One small store library (Zustand)                                       | Single store, selectors per component                                                      |
| Validation                 | Zod                                                                     | Runtime schemas for API input, model output and API output; types derived from schemas     |
| LLM provider               | Groq, model `openai/gpt-oss-120b`, called with `fetch`                  | Free tier available; strict structured JSON output; model name set by environment variable |
| Unit and integration tests | Vitest                                                                  | Pure modules and the route with a mocked adapter                                           |
| End-to-end tests           | Playwright                                                              | Smoke tests on the deployed preview                                                        |
| Lint and format            | ESLint (framework config) and Prettier                                  | Run in CI                                                                                  |
| Package manager            | npm                                                                     | One lockfile committed                                                                     |
| Hosting                    | Vercel                                                                  | Git-based deploys, a preview per pull request, environment variables per environment       |
| CI                         | GitHub Actions                                                          | Lint, type-check, unit tests and the evaluation smoke run on every push                    |

Each library gets one line in `docs/disclosures.md` with its licence.

---

## 3. Repository structure

```text
briefready/
├── README.md                         product summary, live link, screenshots, how to run, how it works
├── LICENSE
├── .env.example                      every environment variable with a description, no values
├── .github/
│   └── workflows/
│       └── ci.yml                    lint, type-check, unit tests, evaluation smoke run
├── docs/
│   ├── architecture.md               diagram plus module responsibilities (copied from TRD sections 1 and 4)
│   ├── assumption-guard.md           the seven rules in plain words
│   ├── evaluation.md                 dataset description, metrics definitions, latest results table
│   ├── disclosures.md                AI provider and model, libraries and licences, AI-generated code, templates
│   └── limitations.md                known limitations and Round 3 roadmap
├── public/
│   ├── og-image.png                  social preview image
│   └── favicon assets
├── src/
│   ├── app/
│   │   ├── layout                    root layout: fonts, metadata, header, footer, toaster
│   │   ├── page                      home: input → analysing → workspace (single route, three states)
│   │   ├── how-it-works/page         explanation of labels, guard rules, privacy
│   │   ├── trust/page                metrics, baselines, guard demo link, limitations
│   │   ├── api/
│   │   │   ├── analyze/route         POST: runs the pipeline
│   │   │   └── health/route          GET: provider reachability and versions
│   │   ├── globals.css               Tailwind layers, highlight styles, print styles
│   │   └── not-found
│   ├── components/
│   │   ├── layout/                   SiteHeader, SiteFooter, Banner, Toaster, PageContainer
│   │   ├── input/                    RequestInput, CharacterCounter, ExampleChips, PrivacyNote, AnalyzeButton
│   │   ├── analysing/                AnalysingPanel (elapsed time, instant rule preview)
│   │   ├── workspace/                WorkspaceShell, TopBar, ReadinessMeter, GuardBadge, WorkspaceTabs, MobileSegmentedNav
│   │   ├── request-viewer/           RequestViewer, HighlightSpan, VagueMark, DateMark
│   │   ├── review/                   ReviewTab, LabelFilter, ItemGroup, ItemCard, LabelBadge, EvidenceQuote, ReasonLine, OverrideMenu, AddAssumptionDialog, TensionCard
│   │   ├── questions/                QuestionsTab, QuestionRow, TierHeader, GapChip, AddQuestionRow, CopyFormatMenu
│   │   ├── brief/                    BriefTab, BriefSection, BriefField, SourceChips, NotCoveredList, StandardTermsSection, AssumptionsSection
│   │   ├── checklist/                ChecklistTab, ChecklistEntry
│   │   ├── guard/                    GuardReportDialog, GuardActionRow
│   │   ├── settings/                 StandardTermsDialog
│   │   ├── trust/                    MetricCard, MetricsTable, RulesList, LimitationsList
│   │   └── ui/                       Button, IconButton, Tabs, Dialog, Tooltip, DropdownMenu, EditableText, Kbd, Skeleton, EmptyState
│   ├── lib/
│   │   ├── contracts/                Zod schemas and derived types for every shape in data-contracts.md
│   │   ├── text/                     normaliser, index map, sentence indexer, span utilities
│   │   ├── rules/                    lexicon matcher, date detector, amount detector, project-type detector, rules runner
│   │   ├── checklists/               checklist resolver, slot registry
│   │   ├── llm/                      prompt builder, provider adapter interface, Groq provider, recorded-output provider (demo and tests), response parser
│   │   ├── guard/                    quote matcher, claim-token extractor, rules G1–G7, guard runner, guard report builder
│   │   ├── gaps/                     gap engine, consistency checker
│   │   ├── questions/                scorer, tiering, template filler, question builder
│   │   ├── compose/                  brief composer, checklist composer, readiness calculator
│   │   ├── export/                   formatters: plain text, Markdown, WhatsApp, email
│   │   ├── pipeline/                 analyse orchestrator (full and rules-only), timing
│   │   ├── server/                   rate limiter, request validation, error mapping, security headers helper
│   │   └── utils/                    ids, hashing, string helpers
│   ├── state/
│   │   ├── workspace-store           analysis result, selection, filters, edits, overrides, assumptions
│   │   └── standard-terms            localStorage-backed terms (S-02)
│   └── config/
│       ├── slots.json                every slot: id, name, description, weight, blocks-quote flag, dependency order
│       ├── checklists.json           universal checklist plus per-type checklists (slot id lists)
│       ├── lexicon.json              vague terms with category, mapped slot, severity
│       ├── date-patterns.json        relative, partial, ambiguous and festival date pattern definitions
│       ├── amount-patterns.json      currency and amount pattern definitions
│       ├── type-keywords.json        project-type keyword hints
│       ├── question-templates.json   template question and reason per slot and per label
│       ├── examples.json             the seven example requests
│       └── app.json                  limits (lengths, timeouts, caps), prompt version, feature flags
├── tests/
│   ├── unit/                         one file per lib module
│   ├── integration/                  analyse route with recorded provider, rules-only mode
│   ├── e2e/                          Playwright smoke flows
│   └── fixtures/
│       ├── requests/                 request texts
│       ├── model-outputs/            recorded ModelOutput files, including planted-fabrication fixtures
│       └── expected/                 expected guard results for snapshot tests
└── eval/
    ├── dataset/
    │   ├── requests/                 one text file per request (anonymised)
    │   ├── labels/                   gold labels per request (slot → label, vague terms)
    │   └── manifest.json             list of requests with split (dev or held-out) and source type
    ├── runner                        evaluation script (modes: guard on, guard off, LLM-only baseline, rules-only)
    ├── reviews/                      two-reviewer sheets for the unsupported-claim check
    └── results/                      dated JSON and Markdown result files; latest summary consumed by the Trust page
```

Naming rules: kebab-case file names; PascalCase components; one exported responsibility per file; no default exports in `lib`; every `lib` module has a matching unit test file.

---

## 4. Module specifications

Each module below lists its responsibility, inputs, outputs and the rules it must follow. Shapes are named as in [`data-contracts.md`](data-contracts.md).

### 4.1 `lib/text`: normaliser and sentence indexer

**Normaliser.**

- Input: raw request text.
- Output: NormalisedText.
- The original text is kept exactly as received, except that line endings are unified to a single newline character before anything else (this unified version becomes the "original" for all positions).
- The normalised copy:
  - applies Unicode compatibility normalisation;
  - lower-cases;
  - maps curly quotes and apostrophes to straight ones, and en and em dashes to hyphens;
  - maps non-breaking spaces to spaces;
  - collapses runs of whitespace to one space.
- The index map records, for every character position in the normalised copy, the position in the original it came from. Mapping a normalised span back gives an original span that starts at the original position of its first character and ends after the original position of its last character.
- Must be pure and deterministic. Unit tests cover curly quotes, emoji, Hindi characters, repeated spaces, tabs and Windows line endings.

**Sentence indexer.**

- Input: original text.
- Output: SentenceIndex. Sentences are numbered from 1, each with start and end positions in the original.
- Boundaries:
  - sentence-ending punctuation followed by whitespace;
  - line breaks;
  - bullet markers at line starts (dash, asterisk, bullet character, or a number followed by a full stop or bracket).
- Common abbreviations (e.g., i.e., etc., Mr., Dr., approx.) do not end a sentence.
- Empty sentences are dropped, and very long sentences (over 400 characters) stay whole.

### 4.2 `lib/rules`: rules engine

Exact lists and patterns are in [`rules-checklists-lexicon.md`](rules-checklists-lexicon.md). Every detector returns RuleHits with exact original positions, found through the normalised copy and mapped back.

- **Lexicon matcher.**
  - Whole-word, case-insensitive matching of single words and phrases.
  - Longest match wins when phrases overlap.
  - Each hit carries the term, its category, its mapped slot and its severity.
- **Date detector.**
  - Finds relative dates (tomorrow, next week, end of month), partial dates (by the 15th, mid-January), festival-anchored dates (before Diwali), and ambiguous numeric dates (03/04, where both parts are 12 or less).
  - Also finds unambiguous explicit dates (15 January 2027, 2027-01-15, 25/12), which are flagged as `explicit` and are not vague.
  - It never converts a date to a calendar value; it only classifies it.
- **Amount detector.**
  - Finds currency amounts and ranges (₹50,000, Rs 50k, 2 lakh, 1.5L, $500, 40–60k) and vague budget phrases.
  - Classifies each as `explicit`, `range` or `vague`.
- **Project-type detector.**
  - Scores each project type by keyword hits from `type-keywords.json`.
  - Returns every type with a score of at least 1, highest first.
- **Rules runner.**
  - Runs all detectors and returns RuleHits and type hints.
  - Must run in under 20 ms for 6,000 characters, in both the browser and the server.

### 4.3 `lib/checklists`: checklist resolver

- Input: project types (from the model, validated against the type list; otherwise from type hints).
- Output: ActiveChecklist, the universal slots plus the slots of every detected type, de-duplicated, in dependency order.
- When no type is detected, only the universal checklist applies, and the `project_type` question is ranked first.

### 4.4 `lib/llm`: prompt builder, adapter, parser

- **Prompt builder.**
  - Assembles the system instructions and the user content exactly as described in [`llm-prompt-spec.md`](llm-prompt-spec.md).
  - Must include the prompt version string from `app.json`.
- **Provider adapter interface.**
  - One operation: send a prompt with a response schema and return raw text, or a typed provider error.
  - The error types are timeout, rate-limited, unavailable, blocked and unknown.
- **Groq provider.**
  - Implements the adapter with `fetch`: temperature 0, strict JSON schema response format, response schema derived from the ModelOutput schema, and a maximum output token cap from `app.json`.
  - Reads the API key and model name from server-only environment variables.
- **Recorded-output provider.**
  - Returns a stored ModelOutput for a given fixture id. Used by the guard demo, by tests, and by the example-request fallback.
- **Response parser.**
  - Parses JSON, then validates it against the ModelOutput schema.
  - On failure, the pipeline retries once with the validation error appended to the prompt. A second failure switches to rules-only mode with the reason `invalid_model_output`.
  - Unknown slot ids, quotes over 200 characters and summaries over 140 characters are not schema failures: the parser keeps them, and the guard handles them.

### 4.5 `lib/guard`: Assumption Guard

Specified completely in [`assumption-guard-spec.md`](assumption-guard-spec.md). Summary:

- The guard runs the rules in a fixed order (G7, G1, G2, G3, G4, then G5 in the gap engine) over every model item.
- It returns GuardedItem records and a GuardReport.
- It may downgrade (Confirmed to Unclear) or remove; it never upgrades.
- It is deterministic and pure.

### 4.6 `lib/gaps`: gap engine and consistency checker

- **Gap engine (rule G5).**
  - For every active slot with no remaining item, it adds a Missing item, with `origin = checklist` and the template summary and reason.
  - For every rule hit that no item explains and that the model did not dismiss, it adds an Unclear item with `origin = rule` (part of G3, executed here after the guard).
- **Consistency checker.**
  - Evaluates the tension rules in [`rules-checklists-lexicon.md`](rules-checklists-lexicon.md) section 6 over the final items and rule hits.
  - Each tension cites two evidence spans and produces one question.

### 4.7 `lib/questions`: ranker

- Builds one question per Unclear or Missing slot, plus one per tension.
- Text priority:
  1. the model's question for that slot, if present and it passes the question checks (at most 160 characters, ends with a question mark, contains no quote of client text longer than 60 characters);
  2. otherwise the template for that slot and label.
- Score = slot weight + 2 if the slot blocks a quote + 1 for each vague term in the slot's evidence (at most 2) + 1 for a tension.
- Ties are broken by slot dependency order, then by first evidence position, then by slot id.
- Tiers:
  - Ask first: the top three.
  - Next: positions 4 to 7.
  - Later: the rest.
- Each question gets a reason line from the template set (for example "Needed to price the work").

### 4.8 `lib/compose`: brief, checklist and readiness

- **Brief composer.** Builds BriefSections in a fixed order from Confirmed items only (rule G6).
  - A field with no Confirmed item reads "To be confirmed". If an Unclear item exists for that slot, the client's wording is appended in quotes.
  - The "Not covered until confirmed" section lists Missing slot names.
  - Standard terms and assumptions go in their own labelled sections.
- **Checklist composer.**
  - Makes one entry per Confirmed deliverable, page, feature or format item.
  - An item with several listed elements in its evidence (for example "logo, business cards and a landing page") splits into one entry per element.
- **Readiness calculator.**
  - Readiness = Confirmed slots / active slots, with counts per label.
  - A slot counts as Confirmed if at least one of its items is Confirmed and none of them is Unclear.
- The composers run on the server for the first result and in the browser after user edits or overrides, so the brief updates instantly.

### 4.9 `lib/export`: formatters

- **Plain text.** Section titles in capitals, numbered questions, no decorations.
- **Markdown.** Headings, lists, "To be confirmed" in italics.
- **WhatsApp (S-01).**
  - Opens with a one-line greeting.
  - Section titles bold using WhatsApp asterisks; numbered questions.
  - Stays under 1,500 characters for the questions-only format.
- **Email (S-01).**
  - A subject line ("A few questions about your project"), a greeting, numbered questions, a sign-off placeholder.
- All formatters are pure and covered by snapshot tests.

### 4.10 `lib/pipeline`: orchestrator

- Runs steps 3–15 in order and records each step's duration in `meta.timings`.
- Decides the mode:
  - `full` when the model output passes parsing;
  - `rules-only` on provider error or a second parse failure;
  - `demo` for the guard demo.
- Total time budget: the LLM timeout from `app.json` (default 25 s) plus 2 s for everything else. The route's maximum duration on the host must exceed this; set it to the highest your hosting plan allows and check the current limits in the host's docs.
- Example requests (from `examples.json`) that fail on the provider fall back to their recorded output, labelled `mode = recorded`.

### 4.11 `lib/server`

- **Request validation.**
  - The body must be an AnalyzeRequest.
  - The text, after trimming, must be 10–6,000 characters.
  - Standard terms: at most 10 entries of at most 120 characters each.
- **Rate limiter.**
  - Token bucket per client IP: 10 analyses per 10 minutes.
  - In-memory per serverless instance, which is best-effort and documented as such in `docs/limitations.md`.
- **Error mapping.** Every failure maps to an ApiError with a stable code (see [`data-contracts.md`](data-contracts.md)). Messages never include the request text.
- **Security headers.** Set for all routes in the framework config:
  - a content security policy allowing self and the font sources;
  - no framing;
  - no MIME sniffing;
  - a strict referrer policy;
  - a permissions policy denying camera, microphone and geolocation.

### 4.12 `state`: client store

- **Workspace store.** Holds:
  - the request text and the analysis result;
  - the selected item id and the active label filter;
  - user edits (keyed by brief field id, checklist entry id and question id), label overrides, assumptions;
  - the question order, and deleted and added questions;
  - a dirty flag.
- **Derived values.** The composed brief, checklist, readiness and copy strings are derived through selectors that call the shared composers with the user's edits applied.
- **Standard terms.** Stored in localStorage under one namespaced key with a schema version. Read on load inside a try block; if storage is unavailable, the feature hides itself.
- **No persistence.** The request text and result are never written to localStorage.

---

## 5. API specification

### 5.1 POST `/api/analyze`

| Aspect           | Specification                                                                                                                                       |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Request body     | AnalyzeRequest: `text` (string, required), `standardTerms` (array of strings, optional), `exampleId` (string, optional), `demo` (`guard` or absent) |
| Success          | 200 with AnalysisResult                                                                                                                             |
| Degraded success | 200 with AnalysisResult, `meta.mode = rules-only` and `meta.degradedReason` set                                                                     |
| Validation error | 400 with ApiError `EMPTY_INPUT`, `TOO_SHORT`, `TOO_LONG` or `INVALID_BODY`                                                                          |
| Rate limited     | 429 with ApiError `RATE_LIMITED` and a retry-after value in seconds                                                                                 |
| Unexpected error | 500 with ApiError `INTERNAL` and an error id (the id is logged, the text is not)                                                                    |
| Caching          | No caching headers; the response must not be stored by intermediaries                                                                               |

### 5.2 GET `/api/health`

Returns status `ok`, the app version, the prompt version and the model name in use, and `keyConfigured` (true or false: whether the provider key is set). It never calls the provider, so judges can open it freely.

---

## 6. Configuration and environment

| Variable                  | Where       | Purpose                                                                                               |
| ------------------------- | ----------- | ----------------------------------------------------------------------------------------------------- |
| `GROQ_API_KEY`            | Server only | Provider key; never exposed to the browser                                                            |
| `GROQ_MODEL`              | Server only | Model name; default set in `app.json`                                                                 |
| `LLM_TIMEOUT_MS`          | Server only | Overrides the default 25,000                                                                          |
| `RATE_LIMIT_PER_10_MIN`   | Server only | Overrides the default 10                                                                              |
| `FORCE_RULES_ONLY`        | Server only | When `true`, skips the provider (used to test the fallback and as an emergency switch during judging) |
| `NEXT_PUBLIC_APP_VERSION` | Public      | Shown in the footer and on the Trust page                                                             |

`app.json` holds: input limits, timeouts, the output token cap, question tier sizes, the default visible question count, the prompt version, and feature flags for each Should feature, so any of them can be switched off without a code change.

---

## 7. Error handling model

| Situation                         | User sees                                                            | System does                                 |
| --------------------------------- | -------------------------------------------------------------------- | ------------------------------------------- |
| Empty or too short input          | Inline message under the box                                         | No request sent                             |
| Too long input                    | Inline message with the character count                              | No request sent                             |
| Rate limited                      | Banner: "Too many analyses in a short time. Try again in N seconds." | Returns 429                                 |
| Provider timeout or unavailable   | Result with the rules-only banner                                    | Logs code and duration only                 |
| Model output invalid twice        | Result with the rules-only banner                                    | Logs code only                              |
| Example request and provider down | Result with the "Recorded AI output" banner                          | Uses the recorded fixture                   |
| Network failure in browser        | Inline error with a Retry button                                     | Keeps the pasted text                       |
| Unexpected server error           | Banner with the error id and Retry                                   | Logs id, code and stack trace, without text |
| Non-English text detected         | Warning above the result: "Works best with English requests"         | Analysis proceeds                           |

Language detection: if more than 30% of letters are outside the Latin script, the warning shows. This is a heuristic, documented as such.

---

## 8. Security and privacy requirements

1. The API key is only ever read on the server; the build must fail if any client bundle references it (checked by CI with a text search of the built client files).
2. Request text is never logged. Logs hold timestamp, route, status, mode, duration, error code and error id.
3. All model output is rendered as text. Raw HTML rendering is banned in the codebase (enforced by a lint rule).
4. Prompt-injection defence:
   - the request is delimited and described as untrusted data;
   - the output schema allows no free-form instructions;
   - the guard enforces labels regardless of model claims.
5. Input limits and rate limiting as in section 4.11.
6. Dependencies are audited before Gate D; high-severity issues are fixed or documented.
7. The privacy notice on the home page and the How-it-works page states that text is sent to the AI provider for analysis and not stored by BriefReady.

---

## 9. Performance budgets

| Item                                             | Budget                                             |
| ------------------------------------------------ | -------------------------------------------------- |
| Rules engine (6,000 characters)                  | under 20 ms                                        |
| Guard, gap engine, ranker and composers combined | under 50 ms                                        |
| LLM call                                         | median under 8 s, hard timeout 25 s                |
| Total analysis (server)                          | median under 10 s                                  |
| Home page JavaScript                             | keep it lean: no heavy libraries on the home route |
| Re-composition after an edit (browser)           | under 16 ms, so typing never lags                  |

---

## 10. Observability

- Structured server logs with the fields listed in section 8.2.
- `meta.timings` in every response, so the Trust page and evaluation can report real latencies.
- The evaluation runner records per-request timings and modes.

---

## 11. Testing strategy (summary)

The full plan is in [`04-quality/test-plan.md`](../04-quality/test-plan.md).

- **Unit tests:** every `lib` module, including all seven guard rules, each with positive and negative cases.
- **Integration tests:** the analyse route with the recorded-output provider (full mode, demo mode), with a failing provider (rules-only mode), and with validation errors.
- **Snapshot tests:** composers and formatters.
- **End-to-end tests:** paste an example, see labels, click an item and see the highlight, copy questions; mobile viewport smoke.
- **Evaluation:** the runner computes the published metrics on the labelled dataset.

---

## 12. Deployment

- Vercel project linked to the GitHub repository:
  - the `main` branch deploys to production;
  - every pull request gets a preview deploy.
- Environment variables set for Production and Preview. `FORCE_RULES_ONLY` is unset in production.
- After each production deploy, run the smoke checklist in [`phase-8-polish-deploy-submit.md`](../03-phases/phase-8-polish-deploy-submit.md) (section 3, step 5).
- The final release is tagged `round-2` at Gate D. No deploys after submission except a critical fix, which must also be tagged.

---

## 13. Coding standards

- TypeScript strict; no `any` in `lib`; exhaustive handling of every label and mode.
- Pure functions in `lib`: no network, no time, no randomness except through injected parameters. IDs are derived deterministically from slot id and evidence position, so results are reproducible.
- One responsibility per file; files under roughly 250 lines.
- Every config file is validated against its schema at startup (server) and at build (CI), so a typo in a checklist fails fast.
- Commit messages describe the change in the imperative mood; small commits; each phase ends with a tagged commit (`phase-0` … `phase-8`) to show progress against the plan.

---

← [Product Requirements Document (PRD)](../01-product/PRD.md) &nbsp;·&nbsp; [Data Contracts](../02-technical/data-contracts.md) →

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

Needs Node 24 or later.

```bash
npm install
cp frontend/web/.env.example frontend/web/.env.local   # add GROQ_API_KEY for AI results
npm run dev                  # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm test` | Unit and integration tests in every package (no model calls) |
| `npm run test:e2e` | Browser and accessibility tests (first: `npx playwright install chromium`) |
| `npm run lint`, `npm run typecheck`, `npm run format:check` | Code checks |
| `npm run record` | Records real AI answers for the examples (needs a key) |
| `npm run eval` | Runs the evaluation and writes `eval/results/` |
| `npm run schemas` | Exports JSON Schema and regenerates the Python models (needs `uv` once there are schemas) |

Every command runs from the repository root through Turborepo.

## Project structure

```
frontend/
  web             Next.js: landing, trust, how it works, Quick analyse, sign-in

backend/
  api             HTTP API for projects (v2)
  db              database schema, security rules and queries
  auth            sign-in token checks
  llm             model providers
  observability   tracing helpers
  extractor       Python text extraction (empty)
  workers         workflows and consumers (empty)
  realtime        live updates (empty)
  events, agents  event handling and AI agents (empty)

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

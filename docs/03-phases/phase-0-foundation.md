[← Documentation home](../README.md) · Phases

# Phase 0 — Foundation

| At a glance    |                                                                                                                                                                      |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Depends on** | Nothing                                                                                                                                                              |
| **Unblocks**   | Every other phase                                                                                                                                                    |
| **Specs used** | TRD sections 2, 3, 6, 12, 13; [`data-contracts.md`](../02-technical/data-contracts.md); [`rules-checklists-lexicon.md`](../02-technical/rules-checklists-lexicon.md) |

## 1. Goal

At the end of this phase there should be:

- a public repository;
- a running app skeleton deployed to a public URL;
- automated checks on every push;
- every data contract written as a validated schema;
- every configuration file filled in.

From that point, Phases 1–4 can work in parallel without blocking each other.

## 2. Deliverables

1. GitHub repository `briefready`: public, MIT licence, protected `main` branch (pull requests required, checks must pass).
2. Next.js App Router project with TypeScript strict mode, Tailwind, ESLint and Prettier, using the folder structure from TRD section 3 (empty folders hold a short README line explaining their purpose).
3. Vercel project linked to the repository, with production and preview deploys working and the "Hello BriefReady" page live.
4. CI workflow running install, lint, type-check, unit tests and a build on every push and pull request.
5. `src/lib/contracts` containing a schema for every shape in [`data-contracts.md`](../02-technical/data-contracts.md), with derived types.
6. `src/config` holding all nine JSON files, filled in from [`rules-checklists-lexicon.md`](../02-technical/rules-checklists-lexicon.md), plus a configuration loader that validates them at startup and in a unit test.
7. `.env.example` with every variable from TRD section 6, and the real values set in Vercel (production and preview).
8. Sample analysis results in `tests/fixtures/sample-results/` (two hand-written AnalysisResult files) so Phase 4 can build the UI before the API exists.
9. `docs/` folder with stubs: `architecture.md`, `assumption-guard.md`, `evaluation.md`, `disclosures.md`, `limitations.md`.

## 3. Detailed steps

### Step 1. Create the repository

1. Create the public GitHub repository with a README title line and the MIT licence.
2. Add a `.gitignore` covering Node, the framework build folder, environment files and editor folders.
3. Turn on branch protection for `main`: require a pull request and passing checks. Allow admins to bypass only in an emergency (Gate D hotfix).

### Step 2. Scaffold the app

1. Generate a Next.js app using the official create command, choosing:
   - TypeScript;
   - ESLint;
   - Tailwind;
   - the `src` directory;
   - App Router;
   - the default import alias.

   Check the current create-command options in the Next.js docs; they change between versions.

2. Turn on TypeScript strict mode, plus the options that forbid unused locals and unchecked index access.
3. Install the libraries from TRD section 2: Zod, Zustand, the Radix packages listed, the Lucide icon package, Vitest and its config helpers, Playwright, and Prettier. Pin exact versions.
4. Add npm scripts: develop, build, start, lint, type-check, test, test in watch mode, end-to-end test, and evaluate (a placeholder until Phase 7).
5. Create the folder tree from TRD section 3. Put a one-line README in each empty folder stating its purpose.
6. Set up the Tailwind theme with the colour, font, spacing and radius tokens from [`ui-design-system.md`](../02-technical/ui-design-system.md) section 1.
7. Load Poppins and Inter with the framework's font loader in the root layout.

### Step 3. Write the contracts

1. Create one schema file per group in `src/lib/contracts`: enums, api, text, rules, model-output, items, questions, outputs, config, eval.
2. Follow [`data-contracts.md`](../02-technical/data-contracts.md) field by field: names, types, required or optional, length limits, enums.
3. Export the derived types from one index file.
4. Write one unit test per group that validates a correct sample and rejects one bad sample (missing required field, wrong enum, too-long string).
5. Write the two sample AnalysisResult files by hand, based on `ex-bakery` and `ex-vague`. Validate them with the schema in a unit test, so Phase 4 can rely on them.

### Step 4. Fill the configuration

1. Create `slots.json`, `checklists.json`, `type-keywords.json`, `lexicon.json`, `date-patterns.json`, `amount-patterns.json`, `question-templates.json` and `examples.json` exactly as in [`rules-checklists-lexicon.md`](../02-technical/rules-checklists-lexicon.md).
2. Create `app.json` with:
   - input limits: 10 to 6,000;
   - LLM timeout: 25,000 ms;
   - output token cap: 4,096;
   - question tiers: 3 and 4;
   - default visible questions: 7;
   - tension thresholds: 4 and 5;
   - prompt version;
   - feature flags S-01 to S-08, all on.
3. Write the configuration loader. It validates each file against its schema and fails loudly with the file name and field on error.
4. Write cross-file checks as unit tests:
   - every slot id in checklists exists in `slots.json`;
   - every lexicon slot exists;
   - every slot has a question template;
   - the website checklist resolves to 13 slots;
   - all seven examples are 10–6,000 characters.

### Step 5. Deploy and automate

1. Link the Vercel project and set the environment variables from TRD section 6 for production and preview.
2. Add the security headers from TRD section 4.11 in the framework config.
3. Create the CI workflow: checkout, set up Node (current LTS), install from the lockfile, lint, type-check, unit tests, build.
4. Add a CI step that searches the built client files for the API key variable name and fails if found.
5. Push, confirm the production URL serves the placeholder home page, and confirm a pull request gets a preview URL.
6. Tag the commit `phase-0`.

## 4. Acceptance criteria

- [ ] The public URL loads a page using the brand fonts and colours.
- [ ] CI passes on `main` and runs on pull requests.
- [ ] Every schema in [`data-contracts.md`](../02-technical/data-contracts.md) exists and has a passing test.
- [ ] Every config file loads and passes the cross-file checks.
- [ ] The two sample results validate.
- [ ] `.env.example` lists every variable; no secret is committed (check the git history).
- [ ] `docs/` stubs exist.

## 5. Pitfalls

- **Version drift.** Commands and options for the framework, the SDK and Tailwind change. Read the current docs rather than copying old tutorials.
- **Over-building contracts.** Write exactly what [`data-contracts.md`](../02-technical/data-contracts.md) says. If a field seems wrong, change the document first.
- **Secrets.** Never put the real key in `.env.example`, a test fixture, or a screenshot.

## 6. Exit gate

Phases 1, 2, 3 and 4 start once this phase is complete. If any acceptance item is still open, finish it at the start of Phase 1. Do not let it slip further.

---

← [UI and Design System](../02-technical/ui-design-system.md) &nbsp;·&nbsp; [Phase 1 — Core Pipeline (to Gate A)](../03-phases/phase-1-core-pipeline.md) →

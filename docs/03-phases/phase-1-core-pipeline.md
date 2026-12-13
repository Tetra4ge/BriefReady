[← Documentation home](../README.md) · Phases

# Phase 1 — Core Pipeline (to Gate A)

| At a glance    |                                                                                                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Depends on** | Phase 0                                                                                                                                                          |
| **Works with** | Phase 2 (provides the quote matcher), Phase 3 (rules engine plugs in when ready)                                                                                 |
| **Specs used** | TRD sections 1, 4.1, 4.4, 4.10, 4.11, 5, 7; [`llm-prompt-spec.md`](../02-technical/llm-prompt-spec.md); [`data-contracts.md`](../02-technical/data-contracts.md) |

## 1. Goal

A thin, real, end-to-end slice is live on the public URL:

> paste → Analyse → items labelled Confirmed, Unclear or Missing, each with a **verified** quote → copy the list.

This slice is the spine that every later phase plugs into. It must already respect the core promise: nothing reaches the screen without passing code checks.

## 2. Deliverables

1. Normaliser and sentence indexer (`lib/text`), fully unit-tested.
2. LLM layer (`lib/llm`):
   - prompt builder;
   - provider adapter interface;
   - Groq provider;
   - recorded-output provider;
   - response parser with one retry.
3. Pipeline orchestrator (`lib/pipeline`) in its first form: normalise → index → (rules if available) → prompt → model → parse → quote check (Phase 2's matcher) → minimal gap fill → result.
4. `POST /api/analyze` and `GET /api/health`, with validation and the error model.
5. A minimal home page: text area, Analyse button, a plain results list grouped by label, and a Copy button for the list.
6. A recorded output for `ex-bakery` and `ex-vague`.
7. Production deploy of the slice, tagged `gate-a`.

## 3. Detailed steps

### Step 1. Text layer

1. Implement the normaliser exactly as in TRD section 4.1. Build the index map while normalising, one entry per output character.
2. Implement span mapping: a normalised span maps to an original span using the index map (start of the first character to the end of the last character).
3. Implement the sentence indexer with the boundaries and abbreviation list from TRD section 4.1.
4. Unit tests:
   - curly quotes;
   - non-breaking spaces;
   - tabs and repeated spaces;
   - Windows line endings;
   - emoji (they take two code units in JavaScript strings; positions must stay correct);
   - Hindi text;
   - bullet lists;
   - "e.g." and "approx." inside sentences;
   - a single sentence with no punctuation;
   - a 6,000-character input.

   For each, assert that mapping a normalised span back returns text whose normalised form equals the original normalised span.

### Step 2. LLM layer

1. Write the system instruction and user-content assembly exactly as in [`llm-prompt-spec.md`](../02-technical/llm-prompt-spec.md) section 2, including the one few-shot example. Store the prompt version in `app.json`.
2. Define the adapter interface: one operation that takes the prompt parts and a response schema and returns raw text, or a typed error (timeout, rate-limited, unavailable, blocked, unknown).
3. Implement the Groq provider:
   - read the key and model from environment variables;
   - set temperature 0, JSON response type, the response schema and the output cap;
   - abort after the timeout;
   - map provider errors to the typed errors.

   **Check the current endpoint and option names in Groq's documentation before writing this file. Do not copy names from memory or from this document.**

4. Derive the provider response schema from the ModelOutput schema. If the provider rejects a schema feature, simplify the provider schema (for example, drop length limits) and keep the full check in the local validation step.
5. Implement the recorded-output provider. It reads a stored ModelOutput by fixture id and returns it as if from the model.
6. Implement the response parser: JSON parse, then schema validation. On failure, return the first validation message for the retry prompt.
7. Implement the retry: one retry on parse or schema failure only, with the retry line from [`llm-prompt-spec.md`](../02-technical/llm-prompt-spec.md) section 3.
8. Try the real model on `ex-bakery` and `ex-vague` from a small developer script or a test marked as "live" (excluded from CI). Save the parsed outputs as recorded fixtures.

### Step 3. Pipeline and API

1. Build the orchestrator as a single function that takes the request, the adapter and the config, and returns an AnalysisResult. Measure each step's duration with an injected clock, so tests stay deterministic.
2. Until Phase 2's guard is ready, the orchestrator calls only the **quote matcher** from Phase 2 (G1 exact and normalised match). Phase 2 delivers it first. Items whose quote is not found are dropped. This is the Gate A minimum; there is no unverified fallback.
3. Until Phase 3's gap engine is ready, add a Missing item for every universal slot that has no item. Use template summaries, so that Missing is complete even at Gate A.
4. Until Phase 5's composers are ready, fill `questions`, `brief` and `checklist` with empty but schema-valid values, and compute readiness as Confirmed slots over active slots.
5. Implement rules-only mode in its simplest form: on any provider error, run the same pipeline with an empty ModelOutput and set `meta.mode` and `meta.degradedReason`.
6. Implement `POST /api/analyze`:
   - parse the body;
   - validate the AnalyzeRequest;
   - map validation failures to 400 errors with the codes in [`data-contracts.md`](../02-technical/data-contracts.md);
   - call the orchestrator;
   - return JSON with no caching.
7. Implement `GET /api/health` as in TRD section 5.2.
8. Set the route's maximum duration to cover the LLM timeout plus margin. **Check your Vercel plan's function duration limit in Vercel's current docs and set the value within it.**
9. Integration tests with the recorded provider:
   - a full result;
   - a validation error for each code;
   - the provider throwing a timeout, which gives rules-only mode;
   - the provider returning invalid JSON twice, which also gives rules-only mode.

### Step 4. Minimal UI

1. Home page:
   - text area with character counter;
   - the seven example chips (the texts come from `examples.json`; only two have recordings so far, which is fine);
   - Analyse button;
   - privacy note.
2. On Analyse, call the API and show a simple loading line with elapsed seconds.
3. Show results grouped under three headings (Confirmed, Unclear, Missing). Each item shows the slot name, summary, the quote in quotation marks with its sentence number, and the reason.
4. A Copy button copies the Missing and Unclear slot names as a numbered list. This is a placeholder for Phase 5's question copy.
5. Show the rules-only banner when `meta.mode` is rules-only.

### Step 5. Gate A deploy

1. Merge, deploy to production, and run the Gate A checks below on the live URL.
2. Tag `gate-a`.

## 4. Behaviour specifications

| Situation                                     | Expected behaviour                                          |
| --------------------------------------------- | ----------------------------------------------------------- |
| 9 characters after trimming                   | Button disabled; API returns `TOO_SHORT` if called directly |
| 6,001 characters                              | Counter red; button disabled; API returns `TOO_LONG`        |
| Body not JSON                                 | 400 `INVALID_BODY`                                          |
| Provider timeout                              | 200, rules-only, banner shown, within about 27 s            |
| Model quotes text not in the request          | Item absent from the result                                 |
| Model quote differs only by curly apostrophes | Item present with the exact original text as its quote      |
| Same input twice with a recorded provider     | Identical JSON except timings                               |

## 5. Acceptance criteria (Gate A)

- [ ] On the live URL, `ex-bakery` produces Confirmed, Unclear and Missing items, and every quote appears exactly in the request.
- [ ] `ex-vague` produces mostly Missing items and at least one Unclear item.
- [ ] Setting `FORCE_RULES_ONLY` on a preview deploy gives a rules-only result with the banner.
- [ ] `GET /api/health` reports `ok` and `keyConfigured: true` in production.
- [ ] Unit and integration tests pass in CI.
- [ ] No request text appears in the server logs (check the Vercel log view after three runs).

## 6. Pitfalls

- **Offsets with emoji and other multi-unit characters.** JavaScript string positions count UTF-16 code units. Use the same unit everywhere (normaliser, matcher, UI highlighting) and test with emoji.
- **Prompt drift.** Do not make the prompt "smarter" to fix a correctness issue. Fix it in code (Phase 2 or 3).
- **Waiting on others.** If the Phase 2 matcher is late, use the exact-match part only for Gate A. Never ship unverified quotes.
- **Function timeouts.** A default serverless timeout may be shorter than the LLM timeout. Check it before Gate A.

## 7. Exit gate

Gate A is passed when the acceptance list is ticked on the production URL. If it is not, the whole team's first priority is the slice. Phases 4–7 pause until it is live.

---

← [Phase 0 — Foundation](../03-phases/phase-0-foundation.md) &nbsp;·&nbsp; [Phase 2 — Assumption Guard (named improvement 1)](../03-phases/phase-2-assumption-guard.md) →

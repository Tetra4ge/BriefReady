[← Documentation home](../README.md) · Phases

# Phase 7 — Evaluation, Trust Page and Guard Demo

| At a glance    |                                                                                                                                                                                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Milestones** | Labelling guide and first 10 requests → full dataset labelled → runner working on dev split → guard demo live → Trust page with held-out results                                                                                                                          |
| **Depends on** | Phases 2 and 3 for the runner; Phase 4 shell for the Trust page                                                                                                                                                                                                           |
| **Specs used** | PRD sections 4 and 5, US-09, US-10; [`data-contracts.md`](../02-technical/data-contracts.md) section 10; [`llm-prompt-spec.md`](../02-technical/llm-prompt-spec.md) sections 6 and 7; [`ui-design-system.md`](../02-technical/ui-design-system.md) sections 2.11 and 2.12 |

## 1. Goal

Prove, with real measurements against a baseline, that each named improvement works, and show it on a Trust page. Also give judges a 30-second way to see the guard catch a fabrication.

**Honesty rules for this phase.** Every number on the Trust page comes from a committed results file produced by the runner. If something was not measured, the page says "Not measured yet". The source of each request (collected with permission, or written by the team) is recorded and shown in aggregate.

## 2. Deliverables

1. `eval/dataset/`: at least 30 requests with a manifest. Target split:
   - **dev**: 10 requests, used for tuning;
   - **held-out**: 20 or more requests, used only for the published numbers.
2. `eval/labelling-guide.md`: how to label slots and vague terms.
3. Gold labels for every request, made by two labellers independently, then reconciled, with agreement recorded.
4. `eval/runner`: runs the pipeline in several modes and computes every metric.
5. Results files in `eval/results/`: dated JSON and a Markdown summary. `latest.json` is read by the Trust page.
6. The guard demo (F-17): demo fixture, API demo flag, home link and labelled demo screen.
7. The Trust page (F-16) and the How it works page.
8. `docs/evaluation.md` in the repository: dataset description, method, metrics, results, limitations.

## 3. Detailed steps

### Step 1. Build the dataset

1. **Sources**, in order of preference:
   - (a) Real client requests the team or people they know have received, used **only with the sender's permission** and fully anonymised: names, phone numbers, emails, company names and addresses replaced with neutral placeholders.
   - (b) Requests written by the team to reproduce common patterns and hard cases, marked `written_hard_case`.

   Never copy postings from freelance websites or forums. They may be copyrighted, and they were not given to you.

2. **Coverage targets** across the whole set:
   - all four project types, at least 5 each, with some mixed;
   - lengths from one sentence to several paragraphs;
   - at least 5 with explicit dates and 5 with vague dates;
   - at least 5 with explicit amounts and 5 with vague budget words;
   - at least 2 injection attempts;
   - at least 2 with contradictions;
   - at least 2 written in casual Indian English.
3. The seven example requests are **not** part of the evaluation set, because they are used for the demo and the recordings.
4. Record each request in the manifest with id, file, split, source and gold project types.

### Step 2. Labelling guide and gold labels

1. Write `eval/labelling-guide.md`:
   - the label definitions (copied from the prompt specification, so humans and the model use the same rules);
   - slot definitions from `slots.json`;
   - how to decide the active checklist;
   - what counts as a vague term (the word the client used that leaves a decision open, whether or not it is in the lexicon);
   - five worked examples.
2. Two people label each request **independently**:
   - for each active slot, Confirmed, Unclear or Missing;
   - the list of vague terms.
3. Compute the agreement:
   - percentage agreement on slot labels;
   - and, optionally, Cohen's kappa. Check the formula against a statistics reference rather than memory.
4. Reconcile the disagreements by discussion, and record the final gold label with `agreed: true`.
5. Commit the labels before the first held-out run. Never change a held-out label after seeing system output, unless the label was a clear mistake. Log any such change in `docs/evaluation.md`.

### Step 3. Evaluation runner

1. **One model call per request.** For each request, call the real model once and cache the raw ModelOutput in `eval/cache/` (git-ignored), keyed by request id, prompt version and model. All modes reuse it, so they are compared fairly and the cost stays low.
   - Respect the provider's rate limits: add a delay between calls and retry on rate-limit errors. **Check the current free-tier or paid-tier limits for your model in Groq's docs.**
2. **Modes:**

| Mode         | What runs                                                                                                                         | Used as                              |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `full`       | Everything (guard and gap engine on)                                                                                              | BriefReady result                    |
| `llm_only`   | The model's labels and quotes taken as they are: no guard, no rule hits, no gap engine. Quotes that are not found are still shown | Baseline for improvements 1, 2 and 3 |
| `rules_only` | Rules engine, checklist, gap engine; no model                                                                                     | Second baseline for improvement 2    |
| `exact_only` | Full mode, but G1 uses exact matching only                                                                                        | Baseline for quote repair            |

3. **Metrics:** compute these against the gold labels.

| Id  | Metric                                  | Improvement | Definition                                                                                                                                                                                   | Baseline                            |
| --- | --------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| M1  | Unsupported-claim rate in brief fields  | 1           | Share of Confirmed brief fields judged by two reviewers to contain any detail not in the request (from `eval/reviews/` sheets)                                                               | `llm_only`                          |
| M2  | Planted fakes caught                    | 1           | Share of the 20 planted fixtures where the guard's outcome matches the expected outcome                                                                                                      | none (fixed fixtures)               |
| M3  | Genuine-quote repair rate               | 1           | Gold-style quotes taken from the requests, perturbed automatically (curly or straight quotes, extra spaces, case change, trailing punctuation), share found and repaired rather than removed | `exact_only`                        |
| M4  | Missing-decision recall (and precision) | 2           | Of gold Missing slots, share labelled Missing; precision also reported                                                                                                                       | `llm_only`, `rules_only`            |
| M5  | Vague-term recall and precision         | 2           | Gold vague terms matched by system vague-term references (normalised text, overlapping spans count)                                                                                          | `llm_only`, `rules_only`            |
| M6a | Questions linked to a gap               | 3           | Share of questions that resolve at least one Unclear or Missing item or a tension                                                                                                            | `llm_only` questions                |
| M6b | Critical gaps covered                   | 3           | Of gold Unclear or Missing slots that block a quote, share with a question in the default visible seven                                                                                      | `llm_only` questions in model order |
| M7  | Completion rate                         | all         | Share of requests returning a valid result with no error                                                                                                                                     | none                                |
| M8  | Median analysis time                    | all         | Server timings from `meta.timings.total`                                                                                                                                                     | none                                |

4. Write the results JSON in the shape from [`data-contracts.md`](../02-technical/data-contracts.md) section 10.3, plus a Markdown table. Name files by date-time and split.
5. Write the unit tests for the metric calculations on a tiny hand-made dataset with known answers.

### Step 4. Unsupported-claim review (M1)

1. For each held-out request, export the `full` and `llm_only` Confirmed brief fields to a review sheet. Shuffle them and hide which mode each came from.
2. Two reviewers mark each field "supported" or "unsupported", reading only the request.
3. Disagreements go to a third person, or the field is counted as unsupported (state which rule you used).
4. The runner reads the sheet and computes M1 for both modes.

### Step 5. Guard demo (F-17)

1. Build the demo fixture as described in [`llm-prompt-spec.md`](../02-technical/llm-prompt-spec.md) section 6: a real recorded output for a demo request, with four planted mistakes.
2. API: `demo: guard` uses the recorded provider with this fixture and sets `meta.mode` to `demo`. No model call is made.
3. UI:
   - "See the guard catch a fake quote" on the home page fills in the demo request and runs it;
   - the blue demo banner shows;
   - the guard dialog opens automatically, listing the four plants with their outcomes;
   - "Try your own request" returns to the input.
4. Test: the end-to-end demo flow shows four guard entries with the expected rules (G1, G1, G2, G3).

### Step 6. Trust page and How it works

1. **Trust page** (UI spec section 2.12):
   - reads `eval/results/latest.json` at build time;
   - for each metric, shows value, baseline, target, improvement number and a one-sentence method;
   - shows dataset size and sources in aggregate ("30 requests: 14 collected with permission, 16 written by the team"), the label agreement, the date, the app and prompt versions, and the model;
   - lists the seven guard rules and the limitations.
2. **Not measured yet.** If a metric is missing from the file, the card says "Not measured yet". Never show a placeholder value.
3. **Targets not met.** If a metric misses its PRD target, show it as it is, with a short note on the cause and the Round 3 plan. Judges reward honesty more than polished numbers.
4. **How it works page:** the four steps, the architecture diagram image, label meanings, guard summary, privacy, and fallback behaviour.

### Step 7. Final held-out run

1. Freeze the prompt version (no prompt changes after this run).
2. Run the runner on the held-out split for all modes.
3. Commit the results, `latest.json` and the updated `docs/evaluation.md`.
4. Redeploy and check that the Trust page shows the new numbers.

## 4. Acceptance criteria

- [ ] At least 30 requests with manifest, sources recorded, and permission confirmed for every collected one.
- [ ] Two-labeller gold labels with agreement recorded.
- [ ] The runner produces all metrics M1–M8 for `full` and the baselines.
- [ ] The guard demo shows four caught plants, clearly labelled as a demo.
- [ ] The Trust page shows only committed numbers, with baselines and methods. Unmeasured items say so.
- [ ] `docs/evaluation.md` is complete, including limitations (small dataset, team-written cases, single model, Indian English focus).

## 5. Pitfalls

- **Tuning on the test.** Use only dev for prompt and threshold changes. Run held-out once for the published numbers.
- **Leaking examples.** The few-shot example and the seven examples must not appear in the evaluation set.
- **Overclaiming.** With 20 to 30 requests, the numbers are indicative, not definitive. Say that on the Trust page.
- **Cost and rate limits.** Cache model outputs and reuse them across modes. Never call the model more than once per request per prompt version.
- **User-time metric.** "Paste to copied questions" needs a real user test. If you run one, report the number of participants and how they were recruited. If not, show "Not measured yet".

## 6. Exit gate

The phase is complete when the held-out results are committed, the Trust page is live with them, and the guard demo works on production.

---

← [Phase 6 — Reliability, Security and Accessibility](../03-phases/phase-6-reliability-security-a11y.md) &nbsp;·&nbsp; [Phase 8 — Polish, Deploy and Submit](../03-phases/phase-8-polish-deploy-submit.md) →

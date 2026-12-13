[← Documentation home](../README.md) · Phases

# Phase 2 — Assumption Guard (named improvement 1)

| At a glance    |                                                                                                                                                                                                                                                                    |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Milestones** | Quote matcher handed to Phase 1 → G1–G4 and G7 complete → guard report and planted-fabrication fixtures                                                                                                                                                            |
| **Depends on** | Phase 0 (contracts), Phase 1 text layer (normaliser, index map, sentence index)                                                                                                                                                                                    |
| **Specs used** | [`assumption-guard-spec.md`](../02-technical/assumption-guard-spec.md) (primary); [`data-contracts.md`](../02-technical/data-contracts.md) sections 6 and 8.6–8.7; [`rules-checklists-lexicon.md`](../02-technical/rules-checklists-lexicon.md) sections 4.6 and 5 |

## 1. Goal

Build the deterministic code that makes BriefReady trustworthy. It must:

- locate every quote at an exact position;
- repair harmless formatting differences;
- remove invented evidence;
- downgrade over-claimed or vague Confirmed items;
- keep Missing honest;
- report everything it did.

It must be pure, deterministic, fully unit-tested and fast (well under 50 ms).

## 2. Deliverables

1. `lib/guard/quote-matcher`: the G1 search order (exact in sentence, exact anywhere, normalised, trimmed normalised), tie rules and span sanity.
2. `lib/guard/claim-tokens`: extraction of numbers, number words, dates, amounts, links, proper names and technology names from a summary, plus the support test against a sentence.
3. `lib/guard/rules`: one module per rule (G1, G2, G3 per item, G4, G7), each a pure function from an item and its context to an item outcome plus report entries.
4. `lib/guard/runner`: runs the rules in the fixed order, merges duplicates, guards project types, and returns guarded items, guarded types, accepted dismissals and a partial GuardReport.
5. `lib/guard/report`: builds the counts and entries with the exact plain-language notes from the guard spec section 12.
6. Unit tests for every case in guard spec section 13, plus property-style tests (section 5 below).
7. The **planted-fabrication fixture set**: 20 fixtures in `tests/fixtures/model-outputs/planted/`, each with the expected guard outcome in `tests/fixtures/expected/`.
8. `docs/assumption-guard.md` in the repository: the seven rules in plain words (adapted from the spec, with no code).

## 3. Detailed steps

### Step 1. Quote matcher first

1. Implement the exact search inside the cited sentence, then across the whole text, with the nearest-sentence tie rule.
2. Implement the normalised search: normalise the quote with the Phase 1 normaliser, search the normalised text, and map back through the index map. The returned quote is always the **original** text at the mapped span.
3. Implement the trimmed variant: strip leading and trailing punctuation and quotation marks, and drop the leading articles and "and".
4. Implement the length checks (2–200 characters) and span sanity (one sentence, or two adjacent sentences, with the 70% trim rule).
5. Return a match result: found or not; the span; the method (exact, normalised, trimmed); the original text.
6. Hand it to Phase 1 with its tests passing. Phase 1 wires it in for Gate A.

### Step 2. G7, G1 and G4

1. **G7:**
   - validate the slot against the registry and the active checklist;
   - implement the "inactive slot with a verified quote is kept, and its slot activated" behaviour. The runner returns the list of slots to add, and the checklist resolver includes them.
2. **G1:** wrap the matcher with the item-level decisions:
   - pass;
   - repair (record `proposedQuote`);
   - remove (record the note);
   - empty-quote handling.
3. **G4:**
   - Missing items with a findable quote become Unclear;
   - Missing items with an unfindable quote get it cleared;
   - Missing items whose slot is already covered are removed.

   Run G4 after all Confirmed and Unclear items are processed, so coverage is known.

### Step 3. G2 claim support

1. Write the token extractors from guard spec section 5.1. Reuse the Phase 3 date and amount detectors when ready. Until then, use simple number and currency detection, then switch to the shared detectors.
2. Number-word equivalence: zero to twenty, plus "dozen", "hundred", "thousand", "lakh", "crore", in both directions.
3. Amount equivalence by numeric value, including k, lakh, L and crore, and keeping the currency.
4. Proper-name detection with the stop list. Keep the stop list in config, so it can grow without code changes.
5. Support test against the normalised evidence sentence or sentences.
6. On failure, downgrade with the reason naming the first unsupported token.

### Step 4. G3 per-item override

1. Collect vague signals inside each Confirmed item's evidence spans:
   - rule hits with `isVague` set, whose slot matches the item's slot (quality-category hits also apply to `acceptance`);
   - the model's `vagueTerms`, located inside the span.
2. Apply the deadline and budget special cases from guard spec section 6.1.
3. Implement dismissal acceptance: severity 1 only, and a non-empty reason. Return accepted dismissals for the report and for the UI's grey underline.
4. The coverage half of G3 (unexplained rule hits become Unclear items) lives in Phase 3's gap engine. Agree the hand-over shape with Phase 3: the guard returns the guarded items and accepted dismissals; the gap engine reads them.

### Step 5. Runner, duplicates, report

1. Runner order:
   - G7;
   - G1;
   - G2 (Confirmed only);
   - G3 (Confirmed only);
   - after the loop, G4 for Missing items;
   - then duplicate merging.
2. Duplicate rules from guard spec section 9. "Stronger label" means safer: Unclear outranks Confirmed, and Confirmed outranks Missing.
3. Deterministic item ids: slot id plus the first evidence start position, or slot id plus `-missing`.
4. The report counts every quote examined (items and types), plus exact, repaired, downgraded and removed. One entry per non-passed action, with the exact note text.
5. Wire the full guard into the orchestrator in place of the matcher-only step.

### Step 6. Planted-fabrication fixtures

Create 20 fixtures by taking real recorded outputs (from Phase 1 and the examples) and planting one fault in each. Cover these categories, two or three fixtures each:

| Category             | What is planted                                    | Expected outcome                                    |
| -------------------- | -------------------------------------------------- | --------------------------------------------------- |
| Invented quote       | A quote that does not exist in the request         | Removed (G1)                                        |
| Altered word         | One word changed inside a real quote               | Removed (G1)                                        |
| Merged sentences     | A quote joining words from two distant sentences   | Removed (G1 span sanity)                            |
| Added number         | Summary adds a page count not in the sentence      | Downgraded (G2)                                     |
| Added technology     | Summary adds "WordPress" or "React"                | Downgraded (G2)                                     |
| Added date           | Summary turns "before Diwali" into a calendar date | Downgraded (G2)                                     |
| Vague confirmed      | Deadline Confirmed on "ASAP"                       | Downgraded (G3)                                     |
| Wrong slot           | Slot id not in the registry                        | Removed (G7)                                        |
| Fake missing         | A Missing item whose slot has clear evidence       | Removed (G4)                                        |
| Severity-2 dismissal | The model dismisses "cheap"                        | Dismissal rejected; Unclear item added (gap engine) |

Write one test that runs all 20 and asserts each expected outcome. This number feeds the PRD metric "planted fake quotes and details caught" (target: 100%).

## 4. Behaviour specifications (key cases)

| Input                                                              | Outcome                                          |
| ------------------------------------------------------------------ | ------------------------------------------------ |
| Quote "Budget is around 25k" in S5, cited as S5                    | passed; span at S5                               |
| Quote with a straight apostrophe where the request has a curly one | repaired; quote shows the curly original         |
| Quote " Budget is around 25k." with spaces and a full stop         | repaired via the trimmed match                   |
| Quote appearing in S2 and S7, cited S6                             | the S7 occurrence                                |
| Summary "Five pages" for "need 5 pages"                            | passed                                           |
| Summary "₹50,000 budget" for "around 50k"                          | passed (same value)                              |
| Summary "React website" for "a modern website"                     | downgraded G2 «React»                            |
| Deadline Confirmed on "by 03/04"                                   | downgraded G3                                    |
| Deliverable Confirmed on "a modern website"                        | stays Confirmed (the "modern" hit maps to style) |

## 5. Property tests

- **Never upgrades.** For random combinations of items and labels, no output label is stronger than the input label.
- **Quotes are exact.** For every output item with evidence, the original text between `span.start` and `span.end` equals `evidence.quote`.
- **Determinism.** Running the guard twice on the same input gives deep-equal output.
- **Idempotence.** Running the guard on its own output (converted back to model items) changes nothing further.

## 6. Acceptance criteria

- [ ] Every case in guard spec section 13 has a passing test.
- [ ] All 20 planted fixtures give their expected outcome.
- [ ] The property tests pass.
- [ ] The guard runs in under 50 ms on a 6,000-character request with 40 items (measured in a test with a generous margin for CI).
- [ ] The orchestrator uses the full guard, and the API's `guardReport` is filled in.
- [ ] `docs/assumption-guard.md` is written.

## 7. Pitfalls

- **Fuzzy matching temptation.** Do not add similarity scores. The guard must be explainable: the words are there or they are not.
- **Rewriting summaries.** The guard never edits the model's summary text (except the length cut in the parser). It changes the label and the reason.
- **Over-aggressive G2.** Capitalised words at the start of a summary, and slot names, are not proper names. Keep the stop list in config and extend it from evaluation findings.
- **Hidden upgrades.** Duplicate merging must never turn an Unclear slot Confirmed. Test it explicitly.

## 8. Exit gate

The phase is complete when the full guard is live on production, and the planted-fixture test passes in CI. Phase 7 can then compute guard metrics.

---

← [Phase 1 — Core Pipeline (to Gate A)](../03-phases/phase-1-core-pipeline.md) &nbsp;·&nbsp; [Phase 3 — Gap Detection (named improvement 2)](../03-phases/phase-3-gap-detection.md) →

[← Documentation home](../README.md) · Phases

# Phase 3 — Gap Detection (named improvement 2)

| At a glance    |                                                                                                                                                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Milestones** | Rules engine wired into the pipeline → checklist resolver and gap engine → consistency checker and shared browser bundle                                                                                         |
| **Depends on** | Phase 0 (contracts, config), Phase 1 text layer                                                                                                                                                                  |
| **Specs used** | TRD sections 4.2, 4.3, 4.6; [`rules-checklists-lexicon.md`](../02-technical/rules-checklists-lexicon.md) sections 1–6; [`assumption-guard-spec.md`](../02-technical/assumption-guard-spec.md) sections 6.3 and 8 |

## 1. Goal

Make sure every vague word and every unsettled decision is found, and that this does not depend on the model alone:

- the rules engine finds vague wording, dates and amounts with exact positions;
- the checklists say which decisions the project needs;
- the gap engine guarantees that every one of them ends with an item;
- the consistency checker turns contradictions into tension cards.

## 2. Deliverables

1. `lib/rules`:
   - lexicon matcher;
   - date detector;
   - amount detector;
   - project-type detector;
   - rules runner.

   All of them are pure and run in both the browser and the server.

2. `lib/checklists`: slot registry access and the checklist resolver (union of types; the `project_type` meta slot when no type is found; extra slots activated by G7).
3. `lib/gaps/gap-engine`: G3 coverage (unexplained vague rule hits become Unclear items, or are attached to an existing item) and G5 coverage completion (Missing items for every empty active slot).
4. `lib/gaps/consistency`: tension rules T1–T4.
5. Rule hits sent to the model in the prompt (the "Rule hits" block), replacing "none".
6. Unit tests per detector with positive and negative cases, and a combined test on all seven examples with the expected hits written down.

## 3. Detailed steps

### Step 1. Lexicon matcher

1. Load the lexicon from config. Sort terms by length, longest first, so phrases win over single words ("not too fancy" before "fancy").
2. Search the normalised text for whole-word matches. Map each match back to an original span.
3. When matches overlap, keep the longest. When two have the same length, keep the earlier one.
4. Produce a RuleHit for each match. Copy category, slot and severity from the lexicon; set `isVague` to true; and set the sentence id from the sentence index.
5. Negative tests:
   - "modernisation" does not match "modern";
   - "fastest" does not match "fast";
   - "etc" in "etcetera" does not match;
   - "Simple" at the start of a sentence still matches (case-insensitive).

### Step 2. Date detector

1. Implement each pattern family in [`rules-checklists-lexicon.md`](../02-technical/rules-checklists-lexicon.md) section 5.1: explicit, ambiguous numeric, partial, relative, festival.
2. Classification rules:
   - a numeric date with both parts 12 or less is ambiguous, unless the year comes first (year-month-day);
   - a numeric day over 12 makes the date explicit;
   - a month name makes it explicit if a day is present, and partial if not.
3. All dates map to slot `deadline`. Explicit dates get severity 1 and `isVague` false; every other kind gets severity 2 and `isVague` true.
4. Do not compute calendar dates. The detector only classifies.
5. Tests: one positive per example in the pattern table, plus negatives:
   - "3/4 of the pages" is a fraction, not a date (rule: the next word is "of");
   - "2019" alone is not a date unless it comes after a month name;
   - phone numbers and invoice numbers with slashes, where either part is over 31, are not dates.

### Step 3. Amount detector

1. Implement currency markers, size suffixes and bare numbers near budget words (within four words of budget, cost, price, pay, spend, quote).
2. Ranges: dash, en dash, "to", "between … and …". Approximate words make the amount kind `range`.
3. Vague budget phrases come from the lexicon. When a vague phrase and an explicit amount are in the same sentence, only the amount is a budget hit; the phrase is dropped as covered.
4. Compute a numeric value for each amount (k, lakh, L, crore), and keep the currency for G2 and T4.
5. Negatives:
   - "200 invoices a month" is not an amount (no currency and no budget word nearby);
   - "3 outlets" is not an amount;
   - "5k followers" is not an amount, because it lacks a budget word. Accept that "5k" near "budget" is.

### Step 4. Project-type detector and runner

1. Keyword scoring from `type-keywords.json`, with the "web app" and weak "site" rules.
2. The rules runner calls every detector and returns rule hits sorted by position, plus the type hints.
3. Wire the runner into the orchestrator before the prompt step, and add the "Rule hits" block to the prompt (each hit with id, kind, text, sentence and slot).
4. Performance test: 6,000 characters in under 20 ms (with a generous CI margin).

### Step 5. Checklist resolver

1. The resolver takes model types that passed G1 (otherwise the type hints) and the extra slots activated by G7.
2. It produces the union of the universal checklist and each type's slots, ordered by slot order.
3. With no type at all, it produces the universal checklist plus `project_type`.
4. Tests:
   - website only gives 13 slots;
   - mobile gives 14;
   - website plus design gives 16;
   - no type gives 11;
   - website plus an extra `platforms` slot from G7 gives 14.

### Step 6. Gap engine

1. **G3 coverage.** For each vague rule hit that is not accepted as dismissed:
   - if an item with the same slot has evidence overlapping the hit, attach the hit as a VagueTermRef. If that item is Confirmed, apply the G3 downgrade (reuse Phase 2's per-item rule);
   - else, if any item exists for the same slot, attach the hit to the first such item with an extra evidence entry. That entry is the hit's sentence, trimmed to 120 characters around the hit and located exactly. If the item is Confirmed, downgrade it;
   - else, create a new Unclear item (origin `rule`) with that evidence, the summary "Client wrote «term»" and the reason "«term» needs a concrete answer".
2. **G5 coverage.** For each active slot with no items, add a Missing item (origin `checklist`).
3. Update the guard report counts: `addedFromRules`, `addedMissing`, and the matching entries.
4. Tests:
   - the rules-only path (empty model output) on `ex-vague` gives Unclear items for "good", "professional", "quickly" and "cheap", and Missing items for every other slot;
   - every active slot has at least one item, for all seven examples;
   - the same input gives the same output.

### Step 7. Consistency checker

1. Compute the scope count as defined in [`rules-checklists-lexicon.md`](../02-technical/rules-checklists-lexicon.md) section 6. Split list text in evidence on commas, "and", ampersands, slashes and bullet lines. Count distinct elements, case-insensitive. Use an explicit page count when present.
2. Implement T1–T4 with thresholds from `app.json`.
3. Each tension has exactly two evidence spans. For T1–T3, the spans are the vague phrase's sentence and the longest list item. For T4, they are the two values.
4. Tests:
   - `ex-architect` fires T1 ("simple" with 8 pages and several features) and T4 (40k and 60k);
   - `ex-bakery` fires nothing;
   - `ex-gym-app` does not fire T2 (scope count under 5).

### Step 8. Browser bundle

1. Make sure `lib/text`, `lib/rules`, `lib/checklists` and the config import cleanly in a client component. They must not import server-only modules.
2. Expose one function for Phase 6's instant rule preview: given text, return the rule hits and the sentence index.

## 4. Behaviour specifications

| Request fragment                                                  | Hits                                                                                                                                     |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| "Something modern and clean, nothing too fancy."                  | style: "modern" (1), "clean" (1), "nothing too fancy" (1, longest phrase wins over "fancy")                                              |
| "Can you get it done before Christmas?"                           | date festival → deadline, severity 2                                                                                                     |
| "Budget is around 25k."                                           | amount range, value 25,000 INR (currency assumed only for comparison; record "unspecified currency, Indian context" in `limitations.md`) |
| "Launch by 03/04."                                                | date ambiguous numeric → deadline, severity 2                                                                                            |
| "Deadline is 15 January 2027"                                     | date explicit, severity 1, not vague                                                                                                     |
| "Need it ASAP"                                                    | time term → deadline, severity 2                                                                                                         |
| "a blog, a client login, a careers section … and an enquiry form" | no hit (list text is handled by scope count, not the lexicon)                                                                            |

## 5. Acceptance criteria

- [ ] All detector tests pass, including negatives.
- [ ] All seven examples produce the hit lists written in the combined test.
- [ ] Every active slot has at least one item for every example, in both full and rules-only modes.
- [ ] T1 and T4 fire on `ex-architect`, and no tension fires on `ex-bakery`.
- [ ] The rules engine runs in the browser with no server import errors.
- [ ] The rules engine takes under 20 ms on 6,000 characters.

## 6. Pitfalls

- **Lexicon greed.** Words like "simple" and "fast" have innocent uses. Keep them severity 1, so the model can dismiss them with a reason, and measure precision in Phase 7.
- **Currency assumption.** Do not invent a currency for bare numbers in the display. Show the client's words; use the value only for comparisons.
- **Double counting.** One vague word must not create two items. Always attach to an existing item for the same slot first.
- **Order dependence.** Sort hits by position before processing, so results stay deterministic.

## 7. Exit gate

The phase is complete when the full rules, checklist, gap and tension pipeline is live in production. Rules-only mode produces a complete Missing list on every example.

---

← [Phase 2 — Assumption Guard (named improvement 1)](../03-phases/phase-2-assumption-guard.md) &nbsp;·&nbsp; [Phase 4 — Review Workspace](../03-phases/phase-4-review-workspace.md) →

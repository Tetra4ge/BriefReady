[← Documentation home](../README.md) · Technical

# BriefReady — Assumption Guard Specification

<details>
<summary><b>Contents</b></summary>

- [1. Inputs and outputs](#1-inputs-and-outputs)
- [2. Execution order](#2-execution-order)
- [3. G7: Source and slot validity](#3-g7-source-and-slot-validity)
- [4. G1: Quote location](#4-g1-quote-location)
- [5. G2: Claim support](#5-g2-claim-support)
- [6. G3: Vague and date override](#6-g3-vague-and-date-override)
- [7. G4: Missing integrity](#7-g4-missing-integrity)
- [8. G5: Coverage completion (gap engine)](#8-g5-coverage-completion-gap-engine)
- [9. Duplicate handling](#9-duplicate-handling)
- [10. G6: Confirmed-only composition (enforced by composers)](#10-g6-confirmed-only-composition-enforced-by-composers)
- [11. User overrides (outside the guard)](#11-user-overrides-outside-the-guard)
- [12. Guard report presentation](#12-guard-report-presentation)
- [13. Required tests (minimum)](#13-required-tests-minimum)

</details>

The Assumption Guard is the heart of BriefReady and named improvement 1. It is plain, deterministic code that runs after the model and before anything reaches the user. It can **keep, repair, downgrade, remove or add**. It can **never upgrade**: only the user can promote an item, and that is recorded as an override.

---

## 1. Inputs and outputs

| Input           | Description                                                       |
| --------------- | ----------------------------------------------------------------- |
| ModelOutput     | Parsed and schema-valid model response (empty in rules-only mode) |
| NormalisedText  | Original text, normalised copy and index map                      |
| SentenceIndex   | Numbered sentences with positions                                 |
| RuleHits        | From the rules engine                                             |
| ActiveChecklist | Active slot ids                                                   |
| Slot registry   | From `slots.json`                                                 |

| Output                | Description                                         |
| --------------------- | --------------------------------------------------- |
| Guarded items         | Items with evidence spans, final labels, guard info |
| Guarded project types | Types with verified evidence                        |
| Dismissed rule hits   | Rule hits accepted as not vague in context          |
| GuardReport           | Counts and entries                                  |

The gap engine (rule G5) and the rule-hit coverage part of G3 run immediately after the guard, in `lib/gaps`. Both report into the same GuardReport.

---

## 2. Execution order

For each model item, in the order the model returned them:

1. **G7** source and slot validity.
2. **G1** quote location.
3. **G2** claim support (Confirmed items only).
4. **G3** vague and date override (Confirmed items only).
5. **G4** Missing integrity (Missing items only).

Then, across all items:

6. Merge duplicates (section 9).
7. **G3** coverage: unexplained rule hits become Unclear items.
8. **G5** coverage completion: every active slot gets at least one item.

**G6**, Confirmed-only composition, is enforced by the composers, not the guard. Its test lives with the composers.

Project types from the model go through G7 and G1 too. A type whose quote fails G1 is removed, and the checklist resolver falls back to keyword hints for it.

---

## 3. G7: Source and slot validity

**Purpose:** evidence must come from the client's own text, and every item must refer to a real decision.

Checks:

1. The item's `slot` must exist in the slot registry **and** be in the active checklist. If it is in the registry but not active (for example a mobile-app slot when the type is website), the item is kept only if its label is Confirmed or Unclear and its quote passes G1. In that case the slot is added to the active checklist (the client mentioned it, so it matters). Otherwise the item is removed.
2. A slot id not in the registry: the item is removed.
3. In Round 2, evidence can only come from the request. Standard terms and user assumptions are never passed to the guard as text to quote from, so they can never become evidence.
4. The label must be `confirmed`, `unclear` or `missing`; anything else is removed. (The schema already blocks this; the check is a defensive duplicate.)

Report entries: `G7 removed` with the note "Unknown decision type" or "Not a decision in this project type".

---

## 4. G1: Quote location

**Purpose:** every displayed quote must be the client's exact words at an exact position.

Applies to Confirmed and Unclear items, and to model project types.

### 4.1 Pre-checks

- If the quote is empty, the item is downgraded to Missing **only if** its label was Unclear and nothing else covers the slot. Otherwise it is removed with the note "No quote given".
- If the quote is under 2 characters or over 200 characters: removed, with the note "Quote too short" or "Quote too long".

### 4.2 Search order

1. **Exact match inside the cited sentence.** Search the sentence text in the original for the quote exactly. If it is found, the evidence span is that occurrence. Action `passed`.
2. **Exact match anywhere.** Search the whole original. If it is found once, use it. If it is found several times, use the occurrence closest to the cited sentence (smallest distance between sentence ids); on a tie, the first. Action `passed`.
3. **Normalised match.** Normalise the quote the same way as the request. Search the normalised quote in the normalised copy, preferring the cited sentence, using the same tie rules. Map the found normalised span back to an original span through the index map. Replace the quote with the exact original text at that span. Action `repaired`; keep the model's text as `proposedQuote`.
4. **Trimmed normalised match.** Strip leading and trailing punctuation and quotation marks, and drop leading words "the", "a", "an", "and". Repeat step 3. Action `repaired`.
5. **Not found.** Remove the item. Action `removed`, with the note "Quote not found in the request". The item's slot may still be covered later by G3 or G5.

No fuzzy or similarity matching is used beyond these normalisation steps. The guard must be explainable: either the words are there, or they are not.

### 4.3 Span sanity

After a match, the span must lie inside one sentence, or across at most two adjacent sentences. A longer span is trimmed to the cited sentence's portion if that portion is at least 70% of the quote; otherwise the item is removed with the note "Quote spans unrelated text".

### 4.4 Counting

Every quote examined increments `quotesChecked`. Exact matches increment `exact`, repairs increment `repaired`, and removals increment `removed`.

---

## 5. G2: Claim support

**Purpose:** a Confirmed summary must not add details the client did not state.

Applies only to items still labelled Confirmed after G1.

### 5.1 Claim tokens

Extract these tokens from the item's `summary`:

| Token type       | Detection                                                                                                                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Numbers          | Digit sequences (with optional decimal or comma) and number words zero to twenty, "dozen", "hundred", "thousand", "lakh", "crore"                                                                                   |
| Dates            | Anything the date detector recognises in the summary                                                                                                                                                                |
| Amounts          | Anything the amount detector recognises in the summary                                                                                                                                                              |
| Links and emails | URLs, domains (word.tld) and email addresses                                                                                                                                                                        |
| Proper names     | Words starting with a capital letter that are not at the start of the summary, not in the common-word stop list (I, A, The, This, Client, Website, App, Logo, Brand and the slot names), and longer than one letter |
| Technology names | Any word in the technology list in [`rules-checklists-lexicon.md`](rules-checklists-lexicon.md) section 4.6 (for example WordPress, React, Shopify, Flutter, Firebase)                                              |

### 5.2 Support test

For each token, check whether its normalised form appears in the normalised text of the evidence's sentence. The sentence is used rather than just the quote, because the model often quotes a fragment and summarises the whole sentence. Number words and digits are treated as equal ("five" equals "5"). Amounts are compared by numeric value: "50k" equals "50,000" equals "50000", and "2 lakh" equals "200000".

### 5.3 Outcome

- All tokens supported: no change.
- Any token unsupported: downgrade Confirmed to Unclear.
  - Set the reason to "Adds detail the client didn't state: «token»".
  - Action `downgraded` with rule G2.
  - `downgraded` increases by one.
- The summary text itself is not rewritten; the UI shows the reason line beside it.

### 5.4 Examples

| Quote                  | Model summary                   | Result                                      |
| ---------------------- | ------------------------------- | ------------------------------------------- |
| "need 5 pages"         | "Five pages"                    | Passed: 5 equals five                       |
| "a modern website"     | "A React website"               | Downgraded: React is not in the sentence    |
| "budget around 50k"    | "Budget ₹50,000"                | Passed: same value                          |
| "launch before Diwali" | "Launch by 20 October"          | Downgraded: the date is not in the sentence |
| "like Swiggy"          | "Food ordering app like Swiggy" | Passed: Swiggy is in the sentence           |

---

## 6. G3: Vague and date override

**Purpose:** a statement that contains a vague word or an unresolved date cannot be Confirmed for the decision that word affects.

### 6.1 Per-item check (Confirmed items)

Collect the vague signals inside the item's evidence spans:

- rule hits with `isVague = true` whose span overlaps the evidence span **and** whose `slot` equals the item's slot (or whose category is `quality` and the item's slot is `acceptance`);
- terms the model listed in the item's `vagueTerms`, located within the evidence span by exact or normalised search.

If any such signal exists, downgrade to Unclear:

- reason: "«term» needs a concrete answer";
- action `downgraded`, rule G3;
- link the terms as VagueTermRefs.

Example: "Build a modern website" with slot `deliverables`. The rule hit "modern" maps to `style`, not `deliverables`, so the deliverable stays Confirmed. A separate Style item is created by the coverage step if the model has not already produced one.

Special cases for the `deadline` slot:

- relative, partial, festival or ambiguous-numeric dates always trigger a downgrade;
- explicit dates with a year, or a day and month where the day is over 12, do not.

Special cases for the `budget` slot:

- amount kinds `vague` trigger a downgrade; `explicit` and `range` do not.

### 6.2 Dismissals

The model may dismiss a rule hit, saying it is not vague in context (for example "simple" in "a simple contact form with name, email and message"). A dismissal is accepted only if:

- the rule hit's severity is 1; severity-2 hits can never be dismissed;
- the dismissal gives a non-empty reason.

Accepted dismissals are recorded as `dismissed` entries in the guard report, and the rule hit is shown with a dotted underline and a "dismissed in context" tooltip. Rejected dismissals are ignored.

### 6.3 Coverage of rule hits (runs in the gap engine)

After all items are processed, every vague rule hit that:

- is not inside any item's evidence span for the same slot, **and**
- is not accepted as dismissed

creates a new Unclear item:

- slot = the hit's slot;
- evidence = the hit's sentence trimmed to at most 120 characters around the hit, located exactly;
- summary from the template "Client wrote «term»";
- reason "«term» needs a concrete answer";
- origin `rule`, action `added`, rule G3.

`addedFromRules` increases by one. If an Unclear or Confirmed item for that slot already exists, the hit is attached to it as an extra VagueTermRef instead, and any Confirmed item there is downgraded by the per-item rule.

A stated amount or explicit date is covered the same way: if its slot has no item with evidence (and the hit is not dismissed), the gap engine adds an Unclear item with the reason "Found by the wording rules; please check it". A value the client wrote is never reported as Missing.

---

## 7. G4: Missing integrity

**Purpose:** Missing means "the client did not mention it", so Missing items cannot carry evidence and cannot contradict evidence.

For each model item labelled Missing:

1. The quote must be empty. If the model gave a quote, run G1 on it:
   - if the quote is found, relabel the item Unclear (the client did mention it), action `repaired`, note "Client did mention this";
   - if it is not found, clear the quote and keep the item Missing.
2. If any Confirmed or Unclear item already covers the same slot, remove the Missing item, note "Already covered by evidence".
3. The slot must be active (G7 already enforces this).

Missing items proposed by the model are optional. The gap engine guarantees coverage either way.

---

## 8. G5: Coverage completion (gap engine)

For every slot in the active checklist with no remaining item, add a Missing item:

- summary from the slot's description;
- reason "Not mentioned in the request";
- origin `checklist`, action `added`, rule G5.

`addedMissing` increases by one. This makes the Missing list complete and identical for the same input.

---

## 9. Duplicate handling

After G1–G4, several items may share a slot. Apply these rules in order:

1. If two items have overlapping evidence spans and the same slot, keep the one with the stronger label. Strength order: Unclear outranks Confirmed (the safer label wins), and Confirmed outranks Missing. Merge their evidence lists.
2. If items with the same slot have separate evidence, keep them all. They show as separate cards in one slot group. For readiness, the slot counts as Confirmed only if none of them is Unclear.
3. Two Missing items for the same slot: keep one.

---

## 10. G6: Confirmed-only composition (enforced by composers)

- Brief fields and checklist entries read only items whose final label is Confirmed.
- Unclear items contribute only the "client wording" note next to "To be confirmed".
- Assumption items appear only in the separate "Assumptions to confirm" section.
- Standard terms appear only in their own section.
- A composer test feeds a set of Unclear, Missing and assumption items and asserts that no field value comes from them.

---

## 11. User overrides (outside the guard)

- A user may change any label. The item keeps `originalLabel`, gets `overridden = true` and origin `user` for the label, and shows the marker "changed by you".
- Promoting Unclear to Confirmed is allowed for the user (they may know more than the text says), but the brief field shows a small "confirmed by you" tag instead of a source chip.
- Overrides never alter the guard report: the report describes what the system did.

---

## 12. Guard report presentation

- **Badge** in the top bar: "Guard: 14 checked · 2 repaired · 1 removed". Counts of zero are hidden, except "checked".
- **Dialog**: one row per GuardEntry. Each row shows:
  - the rule chip (G1–G7);
  - an action icon;
  - the slot name;
  - the proposed text;
  - the plain-language note.
- Rows are grouped by action: Removed, Downgraded, Repaired, Added, Dismissed.
- **Plain-language notes** (complete list):

| Rule and action     | Note                                                            |
| ------------------- | --------------------------------------------------------------- |
| G1 removed          | "Quote not found in the request"                                |
| G1 removed (length) | "Quote too short" / "Quote too long"                            |
| G1 removed (span)   | "Quote spans unrelated text"                                    |
| G1 repaired         | "Quote matched after fixing spacing or punctuation"             |
| G2 downgraded       | "Adds detail the client didn't state: «token»"                  |
| G3 downgraded       | "«term» needs a concrete answer"                                |
| G3 added            | "Vague wording found by the rules: «term»"                      |
| G3 dismissed        | "«term» judged specific in context: «reason»"                   |
| G4 repaired         | "Client did mention this"                                       |
| G4 removed          | "Already covered by evidence"                                   |
| G5 added            | "Not mentioned in the request"                                  |
| G7 removed          | "Unknown decision type" / "Not a decision in this project type" |

---

## 13. Required tests (minimum)

| Test                                                          | Expectation                                                  |
| ------------------------------------------------------------- | ------------------------------------------------------------ |
| Exact quote in the cited sentence                             | `passed`, span correct                                       |
| Exact quote in a different sentence                           | `passed`, span at the correct occurrence                     |
| Quote with curly apostrophes versus straight ones in the text | `repaired`, quote replaced with the original text            |
| Quote with extra spaces and different case                    | `repaired`                                                   |
| Quote with trailing full stop and quotation marks             | `repaired` through the trimmed match                         |
| Invented quote                                                | `removed`                                                    |
| Quote appearing twice                                         | Occurrence nearest the cited sentence chosen                 |
| Quote over 200 characters                                     | `removed`                                                    |
| Summary adds a technology name                                | `downgraded` by G2                                           |
| Summary uses "five" for "5"                                   | `passed`                                                     |
| Summary converts "50k" to "₹50,000"                           | `passed`                                                     |
| Deadline quote with "ASAP"                                    | `downgraded` by G3                                           |
| Deadline quote "by 15 January 2027"                           | `passed`                                                     |
| Deadline quote "by 03/04"                                     | `downgraded` by G3                                           |
| Deliverable quote containing "modern"                         | stays Confirmed; a Style Unclear item exists after coverage  |
| Severity-2 hit dismissed by the model                         | dismissal rejected; Unclear item added                       |
| Severity-1 hit dismissed with a reason                        | dismissal accepted and reported                              |
| Missing item with a findable quote                            | relabelled Unclear                                           |
| Missing item while the slot has evidence                      | removed                                                      |
| Active slot with no items                                     | Missing item added                                           |
| Unknown slot id                                               | removed by G7                                                |
| Inactive slot with a valid quote                              | kept, and the slot added to the active list                  |
| Same input twice                                              | identical output (determinism)                               |
| Rules-only mode (empty model output)                          | only G3-added Unclear items and G5-added Missing items       |
| Planted-fabrication fixture                                   | the fake quote is removed and the invented detail downgraded |

---

← [Data Contracts](../02-technical/data-contracts.md) &nbsp;·&nbsp; [Rules, Checklists, Lexicon and Templates](../02-technical/rules-checklists-lexicon.md) →

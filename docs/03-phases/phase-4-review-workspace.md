[← Documentation home](../README.md) · Phases

# Phase 4 — Review Workspace

| At a glance    |                                                                                                                                               |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **Milestones** | Layout and store against sample JSON → two-way highlighting and item cards → live API wiring, guard dialog, overrides and assumptions         |
| **Depends on** | Phase 0 (tokens, contracts, sample results); Phase 1 API for live wiring                                                                      |
| **Specs used** | [`ui-design-system.md`](../02-technical/ui-design-system.md) sections 2.1–2.6, 2.10, 3, 5; PRD US-01 to US-04, US-07, US-12; TRD section 4.12 |

## 1. Goal

Turn an AnalysisResult into a clear, fast, accessible review screen where:

- the client's words are on the left and the labelled findings on the right;
- every finding can be traced to its exact words in one click, in both directions;
- the user can correct labels or add their own assumptions without blurring what the client actually said.

## 2. Deliverables

1. The global shell: header, footer, banners, toaster.
2. The workspace store (TRD section 4.12) with selectors for derived values.
3. Home input state, analysing state and workspace state on a single route, with transitions.
4. Request viewer with sentence numbers, evidence highlights, vague, date and amount underlines, and dismissed-hit styling.
5. Top bar: readiness meter, guard badge, project-type chips, New request.
6. Review tab: filter chips, tension cards, slot groups, item cards with all parts listed in the UI spec section 2.6.
7. Label override menu (S-04) and add-assumption dialog (S-03).
8. Guard report dialog.
9. Workspace tab container with empty Questions, Brief and Checklist tabs ready for Phase 5.
10. Mobile layout with segmented Request/Results control (S-08).
11. Component tests for the highlight logic and the store, plus one end-to-end smoke flow.

## 3. Detailed steps

### Step 1. Shell and store

1. Build the header, footer and banner components with the design tokens. Banners take a type (rules-only, recorded, demo, non-English, rate-limited) and show the text from the UI spec section 4.
2. Create the workspace store with these fields:
   - status (idle, analysing, ready, error);
   - request text;
   - result;
   - selected item id;
   - label filter;
   - overrides (item id to label);
   - assumptions (list of slot id and text);
   - edits (filled by Phase 5);
   - dirty flag.
3. Actions:
   - start analysis;
   - receive result;
   - fail;
   - select item;
   - set filter;
   - override label;
   - clear override;
   - add assumption;
   - remove assumption;
   - reset.
4. Derived selectors:
   - items with overrides applied;
   - assumption items (as Items with label `assumption`, origin `user`, no evidence);
   - counts per label;
   - readiness recomputed with overrides. Assumptions never count as Confirmed.
5. Load the Phase 0 sample results through a developer-only query flag, so the UI can be built before the API is stable.

### Step 2. Layout and states

1. One route with three states.
   - **Input:** the home page from the UI spec section 2.2.
   - **Analysing:** the workspace layout, with the analysing panel on the right.
   - **Ready:** the full workspace.
2. Desktop split: 40% request pane and 60% results pane, each scrolling independently. The top bar is sticky.
3. Under 1,024 px, show the segmented Request/Results control and a single pane.
4. New request: if the dirty flag is set, show the confirmation dialog first, then reset the store and focus the text area.
5. Cancel: pressing New request during analysis aborts the fetch.

### Step 3. Request viewer and highlighting

1. Render the original text as a sequence of segments built from the sentence index and all spans. The spans are:
   - every evidence span;
   - every rule hit;
   - every tension span.

   Split the text at every span boundary, so each segment knows which spans cover it.

2. Show a small sentence number marker ("S3") at the start of each sentence, in secondary colour. It must not be selectable as part of copied text.
3. Styles:
   - evidence of the selected item: yellow-soft background with a pulse;
   - evidence of hovered items: light outline;
   - vague hits: amber dotted underline;
   - dates and amounts: blue dotted underline;
   - dismissed hits: grey dotted underline with a tooltip "judged specific in context: {reason}".
4. Card to text: selecting an item scrolls its first evidence span into view (centre) and pulses it. Items with several evidence entries show "1 of 2" arrows on the card to step through them.
5. Text to card: clicking a segment covered by evidence selects the first item using it (in slot order) and scrolls the results pane to it. If several items share it, a small popover lists them.
6. Accessibility:
   - evidence segments are focusable buttons named "Evidence for {slot name}, sentence {n}";
   - vague-term underlines carry a description "vague term: {term}".
7. Tests:
   - segment splitting with nested and overlapping spans;
   - emoji positions;
   - clicking evidence selects the right item;
   - selecting an item scrolls (mock the scroll call).

### Step 4. Item cards and Review tab

1. **Filter chips** with counts. "All" is the default; filtering never hides tension cards.
2. **Tension cards** at the top: title, explanation, and two quote chips that select the spans.
3. **Slot groups** in slot order. The header shows the slot name and the slot's combined label (the weakest of its items).
4. **Item card** with:
   - label badge;
   - summary;
   - evidence block with sentence number;
   - reason;
   - vague-term chips;
   - repaired indicator (tooltip: "The AI wrote: {proposedQuote}");
   - "changed by you" marker;
   - menu (change label, add assumption for this slot, copy quote).
5. **Override** (S-04): choosing a new label updates the card instantly and records the original label. "Reset label" appears in the menu after an override. Promoting to Confirmed shows a "confirmed by you" tag.
6. **Assumptions** (S-03):
   - the dialog has a slot dropdown (active slots) and a text field of at most 200 characters;
   - assumption cards appear in their slot group with a violet badge and no evidence block;
   - assumptions can be edited and removed.
7. Keyboard: arrow keys move between cards when a card has focus; Enter selects; the menu opens with the menu key or Shift+F10.

### Step 5. Top bar and guard dialog

1. **Readiness meter:**
   - a segmented bar in proportion (Confirmed, Unclear, Missing);
   - text "{confirmed} of {total} decisions confirmed";
   - a tooltip listing the counts;
   - live update on overrides.
2. **Guard badge:** "Guard: {checked} checked", then repaired, downgraded and removed counts when not zero. It opens the dialog.
3. **Guard dialog:** groups and notes exactly as in the guard spec section 12. Each row's slot name links to the item (closes the dialog and selects the item, if the item still exists).
4. **Project-type chips:** type names. When no type was found, show a "Type unknown" chip linked to the `project_type` question.

### Step 6. Live wiring

1. Replace the sample loading with the real API call. Map ApiError codes to banners or inline messages (TRD section 7).
2. Show the analysing panel with real step lines (UI spec section 2.3). Phase 6 adds the instant rule preview.
3. Run the end-to-end smoke test on a preview deploy:
   - pick `ex-bakery`;
   - analyse;
   - Review shows all three labels;
   - clicking a Confirmed card highlights text;
   - clicking a highlight selects a card;
   - override a label;
   - add an assumption;
   - readiness updates.

## 4. Behaviour specifications

| Action                                          | Result                                                                      |
| ----------------------------------------------- | --------------------------------------------------------------------------- |
| Click an Unclear card for Deadline              | Left pane scrolls to "before Christmas", which pulses; the card is outlined |
| Filter "Missing"                                | Only Missing slot groups show; tension cards stay; counts unchanged         |
| Override Unclear to Confirmed                   | Badge changes; "changed by you" and "confirmed by you" shown; readiness +1  |
| Add assumption "2 revision rounds" on revisions | Violet card in Revisions group; readiness unchanged                         |
| New request after edits                         | Confirmation dialog; on confirm the input state returns with an empty box   |
| Result with rules-only mode                     | Blue banner above the tabs; everything else works                           |

## 5. Acceptance criteria

- [ ] All three states work on desktop and mobile widths.
- [ ] Two-way highlighting works for every evidence span on all seven examples.
- [ ] Overrides and assumptions work and never change the guard report.
- [ ] The guard dialog lists every entry with the correct note.
- [ ] The keyboard-only path reaches every control, with focus visible.
- [ ] The end-to-end smoke test passes on a preview deploy.

## 6. Pitfalls

- **Highlight offsets.** Build segments from the same original text the server used (`originalText` in the result), never from the text area's current value, which the user may have changed.
- **Re-render cost.** Memoise segment building by result id and selection. Long requests with many spans must stay smooth.
- **Colour-only meaning.** Every label badge shows its word and icon.
- **Assumptions leaking.** Assumption items must never feed the brief's Confirmed fields. Phase 5 tests this as well.

## 7. Exit gate

The phase is complete when the review workspace is live on production with the real API. Phase 5 builds the remaining tabs inside it.

---

← [Phase 3 — Gap Detection (named improvement 2)](../03-phases/phase-3-gap-detection.md) &nbsp;·&nbsp; [Phase 5 — Draft Studio: Questions, Brief, Checklist (named improvement 3)](../03-phases/phase-5-draft-studio.md) →

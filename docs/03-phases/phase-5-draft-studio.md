[← Documentation home](../README.md) · Phases

# Phase 5 — Draft Studio: Questions, Brief, Checklist (named improvement 3)

| At a glance    |                                                                                                                                                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Milestones** | Ranker, brief, checklist and plain-text copy live by **Gate B** → editing, all copy formats, print and standard terms                                                                                                           |
| **Depends on** | Phases 2 and 3 (final items and tensions), Phase 4 (workspace and store)                                                                                                                                                        |
| **Specs used** | TRD sections 4.7–4.9; [`rules-checklists-lexicon.md`](../02-technical/rules-checklists-lexicon.md) sections 7, 8, 10; [`ui-design-system.md`](../02-technical/ui-design-system.md) sections 2.7–2.9, 6; PRD US-05, US-06, US-11 |

## 1. Goal

Turn the reviewed items into three things the user can send or keep immediately:

- a **ranked list of client questions**, with the most blocking ones marked _Ask first_ and a reason for each, copyable as plain text, Markdown, WhatsApp or email;
- a **brief** built only from Confirmed facts, with every gap shown honestly as "To be confirmed";
- a **deliverables checklist** built only from Confirmed facts.

All of it must be editable inline and must update instantly when the user overrides labels.

## 2. Deliverables

1. `lib/questions`: scorer, tiering, template filler, question builder (including tension questions and the model-question checks).
2. `lib/compose`: brief composer, checklist composer, readiness calculator (shared server and browser).
3. `lib/export`: plain text, Markdown, WhatsApp and email formatters.
4. Pipeline wiring: the server fills `questions`, `brief`, `checklist` and `readiness` in every result.
5. Questions tab, Brief tab and Checklist tab, as in the UI spec.
6. Inline editing, reordering, deleting and adding questions; inline editing of brief fields and checklist entries (F-11).
7. Copy per section and copy all (F-12); WhatsApp and email formats (S-01).
8. Standard terms dialog with browser storage (S-02).
9. Print stylesheet (S-07).
10. Snapshot tests for composers and formatters; unit tests for ranking; one end-to-end copy flow.

## 3. Detailed steps

### Step 1. Question ranker

1. Build one candidate per slot whose combined label is Unclear or Missing, and one per tension.
2. Choose the text:
   - the model's question for that slot, if it passes the checks (at most 160 characters, ends with "?", no client quote longer than 60 characters);
   - else the template for the slot and label, with `{wording}` filled with the shortest vague phrase in quotes (at most 40 characters).
3. Score: slot weight, +2 if the slot blocks a quote, +1 per vague term in the slot's evidence (at most 2), +1 if any tension involves the slot. A tension question scores the highest weight among its slots + 1.
4. Sort by score (high first), then slot order, then first evidence position, then slot id.
5. Assign tiers: Ask first for 1–3, Next for 4–7, Later for the rest. Set `why` from the template.
6. When a tension question covers the same slot as a slot question, keep both. The tension question names the conflict; the slot question asks for the value.
7. Tests:
   - deterministic order on all seven examples;
   - `ex-vague` puts deliverables or project type, deadline and budget in Ask first (by weight);
   - a tension raises its slot's position;
   - a model question longer than 160 characters falls back to the template;
   - no question exists for a Confirmed slot.

### Step 2. Brief and checklist composers

1. **Brief.** Follow the section layout in [`rules-checklists-lexicon.md`](../02-technical/rules-checklists-lexicon.md) section 8. For each active slot:
   - Confirmed items: join their summaries with "; " as the value. Set `status` to confirmed and list the source item ids;
   - no Confirmed item: the value is "To be confirmed". If the slot has an Unclear item, set `clientWording` to its shortest quote;
   - Missing slots: also listed in `notCovered`.
2. **Title.** "Project brief: " plus the first Confirmed deliverables summary, shortened to 60 characters, or the detected type name; otherwise "Project brief".
3. **Rule G6 test.** Feed items where every slot is Unclear, Missing or an assumption, and assert that no field has status confirmed and no value comes from them.
4. **Checklist.** For each Confirmed item in a checklistable slot, split its evidence list (commas, "and", ampersands, slashes, bullet lines) into entries. Each entry is written as "Deliver: {element}" for deliverables, "Page: {element}" for pages, and "Feature: {element}" for features. Use similar prefixes per slot, kept in the template config. Keep the client's words for the element.
5. **Readiness.** Confirmed slots are those where at least one item is Confirmed and none is Unclear. Assumptions never count.
6. Wire the composers into the server pipeline, and use the same functions in the browser through store selectors with overrides and edits applied.

### Step 3. Tabs and plain-text copy (Gate B)

1. **Questions tab:**
   - tier headers;
   - numbered rows with question text, `why` line and gap chips (clicking one selects the item in Review);
   - Later collapsed with "Show {n} more".
2. **Brief tab:**
   - sections;
   - Confirmed values with source chips;
   - "To be confirmed" in italic grey with the client wording;
   - the Not covered list.
3. **Checklist tab:** entries with source chips, and the empty state.
4. **Plain-text copy:** for the questions (Ask first and Next by default) and for the whole brief. Use the clipboard API, with a fallback to selecting the text in a hidden text area. Show a toast and announce it in the live region.
5. Deploy and run the Gate B checks (section 5).

### Step 4. Editing

1. **Editable text component:**
   - click or Enter to edit;
   - Enter saves (Shift+Enter makes a new line in brief fields);
   - Escape cancels;
   - focus returns to the element;
   - edited items show "edited".
2. Store edits keyed by question id, brief field id and checklist entry id. Edits survive tab switches but not a New request.
3. **Questions:**
   - reorder with up/down buttons (keyboard) and drag handles (pointer);
   - delete with undo in the toast;
   - an "Add question" row with an empty editable row (no tier change; added questions go to the end of the visible list).
4. **Brief fields:**
   - editing a "To be confirmed" field turns it into a user value, marked "added by you", never with a source chip;
   - the Not covered list still shows the slot until its label changes to Confirmed.
5. When a label override changes the composition, the composer reruns. User edits for fields that still exist are kept. Edits for removed questions are dropped, and the toast says so.

### Step 5. Copy formats

1. **Formatters**, all pure:
   - **Plain:** section titles in capitals, numbered questions, "To be confirmed" as written.
   - **Markdown:** headings, lists, italics for "To be confirmed".
   - **WhatsApp:**
     - questions only, or the brief;
     - a greeting line, "Hi! Before I share a quote, a few quick questions:";
     - numbered questions;
     - bold section titles using single asterisks;
     - no Markdown headings.
     - If the text is over 1,500 characters, include only Ask first and Next questions, and add a line saying more questions will follow.
   - **Email:**
     - subject line "A few questions about your project";
     - greeting "Hi,";
     - one short intro line;
     - numbered questions grouped by tier without tier names;
     - closing "Thanks," and a placeholder line "[Your name]".
2. A copy menu on the Questions tab offers all four, with an option to include Later questions. The Brief tab offers plain and Markdown.
3. Snapshot tests for each formatter on `ex-bakery` and `ex-architect`.

### Step 6. Standard terms and print

1. **Standard terms dialog** (S-02):
   - list of terms (at most 10, at most 120 characters each);
   - add, edit, delete, reorder;
   - saved to localStorage under one namespaced, versioned key.
   - Reading and writing are wrapped so a storage failure hides the feature instead of breaking the page.
2. Terms are sent with the analyse request and echoed back. They show in the brief's "Your standard terms" section and are never passed to the model as client text. G7: they are not in the prompt at all.
3. **Assumptions section** in the brief: list the user's assumption items as "Assumption: {slot}: {text}", with a violet left border.
4. **Print stylesheet** (S-07) as in the UI spec section 6. A "Print or save as PDF" button calls the browser's print dialog from the Brief tab. Test in Chrome and Safari print preview.

## 4. Behaviour specifications

| Situation                                        | Result                                                                                                                                                                                                                                                         |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ex-bakery`                                      | Ask first includes Deadline ("before Christmas" is a festival date, so Unclear). Budget gets a question only if the model labelled "around 25k" Unclear; the guard neither forces nor blocks that. Pages, Revisions and Domain and hosting appear as questions |
| `ex-vague`                                       | Ask first: Deliverables, Deadline, Budget (or Project type if no type detected); seven questions visible                                                                                                                                                       |
| User overrides Budget to Confirmed               | Budget question disappears; brief Budget field shows the summary with "confirmed by you"                                                                                                                                                                       |
| WhatsApp copy on `ex-architect`                  | Greeting, numbered questions, tension question present, under 1,500 characters or trimmed with the follow-up line                                                                                                                                              |
| No Confirmed items at all                        | Brief shows "To be confirmed" everywhere; Checklist empty state; questions still ranked                                                                                                                                                                        |
| Standard term "2 revision rounds included" saved | Appears under "Your standard terms"; Revisions field still "To be confirmed"                                                                                                                                                                                   |

## 5. Acceptance criteria

**Gate B:**

- [ ] Every example produces ranked questions with Ask first, a brief, a checklist and readiness, live on production.
- [ ] Plain-text copy works for questions and the brief.
- [ ] The G6 composer test passes.

**Phase complete:**

- [ ] Inline editing, reorder, delete and add work by keyboard and pointer.
- [ ] All four copy formats produce the snapshot-tested output.
- [ ] Standard terms persist across reloads and never appear as client evidence.
- [ ] Print preview shows only the brief, cleanly.
- [ ] The end-to-end flow passes: analyse → Questions → copy WhatsApp → clipboard content checked.

## 6. Pitfalls

- **Recomputing over edits.** Keep user edits separate from composed values, and apply them in selectors. Never mutate the server result.
- **Questions that presume answers.** Templates must not suggest a value ("Is ₹25,000 okay?"). Check every template against the rule in [`rules-checklists-lexicon.md`](../02-technical/rules-checklists-lexicon.md) section 7.
- **Clipboard permissions.** Some browsers block clipboard access in iframes or without a user gesture. Always copy in direct response to a click, and keep the fallback.
- **Scope creep.** Reply merge is Round 3. Do not start it.

## 7. Exit gate

Everything in this phase is merged and deployed before Gate C. Anything unfinished in Step 6 is cut, not carried past the freeze. Cut in this order: print, then standard terms.

---

← [Phase 4 — Review Workspace](../03-phases/phase-4-review-workspace.md) &nbsp;·&nbsp; [Phase 6 — Reliability, Security and Accessibility](../03-phases/phase-6-reliability-security-a11y.md) →

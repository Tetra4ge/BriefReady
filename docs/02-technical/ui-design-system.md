[← Documentation home](../README.md) · Technical

# BriefReady — UI and Design System

<details>
<summary><b>Contents</b></summary>

- [1. Design tokens](#1-design-tokens)
- [2. Layout and screens](#2-layout-and-screens)
- [3. Component states](#3-component-states)
- [4. Banners](#4-banners)
- [5. Accessibility requirements](#5-accessibility-requirements)
- [6. Print stylesheet (S-07)](#6-print-stylesheet-s-07)
- [7. Microcopy reference](#7-microcopy-reference)

</details>

BriefReady should feel like a calm, precise working tool: dark charcoal and warm yellow for the brand (matching the Round 1 submission), with white, readable working surfaces. Label colours carry meaning and are always paired with a word and an icon, so nothing relies on colour alone.

---

## 1. Design tokens

### 1.1 Colour

| Token                 | Hex     | Use                                                                  |
| --------------------- | ------- | -------------------------------------------------------------------- |
| `brand-charcoal`      | #262626 | Header, footer, primary text on light, dark panels                   |
| `brand-charcoal-soft` | #3A3A3A | Hover on dark surfaces                                               |
| `brand-yellow`        | #ECB93E | Primary button, active tab underline, focus accents on dark          |
| `brand-yellow-soft`   | #FFF4CC | Selected item background, evidence highlight                         |
| `brand-gold-ink`      | #8A6516 | Small uppercase eyebrow labels on white                              |
| `surface`             | #FFFFFF | Cards, panes                                                         |
| `surface-muted`       | #F6F6F4 | Page background, request pane                                        |
| `border`              | #E3E3DF | Dividers, card borders                                               |
| `text-primary`        | #1F1F1F | Body text                                                            |
| `text-secondary`      | #5C5C5C | Reasons, metadata                                                    |
| `label-confirmed`     | #15803D | Confirmed badge text and icon; background #DCFCE7                    |
| `label-unclear`       | #B45309 | Unclear badge text and icon; background #FEF3C7                      |
| `label-missing`       | #B91C1C | Missing badge text and icon; background #FEE2E2                      |
| `label-assumption`    | #6D28D9 | Your assumption badge text and icon; background #EDE9FE              |
| `info`                | #1D4ED8 | Information banners (rules-only, recorded, demo); background #DBEAFE |
| `focus-ring`          | #1D4ED8 | 2 px focus outline on light surfaces                                 |

Contrast:

- Every text and background pair above must reach WCAG AA (4.5:1 for normal text). Check each pair with a contrast checker in Phase 6 and adjust a shade if one fails.
- Yellow is never used for text on white.
- On the primary button, the text is charcoal on yellow.

### 1.2 Typography

| Role                      | Font    | Size / line height          | Weight                                             |
| ------------------------- | ------- | --------------------------- | -------------------------------------------------- |
| Display (home headline)   | Poppins | 40 / 48 (28 / 36 on mobile) | 700                                                |
| H1 page title             | Poppins | 28 / 36                     | 600                                                |
| H2 section                | Poppins | 20 / 28                     | 600                                                |
| H3 card title             | Inter   | 16 / 24                     | 600                                                |
| Body                      | Inter   | 15 / 24                     | 400                                                |
| Small (reasons, metadata) | Inter   | 13 / 20                     | 400                                                |
| Quote                     | Inter   | 15 / 24                     | 400, with a left border and a subtle background    |
| Request text pane         | Inter   | 15 / 26                     | 400 (generous line height so highlights read well) |

Both fonts are loaded through the framework's font loader, which self-hosts them at build time.

### 1.3 Spacing, radius, elevation

| Token             | Value                                                                                                                                                                                   |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spacing scale     | 4, 8, 12, 16, 24, 32, 48 px                                                                                                                                                             |
| Radius            | 6 px (chips), 10 px (cards, inputs), 14 px (dialogs)                                                                                                                                    |
| Card shadow       | Very soft, single layer; borders do most of the separation                                                                                                                              |
| Max content width | 1,280 px on the workspace, 760 px on text pages. Header, footer, workspace top bar and banners sit in the same 1,280 px column, so their edges line up with the content on wide screens |

### 1.4 Icons (Lucide)

| Meaning         | Icon                        |
| --------------- | --------------------------- |
| Confirmed       | circle with check           |
| Unclear         | circle with question mark   |
| Missing         | circle with dashed outline  |
| Your assumption | user with pen, or lightbulb |
| Guard           | shield with check           |
| Copy            | copy                        |
| Tension         | arrows pointing apart       |
| Print           | printer                     |

### 1.5 Motion

- 150 ms ease-out for hover and tab changes.
- 250 ms for the evidence-highlight pulse.
- With the reduced-motion setting, all motion is removed except instant state changes.

---

## 2. Layout and screens

### 2.1 Global shell

- **Header** (charcoal, 56 px):
  - wordmark "BriefReady", the word "Ready" in yellow;
  - links: How it works, Trust;
  - on the workspace, a "New request" button on the right.
- **Footer** (charcoal, small):
  - "Your request is sent to an AI model for analysis and is not stored by BriefReady.";
  - app version;
  - link to the repository.

### 2.1b Landing page (`/`)

Follows the Round 1 document: a charcoal cover with the two-line wordmark "Brief / Ready.", a short gold underline, a gold block with a dot grid and offset squares. Sections carry a small uppercase eyebrow, a Poppins heading and the gold underline; steps are numbered 01, 02, … in gold.

The whole landing page is **one continuous charcoal canvas**: no section has its own background band. Soft gold glows and a tilted gold ribbon of vague words carry the eye from one section to the next; panels are translucent with a thin light border. The only light surfaces are the hero preview card and the closing gold panel.

**Motion** follows the reader: entrances, scroll-linked reveals, the ribbon sliding and the step line drawing. Nothing loops by itself, and "reduce motion" turns all of it off. The hero preview is interactive: choosing a highlighted word selects its finding, and the other way round.

In order: cover with "Analyse a request" and the guard demo link; the problem; the four steps; every feature; the guard rules; example links; who it is for; responsible design; closing call to action.

The tool lives at `/analyse`. `?example={id}` fills the box without running it; `?demo=guard` runs the demo.

### 2.2 Tool: input state

From top to bottom, centred, 760 px wide:

1. Headline: "Turn a vague client request into a brief you can trust."
2. Sub-line: "Every point is labelled Confirmed, Unclear or Missing, with the client's own words as proof."
3. A three-step strip with icons: Paste → Review → Send questions.
4. **Request input**:
   - large text area, minimum 10 rows;
   - placeholder: "Paste the client's message here…";
   - character counter at bottom right ("320 / 6,000"), turning red past the limit.
5. **Example chips**: seven chips labelled as in the rules document section 9. Clicking a chip fills the box, and the chip shows as selected.
6. **Primary button**: "Analyse request" (yellow). It is disabled under 10 characters, and its hint says why.
7. **Privacy note** with a lock icon: "Text is sent to the AI provider for analysis and not saved by BriefReady."
8. **Link**: "See the guard catch a fake quote" (starts the guard demo).
9. **Link**: "Your standard terms" (opens the dialog, S-02), shown only when storage is available.

Keyboard: the text area has focus on load, and Ctrl/Cmd + Enter runs the analysis.

### 2.3 Analysing state

- The page switches to the workspace layout immediately.
- The left pane shows the request text. With S-06, vague words, dates and amounts are highlighted from the browser-side rules within 100 ms.
- The right pane shows an **analysing panel**:
  - title "Reading the request";
  - an elapsed-seconds counter;
  - three real step lines that tick as the response arrives: "Checking wording rules" (done instantly, with a count of hits), "Asking the AI for findings", "Verifying every quote".
  - The last two complete together when the response arrives. There are no fake timed steps.
- The New request button is enabled; pressing it cancels the request.

### 2.4 Workspace (desktop, 1,024 px and wider)

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ Header                                                     [New request] │
├──────────────────────────────────────────────────────────────────────────┤
│ Top bar: Readiness ▓▓▓░░░░ 4 of 13 confirmed │ 🛡 Guard: 14 checked · 1 removed │ type chips │
│ Banner (only when rules-only / recorded / demo / non-English)            │
├───────────────────────────────┬──────────────────────────────────────────┤
│ Client request (40%)          │ Tabs: Review · Questions · Brief · Checklist (60%) │
│ sentence-numbered text with   │                                          │
│ highlights; sticky; scrolls   │ tab content; scrolls independently       │
│ independently                 │                                          │
└───────────────────────────────┴──────────────────────────────────────────┘
```

- **Readiness meter**: a segmented bar (green, amber and red segments in proportion), the text "4 of 13 decisions confirmed", and a tooltip with counts.
- **Guard badge**: a shield icon and counts. Clicking it opens the guard report dialog.
- **Type chips**: the detected project types, for example "Website", "Design".

### 2.5 Workspace (tablet and mobile, under 1,024 px; S-08)

- The top bar wraps into two lines.
- A segmented control switches between **Request** and **Results**.
- Inside Results, the tabs become a horizontally scrollable tab list.
- Clicking an evidence chip in Results switches to Request and scrolls to the highlight. A "Back to results" floating button returns.

### 2.6 Review tab

- **Filter row**: toggle chips "All", "Confirmed n", "Unclear n", "Missing n", "Your assumptions n".
- **Tension cards** (S-05) sit at the top when present:
  - amber border, tension icon;
  - title and explanation;
  - both quotes as clickable chips.
- **Slot groups** appear in slot order. Each group has a slot name header with the group's label badge.
- **Item card** contents:
  - label badge (word + icon + colour);
  - summary (H3);
  - evidence quote block with the sentence number ("S3"). Clicking it highlights the text on the left;
  - reason line (small);
  - vague terms shown as small amber chips;
  - "Repaired quote" indicator with a tooltip showing the model's original wording, when repaired;
  - "changed by you" marker when overridden;
  - a menu: change label (S-04), add assumption for this slot (S-03).
- **Add assumption** button at the bottom opens a dialog. Fields: slot (dropdown) and text. The resulting card shows a violet badge "Your assumption".

**Two-way highlighting:**

- Hovering or focusing a card lightly highlights its span on the left.
- Clicking a card scrolls the left pane to the span and pulses it.
- Clicking a highlighted span on the left scrolls the right pane to the first card using it and selects it.
- Vague terms have an amber dotted underline. Dates and amounts have a blue dotted underline. Dismissed hits have a grey dotted underline with a tooltip.

### 2.7 Questions tab

- **Tier headers**: "Ask first", "Next", "Later" (Later is collapsed by default; seven questions show).
- **Question row**:
  - number;
  - editable question text (click to edit, Enter to save, Escape to cancel);
  - "why" line;
  - gap chips linking to the items it resolves;
  - drag handle and up/down buttons for reordering;
  - delete button.
- An "Add question" row at the end.
- **Copy menu** (split button):
  - Copy as plain text (default);
  - Markdown;
  - WhatsApp (S-01);
  - Email (S-01).
  - Option: "Include Later questions".
- Toast after copying: "7 questions copied as WhatsApp text".

### 2.8 Brief tab

- Title "Project brief: …".
- Sections as in the rules document section 8. Confirmed values show with small source chips ("S2"); clicking one highlights the source.
- "To be confirmed" values are italic grey, with the client's wording in quotes after them where an Unclear item exists.
- "Not covered until confirmed" is a list with red dashed-circle icons.
- "Your standard terms" and "Assumptions to confirm" are visually separated (violet left border for assumptions).
- Every field is editable inline. Edited fields show "edited".
- Actions:
  - Copy section;
  - Copy all (plain or Markdown);
  - Print or save as PDF (S-07).

### 2.9 Checklist tab

- Checkbox-style entries, but read-only ticks: they list what to deliver, not progress. Each entry has a source chip and is editable.
- An empty state when nothing is Confirmed: "Nothing is confirmed yet, so the checklist is empty. Send the questions first."
- Copy action.

### 2.10 Guard report dialog

- Header: "Assumption Guard", with the counts row.
- Grouped rows: Removed, Downgraded, Repaired, Added, Dismissed (see the guard specification section 12 for the notes).
- Footer: "The guard is plain code that runs after the AI. It can only lower confidence or remove findings, never raise them." Link to How it works.

### 2.11 Guard demo

The demo runs in the normal workspace with a blue banner: "Demo: this uses a recorded AI response with four planted mistakes. Watch the guard catch them."

Until a real recorded response exists, the fixture is written by hand and the banner says so instead: "Demo: this uses a hand-written sample reply with four planted mistakes, not a live AI answer."

The guard report opens automatically and lists the four plants, each with its outcome, and a "Try your own request" button.

### 2.12 Trust page

- Intro: what was measured, on how many requests, the date and the version.
- **Metric cards**, one per metric. Each card shows:
  - value, baseline value and target;
  - which named improvement the metric belongs to;
  - the method in one sentence.
- A table of all runs (latest first).
- The seven guard rules in plain words.
- The limitations list.
- If no results file exists, the page says "Not measured yet". It never shows placeholder numbers.

### 2.13 How it works page

- A four-step explanation with the architecture diagram (an image exported from `docs/architecture.md`).
- What each label means.
- What the guard does.
- What is and is not stored.
- What happens when the AI is unavailable.

---

## 3. Component states

Every interactive component must define these states:

| State             | Requirement                                                                    |
| ----------------- | ------------------------------------------------------------------------------ |
| Default           | As designed                                                                    |
| Hover             | Subtle background or border change                                             |
| Focus             | 2 px visible ring (`focus-ring`), never removed                                |
| Active / selected | Yellow-soft background or yellow underline (tabs)                              |
| Disabled          | 50% opacity, cursor not-allowed, with a hint explaining why                    |
| Loading           | Skeleton blocks in the right pane; buttons show a spinner and keep their width |
| Empty             | Icon, one sentence, one action                                                 |
| Error             | Red text with icon, one sentence on what happened and one on what to do        |

---

## 4. Banners

| Banner       | Colour    | Text                                                                                                                                          |
| ------------ | --------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Rules-only   | info blue | "The AI is unavailable right now, so this result uses wording rules only. Missing decisions are complete; some details may need your review." |
| Recorded     | info blue | "Showing a recorded AI result for this example because the AI did not respond."                                                               |
| Demo         | info blue | As in 2.11                                                                                                                                    |
| Non-English  | amber     | "BriefReady works best with English requests. Results may be incomplete."                                                                     |
| Rate limited | amber     | "Too many analyses in a short time. Try again in N seconds."                                                                                  |

---

## 5. Accessibility requirements

- Full keyboard path: input → analyse → tabs (arrow keys) → item cards (Tab) → card menu → copy.
- Tabs, dialogs, menus and tooltips use the Radix primitives with correct roles and focus trapping.
- Label badges include the label word as text. Highlights in the request pane have accessible names ("Evidence for Deadline, sentence 3").
- A live region announces: "Analysis complete: 4 confirmed, 3 unclear, 6 missing", copy confirmations, and errors.
- Text can be resized to 200% without loss.
- Touch targets are at least 40 by 40 px on mobile.
- Reduced motion is respected (1.5).

---

## 6. Print stylesheet (S-07)

When printing from the Brief tab:

- hide the header, footer, left pane, tabs and buttons;
- print the brief title, the date, the sections and the "Not covered" list;
- print the footer line "Prepared with BriefReady. Items marked To be confirmed are not agreed.";
- use black text on white, with source chips as small grey sentence numbers;
- page margins 18 mm.

---

## 7. Microcopy reference

| Place                                | Text                                                                                                             |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Empty input hint                     | "Paste at least a sentence or two from the client."                                                              |
| Too long                             | "That's {n} characters. The limit is 6,000. Paste the part about the project."                                   |
| Network error                        | "Couldn't reach BriefReady. Check your connection and try again."                                                |
| New request confirmation (if edited) | "Start over? Your edits to this brief will be lost."                                                             |
| Copy toast                           | "{n} questions copied as {format}" / "Brief copied"                                                              |
| Missing reason default               | "Not mentioned in the request"                                                                                   |
| Checklist empty                      | As in 2.9                                                                                                        |
| Standard terms empty                 | "Add terms you use on every project, like '2 rounds of revisions included'. They're saved only in this browser." |

---

← [LLM Prompt and Provider Specification](../02-technical/llm-prompt-spec.md) &nbsp;·&nbsp; [Phase 0 — Foundation](../03-phases/phase-0-foundation.md) →

[← Documentation home](../README.md) · Product

# BriefReady — Product Requirements Document (PRD)

<details>
<summary><b>Contents</b></summary>

- [1. Problem](#1-problem)
- [2. Product vision](#2-product-vision)
- [3. Users](#3-users)
- [4. Goals and success metrics](#4-goals-and-success-metrics)
- [5. The three named improvements](#5-the-three-named-improvements)
- [6. Scope](#6-scope)
- [7. User stories and acceptance criteria](#7-user-stories-and-acceptance-criteria)
- [8. Core user flow](#8-core-user-flow)
- [9. Content requirements](#9-content-requirements)
- [10. Non-functional requirements](#10-non-functional-requirements)
- [11. Risks and mitigations](#11-risks-and-mitigations)
- [12. Release criteria](#12-release-criteria)

</details>

| Field     | Value                                                                        |
| --------- | ---------------------------------------------------------------------------- |
| Product   | BriefReady                                                                   |
| Release   | Round 2 working prototype                                                    |
| Tagline   | Turn a vague project request into a clear, editable brief, without guessing. |
| Principle | Receipts, not guesses: nothing becomes a fact unless the client said it      |

---

## 1. Problem

Freelancers and small teams receive project requests by WhatsApp, email and DMs. These requests leave out pages, features, content, deadlines, budget and the definition of done. A request like "Build a modern website quickly" looks complete but settles almost nothing. The builder fills the gaps with guesses, the client imagines something else, and the mismatch surfaces at delivery as rework, unpaid time and disputes.

Existing tools either need the client to fill a form, or use AI to write a polished brief that quietly fills the gaps, which hides the assumptions inside a confident document.

## 2. Product vision

The builder pastes the message and, within seconds, sees:

1. what the client actually committed to, with their own words highlighted;
2. what is vague;
3. what is missing;
4. a brief that contains only confirmed facts;
5. the three to seven questions worth sending back, ready to paste into WhatsApp or email.

## 3. Users

| User                                                 | Situation                                               | Primary need                                                           |
| ---------------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------- |
| Freelance web or app developer or designer (primary) | Gets requests in chat, quotes fixed prices, works alone | Find the gaps fast and ask the right questions before quoting          |
| Small studio of 2 to 10 people (secondary)           | Requests handled by whoever is free                     | One consistent, evidence-linked brief that everyone reads the same way |
| Student or junior freelancer (tertiary)              | Unsure what to ask                                      | Learn what a complete brief contains, and gain the confidence to ask   |

The client never uses BriefReady and never needs an account.

## 4. Goals and success metrics

| Goal                           | Metric                                                                 | Round 2 target    | Round 3 target    |
| ------------------------------ | ---------------------------------------------------------------------- | ----------------- | ----------------- |
| Never present guesses as facts | Unsupported-claim rate in brief fields (two-reviewer check)            | 5% or less        | 2% or less        |
| Catch fabricated evidence      | Planted fake quotes and details caught (20 fixtures)                   | 100%              | 100%              |
| Keep legitimate evidence       | Genuine quotes with formatting differences repaired instead of dropped | 80% or more       | 90% or more       |
| Find what is missing           | Missing-decision recall against gold labels                            | 85% or more       | 90% or more       |
| Flag vague wording             | Vague-term recall / precision                                          | 85% / 70% or more | 90% / 80% or more |
| Make questions useful          | Questions linked to a gap; critical gaps covered                       | 100%; 100%        | 100%; 100%        |
| Make it fast                   | Median time from paste to copied questions (user test)                 | under 3 min       | under 2 min       |
| Make it reliable               | Requests completing without error on the evaluation set                | 100%              | 100%              |
| Make it responsive             | Median analysis time (server)                                          | under 10 s        | under 8 s         |

## 5. The three named improvements

These names are fixed for Rounds 2 and 3:

1. **Quote verification (Assumption Guard).** Every quote is located in the original text, formatting differences are repaired, unsupported claims are downgraded, invented evidence is removed, and every action is listed in a guard report.
2. **Vague-term and missing-decision detection.** A lexicon plus date and amount patterns propose candidates, and the model confirms them in context. Decision checklists per project type guarantee that every unsettled decision appears as Missing.
3. **Prioritised, copy-ready client questions.** Questions are ranked by how much each gap blocks a quote or start date. The top three are marked _Ask first_ with a reason, and the questions are ready to paste as plain text, Markdown, WhatsApp or email.

---

## 6. Scope

### 6.1 In scope for Round 2

Must (all required for submission):

| ID   | Feature                                                                                                                       |
| ---- | ----------------------------------------------------------------------------------------------------------------------------- |
| F-01 | Paste input with character counter, validation and seven example requests                                                     |
| F-02 | Analysis pipeline: normalise, index sentences, rules pre-pass, one LLM call, schema validation                                |
| F-03 | Assumption Guard rules G1–G7 with guard report                                                                                |
| F-04 | Project-type detection and decision checklists (universal, website, mobile app, design and branding, software and automation) |
| F-05 | Vague-term, ambiguous-date and amount detection                                                                               |
| F-06 | Gap engine: every active slot ends with at least one item                                                                     |
| F-07 | Review workspace: original request beside labelled items, click-to-highlight evidence both ways, filters, readiness meter     |
| F-08 | Ranked client questions with _Ask first_ tier and reasons                                                                     |
| F-09 | Brief built only from Confirmed items, with "To be confirmed" placeholders and a "Not covered until confirmed" list           |
| F-10 | Deliverables checklist built only from Confirmed items                                                                        |
| F-11 | Inline editing of brief fields, checklist entries and questions; reorder, delete and add questions                            |
| F-12 | Copy: per section and copy all, as plain text and Markdown                                                                    |
| F-13 | Rules-only fallback when the AI provider fails                                                                                |
| F-14 | Privacy notice; no storage of request text                                                                                    |
| F-15 | Evaluation runner with a labelled test set and committed metrics                                                              |
| F-16 | Trust page showing measured metrics, the guard rules and limitations                                                          |
| F-17 | Guard demo: a clearly labelled demo run with a planted fabricated quote, showing the guard removing it                        |

Should (build once Gate B is met; each is small):

| ID   | Feature                                                                                                  |
| ---- | -------------------------------------------------------------------------------------------------------- |
| S-01 | WhatsApp and email copy formats (email includes a subject line)                                          |
| S-02 | Your standard terms: the user's default terms saved in the browser and shown in a separate brief section |
| S-03 | My assumption items: user-added, violet, never counted as client facts                                   |
| S-04 | Manual label override, marked _changed by you_                                                           |
| S-05 | Tension cards: rule-based contradictions with both quotes                                                |
| S-06 | Instant rule preview: vague terms and dates highlight while the AI is still running                      |
| S-07 | Print or Save as PDF of the brief through a print stylesheet                                             |
| S-08 | Mobile layout with segmented tabs                                                                        |

### 6.2 Out of scope for Round 2 (Round 3 backlog)

- Client reply merge: paste the client's answer and move items from Missing to Confirmed with quotes from the reply.
- More project types (marketing, consulting) and non-English input.
- Shareable read-only links.
- Accounts, databases, integrations, payments and auto-sending messages are never in scope.

---

## 7. User stories and acceptance criteria

### US-01 Paste and analyse

As a freelancer, I paste a client message and start the analysis.

- Given an empty box, the Analyse button is disabled and a hint says what to paste.
- Given fewer than 10 non-space characters, an inline message asks for a bit more text.
- Given more than 6,000 characters, an inline message asks the user to trim to the request itself, and analysis is blocked.
- Ctrl+Enter or Cmd+Enter starts the analysis.
- Clicking an example chip fills the box with that example (replacing the current text after a confirmation if the box is not empty).
- A one-line privacy notice is always visible under the box.

### US-02 See what the client actually said

As a freelancer, I see every point labelled and can check the proof.

- Every Confirmed and Unclear item shows a quote, and the quote is highlighted in the original request.
- Clicking an item scrolls the original request to the quote and pulses its highlight. Clicking a highlight in the original selects and scrolls to its item.
- Items are grouped by label in the order Unclear, Missing, Confirmed, with counts. Filters show one label at a time.
- Every item shows a one-line reason for its label.
- Labels are shown with a colour, an icon and a text word; never colour alone.

### US-03 Understand what is missing

As a freelancer, I see the decisions the client has not settled.

- Every slot in the active checklists that has no evidence appears as a Missing item.
- The same request always produces the same Missing list (it is computed, not generated).
- Missing items have no quote and say what decision is open in plain words.

### US-04 Spot vague wording

As a freelancer, I see which words are too vague to act on.

- Words from the lexicon and ambiguous dates are underlined (wavy, amber) in the original request.
- Each one belongs to an Unclear item or is listed as dismissed in context with a reason.
- An ambiguous numeric date like "03/04" is never converted to a date. The question asks which day and month is meant.

### US-05 Get the questions to send

As a freelancer, I get a short, ranked list of questions.

- Questions are ranked by score. The top three are marked _Ask first_, each with a short reason such as "Needed to price the work".
- Seven questions show by default; the rest sit behind "Show more".
- Each question names the gap it resolves; clicking the gap chip selects that item.
- Questions can be edited, reordered, deleted and added.
- Copy questions produces numbered plain text. With S-01, WhatsApp and email formats are also available.

### US-06 Get a brief without guesses

As a freelancer, I get a draft brief I can edit and share.

- Every brief field is filled only from Confirmed items. Every other field reads "To be confirmed", optionally followed by the client's unclear wording in quotes.
- The brief ends with "Not covered until confirmed", listing the Missing slots.
- Every filled field shows source chips that link back to the evidence.
- Every field is editable; an edited field shows an "Edited" marker.
- Copy brief produces clean plain text or Markdown.

### US-07 Trust the output

As a freelancer, I can see what the system refused to say.

- A guard badge shows counts: quotes checked, exact, repaired, downgraded, removed, Missing added.
- Opening it lists each action with its rule and reason, in plain words.

### US-08 Keep working when the AI fails

As a freelancer, I still get a useful result if the AI service is down.

- On provider failure or timeout, the result shows a banner: "AI review unavailable, showing rules-only review".
- Rules-only results still include vague-term flags, ambiguous dates, the full Missing checklist and template questions.

### US-09 See proof that it works (Trust page)

As a judge, I can see how well the system performs.

- The Trust page shows each metric with its baseline, value, target, date measured and test-set size, read from committed result files.
- It lists the seven guard rules in plain words and the known limitations.

### US-10 Watch the guard catch a fake (demo)

As a judge, I can watch the guard remove a fabricated quote.

- A "See the guard in action" link runs a demo using a recorded model response with one planted fake quote and one invented detail, clearly labelled "Demo: recorded AI output with a planted fabrication".
- The result shows the fake quote removed and the invented detail downgraded, both listed in the guard report.

### US-11 Use my own terms (S-02)

As a freelancer, I save my default terms once.

- A settings panel stores up to ten short terms in the browser only, with a Clear all button.
- The brief shows them in a separate section titled "Your standard terms (not from the client)".
- They never count towards readiness and never appear as evidence.

### US-12 Add my own assumption (S-03)

As a freelancer, I can record an assumption I intend to make.

- Adding one creates a violet item labelled "Your assumption", shown in its own group.
- It appears in the brief only in a separate "Assumptions to confirm" section, never as a client fact.

---

## 8. Core user flow

1. Land on the home page: headline, one-line explanation, paste box, example chips, privacy notice.
2. Paste or pick an example, then click Analyse.
3. Analysing state: the original text stays visible. With S-06, vague words highlight instantly from the browser-side rules. A progress line shows elapsed seconds.
4. Workspace opens:
   - left pane, the client request with highlights;
   - right pane, tabs: Review, Questions, Brief, Checklist;
   - top bar: readiness meter, guard badge, New request.
5. Review the items; click to check evidence; override labels or add assumptions if needed.
6. Questions tab: review the ranked questions, edit, then copy in the chosen format.
7. Brief and Checklist tabs: edit, copy, or print.
8. New request clears everything (after a confirmation if anything was edited).

## 9. Content requirements

- **Microcopy tone:** plain, calm, specific. No "magic", no "AI-powered" claims in the UI, and no exclamation marks.
- **Label words:** Confirmed, Unclear, Missing, Your assumption.
- **Reason lines:** at most 15 words, for example "Client wrote 'quickly' but gave no date."
- **Question style:** one question per gap, at most 25 words, friendly and direct, may offer examples ("for example Home, About, Contact"), and never presumes an answer.
- **Error messages:** say what happened and what to do next, in one sentence each.

## 10. Non-functional requirements

| Area            | Requirement                                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------------------------------- |
| Privacy         | No request text in storage or logs; standard terms only in the browser's localStorage                            |
| Performance     | Median analysis time under 10 s; first page load under 2 s on a typical connection; UI interactions under 100 ms |
| Reliability     | Every request returns a result: full, or rules-only with a banner                                                |
| Determinism     | Same input and same model output give an identical guard result and identical Missing list                       |
| Accessibility   | WCAG 2.1 AA contrast; full keyboard path; screen-reader labels; visible focus; reduced-motion respected          |
| Browser support | Latest Chrome, Edge, Firefox and Safari; mobile Safari and Chrome                                                |
| Security        | API key server-side only; input size limit; rate limiting; output rendered as text; basic security headers       |
| Cost            | One LLM call per analysis; demo mode uses no LLM call                                                            |

## 11. Risks and mitigations

| Risk                                             | Mitigation                                                                  |
| ------------------------------------------------ | --------------------------------------------------------------------------- |
| The model returns paraphrased or invented quotes | Guard rule G1 repairs or removes them, and the evaluation measures it       |
| A real quote is over-interpreted                 | Guard rule G2 checks claim details against the quote; the user can override |
| Too many Missing items on tiny requests          | Questions are tiered; only seven show by default                            |
| AI provider slow or down during judging          | Timeout, one retry, rules-only fallback; demo mode needs no provider        |
| Judges paste unusual input                       | Validation, length limits, non-English warning; tested on the hard-case set |
| Scope overrun                                    | Gates A–D; Should items are dropped first; the Must list is protected       |

## 12. Release criteria

All Must features pass their acceptance criteria. Metrics are measured and published on the Trust page. Everything in [`04-quality/acceptance-checklist.md`](../04-quality/acceptance-checklist.md) is ticked.

---

[Technical Requirements Document (TRD)](../02-technical/TRD.md) →

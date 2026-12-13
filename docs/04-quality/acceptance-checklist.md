[← Documentation home](../README.md) · Quality

# BriefReady — Round 2 Acceptance Checklist (go / no-go)

<details>
<summary><b>Contents</b></summary>

- [1. Core workflow (rubric: 30)](#1-core-workflow-rubric-30)
- [2. Technical depth and reliability (rubric: 25)](#2-technical-depth-and-reliability-rubric-25)
- [3. Progress against the plan (rubric: 20)](#3-progress-against-the-plan-rubric-20)
- [4. The three named improvements (rubric: 15)](#4-the-three-named-improvements-rubric-15)
- [5. Usability (rubric: 10)](#5-usability-rubric-10)
- [6. Privacy, honesty and disclosure](#6-privacy-honesty-and-disclosure)
- [7. Repository and submission](#7-repository-and-submission)

</details>

Run this list on the **production** deploy before tagging `round-2` (Gate D).

- Every item must be ticked or explicitly marked "cut", with the reason written in `docs/limitations.md`.
- Must items cannot be cut.

---

## 1. Core workflow (rubric: 30)

- [ ] F-01 Paste box with character counter; limits 10–6,000 enforced in UI and API; seven example chips fill the box.
- [ ] F-02 Analysis runs end to end; median under 10 s on the examples (spot-checked).
- [ ] F-07 Review workspace shows the request beside labelled items; two-way highlighting works.
- [ ] F-08 Ranked questions with Ask first (three), Next and Later; each has a reason.
- [ ] F-09 Brief uses Confirmed items only; "To be confirmed" placeholders; Not covered list.
- [ ] F-10 Checklist uses Confirmed items only; empty state works.
- [ ] F-11 Inline editing of brief fields, checklist entries and questions; reorder, delete, add questions.
- [ ] F-12 Copy per section and copy all, plain and Markdown.
- [ ] A fresh, hand-typed request works end to end.
- [ ] New request resets cleanly, with confirmation after edits.

## 2. Technical depth and reliability (rubric: 25)

- [ ] F-03 Guard rules G1–G7 active; the guard report counts and entries are correct on the examples.
- [ ] F-04 Project types detected; checklists resolve (website = 13 slots).
- [ ] F-05 Vague terms, dates and amounts highlighted with correct positions.
- [ ] F-06 Every active slot has an item on every example and hard case.
- [ ] F-13 Rules-only fallback works with `FORCE_RULES_ONLY`; recorded fallback works for example chips.
- [ ] Schema validation on input, model output and API output.
- [ ] Rate limiting returns 429 with a countdown banner.
- [ ] Security headers present; key-leak check passes; no raw-HTML rendering.
- [ ] No request text in logs (checked in the hosting log viewer).
- [ ] All unit, integration and snapshot tests pass in CI; end-to-end suite passes on production.

## 3. Progress against the plan (rubric: 20)

- [ ] Every Must feature from the Round 1 plan (F-01 to F-17) is done.
- [ ] Should features S-01 to S-08: each done, or cut with a reason.
- [ ] The "plan versus built" table in the PDF matches this checklist exactly.
- [ ] Phase tags `phase-0` to `phase-8`, plus `gate-a`, are visible in the repository history.

## 4. The three named improvements (rubric: 15)

- [ ] **Quote verification (Assumption Guard):** repaired, downgraded and removed actions are visible in the guard dialog. M1, M2 and M3 are measured with baselines.
- [ ] **Vague-term and missing-decision detection:** highlights, Unclear items and complete Missing lists. M4 and M5 are measured with baselines.
- [ ] **Prioritised, copy-ready client questions:** Ask first tier, reasons, four copy formats. M6a and M6b are measured with baselines.
- [ ] F-17 Guard demo shows four caught plants, labelled as a demo.
- [ ] F-15 Evaluation runner and committed results in `eval/results/`.
- [ ] F-16 Trust page shows only committed numbers; unmeasured items say "Not measured yet".

## 5. Usability (rubric: 10)

- [ ] A first-time user can analyse an example and copy questions without help (try it with one person outside the build).
- [ ] Every action gives feedback (loading, toasts, banners, errors with next steps).
- [ ] Label meaning is never colour-only (word and icon on every badge).
- [ ] Mobile layout works at 390 px wide (S-08).
- [ ] Keyboard path complete; visible focus; automated accessibility check shows no serious or critical issues.
- [ ] Microcopy follows the PRD content rules (no exclamation marks, reasons at most 15 words, questions at most 25 words).

## 6. Privacy, honesty and disclosure

- [ ] F-14 Privacy notice on the home page and the How it works page; request text is never stored.
- [ ] Standard terms are kept only in the browser and never treated as client evidence.
- [ ] Assumptions are shown separately and never counted as Confirmed.
- [ ] Recorded, demo and rules-only results are always labelled.
- [ ] `docs/disclosures.md` names the provider and exact model, the libraries with licences, the fonts and icons, and AI assistance used in building.
- [ ] Every evaluation request is either collected with permission and anonymised, or marked as team-written.

## 7. Repository and submission

- [ ] The repository is public; README complete with live link, screenshots, run instructions and metrics from `latest.json`.
- [ ] `docs/` holds architecture, guard, evaluation, disclosures and limitations.
- [ ] `.env.example` complete; no secrets in the history.
- [ ] Production runs the `round-2` tagged commit; GitHub release created.
- [ ] Updated project PDF: numbers match the Trust page; links open in a private window.
- [ ] The Round 2 requirements in the WhatsApp group have been re-read, and everything they ask for is included.
- [ ] Submission completed on Unstop, with a screenshot of the confirmation saved.

---

← [Test Plan](../04-quality/test-plan.md)

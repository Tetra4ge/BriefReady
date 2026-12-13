[← Documentation home](../README.md) · Phases

# Phase 8 — Polish, Deploy and Submit

| At a glance    |                                                                                                                                                                      |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Milestones** | Repository docs complete → **Gate D code freeze** (tag `round-2`) → submission done                                                                                  |
| **Depends on** | All phases                                                                                                                                                           |
| **Specs used** | README sections 1, 5, 6; [`04-quality/acceptance-checklist.md`](../04-quality/acceptance-checklist.md); [`ui-design-system.md`](../02-technical/ui-design-system.md) |

## 1. Goal

Hand in a product that looks finished, works on the first try for a judge, and is easy to verify:

- a polished live app;
- a clean public repository with clear documentation;
- an updated project PDF;
- all three submitted and verified.

## 2. Deliverables

1. Visual polish fixes from a full walk-through.
2. Repository docs:
   - `README.md`;
   - `docs/architecture.md`;
   - `docs/assumption-guard.md`;
   - `docs/evaluation.md`;
   - `docs/disclosures.md`;
   - `docs/limitations.md`.
3. Screenshots in `docs/images/`.
4. Social preview image and favicon.
5. A final production deploy, tagged `round-2`, with the smoke checklist passed.
6. The updated project PDF.
7. The submission on Unstop: PDF, live link, repository link, and anything else the WhatsApp group lists.

## 3. Detailed steps

### Step 1. Polish walk-through

1. Walk through the app on a laptop and a phone with all seven examples, the guard demo and one fresh request typed from scratch.
2. Fix, in order of visibility:
   - broken or unclear text;
   - layout breaks;
   - misaligned highlights;
   - inconsistent spacing;
   - missing empty or loading states;
   - toasts that don't fire.
3. Review all microcopy against the UI spec section 7 and the PRD content requirements:
   - no exclamation marks;
   - no "AI-powered" claims;
   - reasons at most 15 words;
   - questions at most 25 words.
4. Check the home page reads well in the first five seconds: headline, one line, the paste box and the examples visible without scrolling on a 1,366 × 768 laptop.
5. Add the favicon and the social preview image (wordmark on charcoal with a yellow accent).

### Step 2. Repository documentation

1. **`README.md` in the repository**, in this order:
   - name and one-line description;
   - live link and Trust page link;
   - two screenshots (workspace, guard dialog);
   - "Try it in 30 seconds" (pick an example, analyse, open the guard badge, copy questions);
   - the three named improvements, each with one sentence and its headline metric from `latest.json`;
   - how it works, with the architecture image;
   - tech stack;
   - run locally (prerequisites, environment variables from `.env.example`, install, develop, test, evaluate);
   - project structure (short tree);
   - testing;
   - limitations and Round 3 roadmap (link to `docs/limitations.md`);
   - disclosures (link);
   - licence.
2. **`docs/architecture.md`:** an architecture diagram exported as PNG from a diagram tool, plus the layer table and request lifecycle from TRD section 1.
3. **`docs/disclosures.md`:**
   - the AI provider and exact model name;
   - every library with its licence;
   - fonts and their licences;
   - icon set licence;
   - any starter template;
   - a clear statement of where AI assistance was used in writing code and documents.

   Follow the hackathon's rule on disclosing significant AI assistance. Check the exact wording in the rules on Unstop and the WhatsApp group.

4. **`docs/limitations.md`:**
   - English-focused;
   - single LLM provider;
   - best-effort rate limiting;
   - small evaluation set;
   - currency assumption for comparisons only;
   - no reply merge yet;
   - the operations note for `FORCE_RULES_ONLY`.

   Then the Round 3 roadmap: client reply merge (Missing to Confirmed with reply quotes) and completion of the three named improvements.

5. Update `docs/evaluation.md` with the final results (Phase 7).

### Step 3. Updated project PDF

Update the Round 1 PDF (same charcoal and yellow design) into a Round 2 progress document. Confirm the exact required contents in the WhatsApp group. In the meantime, use this outline:

1. **Cover:** product name, team name, round, date, live link and repository link.
2. **What we built:** a one-paragraph summary and the core workflow, with screenshots.
3. **Plan versus built:** a table listing every Must and Should feature from the Round 1 plan and its status (done, partial, cut), with a one-line note. Be exact; the rubric gives 20 points for progress against the plan.
4. **The three named improvements:** for each, what it does, a screenshot, and its measured result against the baseline (from `latest.json`).
5. **Architecture:** the diagram and a short module description. If you reuse the Round 1 diagram, add the LLM provider box and correct the adapter arrow, as noted in Round 1.
6. **Reliability and responsible design:** the guard, fallback modes, privacy (nothing stored), security measures, human oversight (overrides, assumptions kept separate).
7. **Evaluation:** dataset, method, results table, limitations. The same numbers as the Trust page.
8. **Round 3 plan:** the three improvements to complete, and the reply-merge feature.
9. **Disclosures:** the same content as `docs/disclosures.md`.

Export to PDF. Check that every link in the PDF opens and every number matches the Trust page.

### Step 4. Release candidate and Gate D

1. Merge the last fixes. After that, only a fix for a broken smoke-check item is allowed.
2. Run the full test suite and the end-to-end tests against the production deploy.
3. Run the smoke checklist (section 5) on production, on a laptop and a phone.
4. Run [`04-quality/acceptance-checklist.md`](../04-quality/acceptance-checklist.md) and tick every item.
5. Tag the final commit `round-2` and push the tag. Create a GitHub release named "Round 2 submission" with a short changelog.

### Step 5. Smoke checklist (production)

Run this after every production deploy from Gate C onwards, and in full at Gate D:

1. The home page loads. Fonts and colours are correct, and there are no console errors.
2. `GET /api/health` reports `ok`, `keyConfigured: true`, the correct model and the prompt version.
3. Each of the seven example chips → Analyse → result in under about 15 s, with all three labels where expected.
4. Click a card → text highlights. Click a highlight → card selected.
5. The guard badge opens the dialog with entries.
6. The Questions tab: Ask first shows three questions; WhatsApp copy works (paste into a notes app to check).
7. The Brief tab: Confirmed values have source chips; "To be confirmed" shows; print preview is clean.
8. The guard demo shows four caught plants.
9. The Trust page shows real numbers with baselines.
10. A fresh request typed by hand works end to end.
11. A phone in portrait: Request/Results switch works and copy works.
12. Rules-only check on the preview deploy (with `FORCE_RULES_ONLY`): banner shows and the result is complete.

### Step 6. Submit

1. Re-read the Round 2 requirements on the Unstop page and the WhatsApp group.
2. Upload the updated PDF and enter the live link and repository link.
3. Open both links in a private browser window to confirm public access. The repository must be public, and the app must not require a login.
4. Take screenshots of the submission confirmation.
5. **After submission, no deploys**, unless the live site breaks. Any emergency fix is tagged `round-2-hotfix-n` and noted in the README.

## 4. Acceptance criteria

- [ ] Every item in [`04-quality/acceptance-checklist.md`](../04-quality/acceptance-checklist.md) is ticked.
- [ ] The `round-2` tag exists, and production runs that commit.
- [ ] The PDF numbers match the Trust page, and its links open.
- [ ] Submission confirmed on Unstop.

## 5. Pitfalls

- **Last-minute features.** Gate C was the freeze. A new feature after the freeze is the most common way to break a working demo.
- **Mismatched numbers.** Generate every number in the README and PDF from the same `latest.json`.
- **Private repository or protected deploy.** Check access from a private window, because preview deploys may require a login.
- **Missing the real requirement.** The WhatsApp group has the full Round 2 brief. Read it again before submitting.

## 6. Exit gate

The phase is complete when the submission is made, confirmed and its links verified.

---

← [Phase 7 — Evaluation, Trust Page and Guard Demo](../03-phases/phase-7-evaluation-trust.md) &nbsp;·&nbsp; [Test Plan](../04-quality/test-plan.md) →

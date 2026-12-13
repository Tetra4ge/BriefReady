[← Documentation home](README.md)

# Round 2: plan versus built

As of 11 December 2026. "Done" means built and covered by automated tests on a local build. Nothing has been deployed.

## Must

| ID   | Feature                                    | Status  | Note                                                           |
| ---- | ------------------------------------------ | ------- | -------------------------------------------------------------- |
| F-01 | Paste input, validation, seven examples    | Done    |                                                                |
| F-02 | Analysis pipeline                          | Partial | Tested with stand-in replies; never run against the live model |
| F-03 | Assumption Guard G1–G7 with report         | Done    |                                                                |
| F-04 | Project types and checklists               | Done    |                                                                |
| F-05 | Vague terms, dates, amounts                | Done    | English only                                                   |
| F-06 | Every decision gets a finding              | Done    |                                                                |
| F-07 | Review workspace with two-way highlighting | Done    |                                                                |
| F-08 | Ranked questions                           | Done    |                                                                |
| F-09 | Brief from Confirmed items only            | Done    |                                                                |
| F-10 | Deliverables checklist                     | Done    |                                                                |
| F-11 | Inline editing, reorder, delete, add       | Done    |                                                                |
| F-12 | Copy as plain text and Markdown            | Done    | Single sections copy as plain text only                        |
| F-13 | Rules-only fallback                        | Done    | Recorded example answers do not exist yet                      |
| F-14 | Privacy notice, no storage                 | Done    |                                                                |
| F-15 | Evaluation runner and test set             | Partial | Runner done; no requests or human labels                       |
| F-16 | Trust page                                 | Done    | One metric measured so far                                     |
| F-17 | Guard demo                                 | Done    | Uses a hand-written reply, labelled on screen                  |

## Should

| ID   | Feature                    | Status |
| ---- | -------------------------- | ------ |
| S-01 | WhatsApp and email formats | Done   |
| S-02 | Your standard terms        | Done   |
| S-03 | Your assumptions           | Done   |
| S-04 | Label override             | Done   |
| S-05 | Tension cards              | Done   |
| S-06 | Instant rule preview       | Done   |
| S-07 | Print or save as PDF       | Done   |
| S-08 | Mobile layout              | Done   |

## Still to do before submitting

1. Add a Groq key, run `npm run record`, and check all seven examples with the live model.
2. Collect and label the evaluation set ([guide](../eval/labelling-guide.md)), then run `npm run eval`.
3. Deploy, then run the [acceptance checklist](04-quality/acceptance-checklist.md) on production.
4. Make the repository public.
5. Update the project PDF and submit.

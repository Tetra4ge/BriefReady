# Assumption Guard

The AI only **proposes** findings. This code decides what you see. It runs after the AI, uses no AI itself, and can keep, repair, downgrade, remove or add. It can never upgrade a finding to Confirmed.

| Rule                        | In plain words                                                                                                                                                                                           |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **G1 Quote location**       | Every quote must be the client's exact words at an exact place. Differences in spacing, capitals or quote marks are repaired. A quote that is not there is removed. There is no "close enough" matching. |
| **G2 Claim support**        | A Confirmed summary may not add numbers, dates, prices, links, names or technologies the client's sentence does not contain. If it does, it becomes Unclear and the added detail is named.               |
| **G3 Vague wording**        | "ASAP", "cheap", "before Diwali" and the like cannot be Confirmed for the decision they affect. A vague word nothing else explains gets its own Unclear finding.                                         |
| **G4 Missing stays honest** | Missing means the client did not mention it. If the words are there, the finding becomes Unclear.                                                                                                        |
| **G5 Complete coverage**    | Every decision on the checklist ends with a finding, so nothing is silently left out.                                                                                                                    |
| **G6 Confirmed only**       | The brief and deliverables checklist are built from Confirmed findings only.                                                                                                                             |
| **G7 Real decisions**       | Findings about unknown decisions are removed.                                                                                                                                                            |

Everything the guard does is listed in the guard report.

## What it cannot do

- It checks that words exist and that listed details are supported. It does not judge whether a summary captures the meaning of a quote.
- The vague-word list and date patterns are English-focused and will miss some wording.

[← Documentation home](../README.md)

# Assumption Guard — Multi-source Extension (G1, G2 and G7 extended; G8–G10 new)

This extends `assumption-guard-spec.md`. Every v1 rule and outcome stays exactly as it is for a single source. The extension adds:

- how evidence is located when a project has many sources;
- who may be the source of a client fact;
- how agreement on a call is recorded;
- how low-confidence text is handled;
- how sources are reconciled over time.

The guard still never upgrades a label on its own.

---

## 1. Where the guard runs

1. **Per source** (unchanged v1 logic). When a source is ingested, the analysis graph's extractor proposes findings for that source's segments only. The guard then checks them against that source exactly as v1 checks a request. The source's plain text plays the role of the v1 request; each segment is a v1 sentence.
2. **Per project** (new). The **reconciler** combines verified findings with the project's existing items. Rules R1–R6 in section 6 apply.

---

## 2. Extended rules

### G1 — Quote location (extended)

The search order becomes:

1. exact match inside the cited segment;
2. exact match in other segments of the **same source**, nearest first;
3. normalised match (cited segment first, then the same source);
4. trimmed normalised match.

A quote is **never** relocated to a different source. If the cited source does not contain it, the finding is removed with the note "Quote not found in the cited source". Each evidence row stores the segment id and segment-relative positions.

**Call transcripts.** Only final segments exist in the database, so interim speech results can never be quoted.

### G2 — Claim support (extended)

- A finding may cite up to three evidence spans, from up to three sources.
- Every claim token in the summary must be supported by the normalised text of **at least one cited segment**.
- Number equivalence is extended for speech: number words up to "ninety-nine", plus "hundred", "thousand", "lakh" and "crore" combinations.
  - Example: "fifty thousand" equals "50,000" equals "50k".
  - Spoken dates such as "twentieth December" equal "20 December".

### G7 — Allowed sources (extended)

Evidence for a client fact may come only from sources with `author = client`, or from call segments with `speaker = client`. These are never evidence:

- `author = system`: recaps, follow-up drafts, proposals and portal question text;
- your own messages, except as the `proposal` half of G9;
- user assumptions and standard terms, as in v1.

A finding citing a forbidden source is removed with the note "Not the client's words".

---

## 3. New rules

### G8 — Speaker check

**Applies to:** every Confirmed or Unclear finding whose evidence comes from a call or voice note.

| Evidence speaker                                   | Outcome                                                                                                          |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| client                                             | passes                                                                                                           |
| unknown (single-channel recording, no diarization) | allowed, but a Confirmed finding is downgraded to Unclear with reason "Speaker not identified" unless G9 applies |
| you                                                | removed ("Said by you, not the client"), unless used as the proposal half of G9                                  |

### G9 — Assent on a call ("agreed on call")

**Purpose.** Clients often confirm by agreeing: "So, 50k?" "Yes, that works." The client never said the number.

A finding may be **Confirmed** with two evidence spans when all of these hold:

1. The **proposal** span is in a `you` segment and contains every claim token of the summary. G2 is checked against the proposal span.
2. The **assent** span is in a `client` segment that starts within 15 seconds after the proposal segment ends, with no other client segment in between that changes the subject.
3. The assent text matches the assent lexicon and contains no hedge words:
   - **assent lexicon:** yes, yeah, yep, sure, correct, right, exactly, that works, sounds good, okay, ok, fine, done, agreed, perfect, go ahead;
   - **hedge words:** maybe, roughly, around, probably, I think, let me check, not sure, depends.
4. The proposal span itself passes G3: no vague term for that slot.

**Outcomes.**

- All four hold: Confirmed, tagged "agreed on call". Both spans are stored, with roles `proposal` and `assent`.
- Conditions 1–2 hold but the assent is hedged or vague: Unclear, reason "Client did not clearly agree".
- Otherwise: G8 applies to the proposal span, so it is removed.

The 15-second window, the assent lexicon and the hedge list live in configuration (`guard-rules.json`) and are tuned on the evaluation set, not by intuition.

### G10 — Confidence floor

**Applies to:** segments with a confidence value (OCR text, speech recognition).

| Segment confidence | Outcome for a finding resting only on such segments         |
| ------------------ | ----------------------------------------------------------- |
| at least 0.85      | normal rules                                                |
| 0.60 to 0.85       | at most Unclear, reason "Low-confidence text: please check" |
| below 0.60         | removed, note "Text too uncertain to use"                   |

- If a finding also cites a high-confidence or plain-text segment that supports it on its own, the floor does not apply.
- The thresholds are starting values in configuration. Different providers report confidence on different scales, so record which provider produced the value and calibrate on the evaluation set.

---

## 4. Rule order (per source)

1. G7 (source and speaker allowed)
2. G1 (location)
3. G8 (speaker)
4. G9 (assent; may replace a removed or downgraded result from G8)
5. G10 (confidence)
6. G2 (claim support)
7. G3 (vague terms)
8. G4 (Missing integrity)

Then the project-level reconciler (section 6), then G5 (coverage across the whole project) and G6 (composition).

---

## 5. Duplicate sources

Two sources with the same `content_hash` in one project are the same source:

- the second is rejected at ingest with "Already added on {date}";
- near-duplicates are detected later by embeddings (Phase 15) and flagged, not merged.

A quote repeated across two identical sources never counts as two confirmations.

---

## 6. Reconciler rules (project level)

The reconciler compares each verified finding from the new source with the project's current items for the same slot.

| Id  | Situation                                                                                                                                                             | Result                                                                                                                                                                                      |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | No current item, or the current item is Missing                                                                                                                       | New item version with the finding's label and evidence                                                                                                                                      |
| R2  | Current Unclear; new finding is Confirmed (it passed G2, G3 and G8–G10 on its own)                                                                                    | Confirmed; the new evidence is added and the old evidence kept                                                                                                                              |
| R3  | Current Confirmed; new finding states the **same value** (same claim tokens after normalisation)                                                                      | Stays Confirmed; evidence added ("confirmed again")                                                                                                                                         |
| R4  | Current Confirmed; new finding states a **different value**, with no change wording                                                                                   | Unclear; a T4 tension is raised with both spans; a question asks which value to plan around                                                                                                 |
| R5  | Current Confirmed; new finding states a different value **with change wording** ("instead", "actually", "change it to", "move it to", "not X but Y", "let's make it") | If the brief is not signed: Confirmed with the new value, and the history records the change. If signed: a change request is raised and the item stays at the signed value until a decision |
| R6  | New finding is Unclear for a slot that is Confirmed                                                                                                                   | Stays Confirmed; the vague mention is attached as context only and does not downgrade a clear answer                                                                                        |

- **Newer is never better on its own.** R4 applies regardless of which source is more recent.
- **Change wording** lives in configuration and is tuned on evaluation fixtures.
- **Model help.** The reconciler's LLM node may _classify_ a finding as same, different, change or clarification. Code checks that classification:
  - "same" requires equal claim tokens;
  - "change" requires change wording inside the evidence span.

  If the check fails, the code's result wins.

---

## 7. Guard report (project level)

The report groups entries by source: "Call, 3 Dec, client channel: 18 quotes checked · 2 repaired · 1 removed (said by you)". The project summary shows:

- totals;
- items confirmed per source;
- tensions raised;
- change requests raised.

New notes for the plain-language table:

| Rule and action | Note                                   |
| --------------- | -------------------------------------- |
| G1 removed      | "Quote not found in the cited source"  |
| G7 removed      | "Not the client's words"               |
| G8 removed      | "Said by you, not the client"          |
| G8 downgraded   | "Speaker not identified"               |
| G9 confirmed    | "Agreed on call"                       |
| G9 downgraded   | "Client did not clearly agree"         |
| G10 downgraded  | "Low-confidence text: please check"    |
| G10 removed     | "Text too uncertain to use"            |
| R4              | "Two different values from the client" |
| R5 (unsigned)   | "Client changed this"                  |
| R5 (signed)     | "Change to the signed brief"           |

---

## 8. Required tests

| Case                                                      | Expected                                             |
| --------------------------------------------------------- | ---------------------------------------------------- |
| Quote exists only in another source                       | Removed (G1)                                         |
| Quote in your channel only                                | Removed (G8)                                         |
| "So 50k?" then client "Yes, that works" after 4 s         | Confirmed, agreed on call, two spans                 |
| Same, client "yeah roughly"                               | Unclear (G9 hedge)                                   |
| Same, client answers after 40 s                           | Proposal removed (G8); no assent                     |
| OCR segment at 0.7 confidence supports a budget           | Unclear (G10)                                        |
| OCR at 0.5                                                | Removed (G10)                                        |
| OCR at 0.7 plus a typed message stating the same budget   | Confirmed (the floor does not apply)                 |
| Recap email written by the system quoted as evidence      | Removed (G7)                                         |
| Message says 15 Jan, call says 20 Jan, no change wording  | Unclear + T4 tension (R4)                            |
| Portal says "actually make it the 22nd" before signing    | Confirmed 22nd; history keeps the earlier value (R5) |
| Same after signing                                        | Change request; item stays at the signed value (R5)  |
| Vague later mention "around then" on a Confirmed deadline | Stays Confirmed (R6)                                 |
| Identical message added twice                             | Second rejected at ingest                            |
| Model classifies "different value" as "same"              | Code's token comparison wins (R4)                    |
| All v1 guard tests and the 20 planted fixtures            | Unchanged outcomes                                   |

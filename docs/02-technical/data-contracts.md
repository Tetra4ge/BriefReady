[← Documentation home](../README.md) · Technical

# BriefReady — Data Contracts

<details>
<summary><b>Contents</b></summary>

- [1. Enumerations](#1-enumerations)
- [2. API shapes](#2-api-shapes)
- [3. Text shapes](#3-text-shapes)
- [4. Rules shapes](#4-rules-shapes)
- [5. Model output (what the LLM must return)](#5-model-output-what-the-llm-must-return)
- [6. Items and evidence](#6-items-and-evidence)
- [7. Questions](#7-questions)
- [8. Output shapes](#8-output-shapes)
- [9. Configuration shapes](#9-configuration-shapes)
- [10. Evaluation shapes](#10-evaluation-shapes)

</details>

Every shape that crosses a module boundary is defined here. These shapes are implemented as runtime schemas in `shared/contracts/src/v1`, and all types derive from them. Any change happens here first.

Conventions:

- Positions are zero-based character offsets into the **original** text (after line endings are unified). `start` is inclusive and `end` is exclusive.
- Enumerations are lower-case kebab or snake case exactly as written.
- "Required" means the field is always present; optional fields may be absent but never null.

---

## 1. Enumerations

| Enum           | Values                                                                                                                    |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Label          | `confirmed`, `unclear`, `missing`, `assumption`                                                                           |
| Origin         | `model` (proposed by the LLM), `rule` (rules engine), `checklist` (gap engine), `user` (added or overridden by the user)  |
| GuardAction    | `passed`, `repaired`, `downgraded`, `removed`, `added`, `dismissed`                                                       |
| GuardRule      | `G1`, `G2`, `G3`, `G4`, `G5`, `G6`, `G7`                                                                                  |
| EvidenceSource | `request`, `reply` (`reply` is reserved for Round 3)                                                                      |
| RuleHitKind    | `vague_term`, `date`, `amount`                                                                                            |
| DateKind       | `explicit`, `relative`, `partial`, `ambiguous_numeric`, `festival`                                                        |
| AmountKind     | `explicit`, `range`, `vague`                                                                                              |
| ProjectType    | `website`, `mobile_app`, `design_branding`, `software_automation`                                                         |
| QuestionTier   | `ask_first`, `next`, `later`                                                                                              |
| Mode           | `full`, `rules-only`, `demo`, `recorded`                                                                                  |
| DegradedReason | `provider_timeout`, `provider_unavailable`, `provider_rate_limited`, `provider_blocked`, `invalid_model_output`, `forced` |
| ApiErrorCode   | `EMPTY_INPUT`, `TOO_SHORT`, `TOO_LONG`, `INVALID_BODY`, `RATE_LIMITED`, `INTERNAL`                                        |
| SlotId         | every id in [`rules-checklists-lexicon.md`](rules-checklists-lexicon.md) section 1 (for example `deadline`, `pages`)      |

---

## 2. API shapes

### 2.1 AnalyzeRequest

| Field         | Type           | Required | Rules                                                              |
| ------------- | -------------- | -------- | ------------------------------------------------------------------ |
| text          | string         | yes      | Trimmed length 10–6,000                                            |
| standardTerms | list of string | no       | At most 10 entries, each 1–120 characters                          |
| exampleId     | string         | no       | Must match an id in `examples.json`; enables the recorded fallback |
| demo          | `guard`        | no       | Runs the guard demo with the recorded planted-fabrication output   |

### 2.2 AnalysisResult (success response)

| Field         | Type                   | Required | Description                                                          |
| ------------- | ---------------------- | -------- | -------------------------------------------------------------------- |
| requestId     | string                 | yes      | Deterministic hash of text plus prompt version (not stored anywhere) |
| originalText  | string                 | yes      | The original text the positions refer to                             |
| sentences     | list of Sentence       | yes      | Sentence index                                                       |
| projectTypes  | list of DetectedType   | yes      | Detected project types, highest confidence first; may be empty       |
| activeSlots   | list of SlotId         | yes      | Slots of the active checklist in dependency order                    |
| items         | list of Item           | yes      | Final items after guard and gap engine                               |
| ruleHits      | list of RuleHit        | yes      | All rule hits (for highlighting)                                     |
| tensions      | list of Tension        | yes      | May be empty                                                         |
| questions     | list of Question       | yes      | Ranked                                                               |
| brief         | Brief                  | yes      | Composed brief                                                       |
| checklist     | list of ChecklistEntry | yes      | Composed deliverables checklist                                      |
| readiness     | Readiness              | yes      | Counts                                                               |
| guardReport   | GuardReport            | yes      | Everything the guard did                                             |
| standardTerms | list of string         | yes      | Echo of the terms used (empty if none)                               |
| warnings      | list of string         | yes      | Warning codes, for example `non_english`                             |
| meta          | Meta                   | yes      | Mode, versions, timings                                              |

### 2.3 ApiError (error response)

| Field             | Type         | Required | Description               |
| ----------------- | ------------ | -------- | ------------------------- |
| code              | ApiErrorCode | yes      | Stable code               |
| message           | string       | yes      | One sentence for the user |
| retryAfterSeconds | number       | no       | Only for `RATE_LIMITED`   |
| errorId           | string       | no       | Only for `INTERNAL`       |

---

## 3. Text shapes

### 3.1 NormalisedText (internal)

| Field      | Type            | Description                                                      |
| ---------- | --------------- | ---------------------------------------------------------------- |
| original   | string          | Original text with unified line endings                          |
| normalised | string          | Normalised copy (see TRD 4.1)                                    |
| indexMap   | list of integer | For each normalised position, the original position it came from |

### 3.2 Sentence

| Field | Type    | Description                   |
| ----- | ------- | ----------------------------- |
| id    | integer | Starts at 1                   |
| start | integer | Original position             |
| end   | integer | Original position (exclusive) |
| text  | string  | Original text of the sentence |

### 3.3 Span

| Field | Type    | Description                   |
| ----- | ------- | ----------------------------- |
| start | integer | Original position             |
| end   | integer | Original position (exclusive) |

---

## 4. Rules shapes

### 4.1 RuleHit

| Field      | Type        | Required | Description                                                                           |
| ---------- | ----------- | -------- | ------------------------------------------------------------------------------------- |
| id         | string      | yes      | `rh-` plus start position                                                             |
| kind       | RuleHitKind | yes      | Detector that produced it                                                             |
| text       | string      | yes      | Exact original text of the hit                                                        |
| span       | Span        | yes      | Position                                                                              |
| sentenceId | integer     | yes      | Sentence containing the hit                                                           |
| slot       | SlotId      | yes      | Slot this hit affects (from the lexicon or the detector)                              |
| category   | string      | yes      | Lexicon category (`style`, `time`, `budget`, `scope`, `quality`) or the detector name |
| severity   | 1 or 2      | yes      | 2 = blocks a decision on its own; 1 = softens a statement                             |
| dateKind   | DateKind    | no       | Dates only                                                                            |
| amountKind | AmountKind  | no       | Amounts only                                                                          |
| isVague    | boolean     | yes      | False for explicit dates and explicit amounts or ranges                               |

### 4.2 TypeHint

| Field           | Type           | Description                        |
| --------------- | -------------- | ---------------------------------- |
| type            | ProjectType    | Type                               |
| score           | integer        | Keyword hits                       |
| matchedKeywords | list of string | For the guard report and debugging |

### 4.3 DetectedType

| Field    | Type              | Description                                                             |
| -------- | ----------------- | ----------------------------------------------------------------------- |
| type     | ProjectType       | Type                                                                    |
| evidence | list of Evidence  | Verified quotes (may be empty if the type came from keyword hints only) |
| source   | `model` or `rule` | Where the type came from                                                |

---

## 5. Model output (what the LLM must return)

This shape is also the response schema sent to the provider. Keep it flat and small. The runtime parser does not enforce the length limits, the slot ids or the project types below; these are handled as described in the prompt specification section 4.

### 5.1 ModelOutput

| Field         | Type                   | Required | Description                                                   |
| ------------- | ---------------------- | -------- | ------------------------------------------------------------- |
| projectTypes  | list of ModelType      | yes      | May be empty                                                  |
| items         | list of ModelItem      | yes      | Confirmed and Unclear findings only; Missing is optional      |
| dismissedHits | list of ModelDismissal | yes      | Rule hits the model judged not vague in context; may be empty |
| questions     | list of ModelQuestion  | yes      | One per Unclear or Missing slot it knows about; may be empty  |

### 5.2 ModelType

| Field      | Type        | Required | Description                                   |
| ---------- | ----------- | -------- | --------------------------------------------- |
| type       | ProjectType | yes      | One of the allowed types                      |
| quote      | string      | yes      | Exact words from the request showing the type |
| sentenceId | integer     | yes      | Sentence the quote comes from                 |

### 5.3 ModelItem

| Field      | Type                                | Required | Description                                                            |
| ---------- | ----------------------------------- | -------- | ---------------------------------------------------------------------- |
| slot       | string                              | yes      | Must be one of the provided slot ids (others are removed by the guard) |
| label      | `confirmed`, `unclear` or `missing` | yes      | Proposed label                                                         |
| quote      | string                              | yes      | Exact words copied from the request; empty string for missing          |
| sentenceId | integer                             | yes      | 0 for missing                                                          |
| summary    | string                              | yes      | At most 140 characters; restates only what the quote says              |
| reason     | string                              | yes      | At most 100 characters; why this label                                 |
| vagueTerms | list of string                      | yes      | Vague words inside the quote that keep this slot open; may be empty    |

### 5.4 ModelDismissal

| Field     | Type   | Required | Description                            |
| --------- | ------ | -------- | -------------------------------------- |
| ruleHitId | string | yes      | Id of the rule hit given in the prompt |
| reason    | string | yes      | At most 100 characters                 |

### 5.5 ModelQuestion

| Field | Type   | Required | Description                           |
| ----- | ------ | -------- | ------------------------------------- |
| slot  | string | yes      | Slot the question resolves            |
| text  | string | yes      | At most 160 characters, ends with "?" |

---

## 6. Items and evidence

### 6.1 Evidence

| Field         | Type           | Required | Description                                            |
| ------------- | -------------- | -------- | ------------------------------------------------------ |
| source        | EvidenceSource | yes      | `request` in Round 2                                   |
| quote         | string         | yes      | Exact original text at the span (after repair, if any) |
| span          | Span           | yes      | Position in the original                               |
| sentenceId    | integer        | yes      | Sentence containing the span                           |
| repaired      | boolean        | yes      | True if found through the normalised match             |
| proposedQuote | string         | no       | What the model originally returned, when repaired      |

### 6.2 Item

| Field         | Type                 | Required | Description                                                                  |
| ------------- | -------------------- | -------- | ---------------------------------------------------------------------------- |
| id            | string               | yes      | Deterministic: slot id plus first evidence start, or slot id plus `-missing` |
| slot          | SlotId               | yes      | Slot                                                                         |
| slotName      | string               | yes      | Human name from `slots.json`                                                 |
| label         | Label                | yes      | Final label after guard and user actions                                     |
| originalLabel | Label                | yes      | Label before any user override (equal to `label` if no override)             |
| summary       | string               | yes      | One line                                                                     |
| reason        | string               | yes      | One line explaining the label                                                |
| evidence      | list of Evidence     | yes      | At least one for confirmed and unclear; empty for missing and assumption     |
| vagueTerms    | list of VagueTermRef | yes      | May be empty                                                                 |
| origin        | Origin               | yes      | Who created it                                                               |
| guard         | ItemGuardInfo        | yes      | What the guard did to it                                                     |
| overridden    | boolean              | yes      | True when the user changed the label                                         |

### 6.3 VagueTermRef

| Field     | Type   | Description                     |
| --------- | ------ | ------------------------------- |
| term      | string | The vague word as it appears    |
| span      | Span   | Position                        |
| ruleHitId | string | Linked rule hit, if one matched |

### 6.4 ItemGuardInfo

| Field  | Type              | Description                                          |
| ------ | ----------------- | ---------------------------------------------------- |
| action | GuardAction       | Final action for this item                           |
| rules  | list of GuardRule | Rules that changed the item, in order                |
| note   | string            | Plain-language explanation shown in the guard report |

### 6.5 Tension

| Field       | Type             | Description                                          |
| ----------- | ---------------- | ---------------------------------------------------- |
| id          | string           | `tension-` plus rule id                              |
| ruleId      | string           | Tension rule from the rules document section 6       |
| title       | string           | Short title, for example "Simple, but many features" |
| explanation | string           | One sentence                                         |
| evidence    | list of Evidence | Exactly two spans                                    |
| slots       | list of SlotId   | Slots involved                                       |

---

## 7. Questions

### 7.1 Question

| Field      | Type                  | Required | Description                                         |
| ---------- | --------------------- | -------- | --------------------------------------------------- |
| id         | string                | yes      | `q-` plus slot id, or `q-` plus tension id          |
| text       | string                | yes      | Question text                                       |
| slot       | SlotId                | no       | Absent for tension questions                        |
| itemIds    | list of string        | yes      | Items this question resolves                        |
| tensionId  | string                | no       | For tension questions                               |
| score      | number                | yes      | Ranking score                                       |
| tier       | QuestionTier          | yes      | Tier                                                |
| why        | string                | yes      | Reason line, for example "Needed to price the work" |
| textSource | `model` or `template` | yes      | Where the wording came from                         |

---

## 8. Output shapes

### 8.1 Brief

| Field         | Type                 | Description                                                                    |
| ------------- | -------------------- | ------------------------------------------------------------------------------ |
| title         | string               | "Project brief: " plus the confirmed deliverable or type, else "Project brief" |
| sections      | list of BriefSection | In the fixed order from the rules document section 8                           |
| notCovered    | list of SlotId       | Missing slots, in dependency order                                             |
| standardTerms | list of string       | User terms (separate section)                                                  |
| assumptions   | list of string       | User assumption summaries (separate section)                                   |

### 8.2 BriefSection

| Field  | Type               | Description                        |
| ------ | ------------------ | ---------------------------------- |
| id     | string             | Section id, for example `timeline` |
| title  | string             | Section title                      |
| fields | list of BriefField | Fields                             |

### 8.3 BriefField

| Field | Type | Description |
| ### 8.4 Agreement shapes (Phase 15)

| Shape | Fields |
| ### 8.5 Memory and proposal shapes (Phase 15, part 2)

| Shape          | Fields                                                                                                                                    |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| MemoryCard     | segmentId, text, speaker, position, sourceId, channelLabel, receivedAt, projectId, projectTitle, supports (list of itemId, slot)          |
| PastProject    | id, title, projectTypes, scopeSummary, actualEffortHours (nullable), completedAt, createdAt                                               |
| ClosingPrefill | title, projectTypes, scopeSummary                                                                                                         |
| Estimate       | kind `estimate` (medianHours, minHours, maxHours, basis: list of id, title, similarity, hours) or kind `none` (reason)                    |
| ProposalDraft  | understanding, understandingSource (`model`, `template`), phases (title, itemIds), notIncluded, timeline, estimate, terms, text, degraded |

A source also carries `repeatOf` (nullable id): set when most of its segments nearly match an earlier source. It is a flag only; sources are never merged.

------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BriefVersion | number, status (`draft`, `sent`, `signed`, `superseded`), contentHash, signedByName, signedAt, createdAt; the full one adds `snapshot` (brief, checklist, items) |
| BriefDiff | from, to, fields (sectionId, fieldId, label, kind `added`, `removed` or `changed`, before, after, item version ids), checklist (added, removed), notCovered (added, removed) |
| ChangeRequest | id, againstVersion, kind (`addition`, `removal`, `change`), slot, signedValue, proposedValue, evidenceQuote, evidenceSourceId, itemId, impactNote, status, createdAt |
| SignBrief | signerName (1 to 120 characters), agreed (must be true), comment (optional, at most 2,000 characters) |
| PortalBrief | state (`ready`, `signed`, `outdated`, `expired`), projectTitle, freelancerName, versionNumber, snapshot, contentHash, signedByName, signedAt, expiresAt |

------------- | ------------------------------ | ------------------------------------------------------------------- |
| id | string | Field id (equal to slot id) |
| label | string | Field label |
| value | string | Confirmed summary text, or "To be confirmed" |
| status | `confirmed`, `to_be_confirmed` | Status |
| clientWording | string | For to-be-confirmed fields with an Unclear item: the client's words |
| sourceItemIds | list of string | Items that produced the value |

### 8.4 ChecklistEntry

| Field        | Type   | Description              |
| ------------ | ------ | ------------------------ |
| id           | string | Deterministic id         |
| text         | string | Entry text               |
| sourceItemId | string | Confirmed item behind it |

### 8.5 Readiness

| Field     | Type    | Description                          |
| --------- | ------- | ------------------------------------ |
| confirmed | integer | Slots counted as Confirmed           |
| unclear   | integer | Slots with at least one Unclear item |
| missing   | integer | Slots with only Missing items        |
| total     | integer | Active slots                         |
| percent   | integer | Rounded confirmed / total × 100      |

### 8.6 GuardReport

| Field          | Type               | Description                                    |
| -------------- | ------------------ | ---------------------------------------------- |
| quotesChecked  | integer            | Quotes examined (items and types)              |
| exact          | integer            | Found exactly                                  |
| repaired       | integer            | Found through the normalised match             |
| downgraded     | integer            | Confirmed changed to Unclear                   |
| removed        | integer            | Items removed                                  |
| addedMissing   | integer            | Missing items added by the gap engine          |
| addedFromRules | integer            | Unclear items added from unexplained rule hits |
| dismissedHits  | integer            | Rule hits the model dismissed in context       |
| entries        | list of GuardEntry | One per non-`passed` action                    |

### 8.7 GuardEntry

| Field    | Type            | Description                                                              |
| -------- | --------------- | ------------------------------------------------------------------------ |
| rule     | GuardRule       | Rule that acted                                                          |
| action   | GuardAction     | What happened                                                            |
| slot     | SlotId or empty | Slot affected                                                            |
| proposed | string          | What the model proposed (summary or quote)                               |
| note     | string          | Plain-language explanation, for example "Quote not found in the request" |

### 8.8 Meta

| Field          | Type           | Description                                                                 |
| -------------- | -------------- | --------------------------------------------------------------------------- |
| mode           | Mode           | Mode used                                                                   |
| degradedReason | DegradedReason | Only in rules-only mode                                                     |
| model          | string         | Model name (empty in rules-only and demo)                                   |
| promptVersion  | string         | From `app.json`                                                             |
| appVersion     | string         | App version                                                                 |
| timings        | Timings        | Milliseconds for: rules, llm, parse, guard, gaps, questions, compose, total |
| retried        | boolean        | True if the LLM call was retried                                            |

---

## 9. Configuration shapes

### 9.1 Slot (slots.json)

| Field         | Type         | Description                                            |
| ------------- | ------------ | ------------------------------------------------------ |
| id            | SlotId       | Stable id                                              |
| name          | string       | Human name ("Deadline")                                |
| description   | string       | What decision this slot represents, used in the prompt |
| weight        | integer 1–10 | Base ranking weight                                    |
| blocksQuote   | boolean      | Adds +2 to the score when open                         |
| order         | integer      | Dependency order for ties and display                  |
| briefSection  | string       | Brief section id this slot fills                       |
| checklistable | boolean      | True if Confirmed items become checklist entries       |

### 9.2 Checklist (checklists.json)

| Field | Type                       | Description             |
| ----- | -------------------------- | ----------------------- |
| id    | `universal` or ProjectType | Checklist id            |
| name  | string                     | Display name            |
| slots | list of SlotId             | Slots in this checklist |

### 9.3 LexiconEntry (lexicon.json)

| Field    | Type                                          | Description                |
| -------- | --------------------------------------------- | -------------------------- |
| term     | string                                        | Word or phrase, lower case |
| category | `style`, `time`, `budget`, `scope`, `quality` | Category                   |
| slot     | SlotId                                        | Mapped slot                |
| severity | 1 or 2                                        | Severity                   |

### 9.4 QuestionTemplate (question-templates.json)

| Field   | Type   | Description                                                                           |
| ------- | ------ | ------------------------------------------------------------------------------------- |
| slot    | SlotId | Slot                                                                                  |
| missing | string | Question when the slot is Missing                                                     |
| unclear | string | Question when Unclear; may contain the placeholder `{wording}` for the client's words |
| why     | string | Reason line                                                                           |

### 9.5 Example (examples.json)

| Field            | Type   | Description                                              |
| ---------------- | ------ | -------------------------------------------------------- |
| id               | string | Stable id                                                |
| label            | string | Chip label                                               |
| text             | string | Request text                                             |
| recordedOutputId | string | Fixture id of the recorded model output used as fallback |

### 9.6 TypeKeywords (type-keywords.json)

| Field    | Type           | Description                  |
| -------- | -------------- | ---------------------------- |
| type     | ProjectType    | Type                         |
| keywords | list of string | Lower-case words and phrases |

### 9.7 DatePatterns (date-patterns.json)

| Field             | Type           | Description                                                                          |
| ----------------- | -------------- | ------------------------------------------------------------------------------------ |
| months            | list of string | Month names and short forms                                                          |
| weekdays          | list of string | Weekday names                                                                        |
| relativePhrases   | list of string | Fixed relative phrases; "in N days" and "within N weeks" are matched by the detector |
| partialQualifiers | list of string | Words that make a month approximate ("mid", "early")                                 |
| festivals         | list of string | Festival and season names                                                            |

### 9.8 AmountPatterns (amount-patterns.json)

| Field         | Type                                   | Description                                    |
| ------------- | -------------------------------------- | ---------------------------------------------- |
| currencies    | map of currency code to list of string | Markers per currency                           |
| multipliers   | map of suffix to number                | Size suffixes ("k", "lakh")                    |
| budgetWords   | list of string                         | Words that make a nearby bare number an amount |
| budgetWindow  | integer                                | Distance in words for a bare number            |
| approximators | list of string                         | Words that turn one amount into a range        |

### 9.9 AppConfig (app.json)

| Field             | Type                                                                                   | Description                                                                        |
| ----------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| input             | `minLength`, `maxLength`, `maxStandardTerms`, `maxStandardTermLength`                  | Request limits                                                                     |
| llm               | `model`, `reasoningEffort` (`low`, `medium` or `high`), `timeoutMs`, `maxOutputTokens` | Provider defaults                                                                  |
| rateLimit         | `perTenMinutes`                                                                        | Default limit                                                                      |
| questions         | `askFirst`, `next`, `defaultVisible`                                                   | Tier sizes                                                                         |
| tensions          | `simpleScopeCount`, `largeScopeCount`                                                  | Thresholds                                                                         |
| promptVersion     | string                                                                                 | Prompt version                                                                     |
| features          | map of `S-01` to `S-08` to boolean                                                     | Feature flags                                                                      |
| briefSections     | list of `id`, `title`, `slots`                                                         | Brief layout from the rules document section 8, without the three special sections |
| technologies      | list of string                                                                         | Technology names from the rules document section 4.6                               |
| claimStopWords    | list of string                                                                         | Capitalised words that guard rule G2 does not treat as proper names                |
| checklistPrefixes | map of SlotId to string                                                                | Wording in front of each checklist entry, per slot                                 |

---

### 9.10 DemoFixture (demo.json)

| Field  | Type                                        | Description                                                  |
| ------ | ------------------------------------------- | ------------------------------------------------------------ |
| text   | string                                      | The demo request                                             |
| source | `hand_written` or `recorded`                | Where the model output came from. The demo screen says which |
| output | ModelOutput                                 | The model output with four planted mistakes                  |
| plants | list of 4 {description, rule, action, slot} | What each planted mistake is and what the guard must do      |

In demo mode a hand-written source adds the warning `demo_hand_written` to the result.

## 10. Evaluation shapes

### 10.1 Dataset manifest entry

| Field        | Type                             | Description              |
| ------------ | -------------------------------- | ------------------------ |
| id           | string                           | Request id               |
| file         | string                           | Path of the request text |
| split        | `dev` or `heldout`               | Split                    |
| source       | `collected`, `written_hard_case` | Origin                   |
| projectTypes | list of ProjectType              | Gold project types       |

### 10.2 Gold label file

| Field      | Type                                                 | Description                           |
| ---------- | ---------------------------------------------------- | ------------------------------------- |
| requestId  | string                                               | Request id                            |
| slots      | map of SlotId to `confirmed`, `unclear` or `missing` | Gold label per active slot            |
| vagueTerms | list of string                                       | Gold vague words (as they appear)     |
| labelledBy | list of string                                       | Initials of the two labellers         |
| agreed     | boolean                                              | True after disagreements are resolved |

### 10.3 Evaluation result file

| Field                            | Type                        | Description                                       |
| -------------------------------- | --------------------------- | ------------------------------------------------- |
| runAt                            | string                      | ISO date-time                                     |
| appVersion, promptVersion, model | string                      | Versions                                          |
| split                            | `dev`, `heldout` or `all`   | Data split used                                   |
| requestCount                     | integer                     | Requests evaluated                                |
| metrics                          | list of Metric              | Values                                            |
| labelAgreement                   | percent and kappa, optional | Agreement of the two labellers before reconciling |
| perRequest                       | list of PerRequestResult    | Details for debugging                             |

### 10.4 Metric

| Field         | Type                          | Description                                                    |
| ------------- | ----------------------------- | -------------------------------------------------------------- |
| id            | string                        | For example `missing_recall`                                   |
| name          | string                        | Human name                                                     |
| improvement   | 1, 2 or 3                     | Which named improvement it measures                            |
| baselineMode  | string, optional              | For example `llm_only`. Absent when the metric has no baseline |
| baselineValue | number, optional              | Baseline result                                                |
| value         | number                        | BriefReady result                                              |
| target        | number                        | Round 2 target                                                 |
| unit          | `percent`, `seconds`, `count` | Unit                                                           |

---

← [Technical Requirements Document (TRD)](../02-technical/TRD.md) &nbsp;·&nbsp; [Assumption Guard Specification](../02-technical/assumption-guard-spec.md) →

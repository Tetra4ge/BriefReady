[← v2 phase plan](README-v2.md)

# Phase 11 — Event Pipeline and Ingestion

> **Before you start:** read the [handover](handover-after-phase-10.md). It gives the folder layout, how to add code, and what Phases 9 and 10 built differently. No phase tags exist, so do not wait for one.

|                |                                                                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Branch**     | `phase-11-events-ingestion`                                                                                                                                                          |
| **Window**     | Fri 11 Dec 20:00 → Sat 12 Dec 20:00 IST                                                                                                                                              |
| **Depends on** | Phase 9 (Part 2: Redpanda, Debezium), Phase 10 (outbox, uploads, sources)                                                                                                            |
| **Unblocks**   | Phase 12                                                                                                                                                                             |
| **Specs**      | `events-v2.md` (primary), `decisions-v2.md` ADR-004; `decisions-v2.md` ADR-001, ADR-008, ADR-009; `data-model-v2.md` section 2.3; `guard-multisource-spec.md` sections 3 (G10) and 5 |
| **Parts**      | Part 1: Event Backbone; Part 2: Ingestion: Extractor and Segmenter                                                                                                                   |

## Overview

Part 1 makes events flow reliably: outbox to Redpanda through Debezium or the polling relay, idempotent consumers, retries and dead letters. Part 2 turns every kind of source into quotable segments with rule hits. The Python extractor handles files and audio; the TypeScript segmenter cuts everything.

| Part | Scope                              | Window                                  |
| ---- | ---------------------------------- | --------------------------------------- |
| 1    | Event Backbone                     | Fri 11 Dec 20:00 → Sat 12 Dec 08:00 IST |
| 2    | Ingestion: Extractor and Segmenter | Sat 12 Dec 06:00–20:00 IST              |

Build each part on the phase branch, and tag `phase-11-part-N` when a part's exit gate passes.

## Phase exit gate

`phase-11` tagged when:

- an API call creates a source, and the event reaches its consumer exactly once with a visible trace;
- text, PDF, DOCX, email and chat-export sources become segments with rule hits and `source.ingested`;
- OCR and audio are working, or recorded as cut with the reason.

---

## Part 1 — Event Backbone

### 1. Goal

Make events flow reliably, so that:

- every committed outbox row becomes exactly one Redpanda message on the right topic, with the right key and headers;
- every consumer processes each event's effect once, even when the message is delivered twice;
- failures retry, then go to a dead-letter topic that can be inspected and replayed;
- the platform can switch between Debezium and the polling relay without consumers noticing.

### 2. Deliverables

1. **Debezium relay** for the outbox table from Phase 10. It is already configured in `infra/debezium` and publishing; verify it against these rules and extend it where needed:
   - topic routing by event family;
   - key = project id;
   - headers carrying event id, event type, schema version and trace parent.
2. **Polling relay** in `backend/events` with the identical output, run as a small process in `backend/workers` behind a configuration switch (`EVENT_RELAY=debezium|polling`).
3. **Producer side:** nothing new. Services only write outbox rows (Phase 10). Document this clearly in the package README.
4. **Consumer framework** in `backend/events`:
   - Kafka-compatible client wrapper. Choose a maintained Node Kafka client (check current maintenance status; for example Confluent's JavaScript client) and record the choice.
   - Consumer group per consumer.
   - Envelope parsing and payload validation by event type and schema version.
   - The idempotency guard (`processed_event` insert in the same transaction as the effect).
   - Retry with backoff and jitter (three attempts).
   - Dead-letter publishing with error code, attempt count and first failure time.
   - Offset commit after success or dead-lettering.
   - Trace continuation from the header.
   - Graceful shutdown that finishes in-flight messages.
5. **Consumer registry:** a single place listing every consumer with its event types, group name and effect. It is also used to generate a table in the docs.
6. **Dead-letter tools:**
   - API routes to list, replay and discard (Phase 10 did not build them: add rows to `backend/api/src/routes.ts` and to `api-v2.md`);
   - a small admin page in the web app for the team's workspace;
   - every action audited.
7. **Event test kit** in `tooling/testing`:
   - build any event from the catalogue with valid defaults;
   - publish to a test topic;
   - wait for a consumer effect.
8. Tests listed in `events-v2.md` section 8.

### 3. Detailed steps

#### Step 1. Debezium on the real outbox (20:00–22:00)

1. Point the connector at `public.outbox` with the publication limited to that table.
2. Configure the outbox router:
   - event type column → routing (the family prefix before the first dot maps to the topic, for example `source.ingested` → `br.sources`);
   - aggregate id → message key;
   - outbox id → message id header;
   - payload column → message value as JSON;
   - the remaining envelope fields → headers.

   Check the router's current option names.

3. **Envelope reconstruction.** Consumers need the full envelope. Either:
   - Debezium places the full envelope in the value, or
   - the consumer rebuilds it from headers plus payload.

   Pick one, document it, and make the polling relay produce exactly the same thing.

4. Verify every topic family with a real outbox insert per family.

#### Step 2. Polling relay (21:00–23:00)

1. **Loop:**
   - take an advisory lock (exit if another relay holds it);
   - read up to 100 unpublished rows in id order with row locks that skip locked rows;
   - publish each and wait for broker acknowledgement;
   - set `published_at`;
   - commit;
   - sleep 200 ms when idle.
2. **Startup:** if the configuration says `debezium`, the polling relay refuses to start. This prevents double publishing.
3. **Equivalence test:** the same rows through both relays give identical topic, key, headers and value (compared after removing broker timestamps).

#### Step 3. Consumer framework (22:00 → Sat 04:00)

1. **Processing order for one message:**
   - parse;
   - validate envelope and payload (invalid goes straight to dead-letter with `INVALID_EVENT`, no retries);
   - open a database transaction with the internal role;
   - insert the processed-event row (on conflict: commit, acknowledge, skip);
   - run the effect;
   - commit;
   - commit the offset.
2. **Effects that call outside systems** (start a Temporal workflow, send to the realtime gateway) must themselves be idempotent:
   - Temporal: use a workflow id derived from the event id, so a duplicate start is rejected as already started.
   - Realtime push: pushes are idempotent at the browser, because diffs carry versions (Phase 13).
3. **Retries:** three attempts with exponential backoff (for example 1 s, 4 s, 16 s, plus jitter), within a time budget so a partition is not blocked for long. Then dead-letter.
4. **Poison messages** (always failing) must not block the partition beyond the retry budget.
5. **Graceful shutdown:** stop fetching, finish the current message, commit, disconnect.
6. **Metrics hooks** (wired fully in Phase 16): processed count, failures, dead-letter count, processing time, lag per partition.

#### Step 4. Registry and first consumers (03:00–06:00)

1. Create the registry, and register a **debug consumer** (development only) that logs event types and ids to show the flow.
2. Register the **source router** consumer for `source.created`:
   - text-only sources (message, portal answer) go straight to the segmenter (Phase 11 provides the segmenter activity; until then, the router marks the source `segmenting` and the test asserts that);
   - file and audio sources are left for the Python extractor, which consumes `source.created` itself.

#### Step 5. Dead letters and admin (05:00–08:00)

1. **Dead-letter messages** carry the original envelope plus failure metadata.
2. **A dead-letter indexer consumer** records dead letters into a small `dead_letter` table so the admin page can list them. Add this table with a migration, and update `data-model-v2.md`.
3. **Replay** republishes the original envelope to the original topic with the same event id. **Discard** records a reason. Both are audited.
4. **Admin page:** list with filters (topic, type, error code), detail view, replay and discard buttons.

### 4. Behaviour specifications

| Situation                     | Expected                                                              |
| ----------------------------- | --------------------------------------------------------------------- |
| Outbox row committed          | One message within about a second, correct topic and key              |
| Transaction rolled back       | No message                                                            |
| Same message delivered twice  | One effect; second acknowledged and skipped                           |
| Consumer throws three times   | Event in dead-letter topic; offset committed; partition continues     |
| Invalid payload               | Dead-lettered immediately with `INVALID_EVENT`                        |
| Replay after fixing the bug   | Effect happens once                                                   |
| Both relays configured        | Polling relay refuses to start                                        |
| Consumer restarted mid-stream | Continues from the last committed offset, with order kept per project |

### 5. Acceptance criteria

- [ ] All tests in `events-v2.md` section 8 pass in CI against containers.
- [ ] Debezium and polling relay produce identical messages.
- [ ] The dead-letter page lists, replays and discards, and each action is audited.
- [ ] The source router consumer reacts to `source.created` from a real API call.

### 6. Pitfalls

- **Committing offsets before the transaction.** You lose effects on a crash. Always commit the database transaction first.
- **Starting workflows without deterministic ids.** Duplicate workflows appear. Always derive the workflow id from the event id or the business key.
- **Huge payloads.** Events carry ids, never client text (`events-v2.md` section 1).
- **Running the relay twice.** Advisory lock plus the configuration guard.

### 7. Exit gate

`phase-11-part-1` tagged: an API call creates a source, and the event reaches its consumer exactly once with a visible trace. Failure handling is proven by test.

---

## Part 2 — Ingestion: Extractor and Segmenter

### 1. Goal

Turn every kind of source into **segments** that the guard can quote from exactly:

- **Text sources** (messages, portal answers) are segmented directly by the TypeScript segmenter.
- **Files and audio** first pass through the **Python extractor**. It produces plain text plus structure hints (pages, message boundaries, speakers, timestamps, confidence). The same TypeScript segmenter then cuts that text into segments.

Rule hits are computed per segment. The result is announced with `source.ingested`.

### 2. Supported inputs (Round 2 set, then Round 3 additions)

| Input                       | Round                 | Extraction                                                                                                                                                                              | Structure hints produced                                                                         |
| --------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Plain message text          | 2                     | none (already text)                                                                                                                                                                     | none                                                                                             |
| PDF with a text layer       | 2                     | Python PDF text extraction (choose a maintained library, for example pdfplumber or pypdf; check licence)                                                                                | page breaks                                                                                      |
| DOCX                        | 2                     | Python DOCX reader                                                                                                                                                                      | paragraph and list boundaries                                                                    |
| Email file (EML)            | 2                     | Python standard email parsing; body text only, quoted replies stripped where detectable                                                                                                 | headers become channel metadata, not segments                                                    |
| WhatsApp chat export (text) | 2                     | Python line parser for the export's date, time, sender and message format (check both the Android and iOS export formats)                                                               | one hint per message: sender, timestamp. The user maps which sender is the client at upload time |
| Screenshot (PNG, JPEG)      | 2 (cut first if late) | OCR (for example Tesseract through a Python wrapper, or a hosted OCR; check accuracy on WhatsApp screenshots)                                                                           | line confidence                                                                                  |
| Scanned PDF (no text layer) | 3                     | OCR per page                                                                                                                                                                            | page breaks, line confidence                                                                     |
| Voice note or audio file    | 2 (cut first if late) | Batch speech recognition through a provider API (for example Groq's hosted Whisper models, or the live-call STT provider's pre-recorded endpoint; check current model names and limits) | utterance boundaries, timestamps, confidence, speaker labels if diarization is available         |

### 3. Deliverables

1. `backend/extractor` (Python), with:
   - generated data models from `shared/contracts` JSON Schema (never edited by hand);
   - a Redpanda consumer for `source.created` that handles only file and audio kinds;
   - one extractor module per input type;
   - storage download through pre-signed internal URLs or the storage SDK with the service key;
   - writing `plain_text` and `extraction_meta` to the source through an **internal API endpoint** (preferred, keeps all writes in TypeScript services) or directly through the database with the internal role. Choose the internal endpoint unless latency forbids it, and record the choice.
   - emitting `source.extracted` (through the internal endpoint, which writes the outbox row) or `source.failed` with a reason code;
   - its own tests with sample files in `backend/extractor/tests/fixtures` (made by the team, never downloaded from the web).
2. **Internal API endpoint** in `backend/api`: "complete extraction". Service-to-service authentication uses a shared secret or signed service token, never a user token. It accepts plain text, structure hints and metadata, validates, updates the source and writes `source.extracted`, all in one transaction.
3. **Segmenter** in `shared/core/src/segmenter`:
   - reuses v1's cleaning, normalisation and sentence indexer;
   - respects structure hints: never merges across a page, message or utterance boundary;
   - carries the speaker, timestamps and confidence onto segments;
   - assigns positions;
   - computes `start_in_source` and `end_in_source`;
   - pure function with exhaustive tests.
4. **Segmentation activity** in `backend/workers`:
   - triggered by the source router for text sources, and by `source.extracted` for others;
   - loads the source;
   - runs the segmenter and the v1 rules engine per segment;
   - stores segments and rule hits;
   - updates status to `ingested`;
   - writes `source.ingested`, all in one transaction.
5. **Speaker mapping:**
   - for chat exports, the upload screen asks "Which sender is the client?";
   - for audio files, the user picks "client only", "me only" or "both (speakers will be labelled unknown unless the provider separates them)";
   - stored on the source and used by the segmenter.
6. **Duplicate detection:** the content hash of the extracted plain text. A duplicate becomes `failed` with reason `DUPLICATE_OF` and the earlier source's id (`guard-multisource-spec.md` section 5).
7. **Failure handling:** reason codes and retry:

   | Reason code            | Meaning                                       |
   | ---------------------- | --------------------------------------------- |
   | `UNSUPPORTED_FILE`     | Type not supported                            |
   | `EMPTY_TEXT`           | Nothing readable found                        |
   | `TOO_LONG`             | Over the plain-text cap of 200,000 characters |
   | `OCR_FAILED`           | OCR could not read the image                  |
   | `TRANSCRIPTION_FAILED` | Speech recognition failed                     |
   | `PROVIDER_UNAVAILABLE` | External provider down                        |
   | `DUPLICATE_OF`         | Same content already in the project           |

   The API's "retry failed source" republishes `source.created` with a new event id.

### 4. Detailed steps

#### Step 1. Contracts and generation (06:00–07:00)

1. Add the extractor message shapes to `shared/contracts/src/v2/extractor`: the extraction request (from the event), the completion request (to the internal endpoint) and the structure hints. The hints are boundaries as character positions in the plain text, plus a speaker, a time range and a confidence per hinted unit.
2. Export JSON Schema, generate the Python models, and commit both. CI staleness check.

#### Step 2. Segmenter (06:30–10:00)

Write the tests first. Cases:

- plain text: identical segments to the v1 sentence indexer (reuse v1 tests);
- page hints: no segment crosses a page boundary;
- chat hints: one message is never merged with the next, and a long message is split into sentences, all with the message's sender and timestamp;
- utterance hints: one segment per utterance unless an utterance contains several sentences; timestamps are split proportionally only if the provider gives no word times (record the method used in `extraction_meta`);
- confidence: a segment's confidence is the minimum of the units it covers;
- positions: every segment's text equals the plain text between its source positions;
- emoji and Indic script positions, as in v1.

#### Step 3. Python extractor (07:00–15:00)

1. Project setup with the chosen dependency manager; lint (Ruff) and test (pytest) tasks wired into the task runner.
2. A consumer loop on `br.sources` with its own consumer group. Handles `source.created` for file, voice_note and email kinds only; acknowledges others without action.
3. **Idempotency:** before extracting, call the internal endpoint's "begin extraction" (sets `extracting` only if the status is `pending`). If not pending, skip.
4. **Extractors:**
   - **PDF:** text per page, page boundaries as hints. If the text layer is empty or nearly empty, mark for OCR (Round 3) or fail with `EMPTY_TEXT` (Round 2).
   - **DOCX:** paragraphs and list items in order, with boundaries.
   - **EML:** text body (fall back to HTML converted to text). Strip quoted earlier messages where the email marks them; keep the sender and date as metadata.
   - **WhatsApp export:**
     - parse lines into messages;
     - join multi-line messages;
     - skip system lines ("Messages and calls are end-to-end encrypted", "image omitted");
     - attach sender and timestamp;
     - attach the speaker using the mapping chosen at upload.
   - **Screenshot OCR:**
     - image preprocessing (grayscale, scale up, threshold) as the OCR library recommends;
     - lines with confidence;
     - a confidence scale normalised to 0–1, with the provider recorded.
   - **Audio:**
     - upload to the speech recognition provider;
     - receive utterances with timestamps and confidence;
     - attach speakers if diarization is available, else the upload-time mapping or `unknown`;
     - delete the audio from storage after success unless the workspace keeps call audio (ADR-012).
5. **Completion:** call the internal endpoint with the plain text, hints and metadata (provider, model, page count, language guess, confidence summary).
6. **Failure:** call the endpoint with the reason code. Never leave a source in `extracting` forever: a scheduled sweep (Phase 13's scheduler) fails sources stuck for over 15 minutes with `PROVIDER_UNAVAILABLE`.
7. **Tests:** one fixture per input type, created by the team (a short PDF, a DOCX, an EML, a chat export written by the team, a screenshot of a mock chat, a 20-second recorded voice note). Provider calls are mocked in tests; one live check script is excluded from CI.

#### Step 4. Segmentation activity (10:00–15:00)

1. **Triggered** from the source router consumer (text kinds) and a new consumer on `source.extracted`.
2. **In one transaction:**
   - lock the source row;
   - skip if already `ingested`;
   - run the segmenter;
   - insert segments;
   - run the v1 rules engine per segment and insert rule hits with segment-relative spans;
   - update the source status;
   - write `source.ingested`.
3. **Performance:** a 200,000-character source must segment and rule-check in under 2 seconds. Measure it in a test with a generous CI margin.

#### Step 5. Upload user experience hooks (14:00–18:00)

These provide the data; the UI itself is built in Phase 13:

- the upload request includes the kind, the client sender name for chat exports, and the speaker mapping for audio;
- the source list endpoint returns status and failure reason for live progress (pending, extracting, segmenting, ingested, failed).

#### Step 6. End-to-end check (18:00–20:00)

With the local platform:

1. upload each fixture through the API;
2. watch the events in Redpanda Console;
3. check segments and rule hits in Studio;
4. confirm `source.ingested` for each.

Record the timings.

### 5. Behaviour specifications

| Input                             | Expected                                                                    |
| --------------------------------- | --------------------------------------------------------------------------- |
| Message text                      | Segments identical to v1 sentences; `source.ingested` within about a second |
| PDF with two pages                | Segments never cross the page break                                         |
| WhatsApp export, client = "Meera" | Meera's messages `client`, others `you`, system lines skipped               |
| Screenshot with blurry text       | Segments with low confidence; G10 limits them later                         |
| Voice note, provider down         | Source `failed`, `PROVIDER_UNAVAILABLE`, retry button works                 |
| Same PDF uploaded twice           | Second `failed`, `DUPLICATE_OF`                                             |
| Extractor crashes mid-file        | Sweep fails the source after 15 minutes; retry works                        |

### 6. Acceptance criteria

- [ ] All Round 2 input types ingest end to end locally, apart from any cut by the Sat 20:00 checkpoint, which must be recorded.
- [ ] Segmenter tests pass, including the v1 sentence-equivalence tests.
- [ ] Python models are generated from contracts and the staleness check passes.
- [ ] Every failure path has a reason code and a working retry.
- [ ] Audio is deleted after transcription by default.

### 7. Pitfalls

- **Segmenting in Python.** Never. Python extracts; TypeScript segments (ADR-008).
- **Losing positions** when stripping quoted email replies. Strip before producing `plain_text`, so all positions refer to the stored plain text.
- **Chat export formats** differ by platform and locale (date formats, separators). Test both, and fail clearly with `UNSUPPORTED_FILE` rather than producing wrong speakers.
- **Confidence scales** differ by provider. Normalise, and record the provider.

### 8. Exit gate

`phase-11-part-2` tagged: text, PDF, DOCX, EML and chat-export sources become segments with rule hits and `source.ingested`. OCR and audio are working, or recorded as cut, with the reason.

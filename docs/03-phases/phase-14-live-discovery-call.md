[← v2 phase plan](README-v2.md)

# Phase 14 — Live Discovery-Call Coach (Round 3 improvement 1)

> **Before you start:** read the [handover](handover-after-phase-10.md). It gives the folder layout, how to add code, and what Phases 9 and 10 built differently. No phase tags exist, so do not wait for one.

|                |                                                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **Branch**     | `phase-14-live-discovery-call`                                                                                                        |
| **Window**     | Sun 13 Dec 12:00 → Tue 15 Dec 20:00 IST                                                                                               |
| **Depends on** | Phases 12 and 13                                                                                                                      |
| **Unblocks**   | Phase 16 (call metrics and release)                                                                                                   |
| **Specs**      | `ARCHITECTURE-v2.md` section 8 and 6.3; `decisions-v2.md` ADR-006; `guard-multisource-spec.md` G8–G10; `data-model-v2.md` section 2.7 |

## 1. Goal

During a real client call, in any meeting tool running in a browser tab, BriefReady:

- transcribes both sides **separately** (you on the microphone, the client from the meeting tab);
- extracts findings from the conversation every few seconds;
- verifies them with the guard, including the speaker and assent rules;
- updates a **decision radar** live;
- suggests the next most important question to ask;
- notices when you asked it;
- after the call, produces a verified recap, the remaining questions, and a portal link draft, all waiting for approval.

## 2. What judges should see (the demo script this phase must support)

1. Open a project, choose "Start call", confirm consent, and share the meeting tab with audio.
2. Two caption lanes ("You" and "Client") scroll in real time.
3. The decision radar's tiles turn amber and green as the client speaks. Each green tile shows the quote and its timestamp.
4. The coach card shows "Ask next: Who will approve the final design?". When you ask it, the card ticks and moves on.
5. The client says "Yeah, 50k is fine" after you proposed 50k, and the budget turns green with "agreed on call".
6. End the call: the recap and remaining questions appear as drafts, and the item history shows the call as the source.

## 3. Deliverables

1. **Browser capture** (web app, call screen):
   - microphone capture through the media devices API;
   - meeting-tab capture by sharing a browser tab with audio (supported in Chromium browsers; check the current support for each browser and OS, and show a clear message where unsupported);
   - an audio worklet per channel converting to the STT provider's expected format (typically 16 kHz mono 16-bit PCM; confirm), sending frames of about 100 ms;
   - one WebSocket to `backend/realtime` carrying both channels, tagged, with a short-lived call ticket;
   - level meters per channel, so the user knows both channels work;
   - mute per channel;
   - local buffering during reconnects (up to 10 s).
2. **Consent step:**
   - a modal before capture explains that the client must agree to transcription;
   - the user confirms;
   - the consent time is stored on the Call;
   - capture cannot start without it (database check constraint from Phase 10).

   An optional line for the user to read aloud is offered.

3. **STT bridge** (`backend/realtime/src/call`):
   - an adapter interface with one primary and one backup streaming provider (choose from `ARCHITECTURE-v2.md` section 8.5, check current APIs, prices and free credits, and record the choice);
   - one streaming session per channel;
   - interim results pushed to the browser as captions only, never stored;
   - final results become segments in the channel's Source (kind `call_channel`, speaker from the channel), with timestamps and confidence;
   - writes `call.segment.final` (outbox) and hands the segment to the live coach in-process.
4. **Live coach graph** (`backend/agents`), run in-process by the realtime gateway for latency, with results persisted through the same core functions:

   | Node           | Trigger                                                | Does                                                                                                                                                     |
   | -------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | Window builder | every final segment                                    | rolling window of the last 12 segments from both channels plus the open-slot list                                                                        |
   | Live extractor | every 3 client segments or 15 s, whichever comes first | proposes findings citing window segment numbers (fast tier)                                                                                              |
   | Guard          | after extraction                                       | G1, G7, G8, G9 (assent within 15 s), G10, G2, G3, scoped to the call sources                                                                             |
   | Radar updater  | after guard                                            | tile states per active slot, with the newest evidence quote and timestamp                                                                                |
   | Coach          | after radar update                                     | highest-ranked open question not yet suggested in the last 60 s; optional rephrase for speaking (fast tier, at most 20 words, code checks no new claims) |
   | Asked detector | each "you" segment                                     | matches the suggestion by key terms (code), falls back to a fast-tier yes or no check; marks the question `asked_on_call`                                |

5. **Persistence during the call:**
   - live findings are written as item versions with `changed_by = agent`, cause = the segment event;
   - questions marked asked;
   - everything visible to other workspace members live.
6. **Wrap-up workflow** (Temporal, on `call.ended`):
   - closes the STT sessions;
   - runs the full analysis graph (Phase 12) over both call sources, to catch anything the windowed pass missed;
   - creates drafts for approval: a recap email to the client (verified facts only, each with its timestamp) and a portal link for the remaining Ask-first questions;
   - computes latency statistics for the call (p50 and p95 speech-to-radar) and stores them on the Call;
   - deletes call audio if any was kept, unless the workspace keeps it.
7. **Call screen** (web):
   - two caption lanes;
   - the decision radar (all active slots as tiles: grey Missing, amber Unclear, green Confirmed, violet "agreed on call");
   - the coach card;
   - a "catching up" indicator when the queue lags;
   - an end-call button;
   - keyboard accessible, with a live region announcing confirmations ("Deadline confirmed: 20 December").
8. **Fallbacks** (each visible on screen):
   - primary STT fails: switch to the backup provider;
   - both fail: record locally in the browser, upload at the end as a voice note (Phase 11 path);
   - LLM circuit open: captions and segments continue, extraction resumes when the circuit closes, and the wrap-up catches up;
   - tab audio not supported: microphone-only mode with speaker `unknown`, where G8 keeps everything at most Unclear unless assent applies.
9. **Replay test harness** in `tooling/testing`:
   - pre-recorded two-channel audio fixtures (recorded by the team, with consent, scripted conversations) streamed at real-time speed through the gateway;
   - asserts the final radar state and measures latency.

## 4. Detailed steps

### Step 1. Spike and choices (Sun 12:00–18:00)

1. Prove tab-audio capture plus microphone in the team's browsers, with two meeting tools (for example Google Meet and Zoom web). Record what works.
2. Prove one streaming STT provider end to end with a 2-minute recording:
   - latency to final results;
   - accuracy on Indian English;
   - code-mixed speech;
   - confidence output.

   Repeat for the backup. Record the results in `docs/evaluation.md` as a spike, not as final metrics.

3. Choose the providers and record them in `docs/disclosures.md`.

### Step 2. Call service and capture (Sun 18:00 → Mon 12:00)

1. API services:
   - start call (creates the Call, two Sources and a call ticket, after consent);
   - end call;
   - get call.
2. Realtime gateway call endpoint:
   - validates the ticket;
   - opens the STT sessions;
   - routes frames by channel;
   - applies back-pressure: if a provider is slow, drop interim results first, never final audio.
3. Browser capture, worklets, meters, mute, reconnect buffering.

### Step 3. Segments and live coach (Mon 10:00 → Tue 10:00)

1. The segment writer converts final results into segments with speaker, timestamps and confidence, then writes the outbox event.
2. Live coach graph nodes as in the table. The fast-tier prompts are short, and include only the window and the open slots.
3. Guard calls the multi-source rules scoped to the call sources plus existing project items (for reconciliation).
4. Radar diffs are pushed through the realtime push path (Phase 13) as tiny inline payloads.

### Step 4. Wrap-up and screen polish (Tue 08:00–18:00)

1. Wrap-up workflow and drafts.
2. Call screen design, following the v1 design tokens; reduced-motion support.
3. Latency statistics shown in the call summary and stored.

### Step 5. Replay tests and the demo (Tue 14:00–20:00)

1. Record three scripted calls (two team members playing freelancer and client) covering:
   - a clear budget;
   - a vague deadline later clarified;
   - an assent case;
   - a hedged assent;
   - the freelancer stating a feature the client never agreed to.
2. Write the expected radar outcomes, and run the replay tests.
3. Rehearse the demo script in section 2 on two machines.

## 5. Behaviour specifications

| Situation                                                                  | Expected                                                                  |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Client says "We need it live by 20 December"                               | Deadline green within the latency target; quote and timestamp on the tile |
| You say "So budget around 50k?", client says "Yeah, 50k is fine" 3 s later | Budget violet "agreed on call", both spans stored                         |
| Client says "maybe around 50"                                              | Budget amber, "Client did not clearly agree"                              |
| You say "we'll add a blog", client says nothing                            | No change (G8 removes your statement)                                     |
| Coach suggests the approver question; you ask it                           | Card ticks; question `asked_on_call`                                      |
| STT provider drops                                                         | Backup takes over within a few seconds; banner shows the switch           |
| Browser without tab-audio support                                          | Microphone-only mode with an explanation                                  |
| Call ended                                                                 | Recap and portal drafts in approvals; latency statistics stored           |

## 6. Acceptance criteria

- [ ] A live call in the team's chosen meeting tool produces two caption lanes and a working radar.
- [ ] The replay tests pass on the three scripted calls, including assent and hedge cases.
- [ ] Measured p50 and p95 speech-to-radar latency are recorded for the replay set. No target is claimed beyond what was measured.
- [ ] Consent is enforced by the database and shown in the call record.
- [ ] Every fallback in deliverable 8 is demonstrated.
- [ ] Nothing reaches the client without approval.

## 7. Pitfalls

- **Echo and cross-talk.** Your microphone may pick up the client's audio from speakers. Recommend headphones in the call screen. The guard's speaker rules prevent the worst case: your channel's copy of client words is speaker `you` and cannot confirm anything.
- **Cost.** Streaming STT is billed by the minute. Show a running estimate in the call screen, from the configured price, labelled as an estimate.
- **Over-calling the LLM.** Batch by 3 client segments or 15 s; never per word.
- **Privacy.** Transcripts are client data. Retention settings apply, audio is deleted by default, and consent is mandatory.

## 8. Exit gate

`phase-14` tagged: the demo script runs on a real call, the replay tests pass, and the latency figures are measured and published on the Trust page (Phase 16).

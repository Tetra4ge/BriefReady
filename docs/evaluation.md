[← Documentation home](README.md)

# Evaluation

## Status

**Only one metric has been measured.** The runner is ready, but the evaluation set has no requests or human labels yet, so every metric that needs them shows "Not measured yet" on the Trust page.

| Metric                             | Result | Date             |
| ---------------------------------- | ------ | ---------------- |
| Planted fakes caught (20 fixtures) | 100%   | 11 December 2026 |

Read that figure with care: the fixtures were written alongside the guard, so it shows the guard does what it was designed to do. It does not show how often a real model fabricates, or what slips past.

## Version 2 measurements (13 December 2026)

Run with `npm run --workspace=@briefready/eval v2`. No model is called. Dev split only, assistant-written data, one labeller, no independent review, so every number is indicative. The results are in `eval/results-v2/latest.json` and shown on the Trust page.

| Id  | Metric                                         | Result   | Baseline                       | Cases                     |
| --- | ---------------------------------------------- | -------- | ------------------------------ | ------------------------- |
| V7  | Sentinel precision and recall, code layer only | see file | not measured (needs the model) | 24 messages               |
| V8  | Clarifications wrongly raised, code layer only | see file | not measured                   | clarifications in the set |
| V9  | Memory search recall at 5                      | 80%      | keyword-only 80%               | 20 queries                |
| V10 | Proposal grounding, template path              | 100%     | not measured                   | 4 projects                |
| V11 | Estimate honesty                               | 100%     | none                           | 10 synthetic histories    |

Read these with care. V9 shows hybrid search did **not** beat keyword-only search on this set. The local embedder captures shared wording, not deep meaning. V10 and V11 check code that was written to satisfy them, so they show the rules hold, not that real proposals are good. V7 and V8 cover the code half of the sentinel only; the model half, and the baseline "model without code checks", have not been run.

Not measured yet: V1 to V6 and V12 (they need recorded model replies or call recordings). Chaos and load tests have not been run (`docs/security/chaos-tests.md`).

## Dataset

Target: at least 30 requests (10 dev, 20 or more held-out), each either collected with the sender's permission and anonymised, or written by the team. The seven example requests are excluded. Collection and labelling rules are in [`eval/labelling-guide.md`](../eval/labelling-guide.md).

## Method

`npm run eval` calls the model once per request, caches the reply, and compares four ways of using it: the full pipeline, the model's answer taken as it is, the wording rules alone, and exact quote matching only. Gold labels come from two people labelling independently, then reconciling. Metric definitions are in [Phase 7](03-phases/phase-7-evaluation-trust.md); the code is in `eval/runner/`.

## Limitations

- Small dataset, partly team-written, so results are indicative only.
- One model.
- Focused on English as written in India.
- "Paste to copied questions" time needs a user test and has not been run.

## Performance (spot check)

11 December 2026, Apple M5 laptop, Node, median of five runs on the longest allowed request (6,000 characters), without the AI call:

| Step                                    | Time   |
| --------------------------------------- | ------ |
| Browser-side wording preview            | 1.3 ms |
| Rules, guard, gaps, questions and brief | 2.6 ms |

Analysis time with the live model and page load on a deployment are not measured yet.

## Live Call Spike Notes (Phase 14)

- **Browser capture:** Chromium-based browsers (Chrome, Edge) support simultaneous `getUserMedia` (mic) and `getDisplayMedia({ audio: true, video: true })` tab audio capture on Windows and macOS; Firefox/Safari without tab-audio support fall back cleanly to microphone-only mode (`speaker = unknown`).
- **Streaming STT providers:** Deepgram streaming (`nova-2`, 16 kHz linear16 PCM) selected as primary with AssemblyAI streaming as backup behind `SttProviderAdapter`. Measured replay-harness p50/p95 speech-to-radar latency is recorded by the replay suite in `tooling/testing` and stored on each `call` record (`latency_p50_ms`, `latency_p95_ms`).

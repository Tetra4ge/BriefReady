import type { Prompt, SlotId } from "@briefready/contracts";
import type { CoachSuggestion, RadarTile } from "@briefready/contracts/v2";
import { unsupportedClaim } from "@briefready/core/guard/claims";
import {
  guardSourceFindings,
  reconcileProjectItems,
  type ExistingProjectItem,
  type GuardSegment,
  type GuardSourceContext,
  type ProposedFinding,
  type ReconciledItemTransition,
} from "@briefready/core/guard-v2";
import type { AccountingRecord, createLlmGateway } from "@briefready/llm";
import { z } from "zod";

export const CALL_WINDOW_SIZE = 12;
export const EXTRACT_BATCH_CLIENT_SEGMENTS = 3;
export const EXTRACT_INTERVAL_MS = 15_000;
export const COACH_COOLDOWN_MS = 60_000;

type Gateway = ReturnType<typeof createLlmGateway>;

export type LiveCallQuestion = {
  id: string;
  slot: string | null;
  text: string;
  why: string;
  tier: string;
  status: string;
  position: number;
  score: number;
};

export type LiveCoachState = {
  lastExtractedAtMs: number;
  clientSegmentsSinceLastExtract: number;
  lastSuggestedAtByQuestionId: Record<string, number>;
  activeSuggestion: CoachSuggestion | null;
};

export type LiveCoachInput = {
  callId: string;
  projectId: string;
  clientName?: string | null;
  allSegments: GuardSegment[];
  latestSegment: GuardSegment;
  existingItems: ExistingProjectItem[];
  activeSlots: SlotId[];
  questions: LiveCallQuestion[];
  isBriefSigned: boolean;
  state: LiveCoachState;
  nowMs?: number;
  forceExtract?: boolean;
};

export type LiveCoachOutput = {
  windowSegments: GuardSegment[];
  openSlots: SlotId[];
  extracted: boolean;
  degraded: boolean;
  catchingUp: boolean;
  transitions: ReconciledItemTransition[];
  radarTiles: RadarTile[];
  suggestion: CoachSuggestion | null;
  askedQuestionId: string | null;
  nextState: LiveCoachState;
  accounting: AccountingRecord[];
};

const LiveExtractSchema = {
  type: "object",
  additionalProperties: false,
  required: ["findings"],
  properties: {
    findings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["slot", "label", "summary", "reason", "quotes"],
        properties: {
          slot: { type: "string" },
          label: { type: "string", enum: ["confirmed", "unclear"] },
          summary: { type: "string" },
          reason: { type: "string" },
          quotes: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["segmentId", "quote"],
              properties: {
                segmentId: { type: "string" },
                quote: { type: "string" },
              },
            },
          },
        },
      },
    },
  },
} as const;

const LiveExtractResponse = z.object({
  findings: z.array(
    z.object({
      slot: z.string(),
      label: z.enum(["confirmed", "unclear"]),
      summary: z.string(),
      reason: z.string(),
      quotes: z.array(
        z.object({
          segmentId: z.string(),
          quote: z.string(),
        }),
      ),
    }),
  ),
});

const CoachPhraseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["spokenPrompt"],
  properties: {
    spokenPrompt: { type: "string" },
  },
} as const;

const CoachPhraseResponse = z.object({
  spokenPrompt: z.string().min(1).max(300),
});

const AskedDetectSchema = {
  type: "object",
  additionalProperties: false,
  required: ["asked"],
  properties: {
    asked: { type: "boolean" },
  },
} as const;

const AskedDetectResponse = z.object({
  asked: z.boolean(),
});

const STOPWORDS = new Set([
  "a",
  "an",
  "the",
  "is",
  "are",
  "was",
  "were",
  "will",
  "would",
  "could",
  "should",
  "can",
  "do",
  "does",
  "did",
  "to",
  "of",
  "in",
  "on",
  "for",
  "with",
  "at",
  "by",
  "from",
  "who",
  "what",
  "when",
  "where",
  "which",
  "how",
  "we",
  "you",
  "your",
  "our",
  "this",
  "that",
  "it",
  "be",
  "have",
  "has",
  "need",
]);

export function createInitialLiveCoachState(
  nowMs = Date.now(),
): LiveCoachState {
  return {
    lastExtractedAtMs: nowMs,
    clientSegmentsSinceLastExtract: 0,
    lastSuggestedAtByQuestionId: {},
    activeSuggestion: null,
  };
}

/**
 * Node 1: Window builder.
 * Keeps the latest 12 segments in chronological order across both channels
 * plus the currently open (missing/unclear) slots.
 */
export function buildCallWindow(
  allSegments: GuardSegment[],
  existingItems: ExistingProjectItem[],
  activeSlots: SlotId[],
): { windowSegments: GuardSegment[]; openSlots: SlotId[] } {
  const sorted = [...allSegments].sort((a, b) => {
    const aMs = a.startedMs ?? 0;
    const bMs = b.startedMs ?? 0;
    if (aMs !== bMs) return aMs - bMs;
    return a.position - b.position;
  });
  const windowSegments = sorted.slice(-CALL_WINDOW_SIZE);

  const bySlot = new Map(existingItems.map((item) => [item.slot, item]));
  const openSlots = activeSlots.filter((slot) => {
    const item = bySlot.get(slot);
    return !item || item.label === "missing" || item.label === "unclear";
  });

  return { windowSegments, openSlots };
}

export function shouldTriggerLiveExtraction(
  state: LiveCoachState,
  nowMs: number,
  forceExtract = false,
): boolean {
  if (forceExtract) return true;
  if (state.clientSegmentsSinceLastExtract >= EXTRACT_BATCH_CLIENT_SEGMENTS) {
    return true;
  }
  if (
    state.clientSegmentsSinceLastExtract > 0 &&
    nowMs - state.lastExtractedAtMs >= EXTRACT_INTERVAL_MS
  ) {
    return true;
  }
  return false;
}

function buildLiveExtractPrompt(input: {
  windowSegments: GuardSegment[];
  openSlots: SlotId[];
  existingItems: ExistingProjectItem[];
}): Prompt {
  const transcript = input.windowSegments
    .map(
      (s) =>
        `[${s.id} | speaker=${s.speaker} | ${s.startedMs ?? 0}ms] ${s.text}`,
    )
    .join("\n");

  const existing = input.existingItems
    .filter((i) => i.label !== "missing")
    .map((i) => `- ${i.slot}: [${i.label}] ${i.summary}`)
    .join("\n");

  return {
    system: [
      "You extract requirements from a live discovery call transcript window.",
      "Rules:",
      "1. Only use slot IDs from the open/active slot list.",
      "2. Only quote exact contiguous substrings from the numbered transcript segments, citing segmentId.",
      "3. If the freelancer ('you') proposes a concrete value and the 'client' agrees right after, cite the 'you' segmentId so the guard can verify assent.",
      "4. Never invent values not spoken in the transcript.",
    ].join("\n"),
    user: [
      `Target slots: ${input.openSlots.join(", ")}`,
      existing ? `Current items:\n${existing}` : "Current items: none",
      `<window>\n${transcript}\n</window>`,
    ].join("\n\n"),
    schema: LiveExtractSchema,
  };
}

function keyTerms(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Computes Decision Radar tile states from existing items, current transitions,
 * and segment timestamps.
 */
export function buildRadarTiles(input: {
  activeSlots: SlotId[];
  existingItems: ExistingProjectItem[];
  transitions: ReconciledItemTransition[];
  segments: GuardSegment[];
}): RadarTile[] {
  const segById = new Map(input.segments.map((s) => [s.id, s]));
  const existingBySlot = new Map(input.existingItems.map((i) => [i.slot, i]));
  const transitionBySlot = new Map(input.transitions.map((t) => [t.slot, t]));

  return input.activeSlots.map((slot) => {
    const tr = transitionBySlot.get(slot);
    if (tr) {
      const latestEv =
        [...tr.addEvidence]
          .reverse()
          .find((e) => e.role === "assent" || e.speaker === "client") ??
        tr.addEvidence[tr.addEvidence.length - 1];
      const seg = latestEv ? segById.get(latestEv.segmentId) : undefined;
      const isAgreed =
        tr.newLabel === "confirmed" &&
        (tr.reason.toLowerCase().includes("agreed on call") ||
          tr.addEvidence.some((e) => e.role === "assent"));
      return {
        slot,
        state: isAgreed
          ? "agreed_on_call"
          : tr.newLabel === "confirmed"
            ? "confirmed"
            : tr.newLabel === "unclear"
              ? "unclear"
              : "missing",
        summary: tr.summary,
        reason: tr.reason,
        quote: latestEv?.quote ?? null,
        timestampMs: seg?.startedMs ?? null,
      };
    }

    const existing = existingBySlot.get(slot);
    if (!existing || existing.label === "missing") {
      return {
        slot,
        state: "missing",
        summary: "To be confirmed",
        reason: "Not stated yet",
        quote: null,
        timestampMs: null,
      };
    }

    const latestEv = existing.evidence[existing.evidence.length - 1];
    const seg = latestEv ? segById.get(latestEv.segmentId) : undefined;
    const isAgreed =
      existing.label === "confirmed" &&
      (existing.reason.toLowerCase().includes("agreed on call") ||
        existing.evidence.some((e) => e.role === "assent"));

    return {
      slot,
      state: isAgreed
        ? "agreed_on_call"
        : existing.label === "confirmed"
          ? "confirmed"
          : existing.label === "unclear"
            ? "unclear"
            : "missing",
      summary: existing.summary,
      reason: existing.reason,
      quote: latestEv?.quote ?? null,
      timestampMs: seg?.startedMs ?? null,
    };
  });
}

function selectNextCoachQuestion(
  questions: LiveCallQuestion[],
  lastSuggestedAtByQuestionId: Record<string, number>,
  nowMs: number,
  excludeQuestionId?: string | null,
): LiveCallQuestion | null {
  const eligible = questions
    .filter(
      (q) =>
        q.id !== excludeQuestionId &&
        (q.status === "draft" ||
          q.status === "approved" ||
          q.status === "sent"),
    )
    .filter((q) => {
      const last = lastSuggestedAtByQuestionId[q.id];
      return last === undefined || nowMs - last >= COACH_COOLDOWN_MS;
    })
    .sort((a, b) => a.position - b.position || b.score - a.score);

  return eligible[0] ?? null;
}

async function rephraseForSpeaking(
  question: LiveCallQuestion,
  gateway: Gateway,
): Promise<{ spokenPrompt: string; records: AccountingRecord[] }> {
  const original = question.text.trim();
  const prompt: Prompt = {
    system:
      "Rephrase this discovery question naturally for speaking aloud on a call in at most 20 words. Do not add any new numbers, dates, prices, or claims.",
    user: `Question: ${original}`,
    schema: CoachPhraseSchema,
  };

  const res = await gateway.callStructured({
    workload: "coach_phrase",
    prompt,
    schema: CoachPhraseResponse,
    redact: false,
  });

  if (!res.ok) {
    return { spokenPrompt: original, records: res.records };
  }

  const candidate = res.data.spokenPrompt.trim();
  const tooLong = wordCount(candidate) > 20;
  const newClaim = unsupportedClaim(candidate, original);
  if (tooLong || newClaim) {
    return { spokenPrompt: original, records: res.records };
  }

  return { spokenPrompt: candidate, records: res.records };
}

/**
 * Node 6: Asked detector.
 * Matches a "you" segment against the active coach question by key terms in code,
 * falling back to fast-tier yes/no check only on partial overlap.
 */
export async function detectAskedQuestion(
  youText: string,
  suggestion: CoachSuggestion | null,
  gateway: Gateway,
): Promise<{ asked: boolean; records: AccountingRecord[] }> {
  if (!suggestion || suggestion.asked) {
    return { asked: false, records: [] };
  }

  const spokenWords = new Set(keyTerms(youText));
  const questionTerms = [
    ...new Set([
      ...keyTerms(suggestion.text),
      ...keyTerms(suggestion.spokenPrompt),
    ]),
  ];

  if (questionTerms.length === 0) {
    return { asked: false, records: [] };
  }

  const hits = questionTerms.filter((t) => spokenWords.has(t)).length;
  const ratio = hits / questionTerms.length;

  if (ratio >= 0.5) {
    return { asked: true, records: [] };
  }

  if (ratio >= 0.25 && youText.includes("?")) {
    const prompt: Prompt = {
      system:
        "Answer whether the speaker asked the suggested discovery question. Respond strictly in JSON.",
      user: `Suggested question: "${suggestion.text}"\nSpeaker said: "${youText}"`,
      schema: AskedDetectSchema,
    };
    const res = await gateway.callStructured({
      workload: "asked_detect",
      prompt,
      schema: AskedDetectResponse,
      redact: false,
    });
    return { asked: res.ok ? res.data.asked : false, records: res.records };
  }

  return { asked: false, records: [] };
}

/**
 * Executes one cycle of the in-process Live Coach Graph for a newly finalized segment.
 */
export async function runLiveCoachStep(
  input: LiveCoachInput,
  gateway: Gateway,
): Promise<LiveCoachOutput> {
  const nowMs = input.nowMs ?? Date.now();
  const accounting: AccountingRecord[] = [];
  const nextState: LiveCoachState = {
    ...input.state,
    lastSuggestedAtByQuestionId: { ...input.state.lastSuggestedAtByQuestionId },
  };

  if (input.latestSegment.speaker === "client") {
    nextState.clientSegmentsSinceLastExtract += 1;
  }

  // 1. Window builder
  const { windowSegments, openSlots } = buildCallWindow(
    input.allSegments,
    input.existingItems,
    input.activeSlots,
  );

  // 2. Asked detector (runs on every "you" segment)
  let askedQuestionId: string | null = null;
  if (input.latestSegment.speaker === "you" && nextState.activeSuggestion) {
    const askedRes = await detectAskedQuestion(
      input.latestSegment.text,
      nextState.activeSuggestion,
      gateway,
    );
    accounting.push(...askedRes.records);
    if (askedRes.asked) {
      askedQuestionId = nextState.activeSuggestion.questionId;
      nextState.activeSuggestion = {
        ...nextState.activeSuggestion,
        asked: true,
      };
    }
  }

  // 3. Batched Live Extractor -> Guard -> Reconciler
  let extracted = false;
  let degraded = false;
  let transitions: ReconciledItemTransition[] = [];
  let updatedExistingItems = input.existingItems;

  const shouldExtract =
    openSlots.length > 0 &&
    shouldTriggerLiveExtraction(nextState, nowMs, input.forceExtract);

  if (shouldExtract) {
    const extRes = await gateway.callStructured({
      workload: "live_extract",
      prompt: buildLiveExtractPrompt({
        windowSegments,
        openSlots,
        existingItems: input.existingItems,
      }),
      schema: LiveExtractResponse,
      redact: true,
      clientName: input.clientName,
    });
    accounting.push(...extRes.records);

    if (extRes.ok) {
      extracted = true;
      nextState.lastExtractedAtMs = nowMs;
      nextState.clientSegmentsSinceLastExtract = 0;

      const slotSet = new Set<string>(input.activeSlots);
      const proposals: ProposedFinding[] = extRes.data.findings
        .filter((f) => slotSet.has(f.slot) && f.quotes.length > 0)
        .map((f) => ({
          slot: f.slot as SlotId,
          label: f.label,
          summary: f.summary,
          reason: f.reason,
          quotes: f.quotes,
        }));

      // Guard runs over chronological window of both channels so G8/G9 assent works
      const callSourceContext: GuardSourceContext = {
        id: input.callId,
        kind: "call_channel",
        author: "client",
        segments: windowSegments,
      };
      const guarded = guardSourceFindings(callSourceContext, proposals);
      const reconciled = reconcileProjectItems({
        currentItems: input.existingItems,
        verifiedFindings: guarded.findings,
        isBriefSigned: input.isBriefSigned,
      });
      transitions = reconciled.transitions;

      // Apply transitions in memory so radar & coach see the latest item labels
      const bySlot = new Map(updatedExistingItems.map((i) => [i.slot, i]));
      for (const tr of transitions) {
        bySlot.set(tr.slot, {
          id: tr.existingItemId ?? tr.slot,
          slot: tr.slot,
          label: tr.newLabel,
          summary: tr.summary,
          reason: tr.reason,
          evidence: tr.addEvidence,
        });
      }
      updatedExistingItems = [...bySlot.values()];
    } else {
      degraded = true;
    }
  }

  // 4. Radar updater
  const radarTiles = buildRadarTiles({
    activeSlots: input.activeSlots,
    existingItems: updatedExistingItems,
    transitions,
    segments: input.allSegments,
  });

  // 5. Coach (select next open question not suggested in last 60 s)
  const resolvedSlots = new Set(
    radarTiles
      .filter((t) => t.state === "confirmed" || t.state === "agreed_on_call")
      .map((t) => t.slot),
  );
  const remainingQuestions = input.questions.filter(
    (q) => q.id !== askedQuestionId && (!q.slot || !resolvedSlots.has(q.slot)),
  );

  let suggestion = nextState.activeSuggestion;
  const activeStillOpen =
    suggestion &&
    !suggestion.asked &&
    remainingQuestions.some((q) => q.id === suggestion!.questionId);

  if (!activeStillOpen) {
    const nextQ = selectNextCoachQuestion(
      remainingQuestions,
      nextState.lastSuggestedAtByQuestionId,
      nowMs,
      askedQuestionId,
    );
    if (nextQ) {
      const phrased = await rephraseForSpeaking(nextQ, gateway);
      accounting.push(...phrased.records);
      suggestion = {
        questionId: nextQ.id,
        slot: nextQ.slot,
        text: nextQ.text,
        spokenPrompt: phrased.spokenPrompt,
        why: nextQ.why,
        asked: false,
      };
      nextState.lastSuggestedAtByQuestionId[nextQ.id] = nowMs;
      nextState.activeSuggestion = suggestion;
    } else {
      suggestion = null;
      nextState.activeSuggestion = null;
    }
  }

  return {
    windowSegments,
    openSlots,
    extracted,
    degraded,
    catchingUp: degraded,
    transitions,
    radarTiles,
    suggestion,
    askedQuestionId,
    nextState,
    accounting,
  };
}

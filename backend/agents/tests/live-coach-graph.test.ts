import type { SlotId } from "@briefready/contracts";
import type { GuardSegment } from "@briefready/core/guard-v2";
import { createLlmGateway, type GatewayProvider } from "@briefready/llm";
import { describe, expect, it } from "vitest";
import {
  COACH_COOLDOWN_MS,
  createInitialLiveCoachState,
  runLiveCoachStep,
  type LiveCallQuestion,
} from "../src/live-coach-graph";

function makeProvider(
  respond: (system: string, user: string) => unknown,
): GatewayProvider {
  return {
    name: "openai/gpt-oss-20b",
    providerId: "test",
    async generate(prompt) {
      return JSON.stringify(respond(prompt.system, prompt.user));
    },
  };
}

const SLOTS: SlotId[] = ["budget", "deadline", "approver"];

const QUESTIONS: LiveCallQuestion[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    slot: "approver",
    text: "Who will approve the final design?",
    why: "Sign-off authority is unknown",
    tier: "ask_first",
    status: "draft",
    position: 0,
    score: 90,
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    slot: "deadline",
    text: "When do you need this live?",
    why: "Launch date is missing",
    tier: "ask_first",
    status: "draft",
    position: 1,
    score: 80,
  },
];

describe("live coach graph", () => {
  it("batches extraction every 3 client segments and confirms G9 assent ('agreed on call')", async () => {
    const seg1: GuardSegment = {
      id: "seg-you-1",
      position: 1,
      text: "So budget around 50k?",
      speaker: "you",
      startedMs: 1000,
      endedMs: 3000,
      confidence: 0.96,
    };
    const seg2: GuardSegment = {
      id: "seg-client-1",
      position: 1,
      text: "Yeah, 50k is fine",
      speaker: "client",
      startedMs: 5000,
      endedMs: 7000,
      confidence: 0.95,
    };
    const seg3: GuardSegment = {
      id: "seg-client-2",
      position: 2,
      text: "We want a clean website.",
      speaker: "client",
      startedMs: 8000,
      endedMs: 10000,
      confidence: 0.94,
    };
    const seg4: GuardSegment = {
      id: "seg-client-3",
      position: 3,
      text: "Need it live by 20 December.",
      speaker: "client",
      startedMs: 11000,
      endedMs: 13000,
      confidence: 0.96,
    };

    const gateway = createLlmGateway({
      primary: makeProvider((system) => {
        if (system.includes("Rephrase")) {
          return { spokenPrompt: "Who signs off on the final design?" };
        }
        return {
          findings: [
            {
              slot: "budget",
              label: "confirmed",
              summary: "50k",
              reason: "Proposed and agreed",
              quotes: [{ segmentId: "seg-you-1", quote: "50k" }],
            },
            {
              slot: "deadline",
              label: "confirmed",
              summary: "20 December",
              reason: "Client stated launch date",
              quotes: [{ segmentId: "seg-client-3", quote: "20 December" }],
            },
          ],
        };
      }),
    });

    // Segments 1 & 2 should not trigger batched extraction yet (<3 client segments, <15s)
    let state = createInitialLiveCoachState(1000);
    const step1 = await runLiveCoachStep(
      {
        callId: "call-1",
        projectId: "proj-1",
        allSegments: [seg1, seg2],
        latestSegment: seg2,
        existingItems: [],
        activeSlots: SLOTS,
        questions: QUESTIONS,
        isBriefSigned: false,
        state,
        nowMs: 7000,
      },
      gateway,
    );
    expect(step1.extracted).toBe(false);
    expect(step1.suggestion?.questionId).toBe(QUESTIONS[0]!.id);
    state = step1.nextState;

    // Segment 3 (2nd client segment)
    const step2 = await runLiveCoachStep(
      {
        callId: "call-1",
        projectId: "proj-1",
        allSegments: [seg1, seg2, seg3],
        latestSegment: seg3,
        existingItems: [],
        activeSlots: SLOTS,
        questions: QUESTIONS,
        isBriefSigned: false,
        state,
        nowMs: 10000,
      },
      gateway,
    );
    expect(step2.extracted).toBe(false);
    state = step2.nextState;

    // Segment 4 (3rd client segment) triggers extraction + G9 assent + deadline confirmation
    const step3 = await runLiveCoachStep(
      {
        callId: "call-1",
        projectId: "proj-1",
        allSegments: [seg1, seg2, seg3, seg4],
        latestSegment: seg4,
        existingItems: [],
        activeSlots: SLOTS,
        questions: QUESTIONS,
        isBriefSigned: false,
        state,
        nowMs: 13000,
      },
      gateway,
    );
    expect(step3.extracted).toBe(true);
    const budgetTile = step3.radarTiles.find((t) => t.slot === "budget");
    const deadlineTile = step3.radarTiles.find((t) => t.slot === "deadline");
    expect(budgetTile?.state).toBe("agreed_on_call");
    expect(budgetTile?.quote).toBe("Yeah, 50k is fine");
    expect(deadlineTile?.state).toBe("confirmed");
    expect(deadlineTile?.quote).toBe("20 December");
  });

  it("rejects coach rephrases that invent new numbers and enforces 60s cooldown + asked detection", async () => {
    const gateway = createLlmGateway({
      primary: makeProvider((system) => {
        if (system.includes("Rephrase")) {
          // Attempts to sneak in a fabricated claim "50k" -> guard must reject and keep original
          return { spokenPrompt: "Who approves the 50k final design?" };
        }
        return { findings: [] };
      }),
    });

    const initial = createInitialLiveCoachState(1000);
    const step1 = await runLiveCoachStep(
      {
        callId: "call-1",
        projectId: "proj-1",
        allSegments: [],
        latestSegment: {
          id: "s0",
          position: 1,
          text: "Hello",
          speaker: "client",
          startedMs: 500,
          endedMs: 900,
          confidence: 0.9,
        },
        existingItems: [],
        activeSlots: SLOTS,
        questions: QUESTIONS,
        isBriefSigned: false,
        state: initial,
        nowMs: 1000,
      },
      gateway,
    );

    expect(step1.suggestion?.spokenPrompt).toBe(
      "Who will approve the final design?",
    );

    // Freelancer asks the suggested question -> asked detector ticks it and moves to next question
    const youAsked: GuardSegment = {
      id: "s-you",
      position: 1,
      text: "Who will approve the final design on your team?",
      speaker: "you",
      startedMs: 2000,
      endedMs: 4000,
      confidence: 0.95,
    };

    const step2 = await runLiveCoachStep(
      {
        callId: "call-1",
        projectId: "proj-1",
        allSegments: [youAsked],
        latestSegment: youAsked,
        existingItems: [],
        activeSlots: SLOTS,
        questions: QUESTIONS,
        isBriefSigned: false,
        state: step1.nextState,
        nowMs: 4000,
      },
      gateway,
    );

    expect(step2.askedQuestionId).toBe(QUESTIONS[0]!.id);
    expect(step2.suggestion?.questionId).toBe(QUESTIONS[1]!.id);

    // Asking within 60s doesn't re-suggest Q1
    expect(step2.nextState.lastSuggestedAtByQuestionId[QUESTIONS[0]!.id]).toBe(
      1000,
    );
    expect(4000 - 1000).toBeLessThan(COACH_COOLDOWN_MS);
  });

  it("blocks unagreed 'you' claims via G8 and downgrades hedged assent via G9", async () => {
    const segYouBudget: GuardSegment = {
      id: "seg-y1",
      position: 1,
      text: "So budget is 40k?",
      speaker: "you",
      startedMs: 1000,
      endedMs: 3000,
      confidence: 0.95,
    };
    const segClientHedge: GuardSegment = {
      id: "seg-c1",
      position: 1,
      text: "Maybe around 40k",
      speaker: "client",
      startedMs: 5000,
      endedMs: 6500,
      confidence: 0.95,
    };
    const segYouBlog: GuardSegment = {
      id: "seg-y2",
      position: 2,
      text: "We'll add a blog.",
      speaker: "you",
      startedMs: 7000,
      endedMs: 9000,
      confidence: 0.95,
    };
    const segClientOther: GuardSegment = {
      id: "seg-c2",
      position: 2,
      text: "Let us talk about hosting next.",
      speaker: "client",
      startedMs: 10000,
      endedMs: 12000,
      confidence: 0.95,
    };

    const gateway = createLlmGateway({
      primary: makeProvider((system) => {
        if (system.includes("Rephrase")) {
          return { spokenPrompt: "Who approves the design?" };
        }
        return {
          findings: [
            {
              slot: "budget",
              label: "confirmed",
              summary: "40k",
              reason: "Proposed",
              quotes: [{ segmentId: "seg-y1", quote: "40k" }],
            },
            {
              slot: "scope",
              label: "confirmed",
              summary: "Add a blog",
              reason: "Mentioned",
              quotes: [{ segmentId: "seg-y2", quote: "add a blog" }],
            },
          ],
        };
      }),
    });

    const out = await runLiveCoachStep(
      {
        callId: "call-1",
        projectId: "proj-1",
        allSegments: [segYouBudget, segClientHedge, segYouBlog, segClientOther],
        latestSegment: segClientOther,
        existingItems: [],
        activeSlots: ["budget", "scope"] as SlotId[],
        questions: [],
        isBriefSigned: false,
        state: createInitialLiveCoachState(0),
        nowMs: 12000,
        forceExtract: true,
      },
      gateway,
    );

    const budgetTile = out.radarTiles.find((t) => t.slot === "budget");
    const scopeTile = out.radarTiles.find((t) => t.slot === "scope");
    expect(budgetTile?.state).toBe("unclear");
    expect(budgetTile?.reason).toBe("Client did not clearly agree");
    expect(scopeTile?.state).toBe("missing");
  });
});

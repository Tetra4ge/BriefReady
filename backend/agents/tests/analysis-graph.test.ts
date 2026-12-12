import { ProviderError } from "@briefready/contracts";
import { createLlmGateway, createScriptedProvider } from "@briefready/llm";
import { describe, expect, it } from "vitest";
import { runAnalysisGraph, type AnalysisInput } from "../src/index";

describe("analysis graph", () => {
  const baseInput: AnalysisInput = {
    projectId: "proj-1",
    clientName: "Meera",
    newSources: [
      {
        id: "src-1",
        kind: "message",
        author: "client",
        segments: [
          {
            id: "seg-1",
            position: 1,
            text: "Need a bakery website by 15 January 2027.",
            speaker: "client",
          },
        ],
      },
    ],
    existingItems: [],
    existingActiveSlots: [],
    existingProjectTypes: [],
    existingQuestions: [
      {
        id: "q-user",
        slot: "budget",
        text: "Custom user-edited budget question?",
        why: "User edited",
        tier: "ask_first",
        position: 0,
        userEdited: true,
      },
    ],
    isBriefSigned: false,
  };

  it("extracts, guards, reconciles, plans questions (keeping user-edited), and composes brief", async () => {
    const gateway = createLlmGateway({
      primary: createScriptedProvider([
        JSON.stringify({
          projectTypes: ["website"],
          sourceIntent: "new_request",
          language: "en",
        }),
        JSON.stringify({
          findings: [
            {
              slot: "deadline",
              label: "confirmed",
              summary: "Launch by 15 January 2027",
              reason: "Explicit date stated",
              quotes: [{ segmentId: "seg-1", quote: "by 15 January 2027" }],
            },
          ],
        }),
      ]),
    });

    const out = await runAnalysisGraph(baseInput, gateway);
    expect(out.degraded).toBe(false);
    expect(out.projectTypes).toContain("website");
    expect(out.transitions).toHaveLength(1);
    expect(out.transitions[0]).toMatchObject({
      rule: "R1",
      slot: "deadline",
      newLabel: "confirmed",
    });
    expect(out.briefSnapshot.fields["deadline"]).toBe(
      "Launch by 15 January 2027",
    );
    expect(out.briefSnapshot.fields["budget"]).toBe("To be confirmed");

    // User-edited question keeps its text and position
    const kept = out.questions.find((q) => q.existingId === "q-user");
    expect(kept?.text).toBe("Custom user-edited budget question?");
    expect(kept?.position).toBe(0);
    expect(kept?.userEdited).toBe(true);

    // Steps recorded for timeline
    expect(out.steps.length).toBeGreaterThanOrEqual(8);
    expect(out.modelCalls).toBe(2);
    expect(out.inputTokens).toBeGreaterThan(0);
  });

  it("runs degraded rules-only mode when the gateway is unavailable", async () => {
    const gateway = createLlmGateway({
      primary: createScriptedProvider([
        new ProviderError("unavailable"),
        new ProviderError("unavailable"),
      ]),
    });

    const out = await runAnalysisGraph(baseInput, gateway);
    expect(out.degraded).toBe(true);
    expect(out.degradedReason).toBeTruthy();
    expect(out.missingSlots.length).toBeGreaterThan(0);
    expect(out.questions.length).toBeGreaterThan(0);
    expect(out.steps.some((s) => s.node === "guard")).toBe(true);
  });

  it("reconciles follow-up contradiction into T4 tension", async () => {
    const gateway = createLlmGateway({
      primary: createScriptedProvider([
        JSON.stringify({
          projectTypes: ["website"],
          sourceIntent: "reply",
          language: "en",
        }),
        JSON.stringify({
          findings: [
            {
              slot: "deadline",
              label: "confirmed",
              summary: "Launch 25 December",
              reason: "Stated on call",
              quotes: [{ segmentId: "seg-2", quote: "launch 25 December" }],
            },
          ],
        }),
        JSON.stringify({
          classifications: [{ slot: "deadline", kind: "same" }],
        }),
      ]),
    });

    const out = await runAnalysisGraph(
      {
        ...baseInput,
        newSources: [
          {
            id: "src-2",
            kind: "call_channel",
            author: "client",
            segments: [
              {
                id: "seg-2",
                position: 1,
                text: "Let's launch 25 December.",
                speaker: "client",
              },
            ],
          },
        ],
        existingItems: [
          {
            id: "item-deadline",
            slot: "deadline",
            label: "confirmed",
            summary: "Launch 20 December",
            reason: "Earlier message",
            evidence: [
              {
                segmentId: "seg-1",
                quote: "20 December",
                startInSegment: 0,
                endInSegment: 11,
                matchMethod: "exact",
                role: "statement",
                speaker: "client",
                confidence: null,
              },
            ],
          },
        ],
      },
      gateway,
    );

    expect(out.transitions[0]).toMatchObject({
      rule: "R4",
      newLabel: "unclear",
    });
    expect(out.tensions).toHaveLength(1);
    expect(out.tensions[0]!.code).toBe("T4");
  });
});

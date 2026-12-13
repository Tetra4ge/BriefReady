import { describe, expect, it } from "vitest";
import { guardSourceFindings } from "../src/guard-v2/multisource";
import type { GuardSourceContext } from "../src/guard-v2/types";

const portalSource: GuardSourceContext = {
  id: "source-portal-1",
  kind: "portal_answer",
  author: "client",
  segments: [
    {
      id: "seg-q1",
      position: 0,
      text: "Question: Should we launch by 20 December 2026?",
      speaker: "system",
      confidence: 1,
    },
    {
      id: "seg-a1",
      position: 1,
      text: "Answer: 20 December 2026",
      speaker: "client",
      confidence: 1,
    },
    {
      id: "seg-q2",
      position: 2,
      text: "Question: How many revision rounds?",
      speaker: "system",
      confidence: 1,
    },
    {
      id: "seg-a2",
      position: 3,
      text: "Answer: not sure yet",
      speaker: "client",
      confidence: 1,
    },
  ],
};

describe("portal answer guard rules", () => {
  it("excludes system question segments from evidence via G7", () => {
    const result = guardSourceFindings(portalSource, [
      {
        slot: "deadline",
        label: "confirmed",
        summary: "Launch by 20 December 2026",
        reason: "Quoted from question",
        quotes: [
          {
            segmentId: "seg-q1",
            quote: "Should we launch by 20 December 2026?",
          },
        ],
      },
    ]);

    expect(result.findings).toHaveLength(0);
    expect(result.actions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          rule: "G7",
          action: "removed",
          note: "Not the client's words",
        }),
      ]),
    );
  });

  it("confirms explicit client portal answers", () => {
    const result = guardSourceFindings(portalSource, [
      {
        slot: "deadline",
        label: "confirmed",
        summary: "Launch by 20 December 2026",
        reason: "Client stated date",
        quotes: [{ segmentId: "seg-a1", quote: "20 December 2026" }],
      },
    ]);

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]?.label).toBe("confirmed");
  });

  it("keeps 'not sure yet' portal answers as Unclear", () => {
    const result = guardSourceFindings(portalSource, [
      {
        slot: "revisions",
        label: "confirmed",
        summary: "Revisions to be decided",
        reason: "Client answered",
        quotes: [{ segmentId: "seg-a2", quote: "not sure yet" }],
      },
    ]);

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]?.label).toBe("unclear");
    expect(result.findings[0]?.reason).toBe("Client not sure yet");
  });

  it("downgrades assent-only portal answers referencing question wording via G9", () => {
    const assentSource: GuardSourceContext = {
      id: "source-portal-2",
      kind: "portal_answer",
      author: "client",
      segments: [
        {
          id: "seg-qp",
          position: 0,
          text: "Question: Should we build 4 pages?",
          speaker: "system",
          confidence: 1,
        },
        {
          id: "seg-ap",
          position: 1,
          text: "Answer: Yes to the pages you listed",
          speaker: "client",
          confidence: 1,
        },
      ],
    };

    const result = guardSourceFindings(assentSource, [
      {
        slot: "pages",
        label: "confirmed",
        summary: "4 pages",
        reason: "Client agreed",
        quotes: [{ segmentId: "seg-ap", quote: "Yes to the pages you listed" }],
      },
    ]);

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]?.label).toBe("unclear");
    expect(result.findings[0]?.reason).toBe(
      "Client agreed to your wording; confirm the details",
    );
    expect(result.actions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rule: "G9", action: "downgraded" }),
      ]),
    );
  });
});

import type { AnalysisOutput } from "@briefready/agents";
import { describe, expect, it } from "vitest";
import { holdSignedSlots, sentinelFindings } from "../src/activities/sentinel";

const transition = (rule: string, slot: string) =>
  ({ rule, slot, newLabel: "confirmed", summary: "x" }) as never;
const output = (): AnalysisOutput =>
  ({
    transitions: [
      transition("R3", "deadline"),
      transition("R5", "deadline"),
      transition("R4", "features"),
      transition("R5", "budget"),
      transition("R1", "pages"),
    ],
    tensions: [
      { code: "T4", slot: "deadline" },
      { code: "T4", slot: "budget" },
    ],
    verifiedFindings: [
      {
        slot: "features",
        summary: "a blog",
        evidence: [{ segmentId: "seg-1", quote: "add a blog" }],
      },
      { slot: "deadline", summary: "no evidence", evidence: [] },
    ],
  }) as never;

describe("holdSignedSlots", () => {
  const held = holdSignedSlots(output(), new Set(["deadline", "features"]));

  it("keeps the evidence-only results (R3) on a signed field", () => {
    expect(held.transitions.map((t) => `${t.rule}:${t.slot}`)).toContain(
      "R3:deadline",
    );
  });

  it("drops results that would move a signed value (R4, R5)", () => {
    const left = held.transitions.map((t) => `${t.rule}:${t.slot}`);
    expect(left).not.toContain("R5:deadline");
    expect(left).not.toContain("R4:features");
  });

  it("leaves fields that were not signed alone", () => {
    const left = held.transitions.map((t) => `${t.rule}:${t.slot}`);
    expect(left).toContain("R5:budget");
    expect(left).toContain("R1:pages");
  });

  it("drops tensions on signed fields only", () => {
    expect(held.tensions.map((t) => t.slot)).toEqual(["budget"]);
  });
});

describe("sentinelFindings", () => {
  it("reads the client's whole message around the verified span", () => {
    const found = sentinelFindings(output(), [
      {
        id: "s",
        kind: "message",
        author: "client",
        segments: [
          {
            id: "seg-1",
            position: 0,
            text: "Can we also add a blog?",
            speaker: "client",
          },
        ],
      },
    ]);
    expect(found).toEqual([
      {
        slot: "features",
        summary: "a blog",
        quote: "Can we also add a blog?",
        evidenceRef: "0",
      },
    ]);
  });
});

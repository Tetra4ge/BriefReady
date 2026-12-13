import { createLlmGateway } from "@briefready/llm";
import { NO_ESTIMATE, type Estimate } from "@briefready/core/memory";
import { describe, expect, it, vi } from "vitest";
import { draftProposal, type ProposalInput } from "../src";

const items = [
  { id: "i1", slot: "goal", summary: "Take orders online" },
  { id: "i2", slot: "features", summary: "Online ordering; menu page" },
  { id: "i3", slot: "deadline", summary: "20 December 2026" },
  { id: "i4", slot: "budget", summary: "₹45,000" },
];
const base: ProposalInput = {
  projectTitle: "Bakery site",
  clientName: "Asha",
  items,
  notCovered: ["platforms"],
  standardTerms: ["50% upfront"],
  estimate: { kind: "none", reason: NO_ESTIMATE },
};

/** Planner returns `phases`; the writer returns `understanding`. */
const gatewayFor = (phases: unknown, understanding: string[]) => {
  let n = 0;
  return createLlmGateway({
    primary: {
      name: "mock",
      generate: vi.fn(async (prompt: { system: string }) =>
        JSON.stringify(
          prompt.system.includes("phases")
            ? { phases }
            : {
                understanding:
                  understanding[Math.min(n++, understanding.length - 1)],
              },
        ),
      ),
    },
  });
};

describe("draftProposal", () => {
  it("uses the model's phases and writing when they pass the checks", async () => {
    const out = await draftProposal(
      base,
      gatewayFor(
        [
          { title: "Foundation", itemIds: ["i1", "i2"] },
          { title: "Launch", itemIds: ["i3"] },
        ],
        ["Asha wants to take orders online and launch by 20 December 2026."],
      ),
    );
    expect(out.degraded).toBe(false);
    expect(out.phases.map((p) => p.title)).toEqual(["Foundation", "Launch"]);
    expect(out.understanding).toContain("take orders online");
  });

  it("every phase element is a confirmed item, and nothing is left out", async () => {
    const out = await draftProposal(
      base,
      gatewayFor(
        [{ title: "All", itemIds: ["i1", "made-up"] }],
        ["Asha wants orders online."],
      ),
    );
    const placed = out.phases.flatMap((p) => p.itemIds);
    expect(placed).not.toContain("made-up");
    expect([...placed].sort()).toEqual(["i1", "i2", "i3", "i4"]);
  });

  it("rejects an invented price, retries once, then falls back to the template", async () => {
    const generate = vi.fn(async (prompt: { system: string }) =>
      JSON.stringify(
        prompt.system.includes("phases")
          ? { phases: [] }
          : { understanding: "The fee is ₹60,000 all in." },
      ),
    );
    const out = await draftProposal(
      base,
      createLlmGateway({ primary: { name: "mock", generate } }),
    );
    expect(out.text).not.toContain("60,000");
    expect(out.understandingSource).toBe("template");
    const writerCalls = generate.mock.calls.filter(
      (c) => !(c[0] as { system: string }).system.includes("phases"),
    );
    expect(writerCalls).toHaveLength(2);
  });

  it("works with no model at all, from the template", async () => {
    const out = await draftProposal(base, null);
    expect(out.degraded).toBe(true);
    expect(out.text).toContain("Take orders online");
    expect(out.text).toContain("platforms");
    expect(out.text).toContain("50% upfront");
  });

  it("shows the estimate with its basis, or says there is none", async () => {
    const none = await draftProposal(base, null);
    expect(none.text).toContain(NO_ESTIMATE);
    const estimate: Estimate = {
      kind: "estimate",
      medianHours: 60,
      minHours: 50,
      maxHours: 70,
      basis: [
        { id: "p1", title: "Cafe site", similarity: 0.9, hours: 50 },
        { id: "p2", title: "Shop site", similarity: 0.8, hours: 60 },
        { id: "p3", title: "Deli site", similarity: 0.7, hours: 70 },
      ],
    };
    const some = await draftProposal({ ...base, estimate }, null);
    expect(some.text).toContain("60 hours");
    expect(some.text).toContain("50 to 70");
    expect(some.text).toContain("Cafe site");
  });

  it("states the confirmed deadline and nothing else as the timeline", async () => {
    const out = await draftProposal(base, null);
    expect(out.timeline).toBe("20 December 2026");
    const none = await draftProposal(
      { ...base, items: items.filter((i) => i.slot !== "deadline") },
      null,
    );
    expect(none.timeline).toBe("No deadline has been confirmed.");
  });
});

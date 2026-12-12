import { describe, expect, it, vi } from "vitest";

const state = {
  analyzeCalls: [] as { sourceIds: string[]; triggerEventId: string }[],
  queuedSignals: ["src-a", "src-b", "src-a"],
};

vi.mock("@temporalio/workflow", () => ({
  defineSignal: (name: string) => name,
  setHandler: (_sig: unknown, fn: (sourceId: string) => void) => {
    // Temporal delivers signalWithStart + buffered signals when handler registers
    for (const id of state.queuedSignals) fn(id);
    state.queuedSignals = [];
  },
  sleep: async () => {
    await Promise.resolve();
  },
  proxyActivities: () => ({
    analyzeSources: async (input: {
      sourceIds: string[];
      triggerEventId: string;
    }) => {
      state.analyzeCalls.push({
        sourceIds: input.sourceIds,
        triggerEventId: input.triggerEventId,
      });
    },
  }),
}));

describe("analysisStarterWorkflow", () => {
  it("debounces multiple sourceIngested signals into one batched activity call", async () => {
    const { analysisStarterWorkflow } = await import(
      "../src/workflows/analysis-starter"
    );

    await analysisStarterWorkflow({
      workspaceId: "ws-1",
      projectId: "proj-1",
      triggerEventId: "evt-1",
      debounceMs: 3000,
    });

    expect(state.analyzeCalls).toHaveLength(1);
    expect(state.analyzeCalls[0]!.sourceIds).toEqual(["src-a", "src-b"]);
  });
});

import { describe, expect, it, vi } from "vitest";
import {
  buildCallRecapEmail,
  computePercentiles,
  formatTimestampMs,
} from "../src/activities/call-wrap-up";

const order: string[] = [];

vi.mock("@temporalio/workflow", () => ({
  proxyActivities: () => ({
    runWrapUpAnalysis: async () => {
      order.push("analyze");
    },
    computeAndStoreLatency: async () => {
      order.push("latency");
      return { p50: 800, p95: 1900 };
    },
    createWrapUpApprovalDrafts: async () => {
      order.push("drafts");
      return { recapApprovalId: "app-1", portalApprovalId: "app-2" };
    },
    cleanupCallAudio: async () => {
      order.push("cleanup");
      return { deletedCount: 1 };
    },
  }),
}));

describe("call wrap-up", () => {
  it("computes p50 and p95 latency percentiles accurately", () => {
    expect(computePercentiles([])).toEqual({ p50: null, p95: null });
    expect(
      computePercentiles([100, 500, 200, 900, 1200, 300, 400, 600, 700, 2500]),
    ).toEqual({
      p50: 500,
      p95: 2500,
    });
  });

  it("formats call recap email with verified facts and timestamps only", () => {
    expect(formatTimestampMs(65_000)).toBe("01:05");
    const recap = buildCallRecapEmail({
      projectTitle: "Acme Redesign",
      clientName: "Priya",
      verifiedItems: [
        {
          slot: "budget",
          summary: "50k",
          quote: "Yeah, 50k is fine",
          timestampMs: 72_000,
        },
      ],
    });
    expect(recap.subject).toBe("Call recap: Acme Redesign");
    expect(recap.body).toContain('budget: 50k ("Yeah, 50k is fine" at 01:12)');
  });

  it("executes wrap-up workflow steps in sequence", async () => {
    const { callWrapUpWorkflow } =
      await import("../src/workflows/call-wrap-up");
    const res = await callWrapUpWorkflow({
      workspaceId: "ws-1",
      projectId: "proj-1",
      callId: "call-1",
      triggerEventId: "evt-1",
    });

    expect(order).toEqual(["analyze", "latency", "drafts", "cleanup"]);
    expect(res).toEqual({
      recapApprovalId: "app-1",
      portalApprovalId: "app-2",
      deletedAudioCount: 1,
    });
  });
});

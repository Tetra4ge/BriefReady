import { describe, expect, it, vi } from "vitest";
import { config } from "@briefready/config";
import { AnalysisResult } from "@briefready/contracts";
import { handleAnalyze } from "@/server/analyze";

describe("IN-08 guard demo", () => {
  const generate = vi.fn(async () => "{}");
  const run = async () => {
    const response = await handleAnalyze(
      new Request("http://x/api/analyze", {
        method: "POST",
        body: JSON.stringify({ text: config.demo.text, demo: "guard" }),
      }),
      {
        provider: { name: "test", generate },
        env: {},
        log: () => {},
        limiter: () => ({ ok: false, retryAfterSeconds: 60 }),
      },
    );
    expect(response.status).toBe(200);
    return AnalysisResult.parse(await response.json());
  };

  it("catches all four planted mistakes without calling a model", async () => {
    const r = await run();
    expect(r.meta.mode).toBe("demo");
    expect(generate).not.toHaveBeenCalled();
    expect(config.demo.plants.map((p) => p.rule)).toEqual([
      "G1",
      "G1",
      "G2",
      "G3",
    ]);
    for (const plant of config.demo.plants)
      expect(r.guardReport.entries, plant.description).toContainEqual(
        expect.objectContaining({
          rule: plant.rule,
          action: plant.action,
          slot: plant.slot,
        }),
      );
  });
  it("says so when the sample reply was written by hand", async () => {
    const r = await run();
    expect(r.warnings.includes("demo_hand_written")).toBe(
      config.demo.source === "hand_written",
    );
  });
  it("shows the demo request whatever text was sent", async () => {
    const response = await handleAnalyze(
      new Request("http://x/api/analyze", {
        method: "POST",
        body: JSON.stringify({ text: "Something else here", demo: "guard" }),
      }),
      { provider: null, env: {}, log: () => {} },
    );
    expect((await response.json()).originalText).toBe(config.demo.text);
  });
});

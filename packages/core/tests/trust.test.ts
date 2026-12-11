import { describe, expect, it } from "vitest";
import { sourceSummary, trustCards } from "@briefready/core/trust";
import latest from "../../../eval/results/latest.json";
import { EvaluationResult } from "@briefready/contracts";

describe("Trust page numbers", () => {
  it("reads the committed results file", () => {
    expect(EvaluationResult.safeParse(latest).success).toBe(true);
  });
  it("shows nothing that was not measured", () => {
    const cards = trustCards(null);
    expect(cards.length).toBeGreaterThanOrEqual(8);
    expect(cards.every((c) => c.value === "Not measured yet")).toBe(true);
    expect(cards.every((c) => c.baseline === undefined)).toBe(true);
  });
  it("shows a measured value with its unit and baseline", () => {
    const cards = trustCards({
      ...EvaluationResult.parse(latest),
      metrics: [
        {
          id: "missing_recall",
          name: "x",
          improvement: 2,
          value: 91.5,
          target: 85,
          unit: "percent",
          baselineMode: "llm_only",
          baselineValue: 60,
        },
      ],
    });
    expect(cards.find((c) => c.id === "missing_recall")).toMatchObject({
      value: "91.5%",
      baseline: "60% (AI alone)",
      met: true,
    });
    expect(cards.find((c) => c.id === "completion")!.value).toBe(
      "Not measured yet",
    );
  });
  it("marks a missed target", () => {
    const cards = trustCards({
      ...EvaluationResult.parse(latest),
      metrics: [
        {
          id: "analysis_time",
          name: "x",
          improvement: 1,
          value: 14,
          target: 10,
          unit: "seconds",
        },
      ],
    });
    expect(cards.find((c) => c.id === "analysis_time")!.met).toBe(false);
  });
  it("summarises where the requests came from", () => {
    expect(sourceSummary([])).toBe("No evaluation requests yet.");
    expect(
      sourceSummary([
        { source: "collected" },
        { source: "written_hard_case" },
        { source: "written_hard_case" },
      ]),
    ).toBe("3 requests: 1 collected with permission, 2 written by the team.");
  });
});

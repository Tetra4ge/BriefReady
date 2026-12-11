import { describe, expect, it } from "vitest";
import {
  agreement,
  perturbations,
  repairRate,
  missingScores,
  vagueScores,
  linkedShare,
  criticalCoverage,
  unsupportedRate,
  median,
} from "../../eval/runner/metrics";
import { summarise } from "../../eval/runner/summary";
import { prepareText } from "@/lib/text";

describe("evaluation metrics", () => {
  it("M4 counts recall and precision of Missing slots", () => {
    expect(
      missingScores([
        { gold: ["budget", "deadline"], system: ["budget", "approver"] },
        { gold: ["goal"], system: ["goal"] },
      ]),
    ).toEqual({ recall: 2 / 3, precision: 2 / 3 });
  });
  it("M5 matches vague words that overlap, once each", () => {
    expect(
      vagueScores([
        { gold: ["Modern", "ASAP"], system: ["modern and clean", "nice"] },
      ]),
    ).toEqual({ recall: 0.5, precision: 0.5 });
  });
  it("has no score when there is nothing to count", () => {
    expect(missingScores([])).toEqual({ recall: null, precision: null });
    expect(median([])).toBeNull();
  });
  it("M6a counts questions that resolve a gap or a conflict", () => {
    expect(
      linkedShare([{ linked: true }, { linked: true }, { linked: false }]),
    ).toBe(2 / 3);
  });
  it("M6b counts blocking gaps that have a visible question", () => {
    expect(
      criticalCoverage([
        { gaps: ["budget", "deadline", "goal"], asked: ["budget", "goal"] },
      ]),
    ).toBe(2 / 3);
  });
  it("M3 repairs formatting differences that exact matching loses", () => {
    const text = prepareText("We don't want a big site. Launch it by March.");
    const variants = perturbations("We don't want a big site");
    expect(variants.length).toBeGreaterThanOrEqual(4);
    expect(variants).not.toContain("We don't want a big site");
    expect(repairRate([text], "full")).toBeGreaterThan(
      repairRate([text], "exact_only")!,
    );
    expect(repairRate([text], "exact_only")).toBe(0);
  });
  it("M1 counts a field unsupported unless both reviewers support it", () => {
    expect(
      unsupportedRate([
        ["supported", "supported"],
        ["supported", "unsupported"],
        ["", ""],
      ]),
    ).toBe(0.5);
  });
  it("measures labeller agreement and Cohen's kappa", () => {
    // 2x2 example: po = 0.7, pe = 0.5, kappa = 0.4
    const a = ["y", "y", "y", "y", "y", "n", "n", "n", "n", "n"];
    const b = ["y", "y", "y", "y", "n", "y", "y", "n", "n", "n"];
    const result = agreement(a, b)!;
    expect(result.percent).toBeCloseTo(0.7);
    expect(result.kappa).toBeCloseTo(0.4);
  });
  it("takes the middle value", () => {
    expect(median([5, 1, 9])).toBe(5);
    expect(median([1, 3])).toBe(2);
  });
});

describe("results summary", () => {
  it("writes one row per metric and says when there is no baseline", () => {
    const text = summarise({
      runAt: "2026-12-11T00:00:00Z",
      appVersion: "0.1.0",
      promptVersion: "p",
      model: "none",
      split: "heldout",
      requestCount: 0,
      metrics: [
        {
          id: "planted_caught",
          name: "Planted fakes caught",
          improvement: 1,
          value: 100,
          target: 100,
          unit: "percent",
        },
      ],
      perRequest: [],
    });
    expect(text).toContain("| Planted fakes caught | 1 | 100% | – | 100% |");
  });
});

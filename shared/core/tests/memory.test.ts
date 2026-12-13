import { describe, expect, it } from "vitest";
import {
  EMBEDDING_DIMENSIONS,
  checkNoNewFigures,
  cosine,
  estimateEffort,
  fuseRanks,
  localEmbed,
  repeatOf,
  type PastMatch,
} from "../src/memory";

describe("localEmbed", () => {
  it("is deterministic, normalised and the size of the table", () => {
    const a = localEmbed("Payments by UPI and card");
    expect(a).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(localEmbed("Payments by UPI and card")).toEqual(a);
    expect(Math.hypot(...a)).toBeCloseTo(1, 5);
  });
  it("puts related wording closer than unrelated wording", () => {
    const q = localEmbed("payment");
    const near = cosine(q, localEmbed("Payments by UPI and card"));
    const far = cosine(q, localEmbed("The logo must use two colours"));
    expect(near).toBeGreaterThan(far);
  });
  it("gives empty text a zero vector, not NaN", () => {
    expect(localEmbed("   ").every((x) => x === 0)).toBe(true);
    expect(cosine(localEmbed(""), localEmbed("a"))).toBe(0);
  });
});

describe("fuseRanks", () => {
  it("lets an exact keyword hit lead when the vectors miss it", () => {
    const fused = fuseRanks(
      [
        ["a", "b", "c"],
        ["petpooja", "b"],
      ],
      10,
    );
    expect(
      fuseRanks(
        [
          ["a", "b", "c"],
          ["petpooja", "b"],
        ],
        3,
      ),
    ).toContain("petpooja");
    expect(fused[0]).toBe("b");
  });
  it("keeps each id once and respects the limit", () => {
    expect(
      fuseRanks(
        [
          ["a", "b"],
          ["b", "a"],
        ],
        1,
      ),
    ).toHaveLength(1);
  });
});

const match = (
  i: number,
  similarity: number,
  hours: number | null = 40 + i * 10,
): PastMatch => ({
  id: `p${i}`,
  title: `Project ${i}`,
  similarity,
  hours,
});

describe("estimateEffort", () => {
  const none = "No estimate: fewer than 3 similar past projects";
  it("says no estimate with 0 and with 2 similar projects", () => {
    expect(estimateEffort([])).toEqual({ kind: "none", reason: none });
    expect(estimateEffort([match(1, 0.9), match(2, 0.8)])).toEqual({
      kind: "none",
      reason: none,
    });
  });
  it("gives the median and range with 3 and lists them", () => {
    const r = estimateEffort([match(1, 0.9), match(2, 0.8), match(3, 0.7)]);
    expect(r).toMatchObject({
      kind: "estimate",
      medianHours: 60,
      minHours: 50,
      maxHours: 70,
    });
    if (r.kind === "estimate")
      expect(r.basis.map((b) => b.id)).toEqual(["p1", "p2", "p3"]);
  });
  it("uses the middle of an even count and uses all 5", () => {
    const five = [1, 2, 3, 4, 5].map((i) => match(i, 0.9 - i / 100));
    const r5 = estimateEffort(five);
    expect(r5).toMatchObject({
      kind: "estimate",
      medianHours: 70,
      minHours: 50,
      maxHours: 90,
    });
    const four = estimateEffort(five.slice(0, 4));
    expect(four).toMatchObject({ kind: "estimate", medianHours: 65 });
  });
  it("ignores projects below the similarity threshold or without hours", () => {
    const r = estimateEffort([
      match(1, 0.9),
      match(2, 0.8),
      match(3, 0.3),
      match(4, 0.9, null),
    ]);
    expect(r.kind).toBe("none");
  });
});

describe("checkNoNewFigures", () => {
  const inputs = [
    "Launch by 20 December 2026",
    "Budget ₹45,000",
    "Phase one: pages",
  ];
  it("accepts figures that appear in the inputs, however they are formatted", () => {
    expect(
      checkNoNewFigures("We deliver by 20 December 2026 for ₹45000.", inputs),
    ).toEqual([]);
  });
  it("rejects a price that no input contains", () => {
    expect(checkNoNewFigures("The fee is ₹60,000.", inputs)).toEqual(["60000"]);
  });
  it("lets phase and list numbering through", () => {
    expect(
      checkNoNewFigures("Phase 2 follows.\n1. Pages\n2) Blog", inputs),
    ).toEqual([]);
  });
});

describe("repeatOf", () => {
  const v = (t: string) => localEmbed(t);
  const existing = [
    {
      sourceId: "s1",
      vectors: [
        v("We need a website"),
        v("Launch by December"),
        v("Budget is 45000"),
      ],
    },
  ];
  it("flags a source whose segments nearly all match, never merges", () => {
    const again = [
      v("We need a website"),
      v("Launch by December"),
      v("Budget is 45000"),
    ];
    expect(repeatOf(again, existing)).toBe("s1");
  });
  it("still flags one extra line", () => {
    const again = Array.from({ length: 10 }, () => v("We need a website"));
    const long = [{ sourceId: "s2", vectors: again.slice(0, 9) }];
    expect(repeatOf([...again], long)).toBe("s2");
  });
  it("does not flag something different", () => {
    expect(
      repeatOf([v("Totally unrelated talk about logos")], existing),
    ).toBeNull();
  });
});

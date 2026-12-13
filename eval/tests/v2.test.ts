import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  measureEstimate,
  measureProposal,
  measureSearch,
  measureSentinel,
} from "../runner/v2";

const read = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../dataset/v2/${name}.json`, import.meta.url),
      "utf8",
    ),
  );

describe("evaluation v2 (no model is called)", () => {
  it("sets are at least the size the plan asks for", () => {
    expect(read("sentinel").cases.length).toBeGreaterThanOrEqual(12);
    expect(read("search").queries.length).toBeGreaterThanOrEqual(20);
  });
  it("measures the sentinel's code layer per case, with no false alarm on clarifications", () => {
    const [precision, recall, falseAlarm] = measureSentinel(read("sentinel"));
    expect(precision!.value).toBeGreaterThanOrEqual(0);
    expect(recall!.value).toBeGreaterThanOrEqual(0);
    expect(falseAlarm!.value).toBe(0);
  });
  it("measures hybrid search against the keyword baseline", () => {
    const m = measureSearch(read("search"));
    expect(m.value).toBeGreaterThanOrEqual(m.baselineValue!);
  });
  it("gets every estimate honesty case right", () => {
    expect(measureEstimate(read("estimate")).value).toBe(100);
  });
  it("traces every statement in the template proposals", async () => {
    expect((await measureProposal(read("proposal"))).value).toBe(100);
  });
});

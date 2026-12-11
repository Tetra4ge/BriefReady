import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ModelOutput } from "@/lib/contracts";
import { reviewRequest } from "@/lib/pipeline/review";

const DIR = "tests/fixtures/model-outputs/planted";
const names = readdirSync(DIR).filter((f) => f.endsWith(".json"));
const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));

describe("planted fabrications", () => {
  it("has 20 fixtures", () => {
    expect(names).toHaveLength(20);
  });
  it.each(names)("GD-F1 %s", (name) => {
    const { text, output } = read(`${DIR}/${name}`);
    const expected = read(`tests/fixtures/expected/${name}`);
    const r = reviewRequest(text, ModelOutput.parse(output));
    const entry = r.report.entries.find(
      (e) => e.rule === expected.rule && e.action === expected.action,
    );
    expect(entry, JSON.stringify(r.report.entries)).toBeDefined();
    // the planted claim never survives as Confirmed
    expect(
      r.items.filter(
        (i) => i.slot === expected.slot && i.label === "confirmed",
      ),
    ).toEqual([]);
  });
});

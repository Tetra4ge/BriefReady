import { describe, expect, it } from "vitest";
import { config } from "@briefready/config";
import { AnalysisResult } from "@briefready/contracts";
import bakery from "@briefready/testing/fixtures/sample-results/ex-bakery.json";
import vague from "@briefready/testing/fixtures/sample-results/ex-vague.json";

describe.each([
  ["ex-bakery", bakery],
  ["ex-vague", vague],
])("sample result %s", (id, raw) => {
  const result = AnalysisResult.parse(raw);
  const at = (span: { start: number; end: number }) =>
    result.originalText.slice(span.start, span.end);

  it("is built on the example request", () => {
    expect(result.originalText).toBe(
      config.examples.find((e) => e.id === id)!.text,
    );
  });
  it("has every quote, sentence and rule hit at its stated position", () => {
    for (const s of result.sentences) expect(at(s)).toBe(s.text);
    for (const e of result.items.flatMap((i) => i.evidence))
      expect(at(e.span)).toBe(e.quote);
    for (const h of result.ruleHits) expect(at(h.span)).toBe(h.text);
    for (const v of result.items.flatMap((i) => i.vagueTerms))
      expect(at(v.span)).toBe(v.term);
  });
  it("covers every active slot, with evidence only where the client said something", () => {
    expect([...new Set(result.items.map((i) => i.slot))].sort()).toEqual(
      [...result.activeSlots].sort(),
    );
    for (const i of result.items)
      expect(i.evidence.length > 0).toBe(i.label !== "missing");
  });
  it("agrees with itself on readiness, questions and the brief", () => {
    const count = (label: string) =>
      result.items.filter((i) => i.label === label).length;
    const r = result.readiness;
    expect([r.confirmed, r.unclear, r.missing, r.total]).toEqual([
      count("confirmed"),
      count("unclear"),
      count("missing"),
      result.activeSlots.length,
    ]);
    const open = result.items
      .filter((i) => i.label !== "confirmed")
      .map((i) => i.id);
    expect(result.questions.flatMap((q) => q.itemIds).sort()).toEqual(
      open.sort(),
    );
    for (const field of result.brief.sections.flatMap((s) => s.fields))
      expect(field.status === "confirmed").toBe(
        result.items.find((i) => i.slot === field.id)!.label === "confirmed",
      );
  });
});

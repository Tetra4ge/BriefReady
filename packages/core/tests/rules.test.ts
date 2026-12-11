import { describe, expect, it } from "vitest";
import { config } from "@briefready/config";
import { amountsIn, runRules } from "@briefready/core/rules";
import { prepareText } from "@briefready/core/text";

const run = (s: string) => runRules(prepareText(s));
const hits = (s: string) => run(s).ruleHits;
const brief = (s: string) =>
  hits(s).map(
    (h) =>
      `${h.text}|${h.slot}|${h.dateKind ?? h.amountKind ?? "term"}|${h.severity}`,
  );

describe("lexicon", () => {
  it("RU-01 matches whole words only, ignoring case", () => {
    expect(brief("A modernisation of the fastest etcetera")).toEqual([]);
    expect(brief("Simple page")).toEqual(["Simple|features|term|1"]);
  });
  it("RU-02 prefers the longest phrase", () => {
    expect(brief("Something modern and clean, nothing too fancy.")).toEqual([
      "modern|style|term|1",
      "clean|style|term|1",
      "nothing too fancy|style|term|1",
    ]);
  });
  it("RU-03 maps time words to the deadline", () => {
    expect(brief("Need it ASAP, as soon as possible")).toEqual([
      "ASAP|deadline|term|2",
      "as soon as possible|deadline|term|2",
    ]);
  });
});

describe("dates", () => {
  const kinds = (s: string) =>
    hits(s)
      .filter((h) => h.kind === "date")
      .map((h) => `${h.text}:${h.dateKind}`);
  it.each([
    ["RU-04", "Deadline is 15 January 2027", "15 January 2027:explicit"],
    ["RU-04", "Due Jan 15, ok", "Jan 15:explicit"],
    ["RU-04", "Due 2027-01-15.", "2027-01-15:explicit"],
    ["RU-04", "Due 25/12.", "25/12:explicit"],
    ["RU-05", "Launch by 03/04.", "03/04:ambiguous_numeric"],
    ["RU-05", "Date 5.6 please", "5.6:ambiguous_numeric"],
    ["RU-06", "Done before Diwali", "before Diwali:festival"],
    ["RU-06", "Live by Pongal", "by Pongal:festival"],
    ["RU-07", "Start next week", "next week:relative"],
    ["RU-07", "Ready in 10 days", "in 10 days:relative"],
    ["RU-07", "By the end of the month", "end of the month:relative"],
    ["RU-08", "Around mid-January", "mid-January:partial"],
    ["RU-08", "Send it by the 15th", "by the 15th:partial"],
    ["RU-08", "sometime in March", "sometime in March:partial"],
  ])("%s %s", (_id, text, expected) => {
    expect(kinds(text)).toEqual([expected]);
  });
  it.each([
    "3/4 of the pages",
    "We opened in 2019",
    "Call 98/4432/11",
    "Support 24/7",
    "We may add 2-3 sections",
  ])("RU-09 finds no date in %s", (text) => {
    expect(kinds(text)).toEqual([]);
  });
  it("marks explicit dates as not vague and the rest as vague", () => {
    expect(hits("Due 25/12")[0]).toMatchObject({ severity: 1, isVague: false });
    expect(hits("Due 03/04")[0]).toMatchObject({ severity: 2, isVague: true });
  });
});

describe("amounts", () => {
  it.each([
    ["₹25,000", 25000],
    ["Rs 25k", 25000],
    ["2 lakh", 200000],
    ["1.5L", 150000],
    ["$500", 500],
    ["budget is 30000", 30000],
  ])("RU-10 reads %s", (text, value) => {
    const [found] = amountsIn(text);
    expect(found).toMatchObject({ kind: "explicit", value });
  });
  it.each([
    "40–60k",
    "40k to 60k",
    "between 1 and 2 lakh",
    "around 25k",
    "up to 50k",
  ])("RU-11 reads %s as a range", (text) => {
    expect(amountsIn(`We can do ${text} here`).map((a) => a.kind)).toEqual([
      "range",
    ]);
  });
  it.each([
    "200 invoices a month",
    "3 outlets",
    "5k followers",
    "we get around 200 invoices",
    "2-3 days",
  ])("RU-12 finds no amount in %s", (text) => {
    expect(amountsIn(text)).toEqual([]);
  });
  it("RU-13 drops a vague budget phrase when the sentence has an amount", () => {
    expect(brief("We have a low budget of ₹20,000.")).toEqual([
      "₹20,000|budget|explicit|1",
    ]);
    expect(brief("We have a low budget.")).toEqual([
      "low budget|budget|term|2",
    ]);
  });
});

describe("project types", () => {
  const types = (s: string) => run(s).typeHints.map((t) => t.type);
  it.each([
    ["ex-bakery", ["website"]],
    ["ex-gym-app", ["mobile_app"]],
    ["ex-branding", ["design_branding"]],
    ["ex-invoices", ["software_automation"]],
    ["ex-vague", ["website"]],
    ["ex-architect", ["website", "design_branding"]],
    ["ex-restaurant", ["website", "software_automation"]],
  ])("RU-14 %s", (id, expected) => {
    expect(
      types(config.examples.find((e) => e.id === id)!.text).sort(),
    ).toEqual([...expected].sort());
  });
  it("RU-15 reads a web app as software, not mobile", () => {
    expect(types("We need a web app")).toEqual(["software_automation"]);
  });
});

describe("runner", () => {
  it("finds the written-down hits on every example", () => {
    const table = Object.fromEntries(
      config.examples.map((e) => [e.id, hits(e.text).map((h) => h.text)]),
    );
    expect(table).toEqual({
      "ex-bakery": [
        "small",
        "modern",
        "clean",
        "nothing too fancy",
        "before Christmas",
        "around 25k",
      ],
      "ex-gym-app": ["ASAP", "soon", "Something like", "Budget is flexible"],
      "ex-branding": ["basic", "premium", "15 January 2027", "everything"],
      "ex-invoices": ["reliable", "Let me know the cost"],
      "ex-vague": ["look good", "professional", "quickly", "cheap"],
      "ex-architect": ["simple", "03/04", "40k", "stretch to 60k"],
      "ex-restaurant": ["next week", "discuss the price"],
    });
  });
  it("sorts hits by position, with exact text and sentence ids", () => {
    const text = "Need it ASAP. Budget is around 25k.";
    const all = hits(text);
    expect(all.map((h) => [h.id, h.sentenceId])).toEqual([
      ["rh-8", 1],
      ["rh-24", 2],
    ]);
    for (const h of all)
      expect(text.slice(h.span.start, h.span.end)).toBe(h.text);
  });
  it("RU-16 handles 6,000 characters within budget", () => {
    const text = "Need a modern website before Diwali for around 25k. "
      .repeat(115)
      .slice(0, 6000);
    run(text);
    const start = performance.now();
    run(text);
    expect(performance.now() - start).toBeLessThan(100);
  });
});

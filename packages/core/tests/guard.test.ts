import { describe, expect, it } from "vitest";
import type { Item } from "@briefready/contracts";
import { prepareText } from "@briefready/core/text";
import { item, output, review } from "@briefready/testing/guard";
import { reviewRequest } from "@briefready/core/pipeline/review";

type Result = ReturnType<typeof review>;
const of = (r: Result, slot: string) => r.items.filter((i) => i.slot === slot);
const one = (r: Result, slot: string): Item => {
  expect(of(r, slot)).toHaveLength(1);
  return of(r, slot)[0]!;
};
const removed = (r: Result) =>
  r.report.entries.filter((e) => e.action === "removed").map((e) => e.note);

const SITE = "We need a website for the bakery. Budget is around 25k.";

describe("G1 quote location (GD-01 to GD-08)", () => {
  it("passes an exact quote in the cited sentence", () => {
    const i = one(
      review(SITE, [item("budget", "Budget is around 25k", { sentenceId: 2 })]),
      "budget",
    );
    expect(i.guard.action).toBe("passed");
    expect(i.evidence[0]).toMatchObject({
      sentenceId: 2,
      repaired: false,
      span: { start: 34, end: 54 },
    });
  });
  it("finds an exact quote cited to the wrong sentence", () => {
    const i = one(
      review(SITE, [item("budget", "around 25k", { sentenceId: 1 })]),
      "budget",
    );
    expect(i.evidence[0]!.sentenceId).toBe(2);
  });
  it("repairs straight apostrophes to the client's curly ones", () => {
    const i = one(
      review("It’s a bakery website.", [
        item("deliverables", "It's a bakery website"),
      ]),
      "deliverables",
    );
    expect(i.guard.action).toBe("repaired");
    expect(i.evidence[0]).toMatchObject({
      quote: "It’s a bakery website",
      proposedQuote: "It's a bakery website",
    });
  });
  it("repairs extra spaces and different case", () => {
    const i = one(
      review(SITE, [
        item("deliverables", "we need  A Website", { summary: "A website" }),
      ]),
      "deliverables",
    );
    expect(i.guard.action).toBe("repaired");
    expect(i.evidence[0]!.quote).toBe("We need a website");
  });
  it("repairs a trailing full stop and quotation marks", () => {
    const i = one(
      review(SITE, [
        item("budget", '"Budget is around 25k."', { sentenceId: 2 }),
      ]),
      "budget",
    );
    expect(i.guard.action).toBe("repaired");
    expect(i.evidence[0]!.quote).toBe("Budget is around 25k");
  });
  it("removes an invented quote", () => {
    const r = review(SITE, [item("maintenance", "monthly maintenance")]);
    expect(removed(r)).toContain("Quote not found in the request");
    expect(of(r, "maintenance")[0]!.label).toBe("missing");
  });
  it("takes the occurrence nearest the cited sentence", () => {
    const text = "Red logo. Two. Three. Four. Five. Six. Red logo. Eight.";
    const i = one(
      review(text, [item("deliverables", "Red logo", { sentenceId: 6 })]),
      "deliverables",
    );
    expect(i.evidence[0]!.sentenceId).toBe(7);
  });
  it("removes quotes that are too long or too short", () => {
    const long = "word ".repeat(50).trim();
    const r = review(`${long}.`, [item("goal", long), item("approver", "w")]);
    expect(removed(r)).toEqual(
      expect.arrayContaining(["Quote too long", "Quote too short"]),
    );
  });
  it("removes a quote stretched over unrelated sentences", () => {
    const r = review("Ab one. Cd two. Ef three.", [
      item("goal", "one. Cd two. Ef"),
    ]);
    expect(removed(r)).toContain("Quote spans unrelated text");
  });
});

describe("G2 claim support (GD-09 to GD-11)", () => {
  const check = (
    sentence: string,
    quote: string,
    summary: string,
    slot = "deliverables",
  ) => one(review(sentence, [item(slot, quote, { summary })]), slot);

  it("downgrades an added technology name", () => {
    const i = check("Build a website.", "a website", "A React website");
    expect(i.label).toBe("unclear");
    expect(i.reason).toBe("Adds detail the client didn't state: «React»");
    expect(i.guard.rules).toContain("G2");
    expect(i.summary).toBe("A React website");
  });
  it.each([
    ["We need 5 pages.", "need 5 pages", "Five pages"],
    ["We need five pages.", "five pages", "5 pages"],
    ["Our budget is around 50k.", "around 50k", "Budget ₹50,000"],
    ["We have 2 lakh to spend.", "2 lakh", "Budget of 200000"],
    [
      "An app like Swiggy please.",
      "like Swiggy",
      "Food ordering app like Swiggy",
    ],
    [
      "Send it to hello@shop.in today.",
      "hello@shop.in",
      "Send to hello@shop.in",
    ],
  ])("accepts a faithful summary of %s", (sentence, quote, summary) => {
    expect(check(sentence, quote, summary).label).toBe("confirmed");
  });
  it.each([
    ["Launch before Diwali.", "Launch", "Launch by 20 October"],
    ["Build a website.", "a website", "A website with 8 pages"],
    ["Budget is 50k rupees.", "50k", "Budget of $50,000"],
    ["Build a website.", "a website", "A website for Acme Foods"],
    ["Build a website.", "a website", "A website at example.com"],
  ])("downgrades an unsupported detail from %s", (sentence, quote, summary) => {
    expect(check(sentence, quote, summary).label).toBe("unclear");
  });
});

describe("G3 vague and date override (GD-12 to GD-17)", () => {
  it.each(["ASAP", "by 03/04", "before Diwali", "next week"])(
    "downgrades a deadline of %s",
    (when) => {
      const i = one(
        review(`Launch ${when}.`, [item("deadline", when)]),
        "deadline",
      );
      expect(i.label).toBe("unclear");
      expect(i.guard.rules).toContain("G3");
      expect(i.vagueTerms.length).toBeGreaterThan(0);
    },
  );
  it("passes an explicit deadline", () => {
    const i = one(
      review("Deliver by 15 January 2027.", [
        item("deadline", "by 15 January 2027"),
      ]),
      "deadline",
    );
    expect(i.label).toBe("confirmed");
  });
  it("keeps a deliverable Confirmed and raises the style word separately", () => {
    const r = review("Build a modern website.", [
      item("deliverables", "a modern website", { vagueTerms: ["modern"] }),
    ]);
    expect(one(r, "deliverables").label).toBe("confirmed");
    expect(one(r, "style")).toMatchObject({
      label: "unclear",
      origin: "rule",
      summary: "Client wrote «modern»",
    });
    expect(r.report.addedFromRules).toBe(1);
  });
  it("downgrades on a vague word only the model noticed", () => {
    const r = review("A website with the standard stuff.", [
      item("features", "the standard stuff", {
        vagueTerms: ["standard stuff"],
      }),
    ]);
    expect(one(r, "features").label).toBe("unclear");
  });
  it("rejects dismissal of a severity-2 hit", () => {
    const r = review("Keep it cheap.", [], {
      dismissedHits: [{ ruleHitId: "rh-8", reason: "fine" }],
    });
    expect(r.dismissed).toEqual([]);
    expect(one(r, "budget").label).toBe("unclear");
  });
  it("accepts dismissal of a severity-1 hit with a reason", () => {
    const text = "A simple contact form.";
    const r = review(text, [item("features", "simple contact form")], {
      dismissedHits: [{ ruleHitId: "rh-2", reason: "fully described" }],
    });
    expect(r.dismissed).toEqual(["rh-2"]);
    expect(one(r, "features").label).toBe("confirmed");
    expect(r.report.dismissedHits).toBe(1);
    expect(r.report.entries.find((e) => e.action === "dismissed")!.note).toBe(
      "«simple» judged specific in context: «fully described»",
    );
  });
});

describe("G4, G5, G7 and duplicates (GD-18 to GD-24)", () => {
  it("relabels a Missing item whose quote exists", () => {
    const i = one(
      review(SITE, [item("budget", "around 25k", { label: "missing" })]),
      "budget",
    );
    expect(i).toMatchObject({
      label: "unclear",
      guard: { action: "repaired", note: "Client did mention this" },
    });
  });
  it("clears a Missing item's unfindable quote", () => {
    const i = one(
      review(SITE, [item("approver", "the boss", { label: "missing" })]),
      "approver",
    );
    expect(i.label).toBe("missing");
    expect(i.evidence).toEqual([]);
  });
  it("removes a Missing item when the slot has evidence", () => {
    const r = review(SITE, [
      item("budget", "around 25k", { sentenceId: 2 }),
      item("budget", ""),
    ]);
    expect(one(r, "budget").label).toBe("confirmed");
    expect(removed(r)).toContain("Already covered by evidence");
  });
  it("adds a Missing item for every uncovered active slot", () => {
    const r = review(SITE, []);
    for (const slot of r.activeSlots)
      expect(of(r, slot).length).toBeGreaterThan(0);
    expect(one(r, "approver")).toMatchObject({
      label: "missing",
      origin: "checklist",
      id: "approver-missing",
    });
    expect(r.report.addedMissing).toBe(
      r.items.filter((i) => i.origin === "checklist").length,
    );
  });
  it("removes an unknown slot id", () => {
    const r = review(SITE, [item("colour", "a website")]);
    expect(removed(r)).toContain("Unknown decision type");
  });
  it("keeps an inactive slot with a real quote and activates it", () => {
    const r = review("A website for Android phones.", [
      item("platforms", "Android"),
    ]);
    expect(r.activeSlots).toContain("platforms");
    expect(one(r, "platforms").label).toBe("confirmed");
  });
  it("removes an inactive slot that is only Missing", () => {
    const r = review(SITE, [item("platforms", "")]);
    expect(removed(r)).toContain("Not a decision in this project type");
    expect(r.activeSlots).not.toContain("platforms");
  });
  it("turns an Unclear item with no quote into Missing", () => {
    const i = one(
      review(SITE, [item("approver", "", { label: "unclear" })]),
      "approver",
    );
    expect(i.label).toBe("missing");
  });
  it("never lets a duplicate turn an Unclear slot Confirmed", () => {
    const r = review(SITE, [
      item("budget", "around 25k", { sentenceId: 2, label: "unclear" }),
      item("budget", "Budget is around 25k", { sentenceId: 2 }),
    ]);
    expect(one(r, "budget").label).toBe("unclear");
    expect(one(r, "budget").evidence).toHaveLength(2);
  });
  it("keeps separate statements for one slot as separate items", () => {
    const r = review("A blog. A gallery.", [
      item("features", "A blog"),
      item("features", "A gallery", { sentenceId: 2 }),
    ]);
    expect(of(r, "features")).toHaveLength(2);
  });
  it("verifies project types like any other quote", () => {
    const r = review(SITE, [], {
      projectTypes: [
        { type: "mobile_app", quote: "an iPhone app", sentenceId: 1 },
        { type: "spaceship", quote: "bakery", sentenceId: 1 },
      ],
    });
    expect(r.projectTypes).toEqual([
      expect.objectContaining({ type: "website", source: "rule" }),
    ]);
  });
});

describe("whole-guard properties (GD-P1 to GD-P3, GD-25)", () => {
  const TEXT = "Need a modern website ASAP. Budget is around 25k. Add a blog.";
  const quotes = [
    "a modern website",
    "ASAP",
    "around 25k",
    "a blog",
    "not there",
    "",
  ];
  const slots = [
    "deliverables",
    "deadline",
    "budget",
    "features",
    "style",
    "colour",
  ];
  const labels = ["confirmed", "unclear", "missing"] as const;
  const random = Array.from({ length: 200 }, (_, n) =>
    item(slots[n % 6]!, quotes[(n * 7 + Math.floor(n / 6)) % 6]!, {
      label: labels[((n * 5 + n / 11) % 3) | 0]!,
    }),
  );

  it("never upgrades to Confirmed", () => {
    for (const proposed of random) {
      const r = review(TEXT, [proposed]);
      if (proposed.label !== "confirmed") {
        expect(
          r.items.filter(
            (i) => i.slot === proposed.slot && i.label === "confirmed",
          ),
        ).toEqual([]);
      }
    }
  });
  it("only ever shows quotes that sit at their stated position", () => {
    const r = review(TEXT, random);
    const original = prepareText(TEXT).original;
    for (const e of r.items.flatMap((i) => i.evidence)) {
      expect(original.slice(e.span.start, e.span.end)).toBe(e.quote);
    }
  });
  it("is deterministic", () => {
    expect(review(TEXT, random)).toEqual(review(TEXT, random));
  });
  it("changes nothing when run again on its own output", () => {
    const first = review(TEXT, random);
    const again = review(
      TEXT,
      first.items
        .filter((i) => i.origin === "model")
        .map((i) =>
          item(i.slot, i.evidence[0]?.quote ?? "", {
            label: i.label as "confirmed" | "unclear" | "missing",
            sentenceId: i.evidence[0]?.sentenceId ?? 0,
            summary: i.summary,
            reason: i.reason,
          }),
        ),
    );
    const labelsOf = (r: Result) =>
      r.items.map((i) => `${i.slot}:${i.label}`).sort();
    expect(labelsOf(again)).toEqual(labelsOf(first));
  });
  it("gives only rule and checklist items for an empty model output", () => {
    const r = reviewRequest(TEXT, output([]));
    expect(new Set(r.items.map((i) => i.origin))).toEqual(
      new Set(["rule", "checklist"]),
    );
  });
  it("stays fast with 40 items on 6,000 characters", () => {
    const text = TEXT.repeat(100).slice(0, 6000);
    review(text, random.slice(0, 40));
    const start = performance.now();
    review(text, random.slice(0, 40));
    expect(performance.now() - start).toBeLessThan(200);
  });
});

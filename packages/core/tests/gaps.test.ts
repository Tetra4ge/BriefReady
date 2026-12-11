import { describe, expect, it } from "vitest";
import { config } from "@briefready/config";
import { resolveChecklist } from "@briefready/core/checklists";
import { item, review } from "@briefready/testing/guard";

const example = (id: string) => config.examples.find((e) => e.id === id)!.text;

describe("checklist resolver", () => {
  it("CK-01 to CK-05 resolves types and extras", () => {
    expect(resolveChecklist(["website"])).toHaveLength(13);
    expect(resolveChecklist(["mobile_app"])).toHaveLength(14);
    expect(resolveChecklist(["website", "design_branding"])).toHaveLength(16);
    expect(resolveChecklist([])).toHaveLength(11);
    expect(resolveChecklist([])[0]).toBe("project_type");
    expect(resolveChecklist(["website"], ["platforms"])).toHaveLength(14);
  });
});

describe("gap engine", () => {
  it("GP-01 rules-only on ex-vague", () => {
    const r = review(example("ex-vague"), []);
    const unclear = r.items.filter((i) => i.label === "unclear");
    expect(unclear.map((i) => i.slot).sort()).toEqual([
      "budget",
      "deadline",
      "style",
    ]);
    expect(unclear.flatMap((i) => i.vagueTerms.map((v) => v.term))).toEqual(
      expect.arrayContaining(["look good", "professional", "quickly", "cheap"]),
    );
    expect(r.items.filter((i) => i.label === "missing")).toHaveLength(
      r.activeSlots.length - 3,
    );
  });
  it("GP-02 downgrades a Confirmed item the vague word sits in", () => {
    const r = review("Need it soon please.", [item("deadline", "soon")]);
    expect(r.items.find((i) => i.slot === "deadline")!.label).toBe("unclear");
  });
  it("GP-03 attaches a hit elsewhere as extra evidence", () => {
    const r = review("Colours like our shop. Make it modern.", [
      item("style", "like our shop", { label: "unclear" }),
    ]);
    const style = r.items.filter((i) => i.slot === "style");
    expect(style).toHaveLength(1);
    expect(style[0]!.evidence.map((e) => e.quote)).toEqual([
      "like our shop",
      "Make it modern.",
    ]);
    expect(style[0]!.vagueTerms.map((v) => v.term)).toEqual(["modern"]);
  });
  it("trims a long sentence around the hit", () => {
    const r = review(
      `${"and then ".repeat(30)}make it modern ${"and so ".repeat(30)}`,
      [],
    );
    const quote = r.items.find((i) => i.slot === "style")!.evidence[0]!.quote;
    expect(quote.length).toBeLessThanOrEqual(120);
    expect(quote).toContain("modern");
  });
  it.each(config.examples.map((e) => e.id))(
    "GP-05 covers every active slot on %s",
    (id) => {
      const r = review(example(id), []);
      for (const slot of r.activeSlots)
        expect(r.items.some((i) => i.slot === slot)).toBe(true);
      expect(new Set(r.items.map((i) => i.id)).size).toBe(r.items.length);
    },
  );
});

describe("consistency checker", () => {
  const rules = (text: string, items = [] as ReturnType<typeof item>[]) =>
    review(text, items).tensions.map((t) => t.ruleId);

  it("TN-01 ex-architect fires T1 and T4", () => {
    const text = example("ex-architect");
    const list =
      "8 pages, a project gallery, a blog, a client login, a careers section with job applications and an enquiry form";
    expect(
      rules(text, [item("features", list, { summary: "Features" })]),
    ).toEqual(["T1", "T4"]);
  });
  it("TN-02 and TN-03: nothing on bakery, no T2 on the gym app", () => {
    expect(
      rules(example("ex-bakery"), [
        item("deliverables", "need a website"),
        item(
          "features",
          "our menu, photos of our cakes, and a way for people to place cake orders",
        ),
      ]),
    ).toEqual([]);
    expect(
      rules(example("ex-gym-app"), [
        item(
          "features",
          "book classes, see their membership status and get reminders",
        ),
      ]),
    ).not.toContain("T2");
  });
  it("TN-04 two deadlines in different sentences", () => {
    expect(
      rules("Launch on 15 January 2027. Or deliver by 20 March 2027."),
    ).toEqual(["T4"]);
  });
  it("fires T2 and T3 for urgent, cheap and large", () => {
    const text =
      "Need it ASAP and cheap. A blog, a shop, a gallery, a login and a form.";
    const found = review(text, [
      item("features", "A blog, a shop, a gallery, a login and a form", {
        sentenceId: 2,
      }),
    ]);
    expect(found.tensions.map((t) => t.ruleId)).toEqual(["T2", "T3"]);
    for (const t of found.tensions) expect(t.evidence).toHaveLength(2);
    expect(found.tensionQuestions["tension-T3"]).toBe(
      "To fit a cheap budget, which of these 5 items matter most to you?",
    );
  });
});

describe("stated values are never reported as Missing", () => {
  it("turns an uncovered amount or date into an Unclear finding", () => {
    const r = review("Budget is 40k. Deliver by 15 January 2027.", []);
    for (const [slot, term] of [
      ["budget", "40k"],
      ["deadline", "15 January 2027"],
    ]) {
      const found = r.items.filter((i) => i.slot === slot);
      expect(found).toHaveLength(1);
      expect(found[0]).toMatchObject({
        label: "unclear",
        origin: "rule",
        reason: "Found by the wording rules; please check it",
        vagueTerms: [],
      });
      expect(found[0]!.evidence[0]!.quote).toContain(term);
    }
  });
  it("adds nothing when a finding already covers the slot", () => {
    const r = review("Budget is 40k.", [item("budget", "40k")]);
    expect(
      r.items.filter((i) => i.slot === "budget").map((i) => i.label),
    ).toEqual(["confirmed"]);
  });
  it("quotes only the amounts in the conflict question", () => {
    const r = review("Budget is 40k. We could stretch to 60k.", []);
    expect(r.tensionQuestions["tension-T4-budget"]).toBe(
      "You mentioned both 40k and 60k. Which one should we plan around?",
    );
  });
});

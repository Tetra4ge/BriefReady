import { describe, expect, it } from "vitest";
import {
  checkImpactNote,
  classifyByCode,
  decideChange,
  type SignedField,
} from "../src/agreements";

const field = (label: string, value: string): SignedField => ({ label, value });
const features = field("Features", "Online ordering; menu page; contact form");
const pages = field("Pages", "4 pages: Home, Menu, About, Contact");
const deadline = field("Deadline", "20 December 2026");
const budget = field("Budget", "₹50,000");

/** Messages written by the team; the client's words after the brief was signed. */
const fixtures: [string, SignedField, ReturnType<typeof classifyByCode>][] = [
  // additions
  ["Can we also add a blog?", features, "addition"],
  ["Please add a gallery page as well", pages, "addition"],
  ["We would also like WhatsApp chat on the site", features, "addition"],
  // removals
  ["We don't need the order page any more", features, "removal"],
  ["Let's drop the contact form", features, "removal"],
  ["No longer need the About page", pages, "removal"],
  // changes
  ["Actually make it 22 December", deadline, "change"],
  ["Let's change the budget to 70,000", budget, "change"],
  ["We want 6 pages instead", pages, "change"],
  // clarifications
  ["Just confirming, 20 December, right?", deadline, "clarification"],
  ["So the budget is 50,000 as agreed", budget, "clarification"],
  ["Yes, the contact form and the menu page", features, "clarification"],
];

describe("classifyByCode (the sentinel's code check)", () => {
  it.each(fixtures)("%s", (text, signed, expected) => {
    expect(classifyByCode(text, signed)).toBe(expected);
  });

  it("returns nothing when the wording does not settle it", () => {
    expect(
      classifyByCode("Hmm, let me think about the footer", pages),
    ).toBeNull();
  });

  it("does not call a different date a clarification", () => {
    expect(classifyByCode("22 December works for us", deadline)).not.toBe(
      "clarification",
    );
  });
});

describe("decideChange: the model's kind must agree with the code's", () => {
  it("raises a change request when both say addition, removal or change", () => {
    for (const kind of ["addition", "removal", "change"] as const) {
      expect(decideChange(kind, kind)).toBe("raise");
    }
  });

  it("never raises for a clarification, whatever the model said", () => {
    expect(decideChange("addition", "clarification")).toBe("clarification");
    expect(decideChange("clarification", "clarification")).toBe(
      "clarification",
    );
  });

  it("asks a question when the model and the code disagree", () => {
    expect(decideChange("addition", "change")).toBe("ask");
    expect(decideChange("clarification", "addition")).toBe("ask");
  });

  it("asks a question when the code cannot tell", () => {
    expect(decideChange("addition", null)).toBe("ask");
  });
});

describe("checkImpactNote", () => {
  const signed = "Pages: 4 pages: Home, Menu, About, Contact";
  const quote = "Can we also add a blog?";

  it("accepts a note that only uses facts from the snapshot and the evidence", () => {
    expect(
      checkImpactNote(
        "Adds a page; the signed scope had 4 pages.",
        signed,
        quote,
      ),
    ).toBeNull();
  });

  it("rejects a note with a number that is in neither", () => {
    expect(
      checkImpactNote("Adds a page and about ₹20,000 of work.", signed, quote),
    ).not.toBeNull();
  });

  it("rejects a note with a date that is in neither", () => {
    expect(
      checkImpactNote("This may push the launch to 5 January.", signed, quote),
    ).not.toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { normalise, prepareText, toOriginalSpan } from "@briefready/core/text";

const back = (input: string, needle: string) => {
  const t = normalise(input);
  const at = t.normalised.indexOf(needle);
  expect(at, `"${needle}" in "${t.normalised}"`).toBeGreaterThanOrEqual(0);
  const span = toOriginalSpan(t, at, at + needle.length);
  return t.original.slice(span.start, span.end);
};

describe("normaliser", () => {
  it("TX-01 straightens quotes and dashes, and maps back to the originals", () => {
    expect(
      back(
        "Don’t use “fancy” fonts – please",
        `don't use "fancy" fonts - please`,
      ),
    ).toBe("Don’t use “fancy” fonts – please");
  });
  it("TX-02 collapses spaces, tabs and non-breaking spaces", () => {
    expect(normalise("a \t   b").normalised).toBe("a b");
    expect(back("big  \t shop", "big shop")).toBe("big  \t shop");
    expect(back("big   shop", "big ")).toBe("big   ");
  });
  it("TX-03 unifies Windows line endings before indexing", () => {
    expect(normalise("one\r\ntwo").original).toBe("one\ntwo");
    expect(back("one\r\ntwo", "two")).toBe("two");
  });
  it("TX-04 keeps offsets right around emoji", () => {
    expect(back("Cake 🎂 shop website", "shop website")).toBe("shop website");
    expect(back("Cake 🎂 shop", "cake 🎂")).toBe("Cake 🎂");
  });
  it("TX-05 handles non-Latin script", () => {
    expect(back("मुझे website चाहिए", "website चाहिए")).toBe("website चाहिए");
  });
  it("TX-09 keeps one index entry per normalised unit for long input", () => {
    const t = normalise("Need a website. ".repeat(375));
    expect(t.indexMap).toHaveLength(t.normalised.length);
  });
});

describe("sentence indexer", () => {
  const texts = (s: string) => prepareText(s).sentences.map((x) => x.text);
  it("splits on sentence punctuation and line breaks", () => {
    expect(texts("Hi. Need a site? Yes!\nThanks")).toEqual([
      "Hi.",
      "Need a site?",
      "Yes!",
      "Thanks",
    ]);
  });
  it("TX-06 does not split after abbreviations", () => {
    expect(
      texts("Pages e.g. Home and approx. five more. Ask Dr. Rao."),
    ).toEqual(["Pages e.g. Home and approx. five more.", "Ask Dr. Rao."]);
  });
  it("TX-07 makes each bullet a sentence, without its marker", () => {
    expect(texts("We need:\n- Home\n• About\n2) Contact")).toEqual([
      "We need:",
      "Home",
      "About",
      "Contact",
    ]);
  });
  it("TX-08 treats text without punctuation as one sentence", () => {
    expect(texts("need a website soon")).toEqual(["need a website soon"]);
  });
  it("numbers sentences from 1 with exact positions", () => {
    const p = prepareText("  Hello there.   Bye.  ");
    expect(p.sentences.map((s) => s.id)).toEqual([1, 2]);
    for (const s of p.sentences)
      expect(p.original.slice(s.start, s.end)).toBe(s.text);
  });
});

import { describe, expect, it } from "vitest";
import { applyChange } from "../src/agreements";

describe("applyChange", () => {
  it("a change replaces the signed value", () => {
    expect(applyChange("change", "Launch 15 January", "22 January")).toEqual({
      summary: "22 January",
      hidden: false,
    });
  });
  it("an addition keeps the signed value and adds the new point", () => {
    expect(applyChange("addition", "A landing page", "a blog")).toEqual({
      summary: "A landing page; a blog",
      hidden: false,
    });
  });
  it("an addition is not repeated when the signed value already says it", () => {
    expect(applyChange("addition", "A landing page; a blog", "a blog")).toEqual(
      {
        summary: "A landing page; a blog",
        hidden: false,
      },
    );
  });
  it("a removal keeps the wording and hides the point", () => {
    expect(applyChange("removal", "A landing page", "no landing page")).toEqual(
      {
        summary: "A landing page",
        hidden: true,
      },
    );
  });
});

import { describe, expect, it } from "vitest";
import {
  buildSnapshot,
  diffSnapshots,
  snapshotHash,
  type SnapshotItem,
} from "../src/agreements";

const slots = [
  "deliverables",
  "features",
  "pages",
  "deadline",
  "budget",
] as const;
const item = (
  id: string,
  slot: SnapshotItem["slot"],
  summary: string,
  quote = summary,
): SnapshotItem => ({
  id,
  itemVersionId: `${id}-v1`,
  slot,
  label: "confirmed",
  summary,
  quote,
});

const base = [
  item("i1", "deliverables", "A website for the bakery"),
  item(
    "i2",
    "features",
    "Online ordering and a contact form",
    "Online ordering, contact form",
  ),
  item("i3", "deadline", "20 December 2026"),
];
const terms = ["Two revision rounds are included."];
const build = (items: SnapshotItem[]) =>
  buildSnapshot({
    items,
    activeSlots: [...slots],
    types: [],
    standardTerms: terms,
  });

describe("buildSnapshot", () => {
  it("keeps the composed brief, the checklist and the item version ids", () => {
    const snapshot = build(base);
    const field = snapshot.brief.sections
      .flatMap((s) => s.fields)
      .find((f) => f.id === "deadline");
    expect(field?.value).toBe("20 December 2026");
    expect(snapshot.checklist.map((c) => c.text)).toContain(
      "Feature: Online ordering",
    );
    expect(snapshot.items).toContainEqual({
      itemId: "i3",
      itemVersionId: "i3-v1",
      slot: "deadline",
    });
  });

  it("lists slots with nothing confirmed as not covered", () => {
    expect(build(base).brief.notCovered).toEqual(["pages", "budget"]);
  });

  it("ignores anything that is not confirmed", () => {
    const unclear = {
      ...item("i4", "budget", "around 50k"),
      label: "unclear" as const,
    };
    const snapshot = build([...base, unclear]);
    expect(snapshot.items.map((i) => i.itemId)).not.toContain("i4");
    expect(snapshot.brief.notCovered).toContain("budget");
  });
});

describe("snapshotHash", () => {
  it("is the same for the same content and different when a value changes", () => {
    expect(snapshotHash(build(base))).toBe(snapshotHash(build([...base])));
    const edited = base.map((i) =>
      i.id === "i3" ? { ...i, summary: "22 December 2026" } : i,
    );
    expect(snapshotHash(build(edited))).not.toBe(snapshotHash(build(base)));
  });

  it("does not depend on key order", () => {
    const a = build(base);
    const reversed = (value: unknown): unknown =>
      Array.isArray(value)
        ? value.map(reversed)
        : value && typeof value === "object"
          ? Object.fromEntries(
              Object.entries(value)
                .reverse()
                .map(([k, v]) => [k, reversed(v)]),
            )
          : value;
    expect(snapshotHash(reversed(a) as typeof a)).toBe(snapshotHash(a));
  });
});

describe("diffSnapshots", () => {
  const before = build(base);

  it("finds nothing between identical snapshots", () => {
    expect(diffSnapshots(before, build(base))).toEqual({
      fields: [],
      checklist: { added: [], removed: [] },
      notCovered: { added: [], removed: [] },
    });
  });

  it("reports a changed field with the item versions behind both sides", () => {
    const after = build(
      base.map((i) =>
        i.id === "i3"
          ? { ...i, itemVersionId: "i3-v2", summary: "22 December 2026" }
          : i,
      ),
    );
    const { fields } = diffSnapshots(before, after);
    expect(fields).toEqual([
      {
        sectionId: "timeline",
        fieldId: "deadline",
        label: "Deadline",
        kind: "changed",
        before: "20 December 2026",
        after: "22 December 2026",
        beforeItemVersionIds: ["i3-v1"],
        afterItemVersionIds: ["i3-v2"],
      },
    ]);
  });

  it("reports an added field, new checklist entries and a slot that is now covered", () => {
    const after = build([
      ...base,
      item("i5", "pages", "Home, Menu and Contact", "Home, Menu, Contact"),
    ]);
    const diff = diffSnapshots(before, after);
    expect(diff.fields.map((f) => [f.fieldId, f.kind])).toEqual([
      ["pages", "added"],
    ]);
    expect(diff.checklist.added.map((c) => c.text)).toEqual([
      "Page: Home",
      "Page: Menu",
      "Page: Contact",
    ]);
    expect(diff.notCovered.removed).toEqual(["pages"]);
  });

  it("reports a removed field and the entries that went with it", () => {
    const after = build(base.filter((i) => i.id !== "i2"));
    const diff = diffSnapshots(before, after);
    expect(diff.fields.map((f) => [f.fieldId, f.kind])).toEqual([
      ["features", "removed"],
    ]);
    expect(diff.checklist.removed.map((c) => c.text)).toEqual([
      "Feature: Online ordering",
      "Feature: contact form",
    ]);
    expect(diff.notCovered.added).toEqual(["features"]);
  });
});

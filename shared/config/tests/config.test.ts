import { describe, expect, it } from "vitest";
import { config, parseConfig } from "@briefready/config";
import { LexiconEntry, SlotId } from "@briefready/contracts";
import { z } from "zod";

const slotIds = new Set(config.slots.map((s) => s.id));

describe("configuration", () => {
  it("defines every slot id exactly once, in dependency order", () => {
    expect(config.slots.map((s) => s.id)).toEqual(SlotId.options);
    expect(config.slots.map((s) => s.order)).toEqual(
      config.slots.map((_, i) => i),
    );
  });
  it("only lists known slots in checklists", () => {
    for (const list of config.checklists)
      for (const id of list.slots) expect(slotIds).toContain(id);
  });
  it("only maps lexicon terms to known slots, with no duplicate terms", () => {
    for (const entry of config.lexicon) expect(slotIds).toContain(entry.slot);
    const terms = config.lexicon.map((e) => e.term);
    expect(new Set(terms).size).toBe(terms.length);
  });
  it("has one question template per slot, each valid", () => {
    expect(config.questionTemplates.map((t) => t.slot).sort()).toEqual(
      [...slotIds].sort(),
    );
    for (const t of config.questionTemplates)
      for (const text of [t.missing, t.unclear]) {
        expect(text).toMatch(/\?$/);
        expect(text.split(/\s+/).length).toBeLessThanOrEqual(25);
      }
  });
  it.each([
    ["website", 13],
    ["mobile_app", 14],
    ["design_branding", 13],
    ["software_automation", 13],
  ])("resolves the %s checklist to %i slots", (type, count) => {
    const of = (id: string) =>
      config.checklists.find((c) => c.id === id)!.slots;
    expect(new Set([...of("universal"), ...of(type)]).size).toBe(count);
  });
  it("has seven examples within the input limits", () => {
    expect(config.examples).toHaveLength(7);
    for (const e of config.examples) {
      expect(e.text.length).toBeGreaterThanOrEqual(config.app.input.minLength);
      expect(e.text.length).toBeLessThanOrEqual(config.app.input.maxLength);
    }
  });
  it("only uses known slots in the brief layout", () => {
    const listed = config.app.briefSections.flatMap((s) => s.slots);
    expect([...listed].sort()).toEqual([...slotIds].sort());
    for (const slot of config.slots)
      expect(
        config.app.briefSections.find((s) => s.id === slot.briefSection)?.slots,
      ).toContain(slot.id);
  });
  it("fails loudly with the file name and field", () => {
    expect(() =>
      parseConfig("lexicon.json", z.array(LexiconEntry), [
        { term: "x", category: "style", slot: "style", severity: 9 },
      ]),
    ).toThrow(/lexicon\.json.*0\.severity/s);
  });
});

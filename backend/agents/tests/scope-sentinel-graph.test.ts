import { createLlmGateway } from "@briefready/llm";
import { describe, expect, it, vi } from "vitest";
import { runScopeSentinel, type SentinelInput } from "../src";

const signed = [
  {
    slot: "features",
    label: "Features",
    value: "Online ordering; menu page; contact form",
  },
  { slot: "deadline", label: "Deadline", value: "20 December 2026" },
];
const finding = (slot: string, quote: string) => ({
  slot,
  summary: quote,
  quote,
  evidenceRef: `ev-${slot}`,
});
const input = (findings: SentinelInput["findings"]): SentinelInput => ({
  signedVersion: 2,
  signed,
  findings,
});

/** A mock model: the classifier says `kind`, the impact writer says `note`. */
const gatewayFor = (kind: string, note: string) =>
  createLlmGateway({
    primary: {
      name: "mock",
      generate: vi.fn(async (prompt: { system: string }) =>
        JSON.stringify(prompt.system.includes("impact") ? { note } : { kind }),
      ),
    },
  });

describe("runScopeSentinel", () => {
  it("raises an addition when the model and the code agree", async () => {
    const out = await runScopeSentinel(
      input([finding("features", "Can we also add a blog?")]),
      gatewayFor("addition", "Adds a blog to the signed features."),
    );
    expect(out.raised).toEqual([
      expect.objectContaining({
        slot: "features",
        kind: "addition",
        evidenceRef: "ev-features",
        signedValue: "Online ordering; menu page; contact form",
        impactNote: "Adds a blog to the signed features.",
      }),
    ]);
    expect(out.asks).toEqual([]);
  });

  it("raises a change and a removal the same way", async () => {
    const change = await runScopeSentinel(
      input([finding("deadline", "Actually make it 22 December")]),
      gatewayFor("change", "Moves the signed deadline."),
    );
    expect(change.raised.map((r) => r.kind)).toEqual(["change"]);
    const removal = await runScopeSentinel(
      input([finding("features", "Let's drop the contact form")]),
      gatewayFor("removal", "Removes the contact form."),
    );
    expect(removal.raised.map((r) => r.kind)).toEqual(["removal"]);
  });

  it("never raises for a repeat of what was signed, even if the model says addition", async () => {
    const out = await runScopeSentinel(
      input([finding("deadline", "Just confirming, 20 December, right?")]),
      gatewayFor("addition", "x"),
    );
    expect(out.raised).toEqual([]);
    expect(out.clarifications).toBe(1);
  });

  it("asks a question when the model and the code disagree", async () => {
    const out = await runScopeSentinel(
      input([finding("features", "Can we also add a blog?")]),
      gatewayFor("change", "x"),
    );
    expect(out.raised).toEqual([]);
    expect(out.asks).toHaveLength(1);
    expect(out.asks[0]!.text).toContain("Online ordering");
  });

  it("ignores findings on slots that were not signed", async () => {
    const out = await runScopeSentinel(
      input([finding("budget", "Our budget is 50,000")]),
      gatewayFor("addition", "x"),
    );
    expect(out).toMatchObject({ raised: [], asks: [], clarifications: 0 });
  });

  it("replaces an impact note that invents a number with a note from the snapshot", async () => {
    const out = await runScopeSentinel(
      input([finding("features", "Can we also add a blog?")]),
      gatewayFor("addition", "Adds a blog and about ₹40,000 of work."),
    );
    const note = out.raised[0]!.impactNote;
    expect(note).not.toContain("40,000");
    expect(note).toContain("Online ordering");
  });

  it("falls back to the code's verdict when the model is unavailable", async () => {
    const down = createLlmGateway({
      primary: {
        name: "down",
        generate: vi.fn().mockRejectedValue(new Error("down")),
      },
    });
    const out = await runScopeSentinel(
      input([finding("features", "Can we also add a blog?")]),
      down,
    );
    expect(out.degraded).toBe(true);
    expect(out.raised.map((r) => r.kind)).toEqual(["addition"]);
  });
});

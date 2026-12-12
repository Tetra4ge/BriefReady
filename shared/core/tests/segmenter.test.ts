import { describe, expect, it } from "vitest";
import { segmentAndRuleCheck, segmentSource } from "../src/segmenter";
import { indexSentences } from "../src/text";

describe("segmentSource", () => {
  it("produces segments identical to v1 indexSentences when no hints are given", () => {
    const text =
      "Hi, we need a modern website. Budget is ₹50k.\n- Home page\n- Contact page";
    const v1 = indexSentences(text);
    const segs = segmentSource(text, { defaultSpeaker: "client" });

    expect(segs.map((s) => s.text)).toEqual(v1.map((s) => s.text));
    expect(segs.map((s) => [s.startInSource, s.endInSource])).toEqual(
      v1.map((s) => [s.start, s.end]),
    );
    expect(segs.every((s) => s.speaker === "client")).toBe(true);
    expect(segs.map((s) => s.position)).toEqual([1, 2, 3, 4]);
  });

  it("never crosses page boundaries", () => {
    const page1 = "First page ends without period";
    const page2 = "Second page starts here.";
    const plain = `${page1}\n${page2}`;
    const segs = segmentSource(plain, {
      hints: [
        { kind: "page", start: 0, end: page1.length },
        { kind: "page", start: page1.length + 1, end: plain.length },
      ],
    });
    expect(segs).toHaveLength(2);
    expect(segs[0]!.text).toBe(page1);
    expect(segs[1]!.text).toBe(page2);
    expect(plain.slice(segs[0]!.startInSource, segs[0]!.endInSource)).toBe(
      segs[0]!.text,
    );
    expect(plain.slice(segs[1]!.startInSource, segs[1]!.endInSource)).toBe(
      segs[1]!.text,
    );
  });

  it("keeps chat messages separate, splits multi-sentence messages, and preserves speaker", () => {
    const m1 = "Hi! Can you build an app?";
    const m2 = "Sure, what is your timeline?";
    const plain = `${m1}\n${m2}`;
    const segs = segmentSource(plain, {
      hints: [
        { kind: "message", start: 0, end: m1.length, speaker: "client" },
        {
          kind: "message",
          start: m1.length + 1,
          end: plain.length,
          speaker: "you",
        },
      ],
    });
    expect(segs.map((s) => [s.text, s.speaker])).toEqual([
      ["Hi!", "client"],
      ["Can you build an app?", "client"],
      ["Sure, what is your timeline?", "you"],
    ]);
    for (const seg of segs) {
      expect(plain.slice(seg.startInSource, seg.endInSource)).toBe(seg.text);
    }
  });

  it("splits utterance timestamps proportionally when multiple sentences appear", () => {
    const u = "First part. Second longer part here.";
    const segs = segmentSource(u, {
      hints: [
        {
          kind: "utterance",
          start: 0,
          end: u.length,
          speaker: "client",
          startedMs: 1000,
          endedMs: 4000,
          confidence: 0.88,
        },
      ],
    });
    expect(segs).toHaveLength(2);
    expect(segs[0]!.startedMs).toBe(1000);
    expect(segs[0]!.endedMs).toBeGreaterThan(1000);
    expect(segs[1]!.startedMs).toBe(segs[0]!.endedMs);
    expect(segs[1]!.endedMs).toBe(4000);
    expect(segs[0]!.confidence).toBe(0.88);
  });

  it("handles emoji and Indic script UTF-16 offsets accurately", () => {
    const plain = "🚀 वेबसाइट चाहिए। Budget ₹50k asap.";
    const segs = segmentSource(plain, { defaultSpeaker: "client" });
    expect(segs.length).toBeGreaterThanOrEqual(2);
    for (const seg of segs) {
      expect(plain.slice(seg.startInSource, seg.endInSource)).toBe(seg.text);
    }
  });

  it("runs rules per segment with segment-relative spans and finishes 200k chars under 5s", () => {
    const withHits = segmentAndRuleCheck("Build a modern site asap for ₹50k.", {
      defaultSpeaker: "client",
    });
    expect(withHits).toHaveLength(1);
    const seg = withHits[0]!;
    expect(seg.ruleHits.length).toBeGreaterThanOrEqual(2);
    for (const hit of seg.ruleHits) {
      expect(seg.text.slice(hit.start, hit.end)).toBe(hit.term);
    }

    const large = "Build a website with five pages. ".repeat(6000); // ~198k chars
    const t0 = performance.now();
    const largeRes = segmentAndRuleCheck(large);
    const elapsed = performance.now() - t0;
    expect(largeRes.length).toBe(6000);
    expect(elapsed).toBeLessThan(5000);
  }, 15_000);
});

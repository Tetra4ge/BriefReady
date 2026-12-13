import {
  guardSourceFindings,
  type GuardSegment,
  type GuardSourceContext,
  type ProposedFinding,
} from "@briefready/core/guard-v2";
import { describe, expect, it } from "vitest";
import {
  computeLatencyStats,
  generateTurnPcmFrames,
  loadScriptedCalls,
} from "../src/call-replay";

describe("scripted call replay fixtures", () => {
  it("verifies all scripted call outcomes under G1-G10 guard rules", () => {
    const calls = loadScriptedCalls();
    expect(calls).toHaveLength(3);

    for (const fixture of calls) {
      const segments: GuardSegment[] = fixture.turns.map((turn, idx) => ({
        id: `${fixture.id}-seg-${idx}`,
        position: idx + 1,
        text: turn.text,
        speaker: turn.channel,
        startedMs: turn.startedMs,
        endedMs: turn.endedMs,
        confidence: turn.confidence,
      }));

      const src: GuardSourceContext = {
        id: fixture.id,
        kind: "call_channel",
        author: "client",
        segments,
      };

      const proposals: ProposedFinding[] = fixture.proposedFindings.map(
        (p) => ({
          slot: p.slot,
          label: p.label,
          summary: p.summary,
          reason: p.reason,
          quotes: [
            {
              segmentId: segments[p.turnIndex]!.id,
              quote: p.quote,
            },
          ],
        }),
      );

      const guarded = guardSourceFindings(src, proposals);
      const actualBySlot = new Map<string, string>();
      for (const f of guarded.findings) {
        actualBySlot.set(f.slot, f.agreedOnCall ? "agreed_on_call" : f.label);
      }

      for (const [slot, expectedState] of Object.entries(
        fixture.expectedRadar,
      )) {
        expect(actualBySlot.get(slot) ?? "missing").toBe(expectedState);
      }

      const pcm = generateTurnPcmFrames(300);
      expect(pcm).toHaveLength(3);
      expect(pcm[0]!.byteLength).toBe(3200);
    }

    expect(computeLatencyStats([15, 25, 40, 80, 120])).toEqual({
      p50Ms: 40,
      p95Ms: 120,
    });
  });
});

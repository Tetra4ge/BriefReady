import type { SlotId } from "@briefready/contracts";
import { readFileSync } from "node:fs";

export type ScriptedTurn = {
  channel: "you" | "client";
  startedMs: number;
  endedMs: number;
  confidence: number;
  text: string;
};

export type ScriptedProposedFinding = {
  slot: SlotId;
  label: "confirmed" | "unclear";
  summary: string;
  reason: string;
  turnIndex: number;
  quote: string;
};

export type ScriptedCallFixture = {
  id: string;
  title: string;
  activeSlots: SlotId[];
  turns: ScriptedTurn[];
  proposedFindings: ScriptedProposedFinding[];
  expectedRadar: Record<
    string,
    "missing" | "unclear" | "confirmed" | "agreed_on_call"
  >;
};

export function loadScriptedCalls(): ScriptedCallFixture[] {
  const raw = readFileSync(
    new URL("../fixtures/calls/scripted-calls.json", import.meta.url),
    "utf8",
  );
  return JSON.parse(raw) as ScriptedCallFixture[];
}

/**
 * Generates synthetic 16 kHz mono 16-bit PCM frames (~100 ms / 3200 bytes each)
 * representing the duration of one spoken turn.
 */
export function generateTurnPcmFrames(durationMs: number): Buffer[] {
  const frameCount = Math.max(1, Math.round(durationMs / 100));
  const frameBytes = 3200; // 16000 Hz * 0.1s * 2 bytes
  return Array.from({ length: frameCount }, (_, idx) => {
    const buf = Buffer.alloc(frameBytes);
    // Low-amplitude 440 Hz tone so frames carry non-zero energy
    for (let i = 0; i < 1600; i++) {
      const sample = Math.round(
        Math.sin((2 * Math.PI * 440 * (idx * 1600 + i)) / 16000) * 1200,
      );
      buf.writeInt16LE(sample, i * 2);
    }
    return buf;
  });
}

export function computeLatencyStats(samplesMs: number[]): {
  p50Ms: number;
  p95Ms: number;
} {
  const sorted = [...samplesMs].sort((a, b) => a - b);
  if (sorted.length === 0) return { p50Ms: 0, p95Ms: 0 };
  const at = (p: number) =>
    sorted[
      Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1))
    ]!;
  return { p50Ms: Math.round(at(0.5)), p95Ms: Math.round(at(0.95)) };
}

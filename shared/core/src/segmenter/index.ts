import type { RuleHit } from "@briefready/contracts";
import type { Speaker, StructureHint } from "@briefready/contracts/v2";
import { z } from "zod";
import { runRules } from "../rules";
import { indexSentences, prepareText } from "../text";

type SpeakerValue = z.infer<typeof Speaker>;

export type SegmentedUnit = {
  position: number;
  text: string;
  startInSource: number;
  endInSource: number;
  speaker: SpeakerValue;
  startedMs: number | null;
  endedMs: number | null;
  confidence: number | null;
};

export type SegmentRuleHit = {
  kind: "vague_term" | "date" | "amount";
  term: string;
  slot: string;
  category: string;
  severity: number;
  isVague: boolean;
  dateKind: RuleHit["dateKind"] | null;
  amountKind: RuleHit["amountKind"] | null;
  start: number;
  end: number;
};

export type SegmentedWithRules = SegmentedUnit & {
  ruleHits: SegmentRuleHit[];
};

function distributeTimestamps(
  sentences: { text: string }[],
  startedMs: number | null | undefined,
  endedMs: number | null | undefined,
): { startedMs: number | null; endedMs: number | null }[] {
  if (
    startedMs == null ||
    endedMs == null ||
    endedMs < startedMs ||
    sentences.length === 0
  ) {
    return sentences.map(() => ({
      startedMs: startedMs ?? null,
      endedMs: endedMs ?? null,
    }));
  }
  if (sentences.length === 1) {
    return [{ startedMs, endedMs }];
  }
  const totalChars = sentences.reduce((sum, s) => sum + s.text.length, 0) || 1;
  const duration = endedMs - startedMs;
  let cursor = startedMs;
  return sentences.map((s, idx) => {
    const start = cursor;
    const isLast = idx === sentences.length - 1;
    const end = isLast
      ? endedMs
      : Math.round(start + (duration * s.text.length) / totalChars);
    cursor = end;
    return { startedMs: start, endedMs: end };
  });
}

/**
 * Pure segmenter for v2 sources.
 * - Without hints: produces segments identical to v1's `indexSentences`.
 * - With hints: never merges across hint boundaries (page, paragraph, message,
 *   utterance, line), splits multi-sentence units via `indexSentences`, and
 *   carries speaker, timestamps, and minimum confidence.
 */
export function segmentSource(
  plainText: string,
  options: {
    defaultSpeaker?: SpeakerValue;
    hints?: StructureHint[];
  } = {},
): SegmentedUnit[] {
  const defaultSpeaker = options.defaultSpeaker ?? "unknown";
  const hints = options.hints ?? [];

  if (hints.length === 0) {
    return indexSentences(plainText).map((s, idx) => ({
      position: idx + 1,
      text: s.text,
      startInSource: s.start,
      endInSource: s.end,
      speaker: defaultSpeaker,
      startedMs: null,
      endedMs: null,
      confidence: null,
    }));
  }

  const ordered = [...hints]
    .filter((h) => h.end > h.start && h.start < plainText.length)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const units: SegmentedUnit[] = [];
  for (const hint of ordered) {
    const startOffset = Math.max(0, hint.start);
    const endOffset = Math.min(plainText.length, hint.end);
    const slice = plainText.slice(startOffset, endOffset);
    const sentences = indexSentences(slice);
    if (sentences.length === 0) continue;

    const times = distributeTimestamps(
      sentences,
      hint.startedMs,
      hint.endedMs,
    );

    for (let i = 0; i < sentences.length; i++) {
      const s = sentences[i]!;
      const t = times[i]!;
      units.push({
        position: units.length + 1,
        text: s.text,
        startInSource: startOffset + s.start,
        endInSource: startOffset + s.end,
        speaker: hint.speaker ?? defaultSpeaker,
        startedMs: t.startedMs,
        endedMs: t.endedMs,
        confidence: hint.confidence ?? null,
      });
    }
  }

  return units;
}

/**
 * Segments a source and runs the v1 rules engine on each segment, returning
 * segment-relative rule-hit spans ready for `sources.saveSegments`.
 */
export function segmentAndRuleCheck(
  plainText: string,
  options: {
    defaultSpeaker?: SpeakerValue;
    hints?: StructureHint[];
  } = {},
): SegmentedWithRules[] {
  const units = segmentSource(plainText, options);
  if (units.length === 0) return [];

  const buckets: SegmentRuleHit[][] = units.map(() => []);
  const CHUNK_CHARS = 4000;

  let i = 0;
  while (i < units.length) {
    const chunkStart = units[i]!.startInSource;
    let j = i;
    while (
      j + 1 < units.length &&
      units[j + 1]!.endInSource - chunkStart <= CHUNK_CHARS
    ) {
      j++;
    }
    const chunkEnd = units[j]!.endInSource;
    const chunkText = plainText.slice(chunkStart, chunkEnd);
    const prepared = prepareText(chunkText);
    const { ruleHits } = runRules(prepared);

    let segIdx = i;
    for (const hit of ruleHits) {
      const absStart = chunkStart + hit.span.start;
      const absEnd = chunkStart + hit.span.end;
      while (segIdx <= j && units[segIdx]!.endInSource <= absStart) {
        segIdx++;
      }
      if (segIdx > j) break;
      const seg = units[segIdx]!;
      if (absStart >= seg.startInSource && absEnd <= seg.endInSource) {
        buckets[segIdx]!.push({
          kind: hit.kind,
          term: hit.text,
          slot: hit.slot,
          category: hit.category,
          severity: hit.severity,
          isVague: hit.isVague,
          dateKind: hit.dateKind ?? null,
          amountKind: hit.amountKind ?? null,
          start: absStart - seg.startInSource,
          end: absEnd - seg.startInSource,
        });
      }
    }
    i = j + 1;
  }

  return units.map((unit, idx) => ({
    ...unit,
    ruleHits: buckets[idx]!,
  }));
}

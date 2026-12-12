import {
  StructureHint,
  type EventPayload,
  type Speaker,
} from "@briefready/contracts/v2";
import { segmentAndRuleCheck } from "@briefready/core/segmenter";
import { sources, type Tx } from "@briefready/db";
import { sql } from "kysely";
import { z } from "zod";
import type { EventHandler } from "../consumer";

type SpeakerVal = z.infer<typeof Speaker>;

function speakerFromAuthor(author: string): SpeakerVal {
  if (author === "client") return "client";
  if (author === "you") return "you";
  return "unknown";
}

/**
 * Locks the source row, skips if already ingested, runs the TypeScript
 * segmenter + rules engine, stores segments + rule hits, marks status
 * `ingested`, and emits `source.ingested` — all in one transaction.
 */
export async function segmentSourceById(
  tx: Tx,
  scope: { workspaceId: string; projectId: string },
  sourceId: string,
) {
  const { rows } = await sql<{
    id: string;
    status: string;
    author: string;
    plainText: string | null;
    extractionMeta: Record<string, unknown> | null;
  }>`
    select id, status, author, plain_text, extraction_meta
    from source
    where id = ${sourceId}::uuid and project_id = ${scope.projectId}::uuid
    for update
  `.execute(tx);

  const row = rows[0];
  if (!row || row.status === "ingested" || row.status === "failed") return;
  if (!row.plainText) return;

  const rawHints = Array.isArray(row.extractionMeta?.hints)
    ? row.extractionMeta.hints
    : [];
  const hints = z.array(StructureHint).safeParse(rawHints);

  const segmented = segmentAndRuleCheck(row.plainText, {
    defaultSpeaker: speakerFromAuthor(row.author),
    hints: hints.success ? hints.data : [],
  });

  await sources.saveSegments(
    tx,
    { actor: { kind: "system", id: "segmenter" } },
    scope,
    sourceId,
    segmented.map((s) => ({
      text: s.text,
      startInSource: s.startInSource,
      endInSource: s.endInSource,
      speaker: s.speaker,
      startedMs: s.startedMs,
      endedMs: s.endedMs,
      confidence: s.confidence,
      ruleHits: s.ruleHits,
    })),
  );
}

/** Handles `source.extracted` emitted by the Python extractor. */
export const sourceSegmenterHandler: EventHandler = async (
  tx,
  { envelope, eventType, payload },
) => {
  if (eventType !== "source.extracted") return;
  if (!envelope.project_id) return;
  const p = payload as EventPayload<"source.extracted">;
  await segmentSourceById(
    tx,
    { workspaceId: envelope.workspace_id, projectId: envelope.project_id },
    p.sourceId,
  );
};

import type {
  ExtractionComplete,
  ExtractionReasonCode,
  SourceAuthor,
  SourceKind,
} from "@briefready/contracts/v2";
import type { Insertable } from "kysely";
import { createHash } from "node:crypto";
import type { Tx } from "../client";
import type { Json, RuleHit, Segment } from "../types";
import { audit, emit, type Cause, type Scope } from "./record";

type ProjectScope = Scope & { projectId: string };

const select = (tx: Tx, projectId: string) =>
  tx
    .selectFrom("source")
    .select([
      "id",
      "kind",
      "author",
      "channelLabel",
      "receivedAt",
      "status",
      "failureReason",
      "fileName",
      "mimeType",
      "repeatOf",
      "createdAt",
    ])
    .where("projectId", "=", projectId);

export const list = (tx: Tx, projectId: string) =>
  select(tx, projectId).orderBy("receivedAt").orderBy("createdAt").execute();

export const get = (tx: Tx, projectId: string, id: string) =>
  select(tx, projectId).where("id", "=", id).executeTakeFirst();

export async function detail(tx: Tx, projectId: string, id: string) {
  const row = await select(tx, projectId)
    .select("plainText")
    .where("id", "=", id)
    .executeTakeFirst();
  if (!row) return undefined;
  const segments = await tx
    .selectFrom("segment")
    .select([
      "id",
      "position",
      "text",
      "startInSource",
      "endInSource",
      "speaker",
    ])
    .where("sourceId", "=", id)
    .orderBy("position")
    .execute();
  return { ...row, segments };
}

export const findByHash = (tx: Tx, projectId: string, contentHash: string) =>
  select(tx, projectId)
    .where("contentHash", "=", contentHash)
    .executeTakeFirst();

export const findByPath = (tx: Tx, projectId: string, storagePath: string) =>
  select(tx, projectId)
    .where("storagePath", "=", storagePath)
    .executeTakeFirst();

export type NewSource = {
  kind: SourceKind;
  author: SourceAuthor;
  channelLabel: string;
  receivedAt: Date;
  plainText?: string;
  contentHash?: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  storagePath?: string;
};

/** Stores a source as pending and announces it. */
export async function create(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  input: NewSource,
) {
  const { id } = await tx
    .insertInto("source")
    .values({ ...scope, ...input })
    .returning("id")
    .executeTakeFirstOrThrow();
  await audit(tx, cause, scope, "create", "source", id);
  await emit(tx, cause, scope, "source.created", {
    sourceId: id,
    kind: input.kind,
    author: input.author,
  });
  return (await get(tx, scope.projectId, id))!;
}

/** Marks a pending source as segmenting when routed to the TypeScript segmenter. */
export async function markSegmenting(tx: Tx, projectId: string, id: string) {
  return tx
    .updateTable("source")
    .set({ status: "segmenting" })
    .where("id", "=", id)
    .where("projectId", "=", projectId)
    .where("status", "=", "pending")
    .returning("id")
    .executeTakeFirst();
}

/** Queues a failed source again. Returns nothing unless it had failed. */
export async function retry(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  id: string,
) {
  const row = await tx
    .updateTable("source")
    .set({ status: "pending", failureReason: null })
    .where("id", "=", id)
    .where("projectId", "=", scope.projectId)
    .where("status", "=", "failed")
    .returning(["kind", "author"])
    .executeTakeFirst();
  if (!row) return undefined;
  await audit(tx, cause, scope, "retry", "source", id);
  await emit(tx, cause, scope, "source.created", {
    sourceId: id,
    kind: row.kind,
    author: row.author,
  });
  return get(tx, scope.projectId, id);
}

export type NewSegment = Pick<
  Insertable<Segment>,
  | "text"
  | "startInSource"
  | "endInSource"
  | "speaker"
  | "startedMs"
  | "endedMs"
  | "confidence"
> & {
  /** Spans are relative to the segment text. */
  ruleHits?: Omit<
    Insertable<RuleHit>,
    "id" | "workspaceId" | "segmentId" | "createdAt" | "updatedAt"
  >[];
};

/** The segmenter's result: stored together, then announced once. */
export async function saveSegments(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  sourceId: string,
  segments: NewSegment[],
) {
  const saved: { id: string; position: number }[] = [];
  let ruleHitCount = 0;
  for (const [index, { ruleHits = [], ...segment }] of segments.entries()) {
    const row = await tx
      .insertInto("segment")
      .values({
        ...segment,
        workspaceId: scope.workspaceId,
        sourceId,
        position: index + 1,
      })
      .returning(["id", "position"])
      .executeTakeFirstOrThrow();
    saved.push(row);
    ruleHitCount += ruleHits.length;
    if (ruleHits.length)
      await tx
        .insertInto("ruleHit")
        .values(
          ruleHits.map((hit) => ({
            ...hit,
            workspaceId: scope.workspaceId,
            segmentId: row.id,
          })),
        )
        .execute();
  }
  await tx
    .updateTable("source")
    .set({ status: "ingested" })
    .where("id", "=", sourceId)
    .where("projectId", "=", scope.projectId)
    .execute();
  await audit(tx, cause, scope, "ingest", "source", sourceId);
  await emit(tx, cause, scope, "source.ingested", {
    sourceId,
    segmentCount: saved.length,
    ruleHitCount,
  });
  return saved;
}

/**
 * Atomically transitions a pending source to extracting (br_internal only).
 * Returns undefined if the source was already claimed or does not exist.
 */
export async function beginExtraction(tx: Tx, sourceId: string) {
  return tx
    .updateTable("source")
    .set({ status: "extracting", updatedAt: new Date() })
    .where("id", "=", sourceId)
    .where("status", "=", "pending")
    .returning([
      "id",
      "workspaceId",
      "projectId",
      "kind",
      "author",
      "fileName",
      "mimeType",
      "storagePath",
      "extractionMeta",
    ])
    .executeTakeFirst();
}

/**
 * Stores extracted plain text and structure hints, checks for duplicates, and
 * emits `source.extracted` (or `source.failed` on duplicate).
 */
export async function completeExtraction(
  tx: Tx,
  cause: Cause,
  sourceId: string,
  input: ExtractionComplete,
) {
  const row = await tx
    .selectFrom("source")
    .select(["id", "workspaceId", "projectId"])
    .where("id", "=", sourceId)
    .executeTakeFirst();
  if (!row) return undefined;

  const scope = { workspaceId: row.workspaceId, projectId: row.projectId };
  const contentHash = createHash("sha256")
    .update(input.plainText)
    .digest("hex");

  const earlier = await tx
    .selectFrom("source")
    .select(["id"])
    .where("projectId", "=", row.projectId)
    .where("contentHash", "=", contentHash)
    .where("id", "!=", sourceId)
    .executeTakeFirst();

  if (earlier) {
    const reason = `DUPLICATE_OF:${earlier.id}`;
    await tx
      .updateTable("source")
      .set({
        status: "failed",
        failureReason: reason,
        updatedAt: new Date(),
      })
      .where("id", "=", sourceId)
      .execute();
    await audit(tx, cause, scope, "fail", "source", sourceId, {
      after: { reason },
    });
    await emit(tx, cause, scope, "source.failed", {
      sourceId,
      stage: "extract",
      reasonCode: "DUPLICATE_OF",
    });
    return { status: "failed" as const, reason };
  }

  const meta = {
    ...input.meta,
    hints: input.hints,
    pageCount: input.pageCount,
    language: input.language,
    confidence: input.confidence,
  };

  await tx
    .updateTable("source")
    .set({
      plainText: input.plainText,
      contentHash,
      extractionMeta: meta as Json,
      status: "segmenting",
      failureReason: null,
      updatedAt: new Date(),
    })
    .where("id", "=", sourceId)
    .execute();

  await audit(tx, cause, scope, "extract", "source", sourceId);
  await emit(tx, cause, scope, "source.extracted", {
    sourceId,
    pageCount: input.pageCount,
    language: input.language,
    confidence: input.confidence,
  });

  return { status: "segmenting" as const };
}

/** Marks a source as failed during extraction and emits `source.failed`. */
export async function failExtraction(
  tx: Tx,
  cause: Cause,
  sourceId: string,
  reasonCode: ExtractionReasonCode,
  message?: string,
) {
  const row = await tx
    .selectFrom("source")
    .select(["id", "workspaceId", "projectId"])
    .where("id", "=", sourceId)
    .executeTakeFirst();
  if (!row) return undefined;

  const scope = { workspaceId: row.workspaceId, projectId: row.projectId };
  const reason = message ? `${reasonCode}: ${message}` : reasonCode;

  await tx
    .updateTable("source")
    .set({
      status: "failed",
      failureReason: reason,
      updatedAt: new Date(),
    })
    .where("id", "=", sourceId)
    .execute();

  await audit(tx, cause, scope, "fail", "source", sourceId, {
    after: { reason },
  });
  await emit(tx, cause, scope, "source.failed", {
    sourceId,
    stage: "extract",
    reasonCode,
  });

  return { status: "failed" as const, reason };
}

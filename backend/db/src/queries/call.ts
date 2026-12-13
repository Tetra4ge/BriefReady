import type { Speaker } from "@briefready/contracts/v2";
import type { Tx } from "../client";
import { audit, emit, type Cause, type Scope } from "./record";

type ProjectScope = Scope & { projectId: string };

const callColumns = [
  "id",
  "projectId",
  "status",
  "consentConfirmedAt",
  "sttProvider",
  "sttModel",
  "clientSourceId",
  "youSourceId",
  "startedAt",
  "endedAt",
  "latencyP50Ms",
  "latencyP95Ms",
  "createdAt",
] as const;

export const list = (tx: Tx, projectId: string) =>
  tx
    .selectFrom("call")
    .select(callColumns)
    .where("projectId", "=", projectId)
    .orderBy("createdAt", "desc")
    .execute();

export const get = (tx: Tx, projectId: string, id: string) =>
  tx
    .selectFrom("call")
    .select(callColumns)
    .where("projectId", "=", projectId)
    .where("id", "=", id)
    .executeTakeFirst();

export async function detail(tx: Tx, projectId: string, id: string) {
  const row = await get(tx, projectId, id);
  if (!row) return undefined;

  const sourceIds = [row.clientSourceId, row.youSourceId].filter(
    (s): s is string => Boolean(s),
  );

  const segments = sourceIds.length
    ? await tx
        .selectFrom("segment")
        .select([
          "id",
          "sourceId",
          "position",
          "text",
          "startInSource",
          "endInSource",
          "speaker",
          "startedMs",
          "endedMs",
          "confidence",
        ])
        .where("sourceId", "in", sourceIds)
        .orderBy("startedMs")
        .orderBy("position")
        .execute()
    : [];

  return {
    ...row,
    clientSegments: segments.filter((s) => s.sourceId === row.clientSourceId),
    youSegments: segments.filter((s) => s.sourceId === row.youSourceId),
  };
}

export async function create(tx: Tx, cause: Cause, scope: ProjectScope) {
  const { id } = await tx
    .insertInto("call")
    .values(scope)
    .returning("id")
    .executeTakeFirstOrThrow();
  await audit(tx, cause, scope, "create", "call", id);
  return id;
}

/** The database refuses a live call without a consent time. */
export async function start(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  id: string,
  consentConfirmedAt: Date,
) {
  await tx
    .updateTable("call")
    .set({ status: "live", consentConfirmedAt, startedAt: new Date() })
    .where("id", "=", id)
    .where("projectId", "=", scope.projectId)
    .execute();
  await audit(tx, cause, scope, "start", "call", id);
  await emit(tx, cause, scope, "call.started", { callId: id });
}

/**
 * Creates the two call_channel sources (`client` and `you`) and starts a live call
 * in one transaction after verifying consent.
 */
export async function startNewCall(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  input: {
    consentConfirmedAt: Date;
    sttProvider?: string;
    sttModel?: string;
  },
) {
  const now = new Date();
  const clientSource = await tx
    .insertInto("source")
    .values({
      ...scope,
      kind: "call_channel",
      author: "client",
      channelLabel: "Live call (client)",
      receivedAt: now,
      status: "ingested",
      plainText: "",
    })
    .returning("id")
    .executeTakeFirstOrThrow();

  const youSource = await tx
    .insertInto("source")
    .values({
      ...scope,
      kind: "call_channel",
      author: "you",
      channelLabel: "Live call (you)",
      receivedAt: now,
      status: "ingested",
      plainText: "",
    })
    .returning("id")
    .executeTakeFirstOrThrow();

  const created = await tx
    .insertInto("call")
    .values({
      ...scope,
      status: "live",
      consentConfirmedAt: input.consentConfirmedAt,
      sttProvider: input.sttProvider ?? null,
      sttModel: input.sttModel ?? null,
      clientSourceId: clientSource.id,
      youSourceId: youSource.id,
      startedAt: now,
    })
    .returning(callColumns)
    .executeTakeFirstOrThrow();

  await audit(tx, cause, scope, "start", "call", created.id);
  await emit(tx, cause, scope, "call.started", { callId: created.id });
  return created;
}

export async function appendSegment(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  input: {
    callId: string;
    sourceId: string;
    text: string;
    speaker: Speaker;
    startedMs: number | null;
    endedMs: number | null;
    confidence: number | null;
  },
) {
  const src = await tx
    .selectFrom("source")
    .select(["plainText"])
    .where("id", "=", input.sourceId)
    .where("projectId", "=", scope.projectId)
    .executeTakeFirstOrThrow();

  const last = await tx
    .selectFrom("segment")
    .select(["position"])
    .where("sourceId", "=", input.sourceId)
    .orderBy("position", "desc")
    .limit(1)
    .executeTakeFirst();

  const existingText = src.plainText ?? "";
  const separator = existingText.length > 0 ? "\n" : "";
  const startInSource = existingText.length + separator.length;
  const endInSource = startInSource + input.text.length;
  const position = (last?.position ?? 0) + 1;

  await tx
    .updateTable("source")
    .set({
      plainText: `${existingText}${separator}${input.text}`,
      updatedAt: new Date(),
    })
    .where("id", "=", input.sourceId)
    .execute();

  const row = await tx
    .insertInto("segment")
    .values({
      workspaceId: scope.workspaceId,
      sourceId: input.sourceId,
      position,
      text: input.text,
      startInSource,
      endInSource,
      speaker: input.speaker,
      startedMs: input.startedMs,
      endedMs: input.endedMs,
      confidence: input.confidence,
      isFinal: true,
    })
    .returning([
      "id",
      "sourceId",
      "position",
      "text",
      "startInSource",
      "endInSource",
      "speaker",
      "startedMs",
      "endedMs",
      "confidence",
    ])
    .executeTakeFirstOrThrow();

  await emit(tx, cause, scope, "call.segment.final", {
    callId: input.callId,
    segmentId: row.id,
    speaker: input.speaker,
  });

  return row;
}

export async function updateProvider(
  tx: Tx,
  id: string,
  sttProvider: string,
  sttModel: string | null,
) {
  await tx
    .updateTable("call")
    .set({ sttProvider, sttModel, updatedAt: new Date() })
    .where("id", "=", id)
    .execute();
}

export async function recordLatency(
  tx: Tx,
  id: string,
  latencyP50Ms: number | null,
  latencyP95Ms: number | null,
) {
  await tx
    .updateTable("call")
    .set({ latencyP50Ms, latencyP95Ms, updatedAt: new Date() })
    .where("id", "=", id)
    .execute();
}

export async function end(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  id: string,
) {
  const endedAt = new Date();
  const row = await tx
    .updateTable("call")
    .set({ status: "ended", endedAt, updatedAt: endedAt })
    .where("id", "=", id)
    .where("projectId", "=", scope.projectId)
    .where("status", "=", "live")
    .returning("startedAt")
    .executeTakeFirst();
  if (!row) return false;
  await audit(tx, cause, scope, "end", "call", id);
  await emit(tx, cause, scope, "call.ended", {
    callId: id,
    durationMs: Math.max(0, endedAt.getTime() - row.startedAt!.getTime()),
  });
  return true;
}

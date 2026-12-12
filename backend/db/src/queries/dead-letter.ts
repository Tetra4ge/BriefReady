import type { DeadLetterStatus } from "@briefready/contracts/v2";
import type { z } from "zod";
import type { Tx } from "../client";
import type { Json } from "../types";
import { audit, type Cause, type Scope } from "./record";

type Status = z.infer<typeof DeadLetterStatus>;

export type NewDeadLetter = {
  workspaceId: string;
  projectId: string | null;
  eventId: string;
  eventType: string;
  topic: string;
  consumerGroup: string;
  partitionKey: string;
  envelope: Record<string, unknown>;
  errorCode: string;
  errorMessage?: string | null;
  attempts: number;
  firstFailedAt: Date;
};

export type DeadLetterFilters = {
  topic?: string;
  eventType?: string;
  errorCode?: string;
  status?: Status;
};

const select = (tx: Tx, workspaceId: string) =>
  tx
    .selectFrom("deadLetter")
    .select([
      "id",
      "workspaceId",
      "projectId",
      "eventId",
      "eventType",
      "topic",
      "consumerGroup",
      "partitionKey",
      "envelope",
      "errorCode",
      "errorMessage",
      "attempts",
      "firstFailedAt",
      "status",
      "resolutionReason",
      "resolvedAt",
      "resolvedBy",
      "createdAt",
    ])
    .where("workspaceId", "=", workspaceId);

/** Stores a failed event delivery from a *.dlq consumer (br_internal only). */
export async function record(tx: Tx, input: NewDeadLetter) {
  return tx
    .insertInto("deadLetter")
    .values({
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      eventId: input.eventId,
      eventType: input.eventType,
      topic: input.topic,
      consumerGroup: input.consumerGroup,
      partitionKey: input.partitionKey,
      envelope: input.envelope as Json,
      errorCode: input.errorCode,
      errorMessage: input.errorMessage ?? null,
      attempts: input.attempts,
      firstFailedAt: input.firstFailedAt,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
}

export async function list(
  tx: Tx,
  workspaceId: string,
  filters: DeadLetterFilters = {},
) {
  let q = select(tx, workspaceId);
  if (filters.topic) q = q.where("topic", "=", filters.topic);
  if (filters.eventType) q = q.where("eventType", "=", filters.eventType);
  if (filters.errorCode) q = q.where("errorCode", "=", filters.errorCode);
  if (filters.status) q = q.where("status", "=", filters.status);
  return q.orderBy("firstFailedAt", "desc").execute();
}

export const get = (tx: Tx, workspaceId: string, id: string) =>
  select(tx, workspaceId).where("id", "=", id).executeTakeFirst();

export async function markReplayed(
  tx: Tx,
  cause: Cause,
  scope: Scope,
  id: string,
) {
  const row = await tx
    .updateTable("deadLetter")
    .set({
      status: "replayed",
      resolvedAt: new Date(),
      resolvedBy: cause.actor.id,
    })
    .where("id", "=", id)
    .where("workspaceId", "=", scope.workspaceId)
    .where("status", "=", "open")
    .returning("id")
    .executeTakeFirst();
  if (!row) return undefined;
  await audit(tx, cause, scope, "replay", "dead_letter", id);
  return get(tx, scope.workspaceId, id);
}

export async function markDiscarded(
  tx: Tx,
  cause: Cause,
  scope: Scope,
  id: string,
  reason: string,
) {
  const row = await tx
    .updateTable("deadLetter")
    .set({
      status: "discarded",
      resolutionReason: reason,
      resolvedAt: new Date(),
      resolvedBy: cause.actor.id,
    })
    .where("id", "=", id)
    .where("workspaceId", "=", scope.workspaceId)
    .where("status", "=", "open")
    .returning("id")
    .executeTakeFirst();
  if (!row) return undefined;
  await audit(tx, cause, scope, "discard", "dead_letter", id, {
    after: { reason },
  });
  return get(tx, scope.workspaceId, id);
}

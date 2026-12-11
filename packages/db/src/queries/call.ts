import type { Tx } from "../client";
import { audit, emit, type Cause, type Scope } from "./record";

type ProjectScope = Scope & { projectId: string };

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

export async function end(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  id: string,
) {
  const endedAt = new Date();
  const row = await tx
    .updateTable("call")
    .set({ status: "ended", endedAt })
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

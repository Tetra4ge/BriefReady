import type { ChangeKind, ChangeStatus } from "@briefready/contracts/v2";
import type { Tx } from "../client";
import { audit, emit, type Cause, type Scope } from "./record";

type ProjectScope = Scope & { projectId: string };

const select = (tx: Tx, projectId: string) =>
  tx
    .selectFrom("changeRequest as c")
    .innerJoin("evidence as e", "e.id", "c.evidenceId")
    .innerJoin("segment as g", "g.id", "e.segmentId")
    .innerJoin("itemVersion as v", "v.id", "e.itemVersionId")
    .select([
      "c.id",
      "c.againstVersion",
      "c.kind",
      "c.slot",
      "c.signedValue",
      "c.impactNote",
      "c.status",
      "c.createdAt",
      "c.evidenceId",
      "e.quote as evidenceQuote",
      "g.sourceId as evidenceSourceId",
      "v.itemId as itemId",
      "v.id as heldVersionId",
      "v.summary as proposedValue",
    ])
    .where("c.projectId", "=", projectId);

export const list = (tx: Tx, projectId: string, status?: ChangeStatus) => {
  let query = select(tx, projectId).orderBy("c.createdAt", "desc");
  if (status) query = query.where("c.status", "=", status);
  return query.execute();
};

export const get = (tx: Tx, projectId: string, id: string) =>
  select(tx, projectId).where("c.id", "=", id).executeTakeFirst();

export const openCount = async (tx: Tx, projectId: string) => {
  const { count } = await tx
    .selectFrom("changeRequest")
    .select((e) => e.fn.countAll<string>().as("count"))
    .where("projectId", "=", projectId)
    .where("status", "=", "open")
    .executeTakeFirstOrThrow();
  return Number(count);
};

/** The client's words behind the request are an evidence row; the request never exists without it. */
export async function raise(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  input: {
    againstVersion: number;
    kind: Exclude<ChangeKind, "clarification">;
    slot: string;
    evidenceId: string;
    signedValue: string;
    impactNote: string;
  },
) {
  const row = await tx
    .insertInto("changeRequest")
    .values({ ...scope, ...input })
    .returning("id")
    .executeTakeFirstOrThrow();
  await audit(tx, cause, scope, "raise", "change_request", row.id);
  await emit(tx, cause, scope, "changerequest.raised", {
    changeRequestId: row.id,
    kind: input.kind,
    slot: input.slot as never,
  });
  return row.id;
}

/** Returns nothing unless the request was still open. */
export async function decide(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  id: string,
  decision: "accepted" | "rejected",
) {
  const claimed = await tx
    .updateTable("changeRequest")
    .set({ status: decision, updatedAt: new Date() })
    .where("id", "=", id)
    .where("projectId", "=", scope.projectId)
    .where("status", "=", "open")
    .executeTakeFirst();
  if (!claimed.numUpdatedRows) return undefined;
  await audit(tx, cause, scope, decision, "change_request", id);
  await emit(tx, cause, scope, "changerequest.decided", {
    changeRequestId: id,
    decision,
  });
  return get(tx, scope.projectId, id);
}

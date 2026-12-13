import type { ApprovalKind } from "@briefready/contracts/v2";
import type { Tx } from "../client";
import * as question from "./question";
import { audit, emit, type Cause, type Scope } from "./record";

type ProjectScope = Scope & { projectId: string };

const select = (tx: Tx, workspaceId: string) =>
  tx
    .selectFrom("approval")
    .select([
      "id",
      "projectId",
      "kind",
      "status",
      "payload",
      "workflowId",
      "createdAt",
    ])
    .$narrowType<{ payload: Record<string, unknown> }>()
    .where("workspaceId", "=", workspaceId);

export const pending = (tx: Tx, workspaceId: string) =>
  select(tx, workspaceId)
    .where("status", "=", "pending")
    .orderBy("createdAt")
    .execute();

export const get = (tx: Tx, workspaceId: string, id: string) =>
  select(tx, workspaceId).where("id", "=", id).executeTakeFirst();

export async function request(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  kind: ApprovalKind,
  payload: Record<string, unknown>,
  workflowId?: string | null,
) {
  const { id } = await tx
    .insertInto("approval")
    .values({
      ...scope,
      kind,
      payload: JSON.stringify(payload),
      ...(workflowId ? { workflowId } : {}),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await audit(tx, cause, scope, "request", "approval", id);
  await emit(tx, cause, scope, "approval.requested", { approvalId: id, kind });
  return (await get(tx, scope.workspaceId, id))!;
}

/** Marks a set of draft questions approved and asks for the link to be sent. */
export async function requestPortalLink(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  questions: { id: string; text: string }[],
) {
  const ids = questions.map((q) => q.id);
  await question.setStatus(tx, ids, "draft", "approved");
  return request(tx, cause, scope, "portal_link", {
    questionIds: ids,
    questions: questions.map(({ id, text }) => ({ id, text })),
  });
}

/** Returns nothing unless the approval was still pending. */
export async function decide(
  tx: Tx,
  cause: Cause,
  workspaceId: string,
  id: string,
  decision: "approved" | "rejected",
  editedPayload?: Record<string, unknown>,
) {
  const updateValues: {
    status: "approved" | "rejected";
    decidedBy: string;
    decidedAt: Date;
    payload?: string;
  } = {
    status: decision,
    decidedBy: cause.actor.id,
    decidedAt: new Date(),
  };
  if (decision === "approved" && editedPayload) {
    updateValues.payload = JSON.stringify(editedPayload);
  }
  const row = await tx
    .updateTable("approval")
    .set(updateValues)
    .where("id", "=", id)
    .where("workspaceId", "=", workspaceId)
    .where("status", "=", "pending")
    .returning(["projectId", "kind", "payload"])
    .executeTakeFirst();
  if (!row) return undefined;
  const scope = { workspaceId, projectId: row.projectId };
  const ids = (row.payload as { questionIds?: string[] }).questionIds;
  if (decision === "rejected" && row.kind === "portal_link" && ids?.length)
    await question.setStatus(tx, ids, "approved", "draft");
  if (decision === "rejected" && row.kind === "brief_send") {
    // the brief goes back to a draft; the link that was made for it stops working
    const sent = row.payload as { linkId?: string; briefVersionId?: string };
    if (sent.linkId)
      await tx
        .updateTable("portalLink")
        .set({ revoked: true })
        .where("id", "=", sent.linkId)
        .execute();
    if (sent.briefVersionId)
      await tx
        .updateTable("briefVersion")
        .set({ status: "draft" })
        .where("id", "=", sent.briefVersionId)
        .where("status", "=", "sent")
        .execute();
    await tx
      .updateTable("project")
      .set({ status: "ready" })
      .where("id", "=", row.projectId)
      .where("status", "=", "awaiting_signature")
      .execute();
  }
  await audit(tx, cause, scope, decision, "approval", id);
  await emit(tx, cause, scope, "approval.decided", {
    approvalId: id,
    decision,
  });
  return get(tx, workspaceId, id);
}

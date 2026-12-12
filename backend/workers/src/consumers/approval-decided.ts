import type { EventPayload } from "@briefready/contracts/v2";
import type { EventHandler } from "@briefready/events";
import type { Client } from "@temporalio/client";

export const APPROVAL_DECIDED_SIGNAL = "approvalDecided";

export type ApprovalDecidedSignalPayload = {
  approvalId: string;
  decision: "approved" | "rejected";
};

/**
 * Consumes `approval.decided` events, looks up the stored `workflow_id`
 * on the approval row, and signals the waiting Temporal workflow.
 */
export function createApprovalDecidedConsumer(
  temporalClient: Pick<Client, "workflow">,
): EventHandler {
  return async (tx, { envelope, eventType, payload }) => {
    if (eventType !== "approval.decided") return;
    const p = payload as EventPayload<"approval.decided">;

    const row = await tx
      .selectFrom("approval")
      .select(["id", "workflowId"])
      .where("id", "=", p.approvalId)
      .where("workspaceId", "=", envelope.workspace_id)
      .executeTakeFirst();

    if (!row?.workflowId) return;

    const handle = temporalClient.workflow.getHandle(row.workflowId);
    const signalPayload: ApprovalDecidedSignalPayload = {
      approvalId: p.approvalId,
      decision: p.decision,
    };
    await handle.signal(APPROVAL_DECIDED_SIGNAL, signalPayload);
  };
}

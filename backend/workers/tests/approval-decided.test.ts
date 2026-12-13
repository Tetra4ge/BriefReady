import type { Tx } from "@briefready/db";
import type { Client } from "@temporalio/client";
import { describe, expect, it, vi } from "vitest";
import {
  APPROVAL_DECIDED_SIGNAL,
  createApprovalDecidedConsumer,
} from "../src/consumers/approval-decided";

const APPROVAL_ID = "11111111-1111-4111-8111-111111111111";
const WORKSPACE_ID = "22222222-2222-4222-8222-222222222222";
const PROJECT_ID = "33333333-3333-4333-8333-333333333333";

function mockTx(row: { id: string; workflowId: string | null } | undefined) {
  return {
    selectFrom: () => ({
      select: () => ({
        where: () => ({
          where: () => ({
            executeTakeFirst: async () => row,
          }),
        }),
      }),
    }),
  } as unknown as Tx;
}

describe("createApprovalDecidedConsumer", () => {
  it("signals the workflow stored on the approval row", async () => {
    const signal = vi.fn().mockResolvedValue(undefined);
    const getHandle = vi.fn().mockReturnValue({ signal });
    const handler = createApprovalDecidedConsumer({
      workflow: { getHandle },
    } as unknown as Pick<Client, "workflow">);

    await handler(
      mockTx({ id: APPROVAL_ID, workflowId: "client-loop-proj-1" }),
      {
        envelope: {
          event_id: APPROVAL_ID,
          event_type: "approval.decided",
          schema_version: 1,
          project_id: PROJECT_ID,
          workspace_id: WORKSPACE_ID,
          occurred_at: "2026-12-12T12:00:00.000Z",
          actor: { kind: "user", id: WORKSPACE_ID },
          trace_parent:
            "00-00000000000000000000000000000000-0000000000000001-01",
          payload: {},
        },
        eventType: "approval.decided",
        payload: { approvalId: APPROVAL_ID, decision: "approved" },
      },
      {
        traceId: "trace-1",
        traceParent: "00-00000000000000000000000000000000-0000000000000001-01",
      },
    );

    expect(getHandle).toHaveBeenCalledWith("client-loop-proj-1");
    expect(signal).toHaveBeenCalledWith(APPROVAL_DECIDED_SIGNAL, {
      approvalId: APPROVAL_ID,
      decision: "approved",
    });
  });

  it("no-ops when no workflow_id is attached", async () => {
    const getHandle = vi.fn();
    const handler = createApprovalDecidedConsumer({
      workflow: { getHandle },
    } as unknown as Pick<Client, "workflow">);

    await handler(
      mockTx({ id: APPROVAL_ID, workflowId: null }),
      {
        envelope: {
          event_id: APPROVAL_ID,
          event_type: "approval.decided",
          schema_version: 1,
          project_id: PROJECT_ID,
          workspace_id: WORKSPACE_ID,
          occurred_at: "2026-12-12T12:00:00.000Z",
          actor: { kind: "user", id: WORKSPACE_ID },
          trace_parent:
            "00-00000000000000000000000000000000-0000000000000001-01",
          payload: {},
        },
        eventType: "approval.decided",
        payload: { approvalId: APPROVAL_ID, decision: "rejected" },
      },
      {
        traceId: "trace-1",
        traceParent: "00-00000000000000000000000000000000-0000000000000001-01",
      },
    );

    expect(getHandle).not.toHaveBeenCalled();
  });
});

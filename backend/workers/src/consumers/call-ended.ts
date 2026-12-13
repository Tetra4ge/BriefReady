import type { EventPayload } from "@briefready/contracts/v2";
import type { EventHandler } from "@briefready/events";
import type { Client } from "@temporalio/client";
import { callWrapUpWorkflow } from "../workflows/call-wrap-up";

/**
 * Consumes `call.ended` on `br.calls` and starts `callWrapUpWorkflow`.
 */
export function createCallEndedConsumer(temporalClient: Client): EventHandler {
  return async (_tx, { envelope, eventType, payload }) => {
    if (eventType !== "call.ended") return;
    if (!envelope.project_id) return;
    const p = payload as EventPayload<"call.ended">;

    await temporalClient.workflow.start(callWrapUpWorkflow, {
      taskQueue: "analysis",
      workflowId: `call-wrap-up-${p.callId}`,
      args: [
        {
          workspaceId: envelope.workspace_id,
          projectId: envelope.project_id,
          callId: p.callId,
          triggerEventId: envelope.event_id,
        },
      ],
    });
  };
}

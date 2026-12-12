import type { EventPayload } from "@briefready/contracts/v2";
import type { EventHandler } from "@briefready/events";
import type { Client } from "@temporalio/client";
import {
  analysisStarterWorkflow,
  sourceIngestedSignal,
} from "../workflows/analysis-starter";

/**
 * Consumes `source.ingested` and signals/starts the debounced
 * `analysis-<projectId>` Temporal workflow.
 */
export function createAnalysisStarterConsumer(
  temporalClient: Client,
): EventHandler {
  return async (_tx, { envelope, eventType, payload }) => {
    if (eventType !== "source.ingested") return;
    if (!envelope.project_id) return;
    const p = payload as EventPayload<"source.ingested">;

    await temporalClient.workflow.signalWithStart(analysisStarterWorkflow, {
      taskQueue: "analysis",
      workflowId: `analysis-${envelope.project_id}`,
      args: [
        {
          workspaceId: envelope.workspace_id,
          projectId: envelope.project_id,
          triggerEventId: envelope.event_id,
        },
      ],
      signal: sourceIngestedSignal,
      signalArgs: [p.sourceId],
    });
  };
}

import { proxyActivities } from "@temporalio/workflow";
import type { CallWrapUpInput } from "../activities/call-wrap-up";

const activities = proxyActivities<{
  runWrapUpAnalysis(input: CallWrapUpInput): Promise<void>;
  computeAndStoreLatency(input: { callId: string }): Promise<{
    p50: number | null;
    p95: number | null;
  }>;
  createWrapUpApprovalDrafts(input: {
    workspaceId: string;
    projectId: string;
    callId: string;
  }): Promise<{ recapApprovalId: string; portalApprovalId: string | null }>;
  cleanupCallAudio(input: {
    workspaceId: string;
    projectId: string;
    callId: string;
  }): Promise<{ deletedCount: number }>;
}>({
  startToCloseTimeout: "3 minutes",
  retry: {
    maximumAttempts: 3,
    initialInterval: "2 seconds",
  },
});

/**
 * Post-call Temporal wrap-up workflow (triggered on `call.ended`):
 * 1. Runs the full analysis graph over both call sources.
 * 2. Computes and records p50 / p95 speech-to-radar latency.
 * 3. Creates approval drafts for the recap email and remaining Ask-first portal link.
 * 4. Deletes stored call audio unless workspace retention keeps it.
 */
export async function callWrapUpWorkflow(
  input: CallWrapUpInput,
): Promise<{
  recapApprovalId: string;
  portalApprovalId: string | null;
  deletedAudioCount: number;
}> {
  await activities.runWrapUpAnalysis(input);
  await activities.computeAndStoreLatency({ callId: input.callId });
  const drafts = await activities.createWrapUpApprovalDrafts({
    workspaceId: input.workspaceId,
    projectId: input.projectId,
    callId: input.callId,
  });
  const cleanup = await activities.cleanupCallAudio({
    workspaceId: input.workspaceId,
    projectId: input.projectId,
    callId: input.callId,
  });

  return {
    recapApprovalId: drafts.recapApprovalId,
    portalApprovalId: drafts.portalApprovalId,
    deletedAudioCount: cleanup.deletedCount,
  };
}

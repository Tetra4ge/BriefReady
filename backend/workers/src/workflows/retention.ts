import { proxyActivities } from "@temporalio/workflow";

export type RetentionActivities = {
  runRetention(): Promise<{ workspaces: number; sources: number }>;
};

const { runRetention } = proxyActivities<RetentionActivities>({
  startToCloseTimeout: "10 minutes",
  retry: { maximumAttempts: 3 },
});

/** Run once a day by a Temporal schedule (see docs/runbook.md). */
export async function retentionWorkflow() {
  return runRetention();
}

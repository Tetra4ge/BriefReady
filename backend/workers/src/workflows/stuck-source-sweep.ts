import { proxyActivities } from "@temporalio/workflow";

const STUCK_THRESHOLD_MINUTES = 15;

export type SweepActivities = {
  markStuckSourcesFailed(olderThanMinutes: number): Promise<number>;
};

const { markStuckSourcesFailed } = proxyActivities<SweepActivities>({
  startToCloseTimeout: "1 minute",
  retry: { maximumAttempts: 2 },
});

/**
 * Scheduled maintenance workflow: marks sources stuck in `extracting`
 * or `segmenting` for over 15 minutes as `failed`.
 */
export async function stuckSourceSweepWorkflow(): Promise<{ failed: number }> {
  const failed = await markStuckSourcesFailed(STUCK_THRESHOLD_MINUTES);
  return { failed };
}

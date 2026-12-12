import {
  defineSignal,
  proxyActivities,
  setHandler,
  sleep,
} from "@temporalio/workflow";
import type { AnalyzeActivityInput } from "../activities/analyze";

export const sourceIngestedSignal = defineSignal<[string]>("sourceIngested");

const { analyzeSources } = proxyActivities<{
  analyzeSources: (input: AnalyzeActivityInput) => Promise<void>;
}>({
  startToCloseTimeout: "2 minutes",
  retry: {
    maximumAttempts: 3,
    initialInterval: "2 seconds",
  },
});

export type AnalysisStarterInput = {
  workspaceId: string;
  projectId: string;
  triggerEventId: string;
  debounceMs?: number;
};

/**
 * Debounced per-project analysis workflow:
 * Collects `sourceIngested` signals for 3 seconds, runs one analysis activity
 * for all newly arrived sources, and repeats if more arrived while running.
 */
export async function analysisStarterWorkflow(
  input: AnalysisStarterInput,
): Promise<void> {
  const pending = new Set<string>();
  const debounceMs = input.debounceMs ?? 3000;

  setHandler(sourceIngestedSignal, (sourceId: string) => {
    pending.add(sourceId);
  });

  while (pending.size > 0) {
    // Debounce burst arrivals (e.g. 5 portal answers in 2 seconds)
    let prevSize = 0;
    do {
      prevSize = pending.size;
      await sleep(debounceMs);
    } while (pending.size > prevSize);

    const batch = [...pending];
    pending.clear();

    await analyzeSources({
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      sourceIds: batch,
      triggerEventId: input.triggerEventId,
    });
  }
}

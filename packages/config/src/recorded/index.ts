import type { ModelOutput } from "@briefready/contracts";

/**
 * Real model replies for the example requests, used when the provider is down.
 * Only `npm run record` adds to this: a hand-written reply must never be shown as AI output.
 */
export const recorded: Record<string, ModelOutput> = {};

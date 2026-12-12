import type { EventType } from "@briefready/contracts/v2";
import { BASE_TOPICS, DLQ_TOPICS } from "./envelope";
import type { EventHandler } from "./consumer";
import { debugHandler } from "./consumers/debug";
import { sourceRouterHandler } from "./consumers/source-router";

export type ConsumerSpec = {
  name: string;
  groupId: string;
  topics: readonly string[];
  eventTypes: readonly (EventType | "*")[];
  effect: string;
  devOnly?: boolean;
  handler?: EventHandler;
};

/**
 * Single registry listing every consumer, its group name, topics, and effect.
 */
export const CONSUMER_REGISTRY: readonly ConsumerSpec[] = [
  {
    name: "debug",
    groupId: "debug-logger",
    topics: BASE_TOPICS,
    eventTypes: ["*"],
    effect: "Logs event type, id, project id and trace id in development.",
    devOnly: true,
    handler: debugHandler,
  },
  {
    name: "source-router",
    groupId: "source-router",
    topics: ["br.sources"],
    eventTypes: ["source.created"],
    effect:
      "Marks text sources (message, portal_answer, email) as segmenting; leaves file and voice_note for the Python extractor.",
    handler: sourceRouterHandler,
  },
  {
    name: "dead-letter-indexer",
    groupId: "dead-letter-indexer",
    topics: DLQ_TOPICS,
    eventTypes: ["*"],
    effect: "Records dead-lettered events into the dead_letter table.",
  },
];

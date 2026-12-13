import type { EventType } from "@briefready/contracts/v2";
import { BASE_TOPICS, DLQ_TOPICS } from "./envelope";
import type { EventHandler } from "./consumer";
import { embedderHandler } from "./consumers/embedder";
import { debugHandler } from "./consumers/debug";
import { sourceSegmenterHandler } from "./consumers/segmenter";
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
      "Segments text sources (message, portal_answer) directly and emits source.ingested; leaves file, voice_note, and email for the Python extractor.",
    handler: sourceRouterHandler,
  },
  {
    name: "source-segmenter",
    groupId: "source-segmenter",
    topics: ["br.sources"],
    eventTypes: ["source.extracted"],
    effect:
      "Segments extracted sources (file, voice_note, email) using structure hints and emits source.ingested.",
    handler: sourceSegmenterHandler,
  },
  {
    name: "memory-embedder",
    groupId: "memory-embedder",
    topics: ["br.sources", "br.analysis", "br.briefs"],
    eventTypes: ["source.ingested", "items.changed", "brief.signed"],
    effect:
      "Embeds segments, confirmed item summaries and signed brief sections (once per text and model), and flags a source that repeats an earlier one.",
    handler: embedderHandler,
  },
  {
    name: "dead-letter-indexer",
    groupId: "dead-letter-indexer",
    topics: DLQ_TOPICS,
    eventTypes: ["*"],
    effect: "Records dead-lettered events into the dead_letter table.",
  },
];

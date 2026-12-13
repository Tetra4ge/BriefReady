export {
  processOneMessage,
  startConsumer,
  type ConsumerMetrics,
  type EventHandler,
  type EventHandlerContext,
  type ProcessMessageOptions,
} from "./consumer";
export {
  parseDlqRecord,
  startDeadLetterIndexer,
} from "./consumers/dead-letter-indexer";
export { backfillEmbeddings } from "./backfill";
export { embedSource } from "./consumers/embedder";
export { debugHandler } from "./consumers/debug";
export {
  segmentSourceById,
  sourceSegmenterHandler,
} from "./consumers/segmenter";
export { sourceRouterHandler } from "./consumers/source-router";
export {
  BASE_TOPICS,
  DLQ_TOPICS,
  DeadLetterMessage,
  buildDlqMessage,
  buildKafkaMessage,
  dlqTopicFor,
  parseKafkaMessage,
  type KafkaHeaders,
  type OutgoingKafkaMessage,
  type ParseFailure,
  type ParsedEvent,
} from "./envelope";
export { createKafka, publishMessage, type KafkaConfig } from "./kafka";
export { CONSUMER_REGISTRY, type ConsumerSpec } from "./registry";
export {
  assertPollingRelayAllowed,
  runRelayBatch,
  startPollingRelay,
  type RelayMode,
  type RelayPublisher,
} from "./relay";

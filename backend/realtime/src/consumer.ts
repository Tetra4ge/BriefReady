import {
  parseKafkaMessage,
  type KafkaHeaders,
} from "@briefready/events";
import type { Consumer, Kafka } from "kafkajs";
import { REALTIME_TOPICS, eventToDiff } from "./diff";
import {
  nextProjectVersion,
  recordProjectDiff,
  type VersionStore,
} from "./versions";
import type { RealtimeDiff } from "@briefready/contracts/v2";

export type RealtimeConsumerDeps = {
  versionStore: VersionStore;
  publishDiff: (diff: RealtimeDiff) => Promise<void>;
  retentionSeconds?: number;
};

/**
 * Processes one raw Kafka message:
 * validates envelope & payload, assigns monotonic project version,
 * retains the diff for 1 hour, and publishes it to Redis pub/sub.
 */
export async function handleRealtimeEvent(
  rawValue: Buffer | string | null | undefined,
  rawHeaders: KafkaHeaders | undefined,
  deps: RealtimeConsumerDeps,
): Promise<RealtimeDiff | null> {
  const parsed = parseKafkaMessage(rawValue, rawHeaders);
  if (!parsed.ok) return null;
  if (!parsed.envelope.project_id) return null;

  const projectId = parsed.envelope.project_id;
  const eventVersion = await nextProjectVersion(deps.versionStore, projectId);
  const diff = eventToDiff(
    parsed.envelope,
    parsed.eventType,
    parsed.payload,
    eventVersion,
  );
  if (!diff) return null;

  await recordProjectDiff(deps.versionStore, diff, {
    retentionSeconds: deps.retentionSeconds,
  });
  await deps.publishDiff(diff);
  return diff;
}

/**
 * Starts the Kafka/Redpanda consumer for br.analysis, br.sources, br.client, and br.briefs.
 */
export async function startRealtimeConsumer(
  kafka: Kafka,
  groupId: string,
  deps: RealtimeConsumerDeps,
): Promise<Consumer> {
  const consumer = kafka.consumer({ groupId });
  await consumer.connect();

  for (const topic of REALTIME_TOPICS) {
    await consumer.subscribe({ topic, fromBeginning: false });
  }

  await consumer.run({
    eachMessage: async ({ message }) => {
      await handleRealtimeEvent(
        message.value,
        message.headers as KafkaHeaders | undefined,
        deps,
      );
    },
  });

  return consumer;
}

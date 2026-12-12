import { deadLetters, withInternal, type Db } from "@briefready/db";
import type { Kafka } from "kafkajs";
import { DLQ_TOPICS, DeadLetterMessage } from "../envelope";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ZERO_UUID = "00000000-0000-0000-0000-000000000000";

export function parseDlqRecord(rawValue: Buffer | string | null | undefined) {
  if (!rawValue) return null;
  const text =
    typeof rawValue === "string" ? rawValue : rawValue.toString("utf8");
  const json = JSON.parse(text);
  const parsed = DeadLetterMessage.safeParse(json);
  if (!parsed.success) return null;
  const msg = parsed.data;
  const env = msg.envelope;
  const workspaceId =
    typeof env.workspace_id === "string" && UUID_RE.test(env.workspace_id)
      ? env.workspace_id
      : null;
  if (!workspaceId) return null;

  const projectId =
    typeof env.project_id === "string" && UUID_RE.test(env.project_id)
      ? env.project_id
      : null;
  const eventId =
    typeof env.event_id === "string" && UUID_RE.test(env.event_id)
      ? env.event_id
      : ZERO_UUID;
  const eventType =
    typeof env.event_type === "string" ? env.event_type : "unknown";

  return {
    workspaceId,
    projectId,
    eventId,
    eventType,
    topic: msg.originalTopic,
    consumerGroup: msg.consumerGroup,
    partitionKey: msg.partitionKey,
    envelope: env,
    errorCode: msg.errorCode,
    errorMessage: msg.errorMessage,
    attempts: msg.attempts,
    firstFailedAt: new Date(msg.firstFailedAt),
  };
}

export async function startDeadLetterIndexer(options: {
  kafka: Kafka;
  db: Db;
  groupId?: string;
}) {
  const groupId = options.groupId ?? "dead-letter-indexer";
  const consumer = options.kafka.consumer({ groupId });
  await consumer.connect();
  await consumer.subscribe({ topics: DLQ_TOPICS, fromBeginning: true });

  await consumer.run({
    autoCommit: false,
    eachMessage: async ({ topic, partition, message }) => {
      const record = parseDlqRecord(message.value);
      if (record) {
        await withInternal(options.db, async (tx) => {
          await deadLetters.record(tx, record);
        });
      }
      const nextOffset = (BigInt(message.offset) + 1n).toString();
      await consumer.commitOffsets([{ topic, partition, offset: nextOffset }]);
    },
  });

  return {
    async stop() {
      await consumer.stop();
      await consumer.disconnect();
    },
  };
}

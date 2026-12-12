import type {
  EventEnvelope,
  EventPayload,
  EventType,
} from "@briefready/contracts/v2";
import { withInternal, type Db, type Tx } from "@briefready/db";
import { startSpan, traceContext } from "@briefready/observability";
import type { Kafka, Producer } from "kafkajs";
import {
  buildDlqMessage,
  parseKafkaMessage,
  type KafkaHeaders,
} from "./envelope";
import { publishMessage } from "./kafka";

export type EventHandlerContext = {
  traceId: string;
  traceParent: string;
};

export type EventHandler = (
  tx: Tx,
  event: {
    envelope: EventEnvelope;
    eventType: EventType;
    payload: EventPayload<EventType>;
  },
  ctx: EventHandlerContext,
) => Promise<void>;

export type ConsumerMetrics = {
  onProcessed?: (eventType: string, durationMs: number) => void;
  onDuplicate?: (eventType: string) => void;
  onRetry?: (eventType: string, attempt: number, err: unknown) => void;
  onDeadLettered?: (topic: string, errorCode: string) => void;
};

export type ProcessMessageOptions = {
  db: Db;
  groupId: string;
  topic: string;
  partitionKey: string;
  rawValue: Buffer | string | null | undefined;
  rawHeaders?: KafkaHeaders;
  handler: EventHandler;
  publishDlq: (dlqMsg: ReturnType<typeof buildDlqMessage>) => Promise<void>;
  retryDelaysMs?: number[];
  metrics?: ConsumerMetrics;
};

const DEFAULT_RETRY_DELAYS = [1000, 4000, 16000];

const sleepWithJitter = (ms: number) => {
  const jitter = Math.floor(Math.random() * Math.max(1, ms * 0.2));
  return new Promise((r) => setTimeout(r, ms + jitter));
};

function extractErrorCode(err: unknown): string {
  if (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    typeof (err as { code?: unknown }).code === "string"
  ) {
    return (err as { code: string }).code;
  }
  return "HANDLER_ERROR";
}

/**
 * Processes a single Kafka message with:
 * 1. Envelope + payload validation (invalid -> immediate DLQ, no retries)
 * 2. Up to 3 attempts with backoff + jitter
 * 3. Idempotent processed_event insert inside the same DB transaction
 * 4. Dead-letter publishing on exhaustion
 */
export async function processOneMessage(
  opts: ProcessMessageOptions,
): Promise<"processed" | "duplicate" | "dead_lettered"> {
  const parsed = parseKafkaMessage(opts.rawValue, opts.rawHeaders);
  if (!parsed.ok) {
    const rawText =
      typeof opts.rawValue === "string"
        ? opts.rawValue
        : (opts.rawValue?.toString("utf8") ?? "");
    const fallbackEnvelope: Record<string, unknown> = parsed.envelope
      ? (parsed.envelope as Record<string, unknown>)
      : { raw: rawText };

    await opts.publishDlq(
      buildDlqMessage({
        originalTopic: opts.topic,
        consumerGroup: opts.groupId,
        errorCode: parsed.errorCode,
        errorMessage: parsed.error,
        attempts: 0,
        firstFailedAt: new Date(),
        partitionKey: opts.partitionKey,
        envelope: fallbackEnvelope,
      }),
    );
    opts.metrics?.onDeadLettered?.(opts.topic, parsed.errorCode);
    return "dead_lettered";
  }

  const { envelope, eventType, payload } = parsed;
  const delays = opts.retryDelaysMs ?? DEFAULT_RETRY_DELAYS;
  const trace = traceContext(envelope.trace_parent || undefined);
  const endSpan = startSpan(`event.consume:${eventType}`);
  const startedAt = Date.now();
  let firstFailedAt: Date | null = null;
  let lastError: unknown;

  for (let attempt = 1; attempt <= delays.length; attempt++) {
    try {
      const outcome = await withInternal(opts.db, async (tx) => {
        const inserted = await tx
          .insertInto("processedEvent")
          .values({
            consumerGroup: opts.groupId,
            eventId: envelope.event_id,
          })
          .onConflict((oc) =>
            oc.columns(["consumerGroup", "eventId"]).doNothing(),
          )
          .returning("eventId")
          .executeTakeFirst();

        if (!inserted) return "duplicate" as const;

        await opts.handler(tx, { envelope, eventType, payload }, trace);
        return "processed" as const;
      });

      endSpan(false);
      if (outcome === "duplicate") {
        opts.metrics?.onDuplicate?.(eventType);
      } else {
        opts.metrics?.onProcessed?.(eventType, Date.now() - startedAt);
      }
      return outcome;
    } catch (err) {
      lastError = err;
      if (!firstFailedAt) firstFailedAt = new Date();
      opts.metrics?.onRetry?.(eventType, attempt, err);
      if (attempt < delays.length) {
        await sleepWithJitter(delays[attempt - 1]!);
      }
    }
  }

  endSpan(true);
  const errorCode = extractErrorCode(lastError);
  const errorMessage =
    lastError instanceof Error ? lastError.message : String(lastError);

  await opts.publishDlq(
    buildDlqMessage({
      originalTopic: opts.topic,
      consumerGroup: opts.groupId,
      errorCode,
      errorMessage,
      attempts: delays.length,
      firstFailedAt: firstFailedAt ?? new Date(),
      partitionKey: opts.partitionKey,
      envelope: envelope as unknown as Record<string, unknown>,
    }),
  );
  opts.metrics?.onDeadLettered?.(opts.topic, errorCode);
  return "dead_lettered";
}

export async function startConsumer(options: {
  kafka: Kafka;
  producer: Producer;
  db: Db;
  groupId: string;
  topics: string[];
  handler: EventHandler;
  retryDelaysMs?: number[];
  metrics?: ConsumerMetrics;
}) {
  const consumer = options.kafka.consumer({ groupId: options.groupId });
  await consumer.connect();
  await consumer.subscribe({ topics: options.topics, fromBeginning: true });

  await consumer.run({
    autoCommit: false,
    eachMessage: async ({ topic, partition, message }) => {
      const partitionKey = message.key?.toString("utf8") ?? "";
      await processOneMessage({
        db: options.db,
        groupId: options.groupId,
        topic,
        partitionKey,
        rawValue: message.value,
        rawHeaders: message.headers as KafkaHeaders | undefined,
        handler: options.handler,
        publishDlq: (dlqMsg) => publishMessage(options.producer, dlqMsg),
        retryDelaysMs: options.retryDelaysMs,
        metrics: options.metrics,
      });

      // Offset committed only after DB transaction commits or DLQ publish succeeds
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

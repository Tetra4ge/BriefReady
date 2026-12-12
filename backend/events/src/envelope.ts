import {
  EventEnvelope,
  eventPayloads,
  topicFor,
  type EventPayload,
  type EventType,
} from "@briefready/contracts/v2";
import { z } from "zod";

export const BASE_TOPICS = [
  "br.sources",
  "br.calls",
  "br.analysis",
  "br.client",
  "br.briefs",
  "br.system",
] as const;

export const DLQ_TOPICS = BASE_TOPICS.map((t) => `${t}.dlq`);

export const dlqTopicFor = (topic: string) =>
  topic.endsWith(".dlq") ? topic : `${topic}.dlq`;

export type KafkaHeaders = Record<string, Buffer | string | undefined>;

export type OutgoingKafkaMessage = {
  topic: string;
  key: string;
  value: string;
  headers: {
    id: string;
    eventType: string;
  };
};

/**
 * Formats an EventEnvelope into the exact Kafka message shape that Debezium's
 * EventRouter produces (infra/debezium/README.md).
 */
export function buildKafkaMessage(
  envelope: EventEnvelope,
): OutgoingKafkaMessage {
  const eventType = envelope.event_type as EventType;
  return {
    topic: topicFor(eventType),
    key: envelope.project_id ?? envelope.workspace_id,
    value: JSON.stringify(envelope),
    headers: {
      id: JSON.stringify(envelope.event_id),
      eventType: JSON.stringify(envelope.event_type),
    },
  };
}

export type ParsedEvent<T extends EventType = EventType> = {
  ok: true;
  envelope: EventEnvelope;
  eventType: T;
  payload: EventPayload<T>;
};

export type ParseFailure = {
  ok: false;
  errorCode: "INVALID_EVENT";
  error: string;
  envelope?: Partial<EventEnvelope>;
};

/** Parses a Kafka message value and validates envelope + typed payload. */
export function parseKafkaMessage(
  rawValue: Buffer | string | null | undefined,
  rawHeaders?: KafkaHeaders,
): ParsedEvent | ParseFailure {
  if (!rawValue) {
    return {
      ok: false,
      errorCode: "INVALID_EVENT",
      error: "Empty message value",
    };
  }
  const text =
    typeof rawValue === "string" ? rawValue : rawValue.toString("utf8");
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(text);
  } catch (err) {
    return {
      ok: false,
      errorCode: "INVALID_EVENT",
      error: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const envResult = EventEnvelope.safeParse(parsedJson);
  if (!envResult.success) {
    return {
      ok: false,
      errorCode: "INVALID_EVENT",
      error: `Invalid envelope: ${envResult.error.message}`,
      envelope:
        typeof parsedJson === "object" && parsedJson !== null
          ? (parsedJson as Partial<EventEnvelope>)
          : undefined,
    };
  }

  const envelope = envResult.data;
  // Verify optional Debezium/relay header consistency if present
  if (rawHeaders?.eventType) {
    const rawHeaderType =
      typeof rawHeaders.eventType === "string"
        ? rawHeaders.eventType
        : rawHeaders.eventType.toString("utf8");
    try {
      const headerType = JSON.parse(rawHeaderType);
      if (headerType !== envelope.event_type) {
        return {
          ok: false,
          errorCode: "INVALID_EVENT",
          error: `Header eventType (${String(headerType)}) does not match envelope (${envelope.event_type})`,
          envelope,
        };
      }
    } catch {
      return {
        ok: false,
        errorCode: "INVALID_EVENT",
        error: "Header eventType is not valid JSON",
        envelope,
      };
    }
  }

  if (envelope.schema_version !== 1) {
    return {
      ok: false,
      errorCode: "INVALID_EVENT",
      error: `Unsupported schema_version: ${envelope.schema_version}`,
      envelope,
    };
  }

  if (!(envelope.event_type in eventPayloads)) {
    return {
      ok: false,
      errorCode: "INVALID_EVENT",
      error: `Unknown event_type: ${envelope.event_type}`,
      envelope,
    };
  }

  const eventType = envelope.event_type as EventType;
  const payloadResult = eventPayloads[eventType].safeParse(envelope.payload);
  if (!payloadResult.success) {
    return {
      ok: false,
      errorCode: "INVALID_EVENT",
      error: `Invalid payload for ${eventType}: ${payloadResult.error.message}`,
      envelope,
    };
  }

  return {
    ok: true,
    envelope,
    eventType,
    payload: payloadResult.data as EventPayload<typeof eventType>,
  };
}

export const DeadLetterMessage = z.strictObject({
  originalTopic: z.string(),
  consumerGroup: z.string(),
  errorCode: z.string(),
  errorMessage: z.string(),
  attempts: z.int().nonnegative(),
  firstFailedAt: z.iso.datetime({ offset: true }),
  partitionKey: z.string(),
  envelope: z.record(z.string(), z.unknown()),
});

export type DeadLetterMessage = z.infer<typeof DeadLetterMessage>;

export function buildDlqMessage(input: {
  originalTopic: string;
  consumerGroup: string;
  errorCode: string;
  errorMessage: string;
  attempts: number;
  firstFailedAt: Date;
  partitionKey: string;
  envelope: Record<string, unknown>;
}) {
  const payload: DeadLetterMessage = {
    originalTopic: input.originalTopic,
    consumerGroup: input.consumerGroup,
    errorCode: input.errorCode,
    errorMessage: input.errorMessage,
    attempts: input.attempts,
    firstFailedAt: input.firstFailedAt.toISOString(),
    partitionKey: input.partitionKey,
    envelope: input.envelope,
  };
  return {
    topic: dlqTopicFor(input.originalTopic),
    key: input.partitionKey,
    value: JSON.stringify(payload),
  };
}

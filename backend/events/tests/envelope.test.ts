import {
  eventPayloads,
  topicFor,
  type EventEnvelope,
  type EventType,
} from "@briefready/contracts/v2";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  CONSUMER_REGISTRY,
  DLQ_TOPICS,
  assertPollingRelayAllowed,
  buildDlqMessage,
  buildKafkaMessage,
  dlqTopicFor,
  parseDlqRecord,
  parseKafkaMessage,
} from "../src/index";

function sampleEnvelope(type: EventType): EventEnvelope {
  const id = randomUUID();
  const payloads: Record<EventType, Record<string, unknown>> = {
    "source.created": { sourceId: id, kind: "message", author: "client" },
    "source.extracted": {
      sourceId: id,
      pageCount: 2,
      language: "en",
      confidence: 0.9,
    },
    "source.ingested": { sourceId: id, segmentCount: 3, ruleHitCount: 1 },
    "source.failed": { sourceId: id, stage: "extract", reasonCode: "CORRUPT" },
    "call.started": { callId: id },
    "call.segment.final": {
      callId: id,
      segmentId: randomUUID(),
      speaker: "client",
    },
    "call.ended": { callId: id, durationMs: 5000 },
    "analysis.started": { runId: id, graph: "analysis" },
    "analysis.step": {
      runId: id,
      node: "guard",
      durationMs: 12,
      guardCounts: { passed: 1 },
    },
    "analysis.completed": { runId: id, itemChanges: 1, questionChanges: 1 },
    "items.changed": {
      items: [{ itemId: id, from: null, to: "confirmed" }],
    },
    "questions.replanned": { questionIds: [id] },
    "tensions.changed": { tensionIds: [id] },
    "approval.requested": { approvalId: id, kind: "portal_link" },
    "approval.decided": { approvalId: id, decision: "approved" },
    "portal.opened": { linkId: id },
    "portal.submitted": { linkId: id, answerCount: 1, sourceId: randomUUID() },
    "brief.version.created": { version: 1 },
    "brief.sent": { version: 1, linkId: id },
    "brief.signed": { version: 1 },
    "changerequest.raised": {
      changeRequestId: id,
      kind: "addition",
      slot: "deadline",
    },
    "changerequest.decided": { changeRequestId: id, decision: "accepted" },
    "retention.due": { workspaceId: id },
    "evaluation.completed": { resultFileId: "eval-1.json" },
  };
  return {
    event_id: randomUUID(),
    event_type: type,
    schema_version: 1,
    project_id: randomUUID(),
    workspace_id: randomUUID(),
    occurred_at: new Date().toISOString(),
    actor: { kind: "system", id: "unit-test" },
    trace_parent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
    payload: payloads[type],
  };
}

describe("event envelope and codec", () => {
  it("round-trips every event type in the catalogue", () => {
    for (const type of Object.keys(eventPayloads) as EventType[]) {
      const env = sampleEnvelope(type);
      const msg = buildKafkaMessage(env);
      expect(msg.topic).toBe(topicFor(type));
      expect(msg.key).toBe(env.project_id);
      expect(JSON.parse(msg.headers.id)).toBe(env.event_id);
      expect(JSON.parse(msg.headers.eventType)).toBe(type);

      const parsed = parseKafkaMessage(msg.value, msg.headers);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.eventType).toBe(type);
        expect(parsed.envelope.event_id).toBe(env.event_id);
      }
    }
  });

  it("rejects invalid JSON, invalid payload, and mismatched header with INVALID_EVENT", () => {
    expect(parseKafkaMessage("not-json")).toMatchObject({
      ok: false,
      errorCode: "INVALID_EVENT",
    });

    const env = sampleEnvelope("source.created");
    const badPayload = buildKafkaMessage({
      ...env,
      payload: { sourceId: "not-a-uuid" },
    });
    expect(parseKafkaMessage(badPayload.value)).toMatchObject({
      ok: false,
      errorCode: "INVALID_EVENT",
    });

    const valid = buildKafkaMessage(env);
    expect(
      parseKafkaMessage(valid.value, {
        eventType: JSON.stringify("call.started"),
      }),
    ).toMatchObject({
      ok: false,
      errorCode: "INVALID_EVENT",
    });
  });

  it("builds and parses dead-letter messages", () => {
    const env = sampleEnvelope("source.created");
    const dlq = buildDlqMessage({
      originalTopic: "br.sources",
      consumerGroup: "source-router",
      errorCode: "HANDLER_ERROR",
      errorMessage: "boom",
      attempts: 3,
      firstFailedAt: new Date("2026-12-12T10:00:00.000Z"),
      partitionKey: env.project_id!,
      envelope: env as unknown as Record<string, unknown>,
    });
    expect(dlq.topic).toBe("br.sources.dlq");
    expect(dlqTopicFor("br.sources")).toBe("br.sources.dlq");
    expect(DLQ_TOPICS).toContain("br.sources.dlq");

    const parsed = parseDlqRecord(dlq.value);
    expect(parsed).not.toBeNull();
    expect(parsed?.eventId).toBe(env.event_id);
    expect(parsed?.errorCode).toBe("HANDLER_ERROR");
    expect(parsed?.attempts).toBe(3);
  });

  it("refuses polling relay when EVENT_RELAY=debezium", () => {
    expect(() => assertPollingRelayAllowed("debezium")).toThrow(/debezium/i);
    expect(() => assertPollingRelayAllowed("polling")).not.toThrow();
  });

  it("registers the debug, source, memory-embedder and dead-letter consumers", () => {
    const names = CONSUMER_REGISTRY.map((c) => c.name);
    expect(names).toEqual([
      "debug",
      "source-router",
      "source-segmenter",
      "memory-embedder",
      "dead-letter-indexer",
    ]);
  });
});

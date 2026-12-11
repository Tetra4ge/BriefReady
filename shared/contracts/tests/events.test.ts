import { describe, expect, it } from "vitest";
import {
  EventEnvelope,
  eventPayloads,
  parseEventPayload,
  topicFor,
  type EventType,
} from "../src/v2";

const id = "2f7b1c3e-5a4d-4e8a-9c1b-0d6f2a7e9b10";

describe("event catalogue (events-v2.md)", () => {
  it("routes every event type to its topic family", () => {
    const expected: Record<EventType, string> = {
      "source.created": "br.sources",
      "source.extracted": "br.sources",
      "source.ingested": "br.sources",
      "source.failed": "br.sources",
      "call.started": "br.calls",
      "call.segment.final": "br.calls",
      "call.ended": "br.calls",
      "analysis.started": "br.analysis",
      "analysis.step": "br.analysis",
      "analysis.completed": "br.analysis",
      "items.changed": "br.analysis",
      "questions.replanned": "br.analysis",
      "tensions.changed": "br.analysis",
      "approval.requested": "br.client",
      "approval.decided": "br.client",
      "portal.opened": "br.client",
      "portal.submitted": "br.client",
      "brief.version.created": "br.briefs",
      "brief.sent": "br.briefs",
      "brief.signed": "br.briefs",
      "changerequest.raised": "br.briefs",
      "changerequest.decided": "br.briefs",
      "retention.due": "br.system",
      "evaluation.completed": "br.system",
    };
    expect(Object.keys(eventPayloads).sort()).toEqual(
      Object.keys(expected).sort(),
    );
    for (const [type, topic] of Object.entries(expected))
      expect(topicFor(type as EventType)).toBe(topic);
  });

  it("accepts ids and small facts", () => {
    expect(
      parseEventPayload("source.created", {
        sourceId: id,
        kind: "message",
        author: "client",
      }),
    ).toBeTruthy();
  });

  it("refuses client text in a payload", () => {
    expect(() =>
      parseEventPayload("source.created", {
        sourceId: id,
        kind: "message",
        author: "client",
        text: "we need a website",
      }),
    ).toThrow();
  });

  it("describes the envelope", () => {
    const envelope = {
      event_id: id,
      event_type: "source.created",
      schema_version: 1,
      project_id: id,
      workspace_id: id,
      occurred_at: "2026-12-11T10:00:00.000Z",
      actor: { kind: "user", id },
      trace_parent: "",
      payload: {},
    };
    expect(EventEnvelope.parse(envelope)).toEqual(envelope);
  });
});

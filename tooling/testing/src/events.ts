import {
  eventPayloads,
  parseEventPayload,
  topicFor,
  type EventEnvelope,
  type EventPayload,
  type EventType,
} from "@briefready/contracts/v2";
import { randomUUID } from "node:crypto";

const zeroId = () => randomUUID();

export function defaultPayloadFor<T extends EventType>(
  type: T,
): EventPayload<T> {
  const id = randomUUID();
  const defaults: Record<EventType, unknown> = {
    "source.created": { sourceId: id, kind: "message", author: "client" },
    "source.extracted": {
      sourceId: id,
      pageCount: 1,
      language: "en",
      confidence: 0.95,
    },
    "source.ingested": { sourceId: id, segmentCount: 3, ruleHitCount: 1 },
    "source.failed": {
      sourceId: id,
      stage: "extract",
      reasonCode: "UNREADABLE",
    },
    "call.started": { callId: id },
    "call.segment.final": {
      callId: id,
      segmentId: zeroId(),
      speaker: "client",
    },
    "call.ended": { callId: id, durationMs: 12000 },
    "analysis.started": { runId: id, graph: "analysis" },
    "analysis.step": {
      runId: id,
      node: "guard",
      durationMs: 42,
      guardCounts: { passed: 2 },
    },
    "analysis.completed": { runId: id, itemChanges: 2, questionChanges: 1 },
    "items.changed": {
      items: [{ itemId: id, from: null, to: "confirmed" }],
    },
    "questions.replanned": { questionIds: [id] },
    "tensions.changed": { tensionIds: [id] },
    "approval.requested": { approvalId: id, kind: "portal_link" },
    "approval.decided": { approvalId: id, decision: "approved" },
    "portal.opened": { linkId: id },
    "portal.submitted": { linkId: id, answerCount: 2, sourceId: zeroId() },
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
    "evaluation.completed": { resultFileId: "eval-2026-12-12.json" },
  };
  return parseEventPayload(type, defaults[type]);
}

export function buildEvent<T extends EventType>(
  type: T,
  overrides: {
    eventId?: string;
    workspaceId?: string;
    projectId?: string | null;
    payload?: Partial<EventPayload<T>>;
    traceParent?: string;
  } = {},
): { topic: string; key: string; envelope: EventEnvelope } {
  const workspaceId = overrides.workspaceId ?? randomUUID();
  const projectId =
    overrides.projectId === undefined ? randomUUID() : overrides.projectId;
  const payload = parseEventPayload(type, {
    ...defaultPayloadFor(type),
    ...overrides.payload,
  });

  const envelope: EventEnvelope = {
    event_id: overrides.eventId ?? randomUUID(),
    event_type: type,
    schema_version: 1,
    project_id: projectId,
    workspace_id: workspaceId,
    occurred_at: new Date().toISOString(),
    actor: { kind: "system", id: "test-kit" },
    trace_parent: overrides.traceParent ?? "",
    payload,
  };

  return {
    topic: topicFor(type),
    key: projectId ?? workspaceId,
    envelope,
  };
}

export async function waitFor<T>(
  fn: () => Promise<T | null | undefined | false>,
  timeoutMs = 15_000,
  intervalMs = 100,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let lastErr: unknown;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(
    `Timed out after ${timeoutMs}ms${lastErr ? `: ${String(lastErr)}` : ""}`,
  );
}

export { eventPayloads };

import type {
  EventEnvelope,
  EventPayload,
  EventType,
  RealtimeDiff,
  RealtimeEntityKind,
  RealtimeHint,
} from "@briefready/contracts/v2";

export const REALTIME_TOPICS = [
  "br.analysis",
  "br.sources",
  "br.calls",
  "br.client",
  "br.briefs",
] as const;

type DiffShape = {
  kind: RealtimeEntityKind;
  ids: string[];
  versions?: Record<string, number>;
  hint: RealtimeHint;
  patch?: Record<string, string | number | boolean | null>;
};

function mapEvent(
  eventType: EventType,
  payload: EventPayload<EventType>,
): DiffShape | null {
  switch (eventType) {
    case "source.created": {
      const p = payload as EventPayload<"source.created">;
      return {
        kind: "source",
        ids: [p.sourceId],
        hint: "refetch",
        patch: { status: "pending", sourceKind: p.kind, author: p.author },
      };
    }
    case "source.extracted": {
      const p = payload as EventPayload<"source.extracted">;
      return {
        kind: "source",
        ids: [p.sourceId],
        hint: "patch",
        patch: {
          status: "segmenting",
          pageCount: p.pageCount,
          language: p.language,
        },
      };
    }
    case "source.ingested": {
      const p = payload as EventPayload<"source.ingested">;
      return {
        kind: "source",
        ids: [p.sourceId],
        hint: "refetch",
        patch: {
          status: "done",
          segmentCount: p.segmentCount,
          ruleHitCount: p.ruleHitCount,
        },
      };
    }
    case "source.failed": {
      const p = payload as EventPayload<"source.failed">;
      return {
        kind: "source",
        ids: [p.sourceId],
        hint: "patch",
        patch: {
          status: "failed",
          stage: p.stage,
          reasonCode: p.reasonCode,
        },
      };
    }
    case "analysis.started": {
      const p = payload as EventPayload<"analysis.started">;
      return {
        kind: "run",
        ids: [p.runId],
        hint: "patch",
        patch: { status: "running", graph: p.graph },
      };
    }
    case "analysis.step": {
      const p = payload as EventPayload<"analysis.step">;
      return {
        kind: "run",
        ids: [p.runId],
        hint: "patch",
        patch: {
          status: "running",
          node: p.node,
          durationMs: p.durationMs,
        },
      };
    }
    case "analysis.completed": {
      const p = payload as EventPayload<"analysis.completed">;
      return {
        kind: "run",
        ids: [p.runId],
        hint: "refetch",
        patch: {
          status: "completed",
          itemChanges: p.itemChanges,
          questionChanges: p.questionChanges,
        },
      };
    }
    case "items.changed": {
      const p = payload as EventPayload<"items.changed">;
      return {
        kind: "item",
        ids: p.items.map((item) => item.itemId),
        hint: "refetch",
      };
    }
    case "questions.replanned": {
      const p = payload as EventPayload<"questions.replanned">;
      return {
        kind: "question",
        ids: p.questionIds,
        hint: "refetch",
      };
    }
    case "tensions.changed": {
      const p = payload as EventPayload<"tensions.changed">;
      return {
        kind: "tension",
        ids: p.tensionIds,
        hint: "refetch",
      };
    }
    case "approval.requested": {
      const p = payload as EventPayload<"approval.requested">;
      return {
        kind: "approval",
        ids: [p.approvalId],
        hint: "refetch",
        patch: { status: "pending", approvalKind: p.kind },
      };
    }
    case "approval.decided": {
      const p = payload as EventPayload<"approval.decided">;
      return {
        kind: "approval",
        ids: [p.approvalId],
        hint: "patch",
        patch: { status: p.decision },
      };
    }
    case "portal.opened": {
      const p = payload as EventPayload<"portal.opened">;
      return {
        kind: "portal",
        ids: [p.linkId],
        hint: "patch",
        patch: { opened: true },
      };
    }
    case "portal.submitted": {
      const p = payload as EventPayload<"portal.submitted">;
      return {
        kind: "portal",
        ids: [p.linkId, p.sourceId],
        hint: "refetch",
        patch: { answerCount: p.answerCount },
      };
    }
    case "brief.version.created": {
      const p = payload as EventPayload<"brief.version.created">;
      return {
        kind: "brief",
        ids: [String(p.version)],
        versions: { brief: p.version },
        hint: "refetch",
        patch: { version: p.version },
      };
    }
    case "brief.sent": {
      const p = payload as EventPayload<"brief.sent">;
      return {
        kind: "brief",
        ids: [String(p.version), p.linkId],
        versions: { brief: p.version },
        hint: "patch",
        patch: { status: "sent", version: p.version },
      };
    }
    case "brief.signed": {
      const p = payload as EventPayload<"brief.signed">;
      return {
        kind: "brief",
        ids: [String(p.version)],
        versions: { brief: p.version },
        hint: "patch",
        patch: { status: "signed", version: p.version },
      };
    }
    case "changerequest.raised": {
      const p = payload as EventPayload<"changerequest.raised">;
      return {
        kind: "brief",
        ids: [p.changeRequestId],
        hint: "refetch",
        patch: { changeKind: p.kind, slot: p.slot },
      };
    }
    case "changerequest.decided": {
      const p = payload as EventPayload<"changerequest.decided">;
      return {
        kind: "brief",
        ids: [p.changeRequestId],
        hint: "refetch",
        patch: { decision: p.decision },
      };
    }
    case "call.started": {
      const p = payload as EventPayload<"call.started">;
      return {
        kind: "call",
        ids: [p.callId],
        hint: "refetch",
        patch: { status: "live" },
      };
    }
    case "call.segment.final": {
      const p = payload as EventPayload<"call.segment.final">;
      return {
        kind: "call",
        ids: [p.callId, p.segmentId],
        hint: "refetch",
        patch: { speaker: p.speaker },
      };
    }
    case "call.ended": {
      const p = payload as EventPayload<"call.ended">;
      return {
        kind: "call",
        ids: [p.callId],
        hint: "refetch",
        patch: { status: "ended", durationMs: p.durationMs },
      };
    }
    default:
      return null;
  }
}

/**
 * Turns a validated Kafka EventEnvelope into a small RealtimeDiff message.
 * Never includes client text — only entity IDs, versions, and compact metadata.
 */
export function eventToDiff(
  envelope: EventEnvelope,
  eventType: EventType,
  payload: EventPayload<EventType>,
  eventVersion: number,
): RealtimeDiff | null {
  if (!envelope.project_id) return null;
  const shape = mapEvent(eventType, payload);
  if (!shape) return null;

  return {
    projectId: envelope.project_id,
    kind: shape.kind,
    ids: shape.ids,
    versions: { ...(shape.versions ?? {}), event: eventVersion },
    hint: shape.hint,
    eventId: envelope.event_id,
    eventType,
    eventVersion,
    occurredAt: envelope.occurred_at,
    ...(shape.patch ? { patch: shape.patch } : {}),
  };
}

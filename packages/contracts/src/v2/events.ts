import { z } from "zod";
import { Label, SlotId } from "../v1/enums";
import {
  ActorKind,
  AgentGraph,
  ApprovalKind,
  ChangeKind,
  SourceAuthor,
  SourceKind,
  Speaker,
} from "./enums";

const id = z.uuid();
const count = z.int().nonnegative();
const decision = z.enum(["approved", "rejected"]);
const sourceStage = z.enum(["extract", "segment"]);

/** Payloads carry ids and small facts, never client text (events-v2.md section 1). */
export const eventPayloads = {
  "source.created": z.strictObject({
    sourceId: id,
    kind: SourceKind,
    author: SourceAuthor,
  }),
  "source.extracted": z.strictObject({
    sourceId: id,
    pageCount: count,
    language: z.string().max(16),
    confidence: z.number().min(0).max(1).nullable(),
  }),
  "source.ingested": z.strictObject({
    sourceId: id,
    segmentCount: count,
    ruleHitCount: count,
  }),
  "source.failed": z.strictObject({
    sourceId: id,
    stage: sourceStage,
    reasonCode: z.string().max(64),
  }),
  "call.started": z.strictObject({ callId: id }),
  "call.segment.final": z.strictObject({
    callId: id,
    segmentId: id,
    speaker: Speaker,
  }),
  "call.ended": z.strictObject({ callId: id, durationMs: count }),
  "analysis.started": z.strictObject({ runId: id, graph: AgentGraph }),
  "analysis.step": z.strictObject({
    runId: id,
    node: z.string().max(64),
    durationMs: count,
    guardCounts: z.record(z.string(), count),
  }),
  "analysis.completed": z.strictObject({
    runId: id,
    itemChanges: count,
    questionChanges: count,
  }),
  "items.changed": z.strictObject({
    items: z.array(
      z.strictObject({
        itemId: id,
        from: Label.nullable(),
        to: Label.nullable(),
      }),
    ),
  }),
  "questions.replanned": z.strictObject({ questionIds: z.array(id) }),
  "tensions.changed": z.strictObject({ tensionIds: z.array(id) }),
  "approval.requested": z.strictObject({ approvalId: id, kind: ApprovalKind }),
  "approval.decided": z.strictObject({ approvalId: id, decision }),
  "portal.opened": z.strictObject({ linkId: id }),
  "portal.submitted": z.strictObject({
    linkId: id,
    answerCount: count,
    sourceId: id,
  }),
  "brief.version.created": z.strictObject({ version: count }),
  "brief.sent": z.strictObject({ version: count, linkId: id }),
  "brief.signed": z.strictObject({ version: count }),
  "changerequest.raised": z.strictObject({
    changeRequestId: id,
    kind: ChangeKind,
    slot: SlotId,
  }),
  "changerequest.decided": z.strictObject({
    changeRequestId: id,
    decision: z.enum(["accepted", "rejected"]),
  }),
  "retention.due": z.strictObject({ workspaceId: id }),
  "evaluation.completed": z.strictObject({ resultFileId: z.string().max(128) }),
};

export type EventType = keyof typeof eventPayloads;
export type EventPayload<T extends EventType> = z.infer<
  (typeof eventPayloads)[T]
>;

const TOPICS: Record<string, string> = {
  source: "br.sources",
  call: "br.calls",
  analysis: "br.analysis",
  items: "br.analysis",
  questions: "br.analysis",
  tensions: "br.analysis",
  portal: "br.client",
  approval: "br.client",
  brief: "br.briefs",
  changerequest: "br.briefs",
  retention: "br.system",
  evaluation: "br.system",
};

/** Must agree with the database function br_topic. */
export const topicFor = (type: EventType) => TOPICS[type.split(".")[0]!]!;

export const parseEventPayload = <T extends EventType>(
  type: T,
  payload: unknown,
) => eventPayloads[type].parse(payload) as EventPayload<T>;

export const Actor = z.strictObject({ kind: ActorKind, id: z.string() });

export const EventEnvelope = z.strictObject({
  event_id: id,
  event_type: z.string(),
  schema_version: z.int().positive(),
  project_id: id.nullable(),
  workspace_id: id,
  occurred_at: z.iso.datetime({ offset: true }),
  actor: Actor,
  trace_parent: z.string(),
  payload: z.record(z.string(), z.unknown()),
});

export type Actor = z.infer<typeof Actor>;
export type EventEnvelope = z.infer<typeof EventEnvelope>;

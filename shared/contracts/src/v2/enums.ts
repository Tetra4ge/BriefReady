import { z } from "zod";

/** One list per database enum: docs/02-technical/data-model-v2.md. */
export const MemberRole = z.enum(["owner", "editor", "viewer"]);
export const ProjectStatus = z.enum([
  "discovery",
  "awaiting_client",
  "ready",
  "awaiting_signature",
  "signed",
  "in_delivery",
  "closed",
]);
export const SourceKind = z.enum([
  "message",
  "file",
  "voice_note",
  "call_channel",
  "portal_answer",
  "email",
]);
export const SourceAuthor = z.enum(["client", "you", "system"]);
export const SourceStatus = z.enum([
  "pending",
  "extracting",
  "segmenting",
  "ingested",
  "failed",
]);
export const Speaker = z.enum(["client", "you", "unknown"]);
export const ChangedBy = z.enum(["agent", "user", "system"]);
export const MatchMethod = z.enum(["exact", "normalised", "trimmed"]);
export const EvidenceRole = z.enum(["statement", "proposal", "assent"]);
export const TensionStatus = z.enum(["open", "resolved"]);
export const QuestionStatus = z.enum([
  "draft",
  "approved",
  "sent",
  "asked_on_call",
  "answered",
  "dismissed",
]);
export const ApprovalKind = z.enum([
  "portal_link",
  "recap_email",
  "follow_up",
  "change_request",
  "proposal",
  "brief_send",
]);
export const ApprovalStatus = z.enum([
  "pending",
  "approved",
  "rejected",
  "expired",
]);
export const BriefStatus = z.enum(["draft", "sent", "signed", "superseded"]);
export const ChangeKind = z.enum([
  "addition",
  "removal",
  "change",
  "clarification",
]);
export const ChangeStatus = z.enum(["open", "accepted", "rejected"]);
export const CallStatus = z.enum(["starting", "live", "ended", "failed"]);
export const AgentGraph = z.enum([
  "analysis",
  "live_coach",
  "wrap_up",
  "scope_sentinel",
  "proposal",
  "follow_up",
]);
export const AgentRunStatus = z.enum([
  "running",
  "waiting_approval",
  "succeeded",
  "failed",
]);
export const ActorKind = z.enum(["user", "agent", "system", "client"]);
export const EntityKind = z.enum(["segment", "item", "brief", "past_project"]);

export type MemberRole = z.infer<typeof MemberRole>;
export type ProjectStatus = z.infer<typeof ProjectStatus>;
export type SourceKind = z.infer<typeof SourceKind>;
export type SourceAuthor = z.infer<typeof SourceAuthor>;
export type SourceStatus = z.infer<typeof SourceStatus>;
export type BriefStatus = z.infer<typeof BriefStatus>;
export type ChangeKind = z.infer<typeof ChangeKind>;
export type ChangeStatus = z.infer<typeof ChangeStatus>;
export type Speaker = z.infer<typeof Speaker>;
export type ApprovalKind = z.infer<typeof ApprovalKind>;
export type ActorKind = z.infer<typeof ActorKind>;

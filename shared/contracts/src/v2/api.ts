import { z } from "zod";
import { Label, ProjectType, SlotId } from "../v1/enums";
import {
  AgentGraph,
  AgentRunStatus,
  ApprovalKind,
  ApprovalStatus,
  BriefStatus,
  ChangeKind,
  ChangeStatus,
  CallStatus,
  ChangedBy,
  EvidenceRole,
  MatchMethod,
  MemberRole,
  ProjectStatus,
  QuestionStatus,
  SourceAuthor,
  SourceKind,
  SourceStatus,
  Speaker,
} from "./enums";

/** Request and response shapes of backend/api: docs/02-technical/api-v2.md. */

export const LIMITS = {
  messageCharacters: 20_000,
  fileBytes: 20 * 1024 * 1024,
  audioSeconds: 60 * 60,
};

export const UPLOAD_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "message/rfc822",
  "image/png",
  "image/jpeg",
  "audio/mpeg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/wav",
  "audio/ogg",
  "audio/webm",
] as const;

export const ApiV2ErrorCode = z.enum([
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "VALIDATION_FAILED",
  "CONFLICT",
  "INVALID_TRANSITION",
  "RATE_LIMITED",
  "PAYLOAD_TOO_LARGE",
  "UNSUPPORTED_FILE",
  "INTERNAL",
]);
export type ApiV2ErrorCode = z.infer<typeof ApiV2ErrorCode>;

const id = z.uuid();
const time = z.iso.datetime({ offset: true });
const name = z.string().trim().min(1).max(120);
const revision = z.int().positive();
const messageText = z
  .string()
  .refine((t) => t.trim().length > 0, "Text is required")
  .max(LIMITS.messageCharacters);

// ---- requests ----
export const CreateWorkspace = z.strictObject({
  name: z.string().trim().min(1).max(80),
});
export const UpdateSettings = z.strictObject({
  revision,
  retentionDays: z.int().positive().max(3650).nullable().optional(),
  keepCallAudio: z.boolean().optional(),
  redactPersonalDetails: z.boolean().optional(),
  followUpHours: z.int().min(12).max(336).optional(),
  standardTerms: z.array(z.string().trim().min(1).max(120)).max(10).optional(),
  readinessThreshold: z.int().min(0).max(100).optional(),
});
export const InviteMember = z.strictObject({
  email: z.email().max(254),
  role: MemberRole,
});
export const ChangeRole = z.strictObject({ role: MemberRole });
export const CreateClient = z.strictObject({
  displayName: name,
  contactEmail: z.email().max(254).nullable().optional(),
});
export const UpdateClient = CreateClient.partial();
export const CreateProject = z.strictObject({ clientId: id, title: name });
export const UpdateProject = z.strictObject({
  clientId: id.optional(),
  title: name.optional(),
});
export const ChangeProjectStatus = z.strictObject({
  to: ProjectStatus,
  /** Mark ready although readiness is below the threshold. */
  override: z.boolean().optional(),
});
export const AddMessageSource = z.strictObject({
  text: messageText,
  author: z.enum(["client", "you"]),
  channelLabel: z.string().trim().max(80).default(""),
  receivedAt: time,
});
export const RequestUpload = z.strictObject({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().max(120),
  sizeBytes: z.int().positive(),
  durationSeconds: z.number().positive().optional(),
});
export const ConfirmUpload = z.strictObject({
  path: z.string().max(500),
  author: z.enum(["client", "you"]),
  channelLabel: z.string().trim().max(80).default(""),
  receivedAt: time,
});
export const OverrideItem = z.strictObject({ revision, label: Label });
export const HideItem = z.strictObject({ revision, hidden: z.boolean() });
export const AddAssumption = z.strictObject({
  slot: SlotId,
  summary: z.string().trim().min(1).max(300),
});
export const EditQuestion = z.strictObject({
  revision,
  text: z.string().trim().min(1).max(500),
});
export const DismissQuestion = z.strictObject({ revision });
export const QuestionSet = z.strictObject({
  questionIds: z
    .array(id)
    .min(1)
    .max(50)
    .refine((ids) => new Set(ids).size === ids.length, "No repeated ids"),
});
export const DecideApproval = z.strictObject({
  decision: z.enum(["approved", "rejected"]),
  payload: z.record(z.string(), z.unknown()).optional(),
});
export const QuickImport = z.strictObject({
  clientName: name,
  title: name.optional(),
  text: messageText,
});

// ---- responses ----
export const WorkspaceSummary = z.object({
  id,
  name: z.string(),
  slug: z.string(),
  role: MemberRole,
});
export const Settings = z.object({
  revision,
  retentionDays: z.int().nullable(),
  keepCallAudio: z.boolean(),
  redactPersonalDetails: z.boolean(),
  followUpHours: z.int(),
  standardTerms: z.array(z.string()),
  readinessThreshold: z.int(),
});
export const Member = z.object({ userId: id, role: MemberRole });
export const Invite = z.object({ id, email: z.string(), role: MemberRole });
export const WorkspaceDetail = WorkspaceSummary.extend({
  settings: Settings,
  members: z.array(Member),
  invites: z.array(Invite),
});
export const Client = z.object({
  id,
  displayName: z.string(),
  contactEmail: z.string().nullable(),
  createdAt: time,
});
export const Project = z.object({
  id,
  clientId: id,
  title: z.string(),
  status: ProjectStatus,
  projectTypes: z.array(ProjectType),
  activeSlots: z.array(z.string()),
  readinessPercent: z.int(),
  currentBriefVersion: z.int().nullable(),
  signedBriefVersion: z.int().nullable(),
  openChangeRequests: z.int().default(0),
  createdAt: time,
});
export const Source = z.object({
  id,
  kind: SourceKind,
  author: SourceAuthor,
  channelLabel: z.string(),
  receivedAt: time,
  status: SourceStatus,
  failureReason: z.string().nullable(),
  fileName: z.string().nullable(),
  mimeType: z.string().nullable(),
  repeatOf: id.nullable().default(null),
  createdAt: time,
});
export const Segment = z.object({
  id,
  position: z.int(),
  text: z.string(),
  startInSource: z.int(),
  endInSource: z.int(),
  speaker: Speaker,
});
export const SourceDetail = Source.extend({
  plainText: z.string().nullable(),
  segments: z.array(Segment),
});
export const Upload = z.object({
  path: z.string(),
  url: z.string(),
  token: z.string(),
  expiresAt: time,
});
export const ItemEvidence = z.object({
  id,
  segmentId: id,
  sourceId: id,
  start: z.int(),
  end: z.int(),
  quote: z.string(),
  matchMethod: MatchMethod,
  role: EvidenceRole,
});
export const ItemVersion = z.object({
  id,
  number: z.int(),
  label: Label,
  summary: z.string(),
  reason: z.string(),
  origin: z.string(),
  changedBy: ChangedBy,
  overridden: z.boolean(),
  createdAt: time,
  evidence: z.array(ItemEvidence),
});
export const Item = z.object({
  id,
  slot: z.string(),
  isAssumption: z.boolean(),
  hidden: z.boolean(),
  revision,
  current: ItemVersion,
});
export const Question = z.object({
  id,
  slot: z.string().nullable(),
  tensionId: id.nullable(),
  text: z.string(),
  why: z.string(),
  tier: z.string(),
  status: QuestionStatus,
  position: z.int(),
  userEdited: z.boolean(),
  revision,
});
export const Approval = z.object({
  id,
  projectId: id,
  kind: ApprovalKind,
  status: ApprovalStatus,
  payload: z.record(z.string(), z.unknown()),
  workflowId: z.string().nullable().optional(),
  createdAt: time,
});
export const AgentStep = z.object({
  node: z.string(),
  position: z.int(),
  durationMs: z.int(),
  summary: z.string(),
  guardActions: z.record(z.string(), z.unknown()),
});
export const AgentRun = z.object({
  id,
  graph: AgentGraph,
  status: AgentRunStatus,
  modelCalls: z.int(),
  inputTokens: z.int(),
  outputTokens: z.int(),
  costEstimate: z.number(),
  createdAt: time,
  steps: z.array(AgentStep),
});
export const QuickImportResult = z.object({
  clientId: id,
  projectId: id,
  sourceId: id,
});

export const DeadLetterStatus = z.enum(["open", "replayed", "discarded"]);
export const DeadLetter = z.object({
  id,
  workspaceId: id,
  projectId: id.nullable(),
  eventId: id,
  eventType: z.string(),
  topic: z.string(),
  consumerGroup: z.string(),
  partitionKey: z.string(),
  envelope: z.record(z.string(), z.unknown()),
  errorCode: z.string(),
  errorMessage: z.string().nullable(),
  attempts: z.int(),
  firstFailedAt: time,
  status: DeadLetterStatus,
  resolutionReason: z.string().nullable(),
  resolvedAt: time.nullable(),
  resolvedBy: id.nullable(),
  createdAt: time,
});
export const DiscardDeadLetter = z.strictObject({
  reason: z.string().trim().min(1).max(500),
});

export const StartCall = z.strictObject({
  consentConfirmedAt: time,
  sttProvider: z.string().trim().min(1).max(64).optional(),
  sttModel: z.string().trim().min(1).max(64).optional(),
});

export const Call = z.object({
  id,
  projectId: id,
  status: CallStatus,
  consentConfirmedAt: time.nullable(),
  sttProvider: z.string().nullable(),
  sttModel: z.string().nullable(),
  clientSourceId: id.nullable(),
  youSourceId: id.nullable(),
  startedAt: time.nullable(),
  endedAt: time.nullable(),
  latencyP50Ms: z.int().nullable(),
  latencyP95Ms: z.int().nullable(),
  createdAt: time,
});

export const CallStarted = z.object({
  call: Call,
  callTicket: z.string(),
  expiresInSeconds: z.int().positive(),
});

export const CallSegment = Segment.extend({
  sourceId: id,
  startedMs: z.int().nullable(),
  endedMs: z.int().nullable(),
  confidence: z.number().min(0).max(1).nullable(),
});

export const CallDetail = Call.extend({
  clientSegments: z.array(CallSegment),
  youSegments: z.array(CallSegment),
});

export const EndCallResult = z.object({
  call: Call,
  ended: z.boolean(),
});

export const BriefSnapshotShape = z.object({
  brief: z.record(z.string(), z.unknown()),
  checklist: z.array(z.record(z.string(), z.unknown())),
  items: z.array(z.object({ itemId: id, itemVersionId: id, slot: z.string() })),
});
export const BriefVersionSummary = z.object({
  number: z.int(),
  status: BriefStatus,
  contentHash: z.string(),
  signedByName: z.string().nullable(),
  signedAt: time.nullable(),
  createdAt: time,
});
export const BriefVersion = BriefVersionSummary.extend({
  snapshot: BriefSnapshotShape,
});
const DiffField = z.object({
  sectionId: z.string(),
  fieldId: z.string(),
  label: z.string(),
  kind: z.enum(["added", "removed", "changed"]),
  before: z.string().nullable(),
  after: z.string().nullable(),
  beforeItemVersionIds: z.array(id),
  afterItemVersionIds: z.array(id),
});
export const BriefDiff = z.object({
  from: z.int(),
  to: z.int(),
  fields: z.array(DiffField),
  checklist: z.object({
    added: z.array(z.record(z.string(), z.unknown())),
    removed: z.array(z.record(z.string(), z.unknown())),
  }),
  notCovered: z.object({
    added: z.array(z.string()),
    removed: z.array(z.string()),
  }),
});
export const ChangeRequest = z.object({
  id,
  againstVersion: z.int(),
  kind: ChangeKind,
  slot: z.string(),
  signedValue: z.string(),
  proposedValue: z.string(),
  evidenceQuote: z.string(),
  evidenceSourceId: id,
  itemId: id,
  impactNote: z.string(),
  status: ChangeStatus,
  createdAt: time,
});
export const ChangeRequestQuery = z.object({ status: ChangeStatus.optional() });
export const SignBrief = z.strictObject({
  signerName: z.string().trim().min(1).max(120),
  agreed: z.literal(true),
  comment: z.string().trim().max(2000).optional(),
});
export const PortalBrief = z.object({
  state: z.enum(["ready", "signed", "outdated", "expired"]),
  projectTitle: z.string(),
  freelancerName: z.string(),
  versionNumber: z.int().nullable(),
  snapshot: BriefSnapshotShape.nullable(),
  contentHash: z.string().nullable(),
  signedByName: z.string().nullable(),
  signedAt: time.nullable(),
  expiresAt: time.nullable(),
});

export const MemoryQuery = z.object({ q: z.string().trim().min(1).max(200) });
export const MemoryCard = z.object({
  segmentId: id,
  text: z.string(),
  speaker: Speaker,
  position: z.int(),
  sourceId: id,
  channelLabel: z.string(),
  receivedAt: time,
  projectId: id,
  projectTitle: z.string(),
  supports: z.array(z.object({ itemId: id, slot: z.string() })),
});
export const PastProject = z.object({
  id,
  title: z.string(),
  projectTypes: z.array(ProjectType),
  scopeSummary: z.string(),
  actualEffortHours: z.number().nullable(),
  completedAt: time.nullable(),
  createdAt: time,
});
export const CreatePastProject = z.strictObject({
  title: z.string().trim().min(1).max(200),
  projectTypes: z.array(ProjectType).max(4).default([]),
  scopeSummary: z.string().trim().max(4000).default(""),
  actualEffortHours: z.number().min(0).max(100000).nullable().default(null),
});
export const UpdatePastProject = CreatePastProject.partial();
export const ClosingPrefill = z.object({
  title: z.string(),
  projectTypes: z.array(ProjectType),
  scopeSummary: z.string(),
});
const EstimateBasis = z.object({
  id,
  title: z.string(),
  similarity: z.number(),
  hours: z.number().nullable(),
});
export const Estimate = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("estimate"),
    medianHours: z.number(),
    minHours: z.number(),
    maxHours: z.number(),
    basis: z.array(EstimateBasis),
  }),
  z.object({ kind: z.literal("none"), reason: z.string() }),
]);
export const CreateProposal = z.strictObject({
  force: z.boolean().default(false),
});
export const ProposalDraft = z.object({
  understanding: z.string(),
  understandingSource: z.enum(["model", "template"]),
  phases: z.array(z.object({ title: z.string(), itemIds: z.array(id) })),
  notIncluded: z.array(z.string()),
  timeline: z.string(),
  estimate: Estimate,
  terms: z.array(z.string()),
  text: z.string(),
  degraded: z.boolean(),
});

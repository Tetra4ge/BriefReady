import { z } from "zod";

const id = z.uuid();
const version = z.int().nonnegative();

export const RealtimeEntityKind = z.enum([
  "item",
  "question",
  "source",
  "tension",
  "brief",
  "run",
  "approval",
  "portal",
  "call",
]);

export type RealtimeEntityKind = z.infer<typeof RealtimeEntityKind>;

export const RealtimeHint = z.enum(["refetch", "patch"]);

export type RealtimeHint = z.infer<typeof RealtimeHint>;

/**
 * Small, client-text-free diff broadcast over WebSockets.
 * The browser uses this to invalidate or lightly patch its cache;
 * full data is always fetched through the API under row-level security.
 */
export const RealtimeDiff = z.strictObject({
  projectId: id,
  kind: RealtimeEntityKind,
  ids: z.array(z.string().min(1).max(128)),
  versions: z.record(z.string(), version),
  hint: RealtimeHint,
  eventId: id,
  eventType: z.string().min(1).max(64),
  eventVersion: z.int().positive(),
  occurredAt: z.iso.datetime({ offset: true }),
  patch: z
    .record(
      z.string().max(64),
      z.union([z.string().max(128), z.number(), z.boolean(), z.null()]),
    )
    .optional(),
});

export type RealtimeDiff = z.infer<typeof RealtimeDiff>;

export const RealtimeClientMessage = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("subscribe"),
    projectId: id,
  }),
  z.strictObject({
    type: z.literal("unsubscribe"),
    projectId: id,
  }),
  z.strictObject({
    type: z.literal("resume"),
    /** Map of projectId -> last eventVersion seen by the client. */
    projects: z.record(id, version),
  }),
  z.strictObject({
    type: z.literal("ping"),
  }),
]);

export type RealtimeClientMessage = z.infer<typeof RealtimeClientMessage>;

export const RealtimeErrorCode = z.enum([
  "INVALID_MESSAGE",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "INTERNAL",
]);

export type RealtimeErrorCode = z.infer<typeof RealtimeErrorCode>;

export const RealtimeServerMessage = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("subscribed"),
    projectId: id,
    latestVersion: version,
  }),
  z.strictObject({
    type: z.literal("unsubscribed"),
    projectId: id,
  }),
  z.strictObject({
    type: z.literal("diff"),
    diff: RealtimeDiff,
  }),
  z.strictObject({
    type: z.literal("refetch_all"),
    projectId: id,
    latestVersion: version,
  }),
  z.strictObject({
    type: z.literal("pong"),
  }),
  z.strictObject({
    type: z.literal("error"),
    code: RealtimeErrorCode,
    message: z.string().max(200),
    projectId: id.optional(),
  }),
]);

export type RealtimeServerMessage = z.infer<typeof RealtimeServerMessage>;

export const RealtimeTicketRecord = z.strictObject({
  userId: id,
  workspaceId: id.optional(),
  issuedAt: z.iso.datetime({ offset: true }),
});

export type RealtimeTicketRecord = z.infer<typeof RealtimeTicketRecord>;

export const CallChannel = z.enum(["you", "client"]);
export type CallChannel = z.infer<typeof CallChannel>;

export const CallTicketRecord = z.strictObject({
  callId: id,
  projectId: id,
  workspaceId: id,
  userId: id,
  clientSourceId: id,
  youSourceId: id,
  sttProvider: z.string().nullable().optional(),
  sttModel: z.string().nullable().optional(),
  issuedAt: z.iso.datetime({ offset: true }),
});

export type CallTicketRecord = z.infer<typeof CallTicketRecord>;

export const RadarTileState = z.enum([
  "missing",
  "unclear",
  "confirmed",
  "agreed_on_call",
]);
export type RadarTileState = z.infer<typeof RadarTileState>;

export const RadarTile = z.strictObject({
  slot: z.string().min(1).max(64),
  state: RadarTileState,
  summary: z.string().max(300),
  reason: z.string().max(400),
  quote: z.string().max(500).nullable(),
  timestampMs: z.int().nonnegative().nullable(),
});
export type RadarTile = z.infer<typeof RadarTile>;

export const CoachSuggestion = z.strictObject({
  questionId: id,
  slot: z.string().nullable(),
  text: z.string().min(1).max(500),
  spokenPrompt: z.string().min(1).max(300),
  why: z.string().max(500),
  asked: z.boolean(),
});
export type CoachSuggestion = z.infer<typeof CoachSuggestion>;

export const CallClientMessage = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("audio"),
    channel: CallChannel,
    /** Base64-encoded 16 kHz mono 16-bit PCM frame (~100 ms). */
    pcmBase64: z.string().min(1).max(65536),
    seq: z.int().nonnegative(),
    timestampMs: z.int().nonnegative(),
    speakerUnknown: z.boolean().optional(),
  }),
  z.strictObject({
    type: z.literal("mute"),
    channel: CallChannel,
    muted: z.boolean(),
  }),
  z.strictObject({
    type: z.literal("end"),
  }),
  z.strictObject({
    type: z.literal("ping"),
  }),
]);
export type CallClientMessage = z.infer<typeof CallClientMessage>;

export const CallServerMessage = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("ready"),
    callId: id,
    provider: z.string().max(64),
  }),
  z.strictObject({
    type: z.literal("caption"),
    channel: CallChannel,
    speaker: z.enum(["you", "client", "unknown"]),
    text: z.string().max(2000),
    isFinal: z.boolean(),
    segmentId: id.optional(),
    startedMs: z.int().nonnegative().nullable(),
    endedMs: z.int().nonnegative().nullable(),
    confidence: z.number().min(0).max(1).nullable(),
  }),
  z.strictObject({
    type: z.literal("radar"),
    tiles: z.array(RadarTile),
    catchingUp: z.boolean(),
    latencyMs: z.int().nonnegative().nullable(),
  }),
  z.strictObject({
    type: z.literal("coach"),
    suggestion: CoachSuggestion.nullable(),
  }),
  z.strictObject({
    type: z.literal("question_asked"),
    questionId: id,
  }),
  z.strictObject({
    type: z.literal("provider_status"),
    provider: z.string().max(64),
    fallbackActive: z.boolean(),
    mode: z.enum(["primary", "backup", "local_recording", "mic_only"]),
    banner: z.string().max(300).nullable(),
  }),
  z.strictObject({
    type: z.literal("catching_up"),
    active: z.boolean(),
  }),
  z.strictObject({
    type: z.literal("pong"),
  }),
  z.strictObject({
    type: z.literal("error"),
    code: RealtimeErrorCode,
    message: z.string().max(200),
  }),
]);
export type CallServerMessage = z.infer<typeof CallServerMessage>;

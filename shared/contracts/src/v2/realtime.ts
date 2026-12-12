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

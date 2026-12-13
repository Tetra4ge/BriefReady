import type { LiveCallQuestion } from "@briefready/agents";
import type { SlotId } from "@briefready/contracts";
import type { Speaker } from "@briefready/contracts/v2";
import type {
  ExistingProjectItem,
  GuardSegment,
  VerifiedEvidence,
} from "@briefready/core/guard-v2";
import {
  calls,
  items,
  questions,
  withInternal,
  type Cause,
  type Db,
} from "@briefready/db";
import type { Redis } from "ioredis";
import { callLatencyKey, type CallPersistence } from "./call-session";

export function createDbCallPersistence(
  db: Db,
  redis: Redis,
): CallPersistence {
  const cause: Cause = { actor: { kind: "agent", id: "live-coach" } };

  return {
    async loadProjectContext(projectId) {
      return withInternal(db, async (tx) => {
        const project = await tx
          .selectFrom("project")
          .select(["id", "clientId", "activeSlots", "signedBriefVersion"])
          .where("id", "=", projectId)
          .executeTakeFirstOrThrow();

        const client = await tx
          .selectFrom("client")
          .select(["displayName"])
          .where("id", "=", project.clientId)
          .executeTakeFirst();

        const dbItems = await items.list(tx, projectId);
        const existingItems: ExistingProjectItem[] = dbItems.map((i) => ({
          id: i.id,
          slot: i.slot as SlotId,
          label: i.current.label,
          summary: i.current.summary,
          reason: i.current.reason,
          evidence: i.current.evidence.map(
            (e): VerifiedEvidence => ({
              segmentId: e.segmentId,
              quote: e.quote,
              startInSegment: e.start,
              endInSegment: e.end,
              matchMethod: e.matchMethod,
              role: e.role,
              speaker: "client",
              confidence: null,
            }),
          ),
        }));

        const dbQuestions = await questions.list(tx, projectId);
        const liveQuestions: LiveCallQuestion[] = dbQuestions.map((q) => ({
          id: q.id,
          slot: q.slot,
          text: q.text,
          why: q.why,
          tier: q.tier,
          status: q.status,
          position: q.position,
          score: q.score,
        }));

        return {
          clientName: client?.displayName ?? null,
          activeSlots: (project.activeSlots ?? []) as SlotId[],
          existingItems,
          questions: liveQuestions,
          isBriefSigned: project.signedBriefVersion !== null,
        };
      });
    },

    async appendSegment(input) {
      return withInternal(db, async (tx) => {
        const row = await calls.appendSegment(
          tx,
          cause,
          { workspaceId: input.workspaceId, projectId: input.projectId },
          {
            callId: input.callId,
            sourceId: input.sourceId,
            text: input.text,
            speaker: input.speaker as Speaker,
            startedMs: input.startedMs,
            endedMs: input.endedMs,
            confidence: input.confidence,
          },
        );
        const seg: GuardSegment = {
          id: row.id,
          position: row.position,
          text: row.text,
          speaker: row.speaker,
          startedMs: row.startedMs,
          endedMs: row.endedMs,
          confidence: row.confidence,
        };
        return seg;
      });
    },

    async persistTransitions(input) {
      return withInternal(db, async (tx) => {
        const scope = {
          workspaceId: input.workspaceId,
          projectId: input.projectId,
        };
        const current = await items.list(tx, input.projectId);
        const bySlot = new Map(current.map((i) => [i.slot, i]));

        for (const tr of input.transitions) {
          const existing = bySlot.get(tr.slot);
          const ev = tr.addEvidence.map((e) => ({
            segmentId: e.segmentId,
            start: e.startInSegment,
            end: e.endInSegment,
            quote: e.quote,
            matchMethod: e.matchMethod,
            role: e.role,
          }));

          if (!existing) {
            await items.add(tx, cause, scope, {
              slot: tr.slot,
              label: tr.newLabel,
              summary: tr.summary,
              reason: tr.reason,
              origin: "model",
              evidence: ev,
            });
          } else {
            await items.addVersion(tx, cause, scope, existing, {
              label: tr.newLabel,
              summary: tr.summary,
              reason: tr.reason,
              origin: "model",
              evidence: ev,
            });
          }
        }

        const refreshed = await items.list(tx, input.projectId);
        return refreshed.map((i) => ({
          id: i.id,
          slot: i.slot as SlotId,
          label: i.current.label,
          summary: i.current.summary,
          reason: i.current.reason,
          evidence: i.current.evidence.map(
            (e): VerifiedEvidence => ({
              segmentId: e.segmentId,
              quote: e.quote,
              startInSegment: e.start,
              endInSegment: e.end,
              matchMethod: e.matchMethod,
              role: e.role,
              speaker: "client",
              confidence: null,
            }),
          ),
        }));
      });
    },

    async markQuestionAsked(input) {
      await withInternal(db, (tx) =>
        questions.markAskedOnCall(
          tx,
          cause,
          { workspaceId: input.workspaceId, projectId: input.projectId },
          input.questionId,
        ),
      );
    },

    async updateCallProvider(callId, provider, model) {
      await withInternal(db, (tx) =>
        calls.updateProvider(tx, callId, provider, model),
      );
    },

    async recordLatencySample(callId, latencyMs) {
      const key = callLatencyKey(callId);
      await redis.rpush(key, String(Math.round(latencyMs)));
      await redis.expire(key, 86_400);
    },
  };
}

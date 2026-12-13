import {
  approvals,
  calls,
  items,
  questions,
  withInternal,
  type Cause,
  type Db,
} from "@briefready/db";
import type { createLlmGateway } from "@briefready/llm";
import { createAnalyzeActivity } from "./analyze";

type Gateway = ReturnType<typeof createLlmGateway>;

export type CallWrapUpInput = {
  workspaceId: string;
  projectId: string;
  callId: string;
  triggerEventId: string;
};

export function computePercentiles(samples: number[]): {
  p50: number | null;
  p95: number | null;
} {
  const clean = samples
    .filter((n) => Number.isFinite(n) && n >= 0)
    .sort((a, b) => a - b);
  if (clean.length === 0) return { p50: null, p95: null };
  const at = (p: number) => {
    const idx = Math.min(
      clean.length - 1,
      Math.max(0, Math.ceil(clean.length * p) - 1),
    );
    return Math.round(clean[idx]!);
  };
  return { p50: at(0.5), p95: at(0.95) };
}

export function formatTimestampMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || ms < 0) return "00:00";
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function buildCallRecapEmail(input: {
  projectTitle: string;
  clientName: string;
  verifiedItems: {
    slot: string;
    summary: string;
    quote: string;
    timestampMs: number | null;
  }[];
}): { subject: string; body: string } {
  const factLines =
    input.verifiedItems.length > 0
      ? input.verifiedItems.map(
          (item) =>
            `- ${item.slot}: ${item.summary} ("${item.quote}" at ${formatTimestampMs(item.timestampMs)})`,
        )
      : ["- No confirmed decisions were captured yet."];

  return {
    subject: `Call recap: ${input.projectTitle}`,
    body: [
      `Hi ${input.clientName},`,
      "",
      `Thanks for speaking with us about ${input.projectTitle}. Here is a summary of the points confirmed on our call:`,
      "",
      ...factLines,
      "",
      "Please reply if anything needs adjusting.",
    ].join("\n"),
  };
}

export function createCallWrapUpActivities(deps: {
  db: Db;
  gateway: Gateway;
  readLatencySamples?: (callId: string) => Promise<number[]>;
  removeAudio?: (paths: string[]) => Promise<void>;
}) {
  const analyzeActivity = createAnalyzeActivity({
    db: deps.db,
    gateway: deps.gateway,
  });

  return {
    async runWrapUpAnalysis(input: CallWrapUpInput): Promise<void> {
      const callRow = await withInternal(deps.db, (tx) =>
        calls.get(tx, input.projectId, input.callId),
      );
      if (!callRow) return;

      const sourceIds = [callRow.clientSourceId, callRow.youSourceId].filter(
        (id): id is string => Boolean(id),
      );
      if (sourceIds.length === 0) return;

      await analyzeActivity.analyzeSources({
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        sourceIds,
        triggerEventId: input.triggerEventId,
      });
    },

    async computeAndStoreLatency(input: { callId: string }): Promise<{
      p50: number | null;
      p95: number | null;
    }> {
      const samples = deps.readLatencySamples
        ? await deps.readLatencySamples(input.callId)
        : [];
      const { p50, p95 } = computePercentiles(samples);
      if (p50 !== null || p95 !== null) {
        await withInternal(deps.db, (tx) =>
          calls.recordLatency(tx, input.callId, p50, p95),
        );
      }
      return { p50, p95 };
    },

    async createWrapUpApprovalDrafts(input: {
      workspaceId: string;
      projectId: string;
      callId: string;
    }): Promise<{ recapApprovalId: string; portalApprovalId: string | null }> {
      const cause: Cause = { actor: { kind: "agent", id: "call-wrap-up" } };
      const scope = {
        workspaceId: input.workspaceId,
        projectId: input.projectId,
      };

      return withInternal(deps.db, async (tx) => {
        const project = await tx
          .selectFrom("project")
          .select(["title", "clientId"])
          .where("id", "=", input.projectId)
          .executeTakeFirstOrThrow();

        const client = await tx
          .selectFrom("client")
          .select(["displayName"])
          .where("id", "=", project.clientId)
          .executeTakeFirst();

        const dbItems = await items.list(tx, input.projectId);
        const confirmed = dbItems.filter(
          (i) => !i.hidden && i.current.label === "confirmed",
        );

        const segIds = confirmed
          .flatMap((i) => i.current.evidence.map((e) => e.segmentId))
          .filter(Boolean);
        const segRows = segIds.length
          ? await tx
              .selectFrom("segment")
              .select(["id", "startedMs"])
              .where("id", "in", segIds)
              .execute()
          : [];
        const segById = new Map(segRows.map((s) => [s.id, s]));

        const verifiedItems = confirmed.map((i) => {
          const ev =
            i.current.evidence.find((e) => e.role === "assent") ??
            i.current.evidence[0];
          const seg = ev ? segById.get(ev.segmentId) : undefined;
          return {
            slot: i.slot,
            summary: i.current.summary,
            quote: ev?.quote ?? i.current.summary,
            timestampMs: seg?.startedMs ?? null,
          };
        });

        const recap = buildCallRecapEmail({
          projectTitle: project.title,
          clientName: client?.displayName ?? "there",
          verifiedItems,
        });

        const recapApproval = await approvals.request(
          tx,
          cause,
          scope,
          "recap_email",
          {
            callId: input.callId,
            subject: recap.subject,
            body: recap.body,
            verifiedFacts: verifiedItems,
          },
        );

        const openQuestions = (
          await questions.list(tx, input.projectId)
        ).filter(
          (q) =>
            q.tier === "ask_first" &&
            (q.status === "draft" ||
              q.status === "approved" ||
              q.status === "sent"),
        );

        let portalApprovalId: string | null = null;
        if (openQuestions.length > 0) {
          const portalApproval = await approvals.requestPortalLink(
            tx,
            cause,
            scope,
            openQuestions.map((q) => ({ id: q.id, text: q.text })),
          );
          portalApprovalId = portalApproval.id;
        }

        return {
          recapApprovalId: recapApproval.id,
          portalApprovalId,
        };
      });
    },

    async cleanupCallAudio(input: {
      workspaceId: string;
      projectId: string;
      callId: string;
    }): Promise<{ deletedCount: number }> {
      return withInternal(deps.db, async (tx) => {
        const ws = await tx
          .selectFrom("workspaceSettings")
          .select(["keepCallAudio"])
          .where("workspaceId", "=", input.workspaceId)
          .executeTakeFirst();
        if (ws?.keepCallAudio) return { deletedCount: 0 };

        const callRow = await calls.get(tx, input.projectId, input.callId);
        if (!callRow) return { deletedCount: 0 };

        const sourceIds = [callRow.clientSourceId, callRow.youSourceId].filter(
          (id): id is string => Boolean(id),
        );
        if (sourceIds.length === 0) return { deletedCount: 0 };

        const sourcesWithAudio = await tx
          .selectFrom("source")
          .select(["id", "storagePath"])
          .where("id", "in", sourceIds)
          .where("storagePath", "is not", null)
          .execute();

        const paths = sourcesWithAudio
          .map((s) => s.storagePath)
          .filter((p): p is string => Boolean(p));

        if (paths.length > 0) {
          await deps.removeAudio?.(paths);
          await tx
            .updateTable("source")
            .set({ storagePath: null, updatedAt: new Date() })
            .where(
              "id",
              "in",
              sourcesWithAudio.map((s) => s.id),
            )
            .execute();
        }

        return { deletedCount: paths.length };
      });
    },
  };
}

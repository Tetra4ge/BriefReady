import type { AgentRun, RealtimeDiff, Source } from "@briefready/contracts/v2";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import type { z } from "zod";
import {
  createDiffHandler,
  patchCacheFromDiff,
  queryKeys,
  queryKeysForDiffKind,
} from "../../src/state/v2";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const PROJECT_ID = "22222222-2222-4222-8222-222222222222";
const SOURCE_ID = "33333333-3333-4333-8333-333333333333";
const RUN_ID = "44444444-4444-4444-8444-444444444444";
const EVENT_ID = "55555555-5555-4555-8555-555555555555";

describe("queryKeys", () => {
  it("builds stable hierarchical keys for all project entities", () => {
    expect(queryKeys.projects(WORKSPACE_ID)).toEqual([
      "v2",
      "workspaces",
      WORKSPACE_ID,
      "projects",
    ]);
    expect(queryKeys.projects(WORKSPACE_ID, "discovery")).toEqual([
      "v2",
      "workspaces",
      WORKSPACE_ID,
      "projects",
      { status: "discovery" },
    ]);
    expect(queryKeys.project(WORKSPACE_ID, PROJECT_ID)).toEqual([
      "v2",
      "workspaces",
      WORKSPACE_ID,
      "projects",
      PROJECT_ID,
    ]);
    expect(
      queryKeys.sourceSegments(WORKSPACE_ID, PROJECT_ID, SOURCE_ID),
    ).toEqual([
      "v2",
      "workspaces",
      WORKSPACE_ID,
      "projects",
      PROJECT_ID,
      "sources",
      SOURCE_ID,
      "segments",
    ]);
    expect(queryKeys.items(WORKSPACE_ID, PROJECT_ID).at(-1)).toBe("items");
    expect(queryKeys.questions(WORKSPACE_ID, PROJECT_ID).at(-1)).toBe(
      "questions",
    );
    expect(queryKeys.brief(WORKSPACE_ID, PROJECT_ID).at(-1)).toBe("brief");
    expect(queryKeys.runs(WORKSPACE_ID, PROJECT_ID).at(-1)).toBe("runs");
    expect(queryKeys.approvals(WORKSPACE_ID, PROJECT_ID).at(-1)).toBe(
      "approvals",
    );
  });
});

describe("patchCacheFromDiff", () => {
  it("patches source status directly without invalidating", () => {
    const queryClient = new QueryClient();
    const key = queryKeys.sources(WORKSPACE_ID, PROJECT_ID);
    const initial: z.infer<typeof Source>[] = [
      {
        id: SOURCE_ID,
        kind: "message",
        author: "client",
        channelLabel: "WhatsApp",
        receivedAt: "2026-12-12T10:00:00.000Z",
        status: "pending",
        failureReason: null,
        fileName: null,
        mimeType: null,
        repeatOf: null,
        createdAt: "2026-12-12T10:00:00.000Z",
      },
    ];
    queryClient.setQueryData(key, initial);

    const diff: RealtimeDiff = {
      projectId: PROJECT_ID,
      kind: "source",
      ids: [SOURCE_ID],
      versions: { event: 1 },
      hint: "patch",
      eventId: EVENT_ID,
      eventType: "source.extracted",
      eventVersion: 1,
      occurredAt: "2026-12-12T10:00:01.000Z",
      patch: { status: "segmenting" },
    };

    const patched = patchCacheFromDiff(queryClient, WORKSPACE_ID, diff);
    expect(patched).toBe(true);
    expect(
      queryClient.getQueryData<z.infer<typeof Source>[]>(key)?.[0]?.status,
    ).toBe("segmenting");
  });

  it("appends analysis.step directly onto the matching run", () => {
    const queryClient = new QueryClient();
    const key = queryKeys.runs(WORKSPACE_ID, PROJECT_ID);
    const initial: z.infer<typeof AgentRun>[] = [
      {
        id: RUN_ID,
        graph: "analysis",
        status: "running",
        modelCalls: 0,
        inputTokens: 0,
        outputTokens: 0,
        costEstimate: 0,
        createdAt: "2026-12-12T10:00:00.000Z",
        steps: [],
      },
    ];
    queryClient.setQueryData(key, initial);

    const diff: RealtimeDiff = {
      projectId: PROJECT_ID,
      kind: "run",
      ids: [RUN_ID],
      versions: { event: 2 },
      hint: "patch",
      eventId: EVENT_ID,
      eventType: "analysis.step",
      eventVersion: 2,
      occurredAt: "2026-12-12T10:00:02.000Z",
      patch: { status: "running", node: "guard", durationMs: 12 },
    };

    const patched = patchCacheFromDiff(queryClient, WORKSPACE_ID, diff);
    expect(patched).toBe(true);
    const steps =
      queryClient.getQueryData<z.infer<typeof AgentRun>[]>(key)?.[0]?.steps;
    expect(steps).toHaveLength(1);
    expect(steps?.[0]).toMatchObject({ node: "guard", durationMs: 12 });
  });
});

describe("createDiffHandler", () => {
  it("debounces repeated invalidations for the same entity kind", () => {
    vi.useFakeTimers();
    const queryClient = new QueryClient();
    const invalidateSpy = vi
      .spyOn(queryClient, "invalidateQueries")
      .mockResolvedValue();

    const handler = createDiffHandler(queryClient, WORKSPACE_ID, 150);
    const makeDiff = (v: number): RealtimeDiff => ({
      projectId: PROJECT_ID,
      kind: "item",
      ids: [SOURCE_ID],
      versions: { event: v },
      hint: "refetch",
      eventId: EVENT_ID,
      eventType: "items.changed",
      eventVersion: v,
      occurredAt: "2026-12-12T10:00:00.000Z",
    });

    handler.handleDiff(makeDiff(1));
    handler.handleDiff(makeDiff(2));
    handler.handleDiff(makeDiff(3));

    expect(invalidateSpy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(150);

    const expectedKeys = queryKeysForDiffKind(WORKSPACE_ID, PROJECT_ID, "item");
    expect(invalidateSpy).toHaveBeenCalledTimes(expectedKeys.length);

    handler.dispose();
    vi.useRealTimers();
  });

  it("invalidates the entire project key on refetch_all", () => {
    const queryClient = new QueryClient();
    const invalidateSpy = vi
      .spyOn(queryClient, "invalidateQueries")
      .mockResolvedValue();

    const handler = createDiffHandler(queryClient, WORKSPACE_ID, 150);
    handler.handleRefetchAll(PROJECT_ID);

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.project(WORKSPACE_ID, PROJECT_ID),
    });
    handler.dispose();
  });
});

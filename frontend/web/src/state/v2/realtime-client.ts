import type {
  AgentRun,
  RealtimeClientMessage,
  RealtimeDiff,
  RealtimeEntityKind,
  RealtimeServerMessage,
  Source,
  SourceStatus,
} from "@briefready/contracts/v2";
import type { QueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import { queryKeys } from "./query-keys";

type SourceDto = z.infer<typeof Source>;
type AgentRunDto = z.infer<typeof AgentRun>;

export type RealtimeClientOptions = {
  wsUrl: string;
  queryClient: QueryClient;
  workspaceId: string;
  getTicket: () => Promise<string>;
  debounceMs?: number;
  maxReconnectDelayMs?: number;
  onRefetchAll?: (projectId: string) => void;
  onForbidden?: (projectId: string | undefined, message: string) => void;
};

const isSourceStatus = (value: unknown): value is SourceStatus =>
  value === "pending" ||
  value === "extracting" ||
  value === "segmenting" ||
  value === "ingested" ||
  value === "failed";

/**
 * Patches the TanStack Query cache directly for tiny diffs (source status,
 * run step/status). Returns true if the diff was fully handled via patch.
 */
export function patchCacheFromDiff(
  queryClient: QueryClient,
  workspaceId: string,
  diff: RealtimeDiff,
): boolean {
  if (diff.hint !== "patch" || !diff.patch) return false;

  if (diff.kind === "source") {
    const sourceId = diff.ids[0];
    const nextStatus = diff.patch.status;
    if (!sourceId || !isSourceStatus(nextStatus)) return false;

    const key = queryKeys.sources(workspaceId, diff.projectId);
    let updated = false;
    queryClient.setQueryData<SourceDto[]>(key, (prev) => {
      if (!prev) return prev;
      return prev.map((source) => {
        if (source.id !== sourceId) return source;
        updated = true;
        return {
          ...source,
          status: nextStatus,
          ...(typeof diff.patch?.reasonCode === "string"
            ? { failureReason: diff.patch.reasonCode }
            : {}),
        };
      });
    });
    return updated;
  }

  if (diff.kind === "run") {
    const runId = diff.ids[0];
    if (!runId) return false;

    const key = queryKeys.runs(workspaceId, diff.projectId);
    let updated = false;
    queryClient.setQueryData<AgentRunDto[]>(key, (prev) => {
      if (!prev) return prev;
      return prev.map((run) => {
        if (run.id !== runId) return run;
        updated = true;
        if (diff.eventType === "analysis.step") {
          const node =
            typeof diff.patch?.node === "string" ? diff.patch.node : "step";
          const durationMs =
            typeof diff.patch?.durationMs === "number"
              ? diff.patch.durationMs
              : 0;
          return {
            ...run,
            steps: [
              ...run.steps,
              {
                node,
                position: run.steps.length + 1,
                durationMs,
                summary: `${node} completed`,
                guardActions: {},
              },
            ],
          };
        }
        return {
          ...run,
          status:
            diff.patch?.status === "completed" ||
            diff.patch?.status === "succeeded"
              ? "succeeded"
              : diff.patch?.status === "failed"
                ? "failed"
                : "running",
        };
      });
    });
    return updated;
  }

  return false;
}

/** Returns the TanStack Query keys to invalidate for a given diff entity kind. */
export function queryKeysForDiffKind(
  workspaceId: string,
  projectId: string,
  kind: RealtimeEntityKind,
): ReadonlyArray<readonly unknown[]> {
  switch (kind) {
    case "item":
      return [
        queryKeys.items(workspaceId, projectId),
        queryKeys.brief(workspaceId, projectId),
        queryKeys.project(workspaceId, projectId),
      ];
    case "question":
      return [queryKeys.questions(workspaceId, projectId)];
    case "source":
      return [queryKeys.sources(workspaceId, projectId)];
    case "tension":
      return [
        queryKeys.items(workspaceId, projectId),
        queryKeys.questions(workspaceId, projectId),
      ];
    case "brief":
      return [
        queryKeys.brief(workspaceId, projectId),
        queryKeys.project(workspaceId, projectId),
      ];
    case "run":
      return [queryKeys.runs(workspaceId, projectId)];
    case "approval":
      return [
        queryKeys.approvals(workspaceId, projectId),
        queryKeys.project(workspaceId, projectId),
      ];
    case "portal":
      return [
        queryKeys.sources(workspaceId, projectId),
        queryKeys.questions(workspaceId, projectId),
        queryKeys.project(workspaceId, projectId),
      ];
    case "call":
      return [
        queryKeys.sources(workspaceId, projectId),
        queryKeys.project(workspaceId, projectId),
      ];
  }
}

/**
 * Creates a debounced invalidator per (projectId, entityKind) so a run that
 * updates 20 items triggers a single refetch.
 */
export function createDiffHandler(
  queryClient: QueryClient,
  workspaceId: string,
  debounceMs = 150,
) {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  function handleDiff(diff: RealtimeDiff): void {
    const patched = patchCacheFromDiff(queryClient, workspaceId, diff);
    if (patched) return;

    const timerKey = `${diff.projectId}:${diff.kind}`;
    const existing = timers.get(timerKey);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      timers.delete(timerKey);
      const keys = queryKeysForDiffKind(workspaceId, diff.projectId, diff.kind);
      for (const queryKey of keys) {
        void queryClient.invalidateQueries({ queryKey });
      }
    }, debounceMs);
    timers.set(timerKey, timer);
  }

  function handleRefetchAll(projectId: string): void {
    void queryClient.invalidateQueries({
      queryKey: queryKeys.project(workspaceId, projectId),
    });
  }

  function dispose(): void {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
  }

  return { handleDiff, handleRefetchAll, dispose };
}

/**
 * Browser WebSocket client that authenticates with a single-use ticket,
 * resumes from per-project last-seen versions on reconnect, and syncs diffs
 * into the TanStack Query cache.
 */
export function createRealtimeClient(options: RealtimeClientOptions) {
  const debounceMs = options.debounceMs ?? 150;
  const maxReconnectDelayMs = options.maxReconnectDelayMs ?? 15_000;
  const handler = createDiffHandler(
    options.queryClient,
    options.workspaceId,
    debounceMs,
  );

  let ws: WebSocket | null = null;
  let closed = false;
  let reconnectAttempt = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  const subscribedProjects = new Set<string>();
  const lastVersions = new Map<string, number>();

  const send = (message: RealtimeClientMessage) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  };

  function scheduleReconnect(): void {
    if (closed || reconnectTimer) return;
    const delay = Math.min(500 * 2 ** reconnectAttempt, maxReconnectDelayMs);
    reconnectAttempt++;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      void connect();
    }, delay);
  }

  async function connect(): Promise<void> {
    if (closed) return;
    let ticket: string;
    try {
      ticket = await options.getTicket();
    } catch {
      scheduleReconnect();
      return;
    }

    const separator = options.wsUrl.includes("?") ? "&" : "?";
    const socket = new WebSocket(
      `${options.wsUrl}${separator}ticket=${encodeURIComponent(ticket)}`,
    );
    ws = socket;

    socket.addEventListener("open", () => {
      reconnectAttempt = 0;
      if (subscribedProjects.size > 0) {
        const projects: Record<string, number> = {};
        for (const projectId of subscribedProjects) {
          projects[projectId] = lastVersions.get(projectId) ?? 0;
        }
        send({ type: "resume", projects });
      }
    });

    socket.addEventListener("message", (event) => {
      let msg: RealtimeServerMessage;
      try {
        msg = JSON.parse(String(event.data)) as RealtimeServerMessage;
      } catch {
        return;
      }

      if (msg.type === "subscribed") {
        const prev = lastVersions.get(msg.projectId) ?? 0;
        if (msg.latestVersion > prev) {
          lastVersions.set(msg.projectId, msg.latestVersion);
        }
        return;
      }

      if (msg.type === "diff") {
        const prev = lastVersions.get(msg.diff.projectId) ?? 0;
        if (msg.diff.eventVersion > prev) {
          lastVersions.set(msg.diff.projectId, msg.diff.eventVersion);
        }
        handler.handleDiff(msg.diff);
        return;
      }

      if (msg.type === "refetch_all") {
        lastVersions.set(msg.projectId, msg.latestVersion);
        handler.handleRefetchAll(msg.projectId);
        options.onRefetchAll?.(msg.projectId);
        return;
      }

      if (msg.type === "error" && msg.code === "FORBIDDEN") {
        if (msg.projectId) {
          subscribedProjects.delete(msg.projectId);
          lastVersions.delete(msg.projectId);
        }
        options.onForbidden?.(msg.projectId, msg.message);
      }
    });

    socket.addEventListener("close", () => {
      if (ws === socket) ws = null;
      scheduleReconnect();
    });

    socket.addEventListener("error", () => {
      socket.close();
    });
  }

  function subscribe(projectId: string): void {
    subscribedProjects.add(projectId);
    if (!lastVersions.has(projectId)) lastVersions.set(projectId, 0);
    send({ type: "subscribe", projectId });
  }

  function unsubscribe(projectId: string): void {
    subscribedProjects.delete(projectId);
    send({ type: "unsubscribe", projectId });
  }

  function disconnect(): void {
    closed = true;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    handler.dispose();
    ws?.close();
    ws = null;
  }

  return { connect, subscribe, unsubscribe, disconnect, lastVersions };
}

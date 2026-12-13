import { createServer, type IncomingMessage, type Server } from "node:http";
import {
  RealtimeClientMessage,
  type RealtimeDiff,
  type RealtimeServerMessage,
} from "@briefready/contracts/v2";
import { WebSocket, WebSocketServer } from "ws";
import type { MembershipChecker } from "./membership";
import {
  createPubSub,
  type RedisPubClient,
  type RedisSubClient,
} from "./pubsub";
import { consumeTicket, type TicketStore } from "./tickets";
import { consumeCallTicket } from "./call/call-session";
import type { CallTicketRecord } from "@briefready/contracts/v2";
import {
  getLatestProjectVersion,
  getMissedDiffs,
  type VersionStore,
} from "./versions";

const presenceKey = (projectId: string) => `rt:presence:${projectId}`;

export type PresenceStore = {
  sadd(key: string, ...members: string[]): Promise<number>;
  srem(key: string, ...members: string[]): Promise<number>;
  expire?(key: string, seconds: number): Promise<number>;
};

export type RealtimeGatewayOptions = {
  ticketStore: TicketStore;
  versionStore: VersionStore;
  pubClient: RedisPubClient;
  subClient: RedisSubClient;
  presenceStore?: PresenceStore;
  checkMembership: MembershipChecker;
  webOrigins?: string[];
  heartbeatIntervalMs?: number;
  server?: Server;
  onCallSocket?: (ws: WebSocket, ticket: CallTicketRecord) => Promise<void>;
};

type SocketState = {
  userId: string;
  workspaceId?: string;
  isAlive: boolean;
  subscriptions: Set<string>;
};

const sendJson = (ws: WebSocket, message: RealtimeServerMessage): void => {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
};

const extractTicket = (url: string | undefined): string | null => {
  if (!url) return null;
  try {
    const parsed = new URL(url, "http://localhost");
    return parsed.searchParams.get("ticket");
  } catch {
    return null;
  }
};

const isCallUpgradePath = (url: string | undefined): boolean => {
  if (!url) return false;
  try {
    const parsed = new URL(url, "http://localhost");
    return parsed.pathname === "/call";
  } catch {
    return false;
  }
};

const isOriginAllowed = (
  origin: string | undefined,
  allowed: string[],
): boolean => {
  if (allowed.length === 0) return true;
  if (!origin) return false;
  return allowed.includes(origin);
};

/**
 * WebSocket gateway with:
 * - single-use ticket authentication on upgrade
 * - DB-backed project membership checks per subscribe
 * - Redis pub/sub fan-out across gateway instances
 * - presence tracking in Redis
 * - heartbeat ping/pong termination of dead sockets
 * - version-based resume / refetch_all after reconnect
 */
export function createRealtimeGateway(options: RealtimeGatewayOptions) {
  const allowedOrigins = options.webOrigins ?? [];
  const heartbeatIntervalMs = options.heartbeatIntervalMs ?? 30_000;
  const ownsServer = !options.server;
  const server = options.server ?? createServer();

  const sockets = new Map<WebSocket, SocketState>();
  const projectSockets = new Map<string, Set<WebSocket>>();

  const broadcastDiff = (diff: RealtimeDiff): void => {
    const subscribers = projectSockets.get(diff.projectId);
    if (!subscribers || subscribers.size === 0) return;
    const message: RealtimeServerMessage = { type: "diff", diff };
    const encoded = JSON.stringify(message);
    for (const ws of subscribers) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(encoded);
      }
    }
  };

  const pubsub = createPubSub(
    options.pubClient,
    options.subClient,
    broadcastDiff,
  );

  const wss = new WebSocketServer({ noServer: true });

  async function subscribeSocket(
    ws: WebSocket,
    state: SocketState,
    projectId: string,
  ): Promise<boolean> {
    if (state.subscriptions.has(projectId)) {
      const latestVersion = await getLatestProjectVersion(
        options.versionStore,
        projectId,
      );
      sendJson(ws, { type: "subscribed", projectId, latestVersion });
      return true;
    }

    const allowed = await options.checkMembership(
      state.userId,
      projectId,
      state.workspaceId,
    );
    if (!allowed) {
      sendJson(ws, {
        type: "error",
        code: "FORBIDDEN",
        message: "Not authorized to subscribe to this project.",
        projectId,
      });
      return false;
    }

    state.subscriptions.add(projectId);
    let set = projectSockets.get(projectId);
    if (!set) {
      set = new Set();
      projectSockets.set(projectId, set);
    }
    set.add(ws);

    await pubsub.retainProject(projectId);
    if (options.presenceStore) {
      await options.presenceStore.sadd(presenceKey(projectId), state.userId);
      await options.presenceStore.expire?.(presenceKey(projectId), 3600);
    }

    const latestVersion = await getLatestProjectVersion(
      options.versionStore,
      projectId,
    );
    sendJson(ws, { type: "subscribed", projectId, latestVersion });
    return true;
  }

  async function unsubscribeSocket(
    ws: WebSocket,
    state: SocketState,
    projectId: string,
  ): Promise<void> {
    if (!state.subscriptions.delete(projectId)) return;

    const set = projectSockets.get(projectId);
    if (set) {
      set.delete(ws);
      if (set.size === 0) projectSockets.delete(projectId);
    }

    await pubsub.releaseProject(projectId);

    if (options.presenceStore) {
      const stillPresent = set
        ? [...set].some((peer) => sockets.get(peer)?.userId === state.userId)
        : false;
      if (!stillPresent) {
        await options.presenceStore.srem(presenceKey(projectId), state.userId);
      }
    }
  }

  async function cleanupSocket(ws: WebSocket): Promise<void> {
    const state = sockets.get(ws);
    if (!state) return;
    sockets.delete(ws);
    const projects = [...state.subscriptions];
    await Promise.all(
      projects.map((projectId) => unsubscribeSocket(ws, state, projectId)),
    );
  }

  async function handleMessage(
    ws: WebSocket,
    raw: Buffer | ArrayBuffer | Buffer[],
  ): Promise<void> {
    const state = sockets.get(ws);
    if (!state) return;

    let parsedJson: unknown;
    try {
      const text = Buffer.isBuffer(raw)
        ? raw.toString("utf8")
        : Array.isArray(raw)
          ? Buffer.concat(raw).toString("utf8")
          : Buffer.from(raw).toString("utf8");
      parsedJson = JSON.parse(text);
    } catch {
      sendJson(ws, {
        type: "error",
        code: "INVALID_MESSAGE",
        message: "Message must be valid JSON.",
      });
      return;
    }

    const parsed = RealtimeClientMessage.safeParse(parsedJson);
    if (!parsed.success) {
      sendJson(ws, {
        type: "error",
        code: "INVALID_MESSAGE",
        message: "Unsupported or invalid message payload.",
      });
      return;
    }

    const message = parsed.data;
    switch (message.type) {
      case "ping": {
        state.isAlive = true;
        sendJson(ws, { type: "pong" });
        return;
      }
      case "subscribe": {
        await subscribeSocket(ws, state, message.projectId);
        return;
      }
      case "unsubscribe": {
        await unsubscribeSocket(ws, state, message.projectId);
        sendJson(ws, { type: "unsubscribed", projectId: message.projectId });
        return;
      }
      case "resume": {
        for (const [projectId, lastSeenVersion] of Object.entries(
          message.projects,
        )) {
          const subscribed = await subscribeSocket(ws, state, projectId);
          if (!subscribed) continue;

          const result = await getMissedDiffs(
            options.versionStore,
            projectId,
            lastSeenVersion,
          );
          if (result.status === "refetch_all") {
            sendJson(ws, {
              type: "refetch_all",
              projectId,
              latestVersion: result.latestVersion,
            });
          } else {
            for (const diff of result.diffs) {
              sendJson(ws, { type: "diff", diff });
            }
          }
        }
        return;
      }
    }
  }

  const onUpgrade = async (
    req: IncomingMessage,
    socket: import("node:stream").Duplex,
    head: Buffer,
  ) => {
    if (!isOriginAllowed(req.headers.origin, allowedOrigins)) {
      socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
      socket.destroy();
      return;
    }

    const ticket = extractTicket(req.url);

    if (isCallUpgradePath(req.url) && options.onCallSocket) {
      const callRecord = await consumeCallTicket(options.ticketStore, ticket);
      if (!callRecord) {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        void options.onCallSocket!(ws, callRecord).catch(() => {
          ws.close(1011, "Call session failed");
        });
      });
      return;
    }

    const record = await consumeTicket(options.ticketStore, ticket);
    if (!record) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      const state: SocketState = {
        userId: record.userId,
        workspaceId: record.workspaceId,
        isAlive: true,
        subscriptions: new Set(),
      };
      sockets.set(ws, state);

      ws.on("pong", () => {
        state.isAlive = true;
      });
      ws.on("message", (data) => {
        void handleMessage(ws, data).catch(() => {
          sendJson(ws, {
            type: "error",
            code: "INTERNAL",
            message: "Unable to process message.",
          });
        });
      });
      ws.on("close", () => {
        void cleanupSocket(ws);
      });
      ws.on("error", () => {
        void cleanupSocket(ws);
      });

      wss.emit("connection", ws, req);
    });
  };

  server.on("upgrade", (req, socket, head) => {
    void onUpgrade(req, socket, head).catch(() => {
      socket.write("HTTP/1.1 500 Internal Server Error\r\n\r\n");
      socket.destroy();
    });
  });

  const heartbeatTimer = setInterval(() => {
    for (const [ws, state] of sockets) {
      if (!state.isAlive) {
        void cleanupSocket(ws);
        ws.terminate();
        continue;
      }
      state.isAlive = false;
      ws.ping();
    }
  }, heartbeatIntervalMs);
  heartbeatTimer.unref?.();

  async function listen(port: number, host = "0.0.0.0"): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, host, () => {
        server.off("error", reject);
        resolve();
      });
    });
  }

  async function close(): Promise<void> {
    clearInterval(heartbeatTimer);
    for (const ws of [...sockets.keys()]) {
      await cleanupSocket(ws);
      ws.close(1001, "Server shutting down");
    }
    await pubsub.close();
    await new Promise<void>((resolve) => wss.close(() => resolve()));
    if (ownsServer && server.listening) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }

  return {
    server,
    wss,
    listen,
    close,
    publishDiff: pubsub.publishDiff,
    getConnectionCount: () => sockets.size,
  };
}

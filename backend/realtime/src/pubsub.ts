import { RealtimeDiff } from "@briefready/contracts/v2";

export const projectChannel = (projectId: string) => `rt:proj:${projectId}`;
const CHANNEL_PREFIX = "rt:proj:";

export type RedisPubClient = {
  publish(channel: string, message: string): Promise<number>;
};

export type RedisSubClient = {
  subscribe(channel: string): Promise<unknown>;
  unsubscribe(channel: string): Promise<unknown>;
  on(
    event: "message",
    listener: (channel: string, message: string) => void,
  ): unknown;
  off?(
    event: "message",
    listener: (channel: string, message: string) => void,
  ): unknown;
};

export type DiffHandler = (diff: RealtimeDiff) => void;

/**
 * Manages Redis pub/sub fan-out across gateway instances.
 * Uses per-project reference counting so each instance subscribes once per active project.
 */
export function createPubSub(
  pubClient: RedisPubClient,
  subClient: RedisSubClient,
  onDiff: DiffHandler,
) {
  const refCounts = new Map<string, number>();

  const onMessage = (channel: string, raw: string) => {
    if (!channel.startsWith(CHANNEL_PREFIX)) return;
    try {
      const parsed = RealtimeDiff.safeParse(JSON.parse(raw));
      if (parsed.success) onDiff(parsed.data);
    } catch {
      // Ignore malformed pub/sub payloads.
    }
  };

  subClient.on("message", onMessage);

  async function retainProject(projectId: string): Promise<void> {
    const current = refCounts.get(projectId) ?? 0;
    refCounts.set(projectId, current + 1);
    if (current === 0) {
      await subClient.subscribe(projectChannel(projectId));
    }
  }

  async function releaseProject(projectId: string): Promise<void> {
    const current = refCounts.get(projectId) ?? 0;
    if (current <= 1) {
      refCounts.delete(projectId);
      if (current === 1) {
        await subClient.unsubscribe(projectChannel(projectId));
      }
      return;
    }
    refCounts.set(projectId, current - 1);
  }

  async function publishDiff(diff: RealtimeDiff): Promise<void> {
    await pubClient.publish(
      projectChannel(diff.projectId),
      JSON.stringify(diff),
    );
  }

  async function close(): Promise<void> {
    const active = [...refCounts.keys()];
    refCounts.clear();
    await Promise.all(
      active.map((projectId) =>
        subClient.unsubscribe(projectChannel(projectId)),
      ),
    );
    subClient.off?.("message", onMessage);
  }

  return { retainProject, releaseProject, publishDiff, close };
}

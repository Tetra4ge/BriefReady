import { RealtimeDiff } from "@briefready/contracts/v2";

export const DEFAULT_VERSION_RETENTION_SECONDS = 3600;

const versionCounterKey = (projectId: string) => `rt:ver:${projectId}`;
const versionLogKey = (projectId: string) => `rt:log:${projectId}`;

export type VersionStore = {
  incr(key: string): Promise<number>;
  get(key: string): Promise<string | null>;
  expire(key: string, seconds: number): Promise<number>;
  zadd(key: string, score: number, member: string): Promise<number>;
  zremrangebyscore(
    key: string,
    min: number | string,
    max: number | string,
  ): Promise<number>;
  zrange(key: string, start: number, stop: number): Promise<string[]>;
};

type StoredVersionEntry = {
  eventVersion: number;
  recordedAtMs: number;
  diff: RealtimeDiff;
};

export type ResumeResult =
  | { status: "ok"; latestVersion: number; diffs: RealtimeDiff[] }
  | { status: "refetch_all"; latestVersion: number };

/** Allocates the next monotonic version number for a project's event stream. */
export async function nextProjectVersion(
  store: VersionStore,
  projectId: string,
): Promise<number> {
  return store.incr(versionCounterKey(projectId));
}

/** Reads the current latest event version for a project (0 if none recorded). */
export async function getLatestProjectVersion(
  store: VersionStore,
  projectId: string,
): Promise<number> {
  const raw = await store.get(versionCounterKey(projectId));
  if (!raw) return 0;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

/**
 * Stores a versioned diff in a per-project Redis sorted set retained for 1 hour.
 * Entries older than `retentionSeconds` are pruned on each write.
 */
export async function recordProjectDiff(
  store: VersionStore,
  diff: RealtimeDiff,
  options: { retentionSeconds?: number; nowMs?: number } = {},
): Promise<void> {
  const retentionSeconds =
    options.retentionSeconds ?? DEFAULT_VERSION_RETENTION_SECONDS;
  const nowMs = options.nowMs ?? Date.now();
  const key = versionLogKey(diff.projectId);
  const cutoffMs = nowMs - retentionSeconds * 1000;

  const entry: StoredVersionEntry = {
    eventVersion: diff.eventVersion,
    recordedAtMs: nowMs,
    diff,
  };

  await store.zadd(key, diff.eventVersion, JSON.stringify(entry));
  // Prune any entries whose timestamp falls outside the retention window.
  const all = await store.zrange(key, 0, -1);
  let maxExpiredVersion = 0;
  for (const raw of all) {
    try {
      const parsed = JSON.parse(raw) as Partial<StoredVersionEntry>;
      if (
        typeof parsed.recordedAtMs === "number" &&
        typeof parsed.eventVersion === "number" &&
        parsed.recordedAtMs < cutoffMs &&
        parsed.eventVersion > maxExpiredVersion
      ) {
        maxExpiredVersion = parsed.eventVersion;
      }
    } catch {
      // Ignore malformed entries during pruning.
    }
  }
  if (maxExpiredVersion > 0) {
    await store.zremrangebyscore(key, "-inf", maxExpiredVersion);
  }
  await store.expire(key, retentionSeconds);
}

/**
 * Computes missed diffs for a reconnecting client since `sinceVersion`.
 * If the client's version predates the oldest retained entry, returns `refetch_all`.
 */
export async function getMissedDiffs(
  store: VersionStore,
  projectId: string,
  sinceVersion: number,
): Promise<ResumeResult> {
  const latestVersion = await getLatestProjectVersion(store, projectId);
  if (sinceVersion >= latestVersion) {
    return { status: "ok", latestVersion, diffs: [] };
  }

  const rawEntries = await store.zrange(versionLogKey(projectId), 0, -1);
  if (rawEntries.length === 0) {
    return { status: "refetch_all", latestVersion };
  }

  const entries: StoredVersionEntry[] = [];
  for (const raw of rawEntries) {
    try {
      const parsed = JSON.parse(raw) as StoredVersionEntry;
      const diffResult = RealtimeDiff.safeParse(parsed.diff);
      if (diffResult.success && typeof parsed.eventVersion === "number") {
        entries.push({ ...parsed, diff: diffResult.data });
      }
    } catch {
      return { status: "refetch_all", latestVersion };
    }
  }

  entries.sort((a, b) => a.eventVersion - b.eventVersion);
  const oldest = entries[0];
  if (!oldest || sinceVersion < oldest.eventVersion - 1) {
    return { status: "refetch_all", latestVersion };
  }

  const missed = entries
    .filter((entry) => entry.eventVersion > sinceVersion)
    .map((entry) => entry.diff);

  return { status: "ok", latestVersion, diffs: missed };
}

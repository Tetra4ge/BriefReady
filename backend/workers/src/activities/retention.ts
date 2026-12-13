import { retention, withInternal, type Db } from "@briefready/db";

/** Removes stored files from Supabase Storage (the bucket the API uploads to). */
export function supabaseFileRemover(
  url: string,
  secretKey: string,
  bucket = "sources",
) {
  return async (paths: string[]) => {
    if (!paths.length) return;
    const response = await fetch(
      `${url.replace(/\/$/, "")}/storage/v1/object/${bucket}`,
      {
        method: "DELETE",
        signal: AbortSignal.timeout(10_000),
        headers: {
          apikey: secretKey,
          authorization: `Bearer ${secretKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ prefixes: paths }),
      },
    );
    if (!response.ok) throw new Error(`storage remove ${response.status}`);
  };
}

/** The daily run: sources past each workspace's retention period go, then their stored files. */
export function createRetentionActivity(deps: {
  db: Db;
  removeFiles?: (paths: string[]) => Promise<void>;
}) {
  return {
    async runRetention(): Promise<{ workspaces: number; sources: number }> {
      const cause = {
        actor: { kind: "system" as const, id: "retention" },
      };
      const workspaces = await withInternal(deps.db, (tx) =>
        retention.workspacesWithRetention(tx),
      );
      let sources = 0;
      for (const w of workspaces) {
        const done = await withInternal(deps.db, (tx) =>
          retention.purgeExpired(tx, cause, w.workspaceId, w.retentionDays!),
        );
        sources += done.sources;
        // only after the rows are gone for good
        if (done.files.length) await deps.removeFiles?.(done.files);
      }
      return { workspaces: workspaces.length, sources };
    },
  };
}

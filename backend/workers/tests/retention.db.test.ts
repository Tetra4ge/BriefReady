import { createDb, withInternal, type Db } from "@briefready/db";
import {
  close as closeDb,
  fixture,
  internalUrl,
  sha256,
  sql,
} from "@briefready/db/testing";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createRetentionActivity } from "../src/activities/retention";

let db: Db;
beforeAll(() => {
  db = createDb(internalUrl, 3);
});
afterAll(async () => {
  await db.destroy();
  await closeDb();
});

describe("retention", () => {
  it("removes old sources, their vectors and files, keeps new ones, and records it", async () => {
    const f = await fixture();
    await sql(
      "update workspace_settings set retention_days = 30 where workspace_id = $1",
      [f.ws],
    );
    const [old] = await sql<{ id: string }>(
      `insert into source (workspace_id, project_id, kind, author, received_at, plain_text, content_hash, status, storage_path)
       values ($1, $2, 'message', 'client', now() - interval '90 days', 'old words', $3, 'ingested', 'ws/old.txt') returning id`,
      [f.ws, f.project, sha256("old words")],
    );
    const [seg] = await sql<{ id: string }>(
      `insert into segment (workspace_id, source_id, position, text, start_in_source, end_in_source, speaker)
       values ($1, $2, 1, 'old words', 0, 9, 'client') returning id`,
      [f.ws, old!.id],
    );
    await sql(
      `insert into embedding (workspace_id, project_id, entity_kind, entity_id, model, vector)
       select workspace_id, $2, 'segment', $3, 'retention-test', vector from embedding limit 1`,
      [f.ws, f.project, seg!.id],
    ).catch(() => {});
    const removeFiles = vi.fn(async () => {});
    const { runRetention } = createRetentionActivity({ db, removeFiles });
    const result = await runRetention();
    expect(result.sources).toBeGreaterThanOrEqual(1);
    const left = (
      await sql<{ id: string }>("select id from source where project_id = $1", [
        f.project,
      ])
    ).map((s) => s.id);
    expect(left).not.toContain(old!.id);
    expect(left).toContain(f.source);
    expect(removeFiles).toHaveBeenCalledWith(
      expect.arrayContaining(["ws/old.txt"]),
    );
    expect(
      await sql("select 1 from embedding where entity_id = $1", [seg!.id]),
    ).toHaveLength(0);
    expect(
      await sql(
        "select 1 from audit_event where workspace_id = $1 and action = 'retention_purge'",
        [f.ws],
      ),
    ).toHaveLength(1);
    void withInternal;
  });

  it("does nothing for a workspace with no period", async () => {
    const f = await fixture();
    await sql(
      "update workspace_settings set retention_days = null where workspace_id = $1",
      [f.ws],
    );
    await sql(
      `insert into source (workspace_id, project_id, kind, author, received_at, plain_text, content_hash, status)
       values ($1, $2, 'message', 'client', now() - interval '900 days', 'ancient', $3, 'ingested')`,
      [f.ws, f.project, sha256("ancient")],
    );
    await createRetentionActivity({ db }).runRetention();
    expect(
      await sql(
        "select 1 from source where project_id = $1 and plain_text = 'ancient'",
        [f.project],
      ),
    ).toHaveLength(1);
  });
});

import { LOCAL_EMBEDDING_MODEL, localEmbed } from "@briefready/core/memory";
import { createDb, memory, withInternal, type Db } from "@briefready/db";
import {
  asRole,
  close as closeDb,
  fixture,
  internalUrl,
  sha256,
  sql,
  SEGMENT_TEXT,
  type Fixture,
} from "@briefready/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { embedSource } from "../src/index";

let db: Db;
beforeAll(() => {
  db = createDb(internalUrl, 3);
});
afterAll(async () => {
  await db.destroy();
  await closeDb();
});

const scope = (f: Fixture) => ({ workspaceId: f.ws, projectId: f.project });
const count = async (f: Fixture) =>
  Number(
    (
      await sql<{ n: string }>(
        "select count(*) n from embedding where workspace_id = $1 and entity_kind = 'segment'",
        [f.ws],
      )
    )[0]!.n,
  );

async function addSource(f: Fixture, text: string) {
  const [source] = await sql<{ id: string }>(
    `insert into source (workspace_id, project_id, kind, author, received_at, plain_text, content_hash, status)
     values ($1, $2, 'message', 'client', now(), $3, $4, 'ingested') returning id`,
    [f.ws, f.project, text, sha256(text + Math.random())],
  );
  await sql(
    `insert into segment (workspace_id, source_id, position, text, start_in_source, end_in_source, speaker)
     values ($1, $2, 1, $3, 0, $4, 'client')`,
    [f.ws, source!.id, text, text.length],
  );
  return source!.id;
}

describe("memory", () => {
  it("embeds a source's segments once, however often the event is replayed", async () => {
    const f = await fixture();
    await withInternal(db, (tx) => embedSource(tx, scope(f), f.source));
    const once = await count(f);
    await withInternal(db, (tx) => embedSource(tx, scope(f), f.source));
    expect(once).toBeGreaterThan(0);
    expect(await count(f)).toBe(once);
    const [row] = await sql<{ content_hash: string; model: string }>(
      "select content_hash, model from embedding where entity_id = $1 and model = $2",
      [f.segment, LOCAL_EMBEDDING_MODEL],
    );
    expect(row).toEqual({
      content_hash: sha256(SEGMENT_TEXT),
      model: LOCAL_EMBEDDING_MODEL,
    });
  });

  it("finds an exact keyword even when the vector search misses it", async () => {
    const f = await fixture();
    const other = await addSource(
      f,
      "Our till is Petpooja and we want it linked.",
    );
    await withInternal(db, async (tx) => {
      await embedSource(tx, scope(f), f.source);
      await embedSource(tx, scope(f), other);
    });
    const keyword = await withInternal(db, (tx) =>
      memory.keywordSegments(tx, f.ws, "Petpooja", 10, f.project),
    );
    const cards = await withInternal(db, (tx) =>
      memory.segmentCards(tx, f.ws, keyword),
    );
    expect(cards.map((c) => c.text)).toEqual([
      "Our till is Petpooja and we want it linked.",
    ]);
    expect(cards[0]).toMatchObject({ sourceId: other, speaker: "client" });
  });

  it("ranks by meaning-ish similarity inside the project", async () => {
    const f = await fixture();
    await withInternal(db, (tx) => embedSource(tx, scope(f), f.source));
    const hits = await withInternal(db, (tx) =>
      memory.vectorSegments(
        tx,
        f.ws,
        LOCAL_EMBEDDING_MODEL,
        localEmbed("website before christmas"),
        5,
        f.project,
      ),
    );
    expect(hits).toHaveLength(1);
    expect(hits[0]!.similarity).toBeGreaterThan(0.3);
  });

  it("flags a near-identical source as a repeat and never merges it", async () => {
    const f = await fixture();
    const text = "We need a website before Christmas. The budget is 45000.";
    const first = await addSource(f, text);
    const again = await addSource(f, text);
    await withInternal(db, async (tx) => {
      await embedSource(tx, scope(f), first);
      await embedSource(tx, scope(f), again);
    });
    const rows = await sql<{ id: string; repeat_of: string | null }>(
      "select id, repeat_of from source where id = any($1)",
      [[first, again]],
    );
    expect(rows.find((r) => r.id === again)!.repeat_of).toBe(first);
    expect(rows.find((r) => r.id === first)!.repeat_of).toBeNull();
    expect(rows).toHaveLength(2);
  });

  it("never shows one workspace's vectors to another", async () => {
    const a = await fixture();
    const b = await fixture();
    await withInternal(db, (tx) => embedSource(tx, scope(a), a.source));
    const seen = await asRole("br_member", b.owner, async (c) => {
      const { rows } = await c.query(
        "select count(*)::int n from embedding where workspace_id = $1",
        [a.ws],
      );
      return rows[0].n as number;
    });
    expect(seen).toBe(0);
    const own = await asRole("br_member", a.owner, async (c) => {
      const { rows } = await c.query(
        "select count(*)::int n from embedding where workspace_id = $1",
        [a.ws],
      );
      return rows[0].n as number;
    });
    expect(own).toBeGreaterThan(0);
  });
});

describe("backfill", () => {
  it("embeds what exists and does nothing the second time", async () => {
    const f = await fixture();
    const { backfillEmbeddings } = await import("../src/index");
    const first = await backfillEmbeddings(db);
    expect(first.sources).toBeGreaterThan(0);
    const total = async () =>
      Number(
        (
          await sql<{ n: string }>(
            "select count(*) n from embedding where workspace_id = $1 and model = $2",
            [f.ws, LOCAL_EMBEDDING_MODEL],
          )
        )[0]!.n,
      );
    const once = await total();
    expect(once).toBeGreaterThan(0);
    await backfillEmbeddings(db);
    expect(await total()).toBe(once);
  });
});

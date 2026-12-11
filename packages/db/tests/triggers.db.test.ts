import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  close,
  fixture,
  internal,
  SEGMENT_TEXT,
  sha256,
  sql,
  type Fixture,
} from "./helpers";

let a: Fixture;
let b: Fixture;
beforeAll(async () => {
  a = await fixture();
  b = await fixture();
});
afterAll(close);

const evidenceRow = (over: Record<string, unknown> = {}) => {
  const quote = "need a website";
  const start = SEGMENT_TEXT.indexOf(quote);
  return {
    workspace_id: a.ws,
    item_version_id: a.version,
    segment_id: a.segment,
    start,
    end: start + quote.length,
    quote,
    match_method: "exact",
    ...over,
  };
};

describe("evidence", () => {
  it("accepts a quote that is exactly the span", async () => {
    await expect(a.insert("evidence", evidenceRow())).resolves.toBeTruthy();
  });

  it("counts positions as the guard does, after an emoji", async () => {
    // JavaScript counts the cake as two units, Postgres as one character
    const quote = "before Christmas";
    const start = SEGMENT_TEXT.indexOf(quote);
    await expect(
      a.insert(
        "evidence",
        evidenceRow({ quote, start, end: start + quote.length }),
      ),
    ).resolves.toBeTruthy();
  });

  it("rejects a quote that differs from the segment", async () => {
    await expect(
      a.insert("evidence", evidenceRow({ quote: "need a webshop" })),
    ).rejects.toThrow(/quote does not match/);
  });

  it("rejects a span past the end of the segment", async () => {
    await expect(
      a.insert("evidence", evidenceRow({ end: 500 })),
    ).rejects.toThrow(/quote does not match/);
  });

  it("rejects a segment from another project", async () => {
    const other = await a.insert("project", {
      workspace_id: a.ws,
      client_id: a.client,
      title: "Second",
    });
    const source = await a.insert("source", {
      workspace_id: a.ws,
      project_id: other.id,
      kind: "message",
      author: "client",
      received_at: new Date(),
    });
    const segment = await a.insert("segment", {
      workspace_id: a.ws,
      source_id: source.id,
      position: 1,
      text: SEGMENT_TEXT,
      start_in_source: 0,
      end_in_source: SEGMENT_TEXT.length,
      speaker: "client",
    });
    await expect(
      a.insert("evidence", evidenceRow({ segment_id: segment.id })),
    ).rejects.toThrow(/another project/);
  });
});

describe("tenant integrity", () => {
  it("refuses a child that points into another workspace", async () => {
    await expect(
      a.insert("source", {
        workspace_id: a.ws,
        project_id: b.project,
        kind: "message",
        author: "client",
        received_at: new Date(),
      }),
    ).rejects.toThrow(/foreign key/);
  });
});

describe("signed brief versions", () => {
  it("cannot be changed, only superseded", async () => {
    await sql("update brief_version set status = 'signed' where id = $1", [
      a.brief,
    ]);
    await expect(
      sql("update brief_version set snapshot = '{\"x\":1}' where id = $1", [
        a.brief,
      ]),
    ).rejects.toThrow(/signed/);
    await expect(
      sql(
        "update brief_version set status = 'superseded', content_hash = 'y' where id = $1",
        [a.brief],
      ),
    ).rejects.toThrow(/signed/);
    await expect(
      sql("update brief_version set status = 'superseded' where id = $1", [
        a.brief,
      ]),
    ).resolves.toBeDefined();
  });
});

describe("audit events", () => {
  it("cannot be deleted or changed, even by the internal role", async () => {
    await expect(
      internal.query("delete from audit_event where workspace_id = $1", [a.ws]),
    ).rejects.toThrow(/permission denied/);
    await expect(
      internal.query(
        "update audit_event set action = 'x' where workspace_id = $1",
        [a.ws],
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("is append only for the table owner too", async () => {
    await expect(
      sql("delete from audit_event where workspace_id = $1", [a.ws]),
    ).rejects.toThrow(/append only/);
  });

  it("stays when its project is deleted", async () => {
    const c = await fixture();
    await sql("delete from project where id = $1", [c.project]);
    const rows = await sql("select 1 from audit_event where project_id = $1", [
      c.project,
    ]);
    expect(rows).toHaveLength(1);
    expect(
      await sql("select 1 from evidence where id = $1", [c.evidence]),
    ).toHaveLength(0);
  });
});

describe("owners, calls, duplicates and versions", () => {
  it("keeps at least one owner", async () => {
    await expect(
      sql("delete from member where workspace_id = $1 and user_id = $2", [
        a.ws,
        a.owner,
      ]),
    ).rejects.toThrow(/at least one owner/);
    await expect(
      sql("update member set role = 'editor' where user_id = $1", [a.owner]),
    ).rejects.toThrow(/at least one owner/);
  });

  it("lets a whole workspace be deleted", async () => {
    const c = await fixture();
    await sql("delete from project where workspace_id = $1", [c.ws]);
    await sql("delete from client where workspace_id = $1", [c.ws]);
    await expect(
      sql("delete from workspace where id = $1", [c.ws]),
    ).resolves.toBeDefined();
  });

  it("needs consent before a call is live", async () => {
    await expect(
      sql("update call set status = 'live' where workspace_id = $1", [a.ws]),
    ).rejects.toThrow(/check constraint/);
    await expect(
      sql(
        "update call set status = 'live', consent_confirmed_at = now() where workspace_id = $1",
        [a.ws],
      ),
    ).resolves.toBeDefined();
  });

  it("refuses the same text twice in one project", async () => {
    await expect(
      a.insert("source", {
        workspace_id: a.ws,
        project_id: a.project,
        kind: "message",
        author: "client",
        received_at: new Date(),
        content_hash: sha256(SEGMENT_TEXT),
      }),
    ).rejects.toThrow(/unique/);
  });

  it("makes one source for one stored file", async () => {
    const row = {
      workspace_id: a.ws,
      project_id: a.project,
      kind: "file",
      author: "client",
      received_at: new Date(),
      storage_path: `${a.ws}/${randomUUID()}`,
    };
    await a.insert("source", row);
    await expect(a.insert("source", row)).rejects.toThrow(/unique/);
  });

  it("only lets an item point at its own version", async () => {
    await expect(
      sql("update item set current_version_id = $1 where id = $2", [
        b.version,
        a.item,
      ]),
    ).rejects.toThrow(/foreign key/);
  });

  it("maintains updated_at and the revision number", async () => {
    const [before] = await sql<{ revision: number; updated_at: Date }>(
      "select revision, updated_at from question where id = $1",
      [a.question],
    );
    await sql("update question set position = 3 where id = $1", [a.question]);
    const [after] = await sql<{ revision: number; updated_at: Date }>(
      "select revision, updated_at from question where id = $1",
      [a.question],
    );
    expect(after!.revision).toBe(before!.revision + 1);
    expect(after!.updated_at.getTime()).toBeGreaterThan(
      before!.updated_at.getTime(),
    );
  });

  it("limits standard terms to ten of 120 characters", async () => {
    for (const terms of [Array(11).fill("a"), ["a".repeat(121)]])
      await expect(
        sql(
          "update workspace_settings set standard_terms = $1 where workspace_id = $2",
          [terms, a.ws],
        ),
      ).rejects.toThrow(/check constraint/);
  });

  it("generates its own ids", async () => {
    const made = await a.insert("past_project", {
      workspace_id: a.ws,
      title: randomUUID(),
    });
    expect(made.id).toMatch(/^[0-9a-f-]{36}$/);
  });
});

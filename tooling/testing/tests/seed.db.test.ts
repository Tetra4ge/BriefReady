import { randomUUID } from "node:crypto";
import {
  estimateEffort,
  LOCAL_EMBEDDING_MODEL,
  localEmbed,
  NO_ESTIMATE,
} from "@briefready/core/memory";
import { createDb, memory, withInternal } from "@briefready/db";
import { close, internalUrl, sql } from "@briefready/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seed } from "../src/seed";

const db = createDb(internalUrl, 3);
const options = {
  slug: `seed-test-${randomUUID()}`,
  ownerId: randomUUID(),
  viewerId: randomUUID(),
};
let ws: string;

beforeAll(async () => {
  ws = (await seed(db, options)).workspaceId;
});
afterAll(async () => {
  await db.destroy();
  await close();
});

const count = async (what: string) => {
  const [row] = await sql<{ n: string }>(
    `select count(*) as n from ${what}`.replace("$ws", `'${ws}'`),
  );
  return Number(row!.n);
};

describe("demo data (data-model-v2.md section 5)", () => {
  it("makes the demo workspace with an owner, a viewer and three clients", async () => {
    expect(
      await sql(
        "select user_id, role from member where workspace_id = $1 order by role",
        [ws],
      ),
    ).toEqual([
      { user_id: options.ownerId, role: "owner" },
      { user_id: options.viewerId, role: "viewer" },
    ]);
    expect(await count("client where workspace_id = $ws")).toBe(3);
    expect(await count("project where workspace_id = $ws")).toBe(4);
  });

  it("ingests the seven examples as message sources", async () => {
    expect(
      await count(
        "source where workspace_id = $ws and kind = 'message' and status = 'ingested'",
      ),
    ).toBe(7);
    expect(await count("segment where workspace_id = $ws")).toBeGreaterThan(20);
    expect(await count("rule_hit where workspace_id = $ws")).toBeGreaterThan(0);
  });

  it("takes every label from the pipeline, with checked evidence", async () => {
    expect(await count("evidence where workspace_id = $ws")).toBeGreaterThan(0);
    expect(
      await count(
        `item_version v where v.workspace_id = $ws and v.label = 'confirmed'
         and not exists (select 1 from evidence e where e.item_version_id = v.id)`,
      ),
    ).toBe(0);
    expect(
      await count(
        "item_version where workspace_id = $ws and changed_by = 'user'",
      ),
    ).toBe(0);
  });

  it("has an answered portal round and a signed project with a change request", async () => {
    expect(
      await count(
        "portal_link where workspace_id = $ws and submitted_at is not null",
      ),
    ).toBe(1);
    expect(
      await count(
        "question where workspace_id = $ws and status = 'answered' and answered_by_source_id is not null",
      ),
    ).toBeGreaterThan(0);
    expect(
      await count(
        `project p where p.workspace_id = $ws and p.status = 'signed' and exists
         (select 1 from change_request c where c.project_id = p.id and c.status = 'open')
         and exists (select 1 from brief_version b where b.project_id = p.id and b.status = 'signed')`,
      ),
    ).toBe(1);
  });

  it("has five past projects, marked as demo data and embedded", async () => {
    expect(
      await count(
        "past_project where workspace_id = $ws and title like '[Demo]%'",
      ),
    ).toBe(5);
    expect(
      await count(
        "embedding where workspace_id = $ws and entity_kind = 'past_project'",
      ),
    ).toBe(5);
  });

  it("gives the website history enough for an estimate and the logo history not", async () => {
    const near = async (types: string[], text: string) =>
      withInternal(db, (tx) =>
        memory.similarPastProjects(
          tx,
          ws,
          LOCAL_EMBEDDING_MODEL,
          localEmbed(text),
          types,
          10,
        ),
      );
    const site = await near(
      ["website"],
      "Online ordering; menu page; contact form; payments by UPI and card",
    );
    expect(estimateEffort(site).kind).toBe("estimate");
    const logo = await near(
      ["design_branding"],
      "A logo with two colour versions",
    );
    expect(estimateEffort(logo)).toEqual({ kind: "none", reason: NO_ESTIMATE });
  });

  it("does nothing the second time", async () => {
    const before = await count("source where workspace_id = $ws");
    expect((await seed(db, options)).created).toBe(false);
    expect(await count("source where workspace_id = $ws")).toBe(before);
  });
});

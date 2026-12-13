import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asRole, close, fixture, sha256, sql, type Fixture } from "./helpers";

let a: Fixture;
let b: Fixture;
beforeAll(async () => {
  a = await fixture();
  b = await fixture();
});
afterAll(close);

/** Every tenant table, and the roles that may write it. */
const TABLES: Record<string, ("owner" | "editor")[]> = {
  workspace_settings: ["owner"],
  member: ["owner"],
  workspace_invite: ["owner"],
  client: ["owner", "editor"],
  project: ["owner", "editor"],
  source: ["owner", "editor"],
  segment: ["owner", "editor"],
  rule_hit: ["owner", "editor"],
  item: ["owner", "editor"],
  item_version: ["owner", "editor"],
  evidence: ["owner", "editor"],
  tension: ["owner", "editor"],
  question: ["owner", "editor"],
  approval: ["owner", "editor"],
  portal_link: ["owner", "editor"],
  portal_answer: ["owner", "editor"],
  brief_version: ["owner", "editor"],
  change_request: ["owner", "editor"],
  call: ["owner", "editor"],
  embedding: ["owner", "editor"],
  past_project: ["owner", "editor"],
  agent_run: [],
  agent_step: [],
  dead_letter: ["owner", "editor"],
};
/** Owners alone see pending invitations. */
const OWNER_ONLY_READ = ["workspace_invite"];

const visible = (table: string, userId: string | null, workspace: string) =>
  asRole("br_member", userId, async (client) => {
    const column = table === "workspace" ? "id" : "workspace_id";
    const result = await client.query(
      `select 1 from ${table} where ${column} = $1`,
      [workspace],
    );
    return result.rowCount ?? 0;
  });

/** Touches every row of the workspace without changing it. */
const touched = (table: string, userId: string, workspace: string) =>
  asRole("br_member", userId, async (client) => {
    try {
      const result = await client.query(
        `update ${table} set workspace_id = workspace_id where workspace_id = $1`,
        [workspace],
      );
      return result.rowCount ?? 0;
    } catch (error) {
      if (/permission denied/.test(String(error))) return 0;
      throw error;
    }
  });

describe("row-level security", () => {
  it("is enabled on every table", async () => {
    const open = await sql(
      `select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(open).toEqual([]);
  });

  it("gives Supabase's own roles no table access", async () => {
    const grants = await sql(
      `select table_name, grantee from information_schema.role_table_grants
       where table_schema = 'public' and grantee in ('anon', 'authenticated')`,
    );
    expect(grants).toEqual([]);
  });

  it("covers every table the schema has", async () => {
    const rows = await sql<{ relname: string }>(
      `select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' order by 1`,
    );
    expect(rows.map((r) => r.relname).sort()).toEqual(
      [
        ...Object.keys(TABLES),
        "workspace",
        "audit_event",
        "outbox",
        "processed_event",
      ].sort(),
    );
  });

  for (const [table, writers] of Object.entries(TABLES)) {
    describe(table, () => {
      it("is hidden from another workspace and from nobody", async () => {
        expect(await visible(table, a.owner, a.ws)).toBeGreaterThan(0);
        expect(await visible(table, b.owner, a.ws)).toBe(0);
        expect(await visible(table, null, a.ws)).toBe(0);
        expect(await touched(table, b.owner, a.ws)).toBe(0);
      });

      it("is readable and writable according to the member role", async () => {
        const readsAll = !OWNER_ONLY_READ.includes(table);
        for (const role of ["editor", "viewer"] as const)
          expect((await visible(table, a[role], a.ws)) > 0).toBe(readsAll);
        expect(await touched(table, a.viewer, a.ws)).toBe(0);
        expect((await touched(table, a.editor, a.ws)) > 0).toBe(
          writers.includes("editor"),
        );
        expect((await touched(table, a.owner, a.ws)) > 0).toBe(
          writers.includes("owner"),
        );
      });
    });
  }

  it("shows a workspace to its members only, and lets only the owner rename it", async () => {
    expect(await visible("workspace", a.viewer, a.ws)).toBe(1);
    expect(await visible("workspace", b.owner, a.ws)).toBe(0);
    const rename = (userId: string) =>
      asRole(
        "br_member",
        userId,
        async (client) =>
          (
            await client.query(
              "update workspace set name = 'New' where id = $1",
              [a.ws],
            )
          ).rowCount,
      );
    expect(await rename(a.editor)).toBe(0);
    expect(await rename(a.owner)).toBe(1);
  });

  it("lets editors, not viewers, add audit events and outbox rows", async () => {
    const add = (userId: string, ws: string) =>
      asRole("br_member", userId, async (client) => {
        await client.query(
          `insert into audit_event (workspace_id, actor_kind, actor_id, action, entity, entity_id)
           values ($1, 'user', $2, 'x', 'project', $3)`,
          [ws, userId, randomUUID()],
        );
        await client.query(
          `insert into outbox (id, aggregate_type, aggregate_id, workspace_id, event_type, payload)
           values ($1, 'project', $2, $3, 'items.changed', '{}')`,
          [randomUUID(), randomUUID(), ws],
        );
      });
    await expect(add(a.editor, a.ws)).resolves.toBeUndefined();
    await expect(add(a.viewer, a.ws)).rejects.toThrow(/row-level security/);
    await expect(add(a.editor, b.ws)).rejects.toThrow(/row-level security/);
  });

  it("never lets a member read the outbox or the idempotency records", async () => {
    for (const table of ["outbox", "processed_event"])
      await expect(visible(table, a.owner, a.ws)).rejects.toThrow(
        /permission denied|does not exist/,
      );
  });

  it("creates a workspace for a signed-in user, who becomes its owner", async () => {
    const user = randomUUID();
    const id = await asRole(
      "br_member",
      user,
      async (client) =>
        (
          await client.query("select br_create_workspace('Mine', $1) as id", [
            `m-${randomUUID()}`,
          ])
        ).rows[0].id as string,
    );
    expect(await visible("workspace", user, id)).toBe(1);
    await expect(
      asRole("br_member", null, (client) =>
        client.query("select br_create_workspace('No', 'no-slug')"),
      ),
    ).rejects.toThrow(/signed in/);
  });

  it("encrypts a contact email at rest", async () => {
    await asRole("br_member", a.editor, (client) =>
      client.query(
        "update client set contact_email = br_encrypt('asha@example.test') where id = $1",
        [a.client],
      ),
    );
    const [row] = await sql<{ raw: string; plain: string }>(
      `select encode(contact_email, 'escape') as raw, br_decrypt(contact_email) as plain
       from client where id = $1`,
      [a.client],
    );
    expect(row!.raw).not.toContain("asha");
    expect(row!.plain).toBe("asha@example.test");
  });
});

describe("client portal", () => {
  const questions = (token: string) =>
    asRole(
      "br_portal",
      null,
      async (client) =>
        (await client.query("select * from br_portal_questions($1)", [token]))
          .rows as { question_id: string; answer_text: string | null }[],
    );
  const answer = (token: string, question: string, text: string) =>
    asRole("br_portal", null, (client) =>
      client.query("select br_portal_answer($1, $2, $3)", [
        token,
        question,
        text,
      ]),
    );

  it("reads only the questions of its own link", async () => {
    const rows = await questions(a.token);
    expect(rows.map((r) => r.question_id)).toEqual([a.question]);
  });

  it("has no table access", async () => {
    await expect(
      asRole("br_portal", null, (client) =>
        client.query("select * from question"),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("answers its own questions and nobody else's", async () => {
    await answer(a.token, a.question, "20 December");
    expect((await questions(a.token))[0]!.answer_text).toBe("20 December");
    await expect(answer(a.token, b.question, "x")).rejects.toThrow(
      /not part of this link/,
    );
    await expect(answer(a.token, a.question, "x".repeat(2001))).rejects.toThrow(
      /check constraint/,
    );
  });

  it("signs only a brief that was sent to this link, once", async () => {
    const c = await fixture();
    const sign = (token: string, name: string) =>
      asRole("br_portal", null, (client) =>
        client.query("select br_portal_sign($1, $2)", [token, name]),
      );
    await expect(sign(c.token, "Asha")).rejects.toThrow(/not valid/);
    await sql(
      `update portal_link set brief_version_id = $1,
         content_hash = (select content_hash from brief_version where id = $1)
       where id = $2`,
      [c.brief, c.link],
    );
    await sql("update brief_version set status = 'sent' where id = $1", [
      c.brief,
    ]);
    await expect(sign(c.token, "  ")).rejects.toThrow(/name/);
    await sign(c.token, "Asha");
    const [row] = await sql(
      "select status, signed_by_name from brief_version where id = $1",
      [c.brief],
    );
    expect(row).toMatchObject({ status: "signed", signed_by_name: "Asha" });
    await expect(sign(c.token, "Again")).rejects.toThrow(/already signed/);
  });

  it("reads and writes nothing once expired or revoked", async () => {
    const c = await fixture();
    await sql(
      "update portal_link set expires_at = now() - interval '1 minute' where id = $1",
      [c.link],
    );
    expect(await questions(c.token)).toEqual([]);
    await expect(answer(c.token, c.question, "x")).rejects.toThrow(/not valid/);
    await sql(
      "update portal_link set expires_at = now() + interval '1 day', revoked = true where id = $1",
      [c.link],
    );
    expect(await questions(c.token)).toEqual([]);
    expect(await questions("wrong-token")).toEqual([]);
    expect(sha256(c.token)).not.toBe(c.token);
  });
});

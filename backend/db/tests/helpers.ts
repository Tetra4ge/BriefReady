import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { createDb } from "../src";

/** Local platform only: `npm run platform:up` first. */
const secrets = Object.fromEntries(
  readFileSync(new URL("../../../infra/compose/.env", import.meta.url), "utf8")
    .trim()
    .split("\n")
    .map((line) => line.split("=") as [string, string]),
);
const at = (user: string, password: string) =>
  `postgresql://${user}:${password}@127.0.0.1:54322/postgres`;

export const adminUrl = at("postgres", "postgres");
export const apiUrl = at("br_api", secrets["API_DB_PASSWORD"]!);
export const internalUrl = at("br_internal", secrets["INTERNAL_DB_PASSWORD"]!);

export const admin = new pg.Pool({ connectionString: adminUrl, max: 3 });
export const internal = new pg.Pool({ connectionString: internalUrl, max: 2 });
export const db = createDb(apiUrl);

export const close = () =>
  Promise.all([db.destroy(), admin.end(), internal.end()]);

export const sql = async <T = Record<string, unknown>>(
  text: string,
  values: unknown[] = [],
) => (await admin.query(text, values)).rows as T[];

/** Runs statements exactly as the API role would for this user (or nobody). */
export async function asRole<T>(
  role: "br_member" | "br_portal",
  userId: string | null,
  fn: (client: pg.Client) => Promise<T>,
) {
  const client = new pg.Client({ connectionString: apiUrl });
  await client.connect();
  try {
    await client.query("begin");
    await client.query(`set local role ${role}`);
    if (userId)
      await client.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: userId }),
      ]);
    const out = await fn(client);
    await client.query("commit");
    return out;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    await client.end();
  }
}

export const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");

const insert = async (table: string, row: Record<string, unknown>) => {
  const keys = Object.keys(row);
  const [made] = await sql<{ id: string }>(
    `insert into ${table} (${keys.map((k) => `"${k}"`).join(",")})
     values (${keys.map((_, i) => `$${i + 1}`).join(",")}) returning *`,
    Object.values(row),
  );
  return made!;
};

export const SEGMENT_TEXT = "We need a website 🎂 before Christmas.";

/** One workspace with a row in every tenant table. */
export async function fixture() {
  const owner = randomUUID();
  const editor = randomUUID();
  const viewer = randomUUID();
  const ws = (
    await insert("workspace", { name: "Test", slug: `t-${randomUUID()}` })
  ).id;
  for (const [user_id, role] of [
    [owner, "owner"],
    [editor, "editor"],
    [viewer, "viewer"],
  ] as const)
    await insert("member", { workspace_id: ws, user_id, role });
  await sql("insert into workspace_settings (workspace_id) values ($1)", [ws]);
  const w = { workspace_id: ws };
  await insert("workspace_invite", {
    ...w,
    email: `${randomUUID()}@example.test`,
    role: "viewer",
    invited_by: owner,
  });
  const client = (await insert("client", { ...w, display_name: "Asha" })).id;
  const project = (
    await insert("project", { ...w, client_id: client, title: "Bakery" })
  ).id;
  const p = { ...w, project_id: project };
  const source = (
    await insert("source", {
      ...p,
      kind: "message",
      author: "client",
      received_at: new Date(),
      plain_text: SEGMENT_TEXT,
      content_hash: sha256(SEGMENT_TEXT),
    })
  ).id;
  const segment = (
    await insert("segment", {
      ...w,
      source_id: source,
      position: 1,
      text: SEGMENT_TEXT,
      start_in_source: 0,
      end_in_source: SEGMENT_TEXT.length,
      speaker: "client",
    })
  ).id;
  await insert("rule_hit", {
    ...w,
    segment_id: segment,
    kind: "date",
    term: "before Christmas",
    slot: "deadline",
    category: "time",
    severity: 2,
    is_vague: true,
    start: 21,
    end: 37,
  });
  const item = (await insert("item", { ...p, slot: "deadline" })).id;
  const version = (
    await insert("item_version", {
      ...w,
      item_id: item,
      number: 1,
      label: "unclear",
      summary: "Before Christmas",
      reason: "No date",
      origin: "rule",
      changed_by: "system",
    })
  ).id;
  await sql("update item set current_version_id = $1 where id = $2", [
    version,
    item,
  ]);
  const quote = "before Christmas";
  const start = SEGMENT_TEXT.indexOf(quote);
  const evidence = (
    await insert("evidence", {
      ...w,
      item_version_id: version,
      segment_id: segment,
      start,
      end: start + quote.length,
      quote,
      match_method: "exact",
    })
  ).id;
  const tension = (
    await insert("tension", {
      ...p,
      rule_id: "T1",
      title: "t",
      explanation: "e",
      evidence_a: evidence,
      evidence_b: evidence,
    })
  ).id;
  const question = (
    await insert("question", {
      ...p,
      slot: "deadline",
      text: "Which date?",
      text_source: "template",
      tier: "ask_first",
    })
  ).id;
  await insert("approval", { ...p, kind: "portal_link", payload: {} });
  const brief = (
    await insert("brief_version", {
      ...p,
      number: 1,
      snapshot: {},
      content_hash: "x",
    })
  ).id;
  const token = randomUUID();
  const link = (
    await insert("portal_link", {
      ...p,
      token_hash: sha256(token),
      question_ids: [question],
    })
  ).id;
  await insert("portal_answer", {
    ...w,
    portal_link_id: link,
    question_id: question,
    answer_text: "20 Dec",
  });
  await insert("change_request", {
    ...p,
    against_version: 1,
    kind: "change",
    slot: "deadline",
    evidence_id: evidence,
    signed_value: "a",
    impact_note: "b",
  });
  await insert("call", p);
  const run = (
    await insert("agent_run", {
      ...p,
      graph: "analysis",
      trigger_event_id: randomUUID(),
    })
  ).id;
  await insert("agent_step", {
    ...w,
    agent_run_id: run,
    node: "n",
    position: 1,
    duration_ms: 1,
    summary: "s",
  });
  await insert("dead_letter", {
    ...w,
    project_id: project,
    event_id: randomUUID(),
    event_type: "source.created",
    topic: "br.sources",
    consumer_group: "source-router",
    partition_key: project,
    envelope: JSON.stringify({}),
    error_code: "TEST_ERR",
    attempts: 3,
  });
  await insert("audit_event", {
    ...p,
    actor_kind: "user",
    actor_id: owner,
    action: "create",
    entity: "project",
    entity_id: project,
  });
  await insert("embedding", {
    ...w,
    project_id: project,
    entity_kind: "segment",
    entity_id: segment,
    model: "test",
    vector: `[${Array(1024).fill(0.1).join(",")}]`,
  });
  await insert("past_project", { ...w, title: "Old" });
  return {
    ws,
    owner,
    editor,
    viewer,
    client,
    project,
    source,
    segment,
    item,
    version,
    evidence,
    tension,
    question,
    brief,
    link,
    token,
    insert,
  };
}

export type Fixture = Awaited<ReturnType<typeof fixture>>;

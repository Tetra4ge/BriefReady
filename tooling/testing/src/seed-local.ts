/** `npm run platform:seed`: demo accounts and demo data on the local platform. */
import { createDb } from "@briefready/db";
import { readFileSync } from "node:fs";
import { seed } from "./seed";

const read = (path: string) =>
  Object.fromEntries(
    readFileSync(new URL(path, import.meta.url), "utf8")
      .split("\n")
      .filter((l) => l && !l.startsWith("#"))
      .map((l) => {
        const at = l.indexOf("=");
        return [l.slice(0, at), l.slice(at + 1)];
      }),
  );

const secrets = read("../../../infra/compose/.env");
const api = read("../../../backend/api/.env.local");
const url = api["SUPABASE_URL"]!;
// this script only ever talks to the local platform
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url))
  throw new Error("platform:seed is for the local platform only");

const admin = (path: string, init?: RequestInit) =>
  fetch(`${url}/auth/v1/admin${path}`, {
    ...init,
    headers: {
      apikey: api["SUPABASE_SECRET_KEY"]!,
      authorization: `Bearer ${api["SUPABASE_SECRET_KEY"]}`,
      "content-type": "application/json",
    },
  });

/** Sign in as either of these with a magic link, read in the local mail inbox. */
async function demoUser(email: string) {
  const listed = (await (await admin("/users?per_page=1000")).json()) as {
    users: { id: string; email: string }[];
  };
  const found = listed.users.find((u) => u.email === email);
  if (found) return found.id;
  const made = await admin("/users", {
    method: "POST",
    body: JSON.stringify({ email, email_confirm: true }),
  });
  if (!made.ok) throw new Error(`could not create ${email}: ${made.status}`);
  return ((await made.json()) as { id: string }).id;
}

const db = createDb(
  `postgresql://br_internal:${secrets["INTERNAL_DB_PASSWORD"]}@127.0.0.1:54322/postgres`,
  2,
);
const result = await seed(db, {
  slug: "demo",
  ownerId: await demoUser("demo-owner@example.test"),
  viewerId: await demoUser("demo-viewer@example.test"),
});
await db.destroy();
console.log(
  result.created
    ? "Demo data created. Sign in as demo-owner@example.test; the link is in the mail inbox, http://127.0.0.1:54324."
    : "Demo data is already there.",
);

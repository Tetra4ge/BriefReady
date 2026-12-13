import { createDb } from "@briefready/db";
import { backfillEmbeddings } from "../src/backfill";

const url = process.env["INTERNAL_DATABASE_URL"];
if (!url)
  throw new Error("INTERNAL_DATABASE_URL is not set (see backend/.env.local)");
const db = createDb(url, 2);
console.info(await backfillEmbeddings(db));
await db.destroy();

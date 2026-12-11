import {
  CamelCasePlugin,
  Kysely,
  PostgresDialect,
  sql,
  type Transaction,
} from "kysely";
import pg from "pg";
import type { DB } from "./types";

export type Db = Kysely<DB>;
export type Tx = Transaction<DB>;
export type Identity = string | { userId: string; email?: string | null };

export const createDb = (connectionString: string, max = 10): Db =>
  new Kysely<DB>({
    dialect: new PostgresDialect({
      pool: new pg.Pool({ connectionString, max }),
    }),
    // columns are snake_case in SQL and camelCase here; JSON values are left alone
    plugins: [new CamelCasePlugin({ maintainNestedObjectKeys: true })],
  });

/**
 * The only way a request gets a transaction: the role and the identity are set
 * first, so row-level security cannot be forgotten.
 */
export const withUser = <T>(
  db: Db,
  identity: Identity,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> => {
  const { userId, email } =
    typeof identity === "string"
      ? { userId: identity, email: undefined }
      : identity;
  const claims = JSON.stringify({ sub: userId, email: email ?? undefined });
  return db.transaction().execute(async (tx) => {
    await sql`set local role br_member`.execute(tx);
    await sql`select set_config('request.jwt.claims', ${claims}, true)`.execute(
      tx,
    );
    return fn(tx);
  });
};

/** For the client portal: no tables, only the br_portal_* functions. */
export const withPortal = <T>(db: Db, fn: (tx: Tx) => Promise<T>) =>
  db.transaction().execute(async (tx) => {
    await sql`set local role br_portal`.execute(tx);
    return fn(tx);
  });

/**
 * For workers and the relay only, on a br_internal connection, which bypasses
 * row-level security. Never use it in a request handler.
 */
export const withInternal = <T>(db: Db, fn: (tx: Tx) => Promise<T>) =>
  db.transaction().execute(fn);

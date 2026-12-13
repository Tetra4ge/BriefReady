import { describe, expect, it } from "vitest";
import { backendEnv, mergeEnv, parseEnv, webEnv } from "../lib/env-files.mjs";

const input = {
  supabaseUrl: "http://127.0.0.1:54321",
  secretKey: "sb_secret_test",
  publishableKey: "sb_publishable_test",
  apiPassword: "apipw",
  internalPassword: "intpw",
};

describe("parseEnv", () => {
  it("reads KEY=value lines and skips comments and blanks", () => {
    expect(parseEnv("# note\n\nA=1\nB=x=y\n")).toEqual({ A: "1", B: "x=y" });
  });
});

describe("backendEnv: the one file every backend service loads", () => {
  const env = backendEnv(input);

  it("gives the API and realtime service the row-level-security role", () => {
    expect(env.DATABASE_URL).toBe(
      "postgresql://br_api:apipw@127.0.0.1:54322/postgres",
    );
  });

  it("gives the workers their own role through INTERNAL_DATABASE_URL", () => {
    expect(env.INTERNAL_DATABASE_URL).toBe(
      "postgresql://br_internal:intpw@127.0.0.1:54322/postgres",
    );
  });

  it("carries the Supabase, bus, cache and workflow addresses", () => {
    expect(env).toMatchObject({
      SUPABASE_URL: "http://127.0.0.1:54321",
      SUPABASE_SECRET_KEY: "sb_secret_test",
      REDIS_URL: "redis://127.0.0.1:16379",
      KAFKA_BROKERS: "localhost:19092",
      TEMPORAL_ADDRESS: "localhost:17233",
      EVENT_RELAY: "debezium",
      INTERNAL_API_URL: "http://127.0.0.1:4000",
      INTERNAL_API_SECRET: "dev-internal-secret",
    });
  });

  it("does not set PORT or HOST, which differ per service", () => {
    expect(env).not.toHaveProperty("PORT");
    expect(env).not.toHaveProperty("HOST");
  });
});

describe("webEnv", () => {
  it("holds only the public values the browser may see", () => {
    expect(webEnv(input)).toEqual({
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
      NEXT_PUBLIC_API_URL: "http://localhost:4000",
      NEXT_PUBLIC_REALTIME_URL: "ws://localhost:4100",
    });
  });
});

describe("mergeEnv", () => {
  const header = "# Local development only; never commit.\n";

  it("keeps values the developer added and refreshes the generated ones", () => {
    const text = mergeEnv(
      "GROQ_API_KEY=mine\nKAFKA_BROKERS=old:1\n",
      { KAFKA_BROKERS: "localhost:19092" },
      header,
    );
    expect(parseEnv(text)).toEqual({
      GROQ_API_KEY: "mine",
      KAFKA_BROKERS: "localhost:19092",
    });
    expect(text.startsWith(header)).toBe(true);
  });

  it("starts fresh when there is no file yet", () => {
    expect(parseEnv(mergeEnv("", { A: "1" }, header))).toEqual({ A: "1" });
  });

  it("copies a fallback value only when the key is missing", () => {
    const fallback = { GROQ_API_KEY: "from-web" };
    expect(
      parseEnv(mergeEnv("", { A: "1" }, header, fallback)).GROQ_API_KEY,
    ).toBe("from-web");
    expect(
      parseEnv(mergeEnv("GROQ_API_KEY=mine\n", { A: "1" }, header, fallback))
        .GROQ_API_KEY,
    ).toBe("mine");
  });
});

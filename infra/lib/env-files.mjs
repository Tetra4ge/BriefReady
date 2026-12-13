/** The two git-ignored env files `npm run platform:up` keeps current. */

export function parseEnv(text) {
  const out = {};
  for (const line of text.split("\n")) {
    if (!line.trim() || line.startsWith("#")) continue;
    const at = line.indexOf("=");
    if (at > 0) out[line.slice(0, at)] = line.slice(at + 1);
  }
  return out;
}

/** backend/.env.local: read by the API, workers, realtime service and extractor. */
export function backendEnv(v) {
  const db = (user, password) =>
    `postgresql://${user}:${password}@127.0.0.1:54322/postgres`;
  return {
    // the API and the realtime service run under row-level security
    DATABASE_URL: db("br_api", v.apiPassword),
    // the workers bypass it, so they get their own role
    INTERNAL_DATABASE_URL: db("br_internal", v.internalPassword),
    SUPABASE_URL: v.supabaseUrl,
    SUPABASE_SECRET_KEY: v.secretKey,
    REDIS_URL: "redis://127.0.0.1:16379",
    KAFKA_BROKERS: "localhost:19092",
    TEMPORAL_ADDRESS: "localhost:17233",
    OTEL_EXPORTER_OTLP_ENDPOINT: "http://localhost:14318",
    WEB_ORIGINS: "http://localhost:3000,http://localhost:3001",
    EVENT_RELAY: "debezium",
    INTERNAL_API_URL: "http://127.0.0.1:4000",
    // a fixed local value; the API and the extractor must share it
    INTERNAL_API_SECRET: "dev-internal-secret",
  };
}

/** frontend/web/.env.local: only values the browser may see. */
export function webEnv(v) {
  return {
    NEXT_PUBLIC_SUPABASE_URL: v.supabaseUrl,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: v.publishableKey,
    NEXT_PUBLIC_API_URL: "http://localhost:4000",
    NEXT_PUBLIC_REALTIME_URL: "ws://localhost:4100",
  };
}

/**
 * The new file text: everything the developer already put in the file is kept,
 * generated values are refreshed, and `fallback` fills keys that are still missing.
 */
export function mergeEnv(existingText, generated, header, fallback = {}) {
  const merged = { ...parseEnv(existingText), ...generated };
  for (const [key, value] of Object.entries(fallback)) {
    if (!merged[key]) merged[key] = value;
  }
  return (
    header +
    Object.entries(merged)
      .map(([key, value]) => `${key}=${value}`)
      .join("\n") +
    "\n"
  );
}

export type Limit = { max: number; windowSeconds: number };
export type Limits = Record<"ip" | "user" | "sources" | "uploads", Limit>;

/** docs/02-technical/api-v2.md, "Limits". */
export const DEFAULT_LIMITS: Limits = {
  ip: { max: 1200, windowSeconds: 600 },
  user: { max: 600, windowSeconds: 600 },
  sources: { max: 60, windowSeconds: 3600 },
  uploads: { max: 30, windowSeconds: 3600 },
};

export const BODY_LIMIT = 64 * 1024;
export const TEXT_BODY_LIMIT = 128 * 1024;
export const UPLOAD_MINUTES = 10;

export function readEnv(env: NodeJS.ProcessEnv = process.env) {
  const need = (name: string) => {
    const value = env[name];
    if (!value) throw new Error(`${name} is not set (see npm run platform:up)`);
    return value;
  };
  return {
    databaseUrl: need("DATABASE_URL"),
    supabaseUrl: need("SUPABASE_URL"),
    supabaseSecretKey: need("SUPABASE_SECRET_KEY"),
    redisUrl: need("REDIS_URL"),
    kafkaBrokers: need("KAFKA_BROKERS").split(","),
    temporalAddress: need("TEMPORAL_ADDRESS"),
    webOrigins: need("WEB_ORIGINS").split(","),
    port: Number(env["PORT"] ?? 4000),
    host: env["HOST"] ?? "127.0.0.1",
    trustProxy: env["TRUST_PROXY"] === "true",
    docs: env["NODE_ENV"] !== "production",
    internalSecret: env["INTERNAL_API_SECRET"] ?? "dev-internal-secret",
  };
}

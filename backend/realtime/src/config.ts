export type RealtimeConfig = {
  databaseUrl: string;
  redisUrl: string;
  kafkaBrokers: string[];
  webOrigins: string[];
  port: number;
  host: string;
  consumerGroupId: string;
  ticketTtlSeconds: number;
  versionRetentionSeconds: number;
  heartbeatIntervalMs: number;
};

const parseList = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);

const parsePositiveInt = (
  value: string | undefined,
  fallback: number,
): number => {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export function readRealtimeEnv(
  env: NodeJS.ProcessEnv = process.env,
): RealtimeConfig {
  const databaseUrl = env.DATABASE_URL?.trim();
  const redisUrl = env.REDIS_URL?.trim();
  const kafkaBrokers = parseList(env.KAFKA_BROKERS);

  if (!databaseUrl) throw new Error("DATABASE_URL is required");
  if (!redisUrl) throw new Error("REDIS_URL is required");
  if (kafkaBrokers.length === 0) throw new Error("KAFKA_BROKERS is required");

  return {
    databaseUrl,
    redisUrl,
    kafkaBrokers,
    webOrigins: parseList(env.WEB_ORIGINS),
    port: parsePositiveInt(env.PORT, 4100),
    host: env.HOST?.trim() || "0.0.0.0",
    consumerGroupId: env.REALTIME_CONSUMER_GROUP?.trim() || "realtime",
    ticketTtlSeconds: parsePositiveInt(env.TICKET_TTL_SECONDS, 60),
    versionRetentionSeconds: parsePositiveInt(
      env.VERSION_RETENTION_SECONDS,
      3600,
    ),
    heartbeatIntervalMs: parsePositiveInt(env.HEARTBEAT_INTERVAL_MS, 30_000),
  };
}

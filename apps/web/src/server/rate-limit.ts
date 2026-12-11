export type Limiter = (
  key: string,
) => { ok: true } | { ok: false; retryAfterSeconds: number };

const MAX_KEYS = 5000;

/**
 * Token bucket per key, held in this server instance's memory. Best effort only:
 * each serverless instance counts on its own.
 */
export function createRateLimiter(
  capacity: number,
  windowMs: number,
  now: () => number = Date.now,
): Limiter {
  const buckets = new Map<string, { tokens: number; at: number }>();
  const perToken = windowMs / capacity;

  return (key) => {
    const time = now();
    const bucket = buckets.get(key) ?? { tokens: capacity, at: time };
    bucket.tokens = Math.min(
      capacity,
      bucket.tokens + (time - bucket.at) / perToken,
    );
    bucket.at = time;
    // re-insert so the map stays ordered from the least recently seen
    buckets.delete(key);
    buckets.set(key, bucket);
    if (buckets.size > MAX_KEYS) buckets.delete(buckets.keys().next().value!);

    if (bucket.tokens < 1)
      return {
        ok: false,
        retryAfterSeconds: Math.ceil(((1 - bucket.tokens) * perToken) / 1000),
      };
    bucket.tokens -= 1;
    return { ok: true };
  };
}

/** The platform puts the caller's address first in the forwarded-for header. */
export const clientKey = (headers: Headers) =>
  headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

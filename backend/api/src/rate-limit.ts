import type { Redis } from "ioredis";
import type { Limit } from "./config";
import { fail } from "./errors";

/** A fixed window in Redis, so a limit holds across API instances. */
export function rateLimiter(redis: Redis, prefix: string) {
  return async (key: string, limit: Limit) => {
    const name = prefix + key;
    const replies = await redis
      .multi()
      .incr(name)
      .expire(name, limit.windowSeconds, "NX")
      .ttl(name)
      .exec();
    const failed = replies?.find(([error]) => error);
    if (!replies || failed) throw failed?.[0] ?? new Error("rate limit store");
    const count = Number(replies[0]![1]);
    if (count > limit.max)
      fail("RATE_LIMITED", "Too many requests. Try again shortly.", {
        retryAfterSeconds: Math.max(1, Number(replies[2]![1])),
      });
  };
}

export type RateLimit = ReturnType<typeof rateLimiter>;

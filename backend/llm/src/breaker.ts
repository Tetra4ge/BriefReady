export type BreakerState = "closed" | "open" | "half_open";

export type BreakerOptions = {
  failureThreshold?: number;
  windowMs?: number;
  cooldownMs?: number;
  now?: () => number;
};

/**
 * Per-(provider, model) circuit breaker:
 * - Opens after 5 failures within 60 s
 * - Half-open probe after 30 s
 */
export class CircuitBreaker {
  private readonly threshold: number;
  private readonly windowMs: number;
  private readonly cooldownMs: number;
  private readonly now: () => number;
  private readonly states = new Map<
    string,
    { failures: number[]; openedAt: number | null }
  >();

  constructor(options: BreakerOptions = {}) {
    this.threshold = options.failureThreshold ?? 5;
    this.windowMs = options.windowMs ?? 60_000;
    this.cooldownMs = options.cooldownMs ?? 30_000;
    this.now = options.now ?? (() => Date.now());
  }

  private entry(key: string) {
    let e = this.states.get(key);
    if (!e) {
      e = { failures: [], openedAt: null };
      this.states.set(key, e);
    }
    return e;
  }

  state(key: string): BreakerState {
    const e = this.entry(key);
    if (e.openedAt === null) return "closed";
    if (this.now() - e.openedAt >= this.cooldownMs) return "half_open";
    return "open";
  }

  allow(key: string): boolean {
    return this.state(key) !== "open";
  }

  recordSuccess(key: string): void {
    const e = this.entry(key);
    e.failures = [];
    e.openedAt = null;
  }

  recordFailure(key: string): BreakerState {
    const e = this.entry(key);
    const t = this.now();
    if (e.openedAt !== null && t - e.openedAt >= this.cooldownMs) {
      // Half-open probe failed: re-open immediately
      e.openedAt = t;
      e.failures = [t];
      return "open";
    }
    e.failures = e.failures.filter((ts) => t - ts <= this.windowMs);
    e.failures.push(t);
    if (e.failures.length >= this.threshold) {
      e.openedAt = t;
      return "open";
    }
    return "closed";
  }
}

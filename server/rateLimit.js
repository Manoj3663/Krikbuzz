/**
 * Sliding-window per-user rate limiter (M5: 5 chat messages per 10 seconds).
 */
export function createSlidingWindowLimiter({ maxRequests = 5, windowMs = 10_000 } = {}) {
  const buckets = new Map(); // key -> number[] timestamps

  // Periodically prune stale entries
  const cleanup = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) buckets.delete(key);
      else buckets.set(key, fresh);
    }
  }, Math.max(windowMs, 30_000));
  cleanup.unref?.();

  return {
    check(key) {
      const now = Date.now();
      const cutoff = now - windowMs;
      const prev = (buckets.get(key) || []).filter((t) => t > cutoff);
      if (prev.length >= maxRequests) {
        const retryAfterMs = Math.max(200, prev[0] + windowMs - now);
        buckets.set(key, prev);
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
          retryAfterMs,
        };
      }
      prev.push(now);
      buckets.set(key, prev);
      return {
        allowed: true,
        remaining: maxRequests - prev.length,
        retryAfterSeconds: 0,
        retryAfterMs: 0,
      };
    },
    reset(key) {
      if (key) buckets.delete(key);
      else buckets.clear();
    },
    close() {
      clearInterval(cleanup);
    },
  };
}

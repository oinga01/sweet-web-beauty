// Fixed-window rate limiter kept in memory. Good enough for development and a
// single server instance; on serverless hosting each instance has its own memory,
// so Phase 9 replaces the store with a shared one (e.g. Upstash Redis).

interface Window {
  count: number;
  resetAt: number;
}

export interface RateLimiter {
  check(key: string, now?: number): { allowed: boolean; remaining: number; retryAfterMs: number };
}

export function createRateLimiter(options: { limit: number; windowMs: number; maxKeys?: number }): RateLimiter {
  const windows = new Map<string, Window>();
  const maxKeys = options.maxKeys ?? 10_000;

  return {
    check(key, now = Date.now()) {
      let window = windows.get(key);
      if (!window || window.resetAt <= now) {
        if (windows.size >= maxKeys) {
          for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
          if (windows.size >= maxKeys) windows.delete(windows.keys().next().value as string);
        }
        window = { count: 0, resetAt: now + options.windowMs };
        windows.set(key, window);
      }
      window.count += 1;
      const allowed = window.count <= options.limit;
      return {
        allowed,
        remaining: Math.max(0, options.limit - window.count),
        retryAfterMs: allowed ? 0 : window.resetAt - now,
      };
    },
  };
}

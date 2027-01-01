/**
 * PromptPro — Serverless Rate Limiting via Upstash Redis
 *
 * Tiered limits:
 *   - /api/optimize & /api/upgrade : 20 requests / 60s per user
 *   - /api/extension/sync          : 60 requests / 60s per user
 *     its later pages            : 600 requests / 60s per user
 *   - /api/admin/grant-credits     : 10 requests / 60s per user
 *   - /api/webhooks/whop           : 120 requests / 60s per origin/source
 *
 * WHEN UPSTASH IS MISSING OR DOWN:
 * Limits fall back to an in-memory window per server instance. That is weaker than
 * Redis (instances do not share counts) but never unlimited. After a failure Upstash
 * is skipped for a minute so an outage does not slow down every request.
 */

export type RateLimitType = "optimize" | "sync" | "syncPage" | "admin" | "webhook" | "autocomplete";

interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
}

let warnedMissingEnv = false;

// In-memory fallback sliding window for basic local protection if Upstash is unconfigured
const inMemoryStore = new Map<string, { count: number; resetAt: number }>();
const MAX_MEMORY_KEYS = 5_000;

const LIMITS: Record<RateLimitType, { max: number; windowMs: number }> = {
  optimize: { max: 20, windowMs: 60_000 },
  sync: { max: 60, windowMs: 60_000 },
  syncPage: { max: 600, windowMs: 60_000 },
  admin: { max: 10, windowMs: 60_000 },
  webhook: { max: 120, windowMs: 60_000 },
  autocomplete: { max: 60, windowMs: 60_000 },
};

const UPSTASH_TIMEOUT_MS = 1_500;
const UPSTASH_COOLDOWN_MS = 60_000;
let upstashDownUntil = 0;

/**
 * Vercel adds the connection name (STORAGE_) to the names of the current store. It goes
 * first because the plain KV_ names can still belong to an older, archived store.
 */
export function redisCredentials(env: Record<string, string | undefined> = process.env) {
  const pairs = [
    [env.STORAGE_KV_REST_API_URL, env.STORAGE_KV_REST_API_TOKEN],
    [env.UPSTASH_REDIS_REST_URL, env.UPSTASH_REDIS_REST_TOKEN],
    [env.KV_REST_API_URL, env.KV_REST_API_TOKEN],
  ];
  const [url, token] = pairs.find(([u, t]) => u && t) ?? [];
  return { url, token };
}

function memoryFallback(type: RateLimitType, identifier: string): RateLimitResult {
  const cfg = LIMITS[type];
  return checkInMemoryLimit(`${type}:${identifier}`, cfg.max, cfg.windowMs);
}

function checkInMemoryLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  if (inMemoryStore.size > MAX_MEMORY_KEYS) {
    for (const [k, v] of inMemoryStore) {
      if (now > v.resetAt) inMemoryStore.delete(k);
    }
  }
  const record = inMemoryStore.get(key);

  if (!record || now > record.resetAt) {
    inMemoryStore.set(key, { count: 1, resetAt: now + windowMs });
    return { success: true, limit, remaining: limit - 1, reset: now + windowMs };
  }

  if (record.count >= limit) {
    return { success: false, limit, remaining: 0, reset: record.resetAt };
  }

  record.count += 1;
  return { success: true, limit, remaining: limit - record.count, reset: record.resetAt };
}

export async function rateLimit(
  type: RateLimitType,
  identifier: string
): Promise<RateLimitResult> {
  const { url, token } = redisCredentials();

  if (!url || !token) {
    if (!warnedMissingEnv) {
      console.warn(
        "\n===================================================================\n" +
        "[CRITICAL WARNING] UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN is missing!\n" +
        "Serverless rate limiting is operating in fallback mode.\n" +
        "Please provision an Upstash Redis database and set these environment variables.\n" +
        "===================================================================\n"
      );
      warnedMissingEnv = true;
    }

    return memoryFallback(type, identifier);
  }

  if (Date.now() < upstashDownUntil) return memoryFallback(type, identifier);

  try {
    // Dynamic import to support environments without node_modules compiled at startup
    const { Redis } = await import("@upstash/redis");
    const { Ratelimit } = await import("@upstash/ratelimit");

    const redis = new Redis({ url, token, retry: false });

    const selected = LIMITS[type];
    const ratelimiter = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(selected.max, `${selected.windowMs / 1000} s`),
      prefix: `promptpro:ratelimit:${type}`,
      analytics: false,
    });

    let timer: ReturnType<typeof setTimeout> | undefined;
    const res = await Promise.race([
      ratelimiter.limit(identifier),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Upstash timeout")), UPSTASH_TIMEOUT_MS);
      }),
    ]).finally(() => clearTimeout(timer));
    return {
      success: res.success,
      limit: res.limit,
      remaining: res.remaining,
      reset: res.reset,
    };
  } catch (err) {
    upstashDownUntil = Date.now() + UPSTASH_COOLDOWN_MS;
    console.error("[RateLimit] Upstash unavailable, using in-memory limits:", err);
    return memoryFallback(type, identifier);
  }
}

/**
 * Returns a standardized 429 Too Many Requests response with RFC-compliant headers.
 */
export function buildRateLimitResponse(
  result: RateLimitResult,
  extraHeaders: Record<string, string> = {}
) {
  const retryAfterSeconds = Math.max(1, Math.ceil((result.reset - Date.now()) / 1000));

  return Response.json(
    {
      error: "too_many_requests",
      message: `Rate limit exceeded. Please try again in ${retryAfterSeconds} seconds.`,
      code: "RATE_LIMITED",
      retryAfter: retryAfterSeconds,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSeconds),
        "X-RateLimit-Limit": String(result.limit),
        "X-RateLimit-Remaining": String(result.remaining),
        "X-RateLimit-Reset": String(result.reset),
        ...extraHeaders,
      },
    }
  );
}

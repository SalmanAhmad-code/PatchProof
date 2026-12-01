import { RateLimitUnavailableError } from "./ai-errors";

export type RateLimitScope = "analyze" | "refine";

export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
  backend: "memory" | "upstash";
};

export type RateLimiter = {
  backend: "memory" | "upstash";
  check(
    key: string,
    limit: number,
    windowSeconds: number,
  ): Promise<RateLimitResult>;
};

export type RateLimitConfig = {
  limit: number;
  windowSeconds: number;
};

function positiveInt(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function getRateLimitConfig(scope: RateLimitScope): RateLimitConfig {
  const perMinute =
    scope === "analyze"
      ? positiveInt(process.env.ANALYZE_RATE_LIMIT, 10)
      : positiveInt(process.env.REFINE_RATE_LIMIT, 20);

  return {
    limit: perMinute,
    windowSeconds: positiveInt(process.env.RATE_LIMIT_WINDOW_SECONDS, 60),
  };
}

/**
 * In-memory fixed-window limiter. This is only per process/instance. It is not
 * globally reliable on serverless or multi-instance deployments; use the
 * Upstash backend (or another shared store) for those environments.
 */
export function createMemoryRateLimiter(
  now: () => number = Date.now,
): RateLimiter {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return {
    backend: "memory",
    async check(key, limit, windowSeconds) {
      const current = now();
      let bucket = buckets.get(key);

      if (!bucket || bucket.resetAt <= current) {
        bucket = { count: 0, resetAt: current + windowSeconds * 1000 };
        buckets.set(key, bucket);
      }

      bucket.count += 1;

      if (buckets.size > 5_000) {
        for (const [bucketKey, value] of buckets) {
          if (value.resetAt <= current) buckets.delete(bucketKey);
        }
      }

      return {
        allowed: bucket.count <= limit,
        limit,
        remaining: Math.max(0, limit - bucket.count),
        resetAt: bucket.resetAt,
        retryAfterSeconds:
          bucket.count <= limit
            ? 0
            : Math.max(1, Math.ceil((bucket.resetAt - current) / 1000)),
        backend: "memory",
      };
    },
  };
}

async function hashRateLimitKey(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

type FetchLike = (
  input: string,
  init: RequestInit,
) => Promise<Response>;

/**
 * Upstash Redis REST limiter. A pipeline sets the key only when absent and
 * increments it, so every bucket has an expiry. The client IP is hashed before
 * it is sent to Redis.
 */
export function createUpstashRateLimiter({
  url,
  token,
  fetchImpl = globalThis.fetch,
  now = Date.now,
  timeoutMs = 3_000,
}: {
  url: string;
  token: string;
  fetchImpl?: FetchLike;
  now?: () => number;
  timeoutMs?: number;
}): RateLimiter {
  const baseUrl = url.replace(/\/+$/, "");

  return {
    backend: "upstash",
    async check(key, limit, windowSeconds) {
      if (!baseUrl || !token) {
        throw new RateLimitUnavailableError(
          "Rate limit backend is not configured.",
        );
      }

      const hashedKey = await hashRateLimitKey(key);
      const redisKey = `patchproof:rl:${hashedKey}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await fetchImpl(`${baseUrl}/pipeline`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify([
            ["SET", redisKey, "0", "EX", String(windowSeconds), "NX"],
            ["INCR", redisKey],
            ["TTL", redisKey],
          ]),
          signal: controller.signal,
          cache: "no-store",
        });

        if (!response.ok) {
          throw new RateLimitUnavailableError(
            "Rate limit backend returned an error.",
          );
        }

        const payload = (await response.json()) as Array<{
          result?: unknown;
          error?: unknown;
        }>;

        const count = Number(payload?.[1]?.result);
        const ttl = Number(payload?.[2]?.result);

        if (!Number.isFinite(count) || count < 1) {
          throw new RateLimitUnavailableError(
            "Rate limit backend returned an invalid response.",
          );
        }

        const current = now();
        const resetAt =
          current +
          (Number.isFinite(ttl) && ttl > 0 ? ttl * 1000 : windowSeconds * 1000);

        return {
          allowed: count <= limit,
          limit,
          remaining: Math.max(0, limit - count),
          resetAt,
          retryAfterSeconds:
            count <= limit
              ? 0
              : Math.max(1, Math.ceil((resetAt - current) / 1000)),
          backend: "upstash",
        };
      } catch (error) {
        if (error instanceof RateLimitUnavailableError) throw error;
        throw new RateLimitUnavailableError(
          "Rate limit backend is unavailable.",
        );
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

let cachedLimiter: RateLimiter | null = null;

export function getRateLimiter(): RateLimiter {
  if (cachedLimiter) return cachedLimiter;

  const configuredBackend = process.env.RATE_LIMIT_BACKEND?.trim().toLowerCase();
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  const wantsUpstash =
    configuredBackend === "upstash" || (!configuredBackend && url && token);

  if (configuredBackend && !["memory", "upstash"].includes(configuredBackend)) {
    throw new RateLimitUnavailableError(
      "RATE_LIMIT_BACKEND must be memory or upstash.",
    );
  }

  if (wantsUpstash) {
    if (!url || !token) {
      throw new RateLimitUnavailableError(
        "Upstash rate limiting requires UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.",
      );
    }
    cachedLimiter = createUpstashRateLimiter({ url, token });
    return cachedLimiter;
  }

  cachedLimiter = createMemoryRateLimiter();
  if (process.env.NODE_ENV === "production") {
    console.warn(
      "PatchProof rate limiting is using per-instance memory. Configure Upstash Redis for multi-instance or serverless deployments.",
    );
  }

  return cachedLimiter;
}

export function resetRateLimiterForTests() {
  cachedLimiter = null;
}

/**
 * Prefer the first X-Forwarded-For hop when the deployment's edge proxy sets
 * it. A directly exposed app can receive spoofed headers, so production
 * deployments should only trust headers written by their proxy.
 */
export function getClientIdentifier(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for");
  const candidate =
    forwarded?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    request.headers.get("cf-connecting-ip")?.trim() ||
    "unknown";

  return candidate.slice(0, 128);
}

export function rateLimitHeaders(result: RateLimitResult) {
  return {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(Math.ceil(result.resetAt / 1000)),
    ...(result.allowed
      ? {}
      : { "Retry-After": String(result.retryAfterSeconds) }),
  };
}

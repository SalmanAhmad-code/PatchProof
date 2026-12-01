import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";
import { RateLimitUnavailableError } from "./ai-errors";
import {
  createMemoryRateLimiter,
  createUpstashRateLimiter,
  getClientIdentifier,
  getRateLimitConfig,
  getRateLimiter,
  rateLimitHeaders,
  resetRateLimiterForTests,
} from "./rate-limit";

const ENV_KEYS = [
  "ANALYZE_RATE_LIMIT",
  "REFINE_RATE_LIMIT",
  "RATE_LIMIT_WINDOW_SECONDS",
  "RATE_LIMIT_BACKEND",
  "UPSTASH_REDIS_REST_URL",
  "UPSTASH_REDIS_REST_TOKEN",
] as const;

const originalEnv = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]]),
);

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
  resetRateLimiterForTests();
});

describe("rate limit config", () => {
  test("uses defaults and rejects invalid overrides", () => {
    for (const key of ENV_KEYS) delete process.env[key];

    assert.deepEqual(getRateLimitConfig("analyze"), {
      limit: 10,
      windowSeconds: 60,
    });
    assert.deepEqual(getRateLimitConfig("refine"), {
      limit: 20,
      windowSeconds: 60,
    });

    process.env.ANALYZE_RATE_LIMIT = "-5";
    process.env.RATE_LIMIT_WINDOW_SECONDS = "nope";
    assert.deepEqual(getRateLimitConfig("analyze"), {
      limit: 10,
      windowSeconds: 60,
    });
  });
});

describe("memory limiter", () => {
  test("allows up to the limit and then blocks with a reset time", async () => {
    let current = 1_000;
    const limiter = createMemoryRateLimiter(() => current);

    for (let i = 0; i < 3; i++) {
      const result = await limiter.check("client", 3, 60);
      assert.equal(result.allowed, true);
      assert.equal(result.remaining, 2 - i);
    }

    const blocked = await limiter.check("client", 3, 60);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.remaining, 0);
    assert.ok(blocked.retryAfterSeconds >= 1);

    current += 60_001;
    const recovered = await limiter.check("client", 3, 60);
    assert.equal(recovered.allowed, true);
  });

  test("keeps separate buckets per key", async () => {
    const limiter = createMemoryRateLimiter(() => 0);

    await limiter.check("a", 1, 60);
    const other = await limiter.check("b", 1, 60);

    assert.equal(other.allowed, true);
  });
});

describe("upstash limiter", () => {
  test("hashes the client key and reads the counter and TTL", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const limiter = createUpstashRateLimiter({
      url: "https://redis.example.com/",
      token: "token",
      now: () => 1_000_000,
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return new Response(
          JSON.stringify([
            { result: "OK" },
            { result: 4 },
            { result: 30 },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    });

    const result = await limiter.check("1.2.3.4", 5, 60);

    assert.equal(result.allowed, true);
    assert.equal(result.remaining, 1);
    assert.equal(result.resetAt, 1_030_000);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://redis.example.com/pipeline");
    assert.equal(calls[0].init.method, "POST");

    const body = JSON.parse(String(calls[0].init.body)) as string[][];
    const redisKey = body[1][1];
    assert.match(redisKey, /^patchproof:rl:[a-f0-9]{64}$/);
    assert.doesNotMatch(redisKey, /1\.2\.3\.4/);
  });

  test("blocks once the counter exceeds the limit", async () => {
    const limiter = createUpstashRateLimiter({
      url: "https://redis.example.com",
      token: "token",
      now: () => 0,
      fetchImpl: async () =>
        new Response(
          JSON.stringify([
            { result: "OK" },
            { result: 6 },
            { result: 10 },
          ]),
          { status: 200 },
        ),
    });

    const result = await limiter.check("client", 5, 60);
    assert.equal(result.allowed, false);
    assert.equal(result.remaining, 0);
    assert.equal(result.retryAfterSeconds, 10);
  });

  test("fails closed on an unusable backend response", async () => {
    for (const response of [
      new Response("nope", { status: 500 }),
      new Response(JSON.stringify([{ result: "OK" }, { result: 0 }]), {
        status: 200,
      }),
      new Response("not json", { status: 200 }),
    ]) {
      const limiter = createUpstashRateLimiter({
        url: "https://redis.example.com",
        token: "token",
        fetchImpl: async () => response,
      });

      await assert.rejects(
        limiter.check("client", 5, 60),
        RateLimitUnavailableError,
      );
    }
  });
});

describe("limiter selection", () => {
  test("uses memory when no shared backend is configured", () => {
    for (const key of ENV_KEYS) delete process.env[key];
    assert.equal(getRateLimiter().backend, "memory");
  });

  test("uses upstash when both credentials are present", () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://redis.example.com";
    process.env.UPSTASH_REDIS_REST_TOKEN = "token";

    assert.equal(getRateLimiter().backend, "upstash");
  });

  test("rejects an unknown backend name", () => {
    process.env.RATE_LIMIT_BACKEND = "redis-of-theseus";
    assert.throws(() => getRateLimiter(), RateLimitUnavailableError);
  });

  test("rejects a partially configured upstash backend", () => {
    process.env.RATE_LIMIT_BACKEND = "upstash";
    process.env.UPSTASH_REDIS_REST_URL = "https://redis.example.com";
    delete process.env.UPSTASH_REDIS_REST_TOKEN;

    assert.throws(() => getRateLimiter(), RateLimitUnavailableError);
  });
});

describe("client identity and headers", () => {
  test("prefers the first forwarded hop and falls back safely", () => {
    const forwarded = new Request("http://localhost", {
      headers: { "x-forwarded-for": " 203.0.113.9 , 10.0.0.1" },
    });
    assert.equal(getClientIdentifier(forwarded), "203.0.113.9");

    const none = new Request("http://localhost");
    assert.equal(getClientIdentifier(none), "unknown");

    const huge = new Request("http://localhost", {
      headers: { "x-real-ip": "a".repeat(500) },
    });
    assert.equal(getClientIdentifier(huge).length, 128);
  });

  test("emits Retry-After only when blocked", () => {
    const base = {
      limit: 10,
      remaining: 5,
      resetAt: 60_000,
      retryAfterSeconds: 0,
      backend: "memory" as const,
    };

    assert.equal(rateLimitHeaders({ ...base, allowed: true })["Retry-After"], undefined);
    assert.equal(
      rateLimitHeaders({ ...base, allowed: false, retryAfterSeconds: 12 })[
        "Retry-After"
      ],
      "12",
    );
  });
});

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  AiResponseError,
  AiTimeoutError,
  classifyAiError,
  getErrorStatus,
  getRetryAfterSeconds,
  isNetworkError,
  logSafeError,
  redactConfiguredApiKey,
} from "./ai-errors";

function providerError(
  status: number,
  headers: Record<string, string> = {},
): Error & { status: number; headers: Record<string, string> } {
  return Object.assign(new Error(`provider failure ${status}`), {
    status,
    headers,
  });
}

describe("classification", () => {
  test("maps provider 400 to a safe 502 without provider text", () => {
    const mapping = classifyAiError(
      Object.assign(new Error("API key INVALID-SECRET rejected"), {
        status: 400,
      }),
    );

    assert.equal(mapping.status, 502);
    assert.equal(mapping.code, "ai_rejected");
    assert.doesNotMatch(mapping.message, /INVALID-SECRET/);
    assert.match(mapping.message, /Your report was not changed/);
  });

  test("maps 401 and 403 to a configuration error", () => {
    for (const status of [401, 403]) {
      const mapping = classifyAiError(providerError(status));
      assert.equal(mapping.status, 503);
      assert.equal(mapping.code, "ai_auth");
      assert.match(mapping.message, /contact the site owner/);
    }
  });

  test("maps 404 to an unavailable model error", () => {
    const mapping = classifyAiError(providerError(404));
    assert.equal(mapping.status, 503);
    assert.equal(mapping.code, "ai_model_unavailable");
  });

  test("maps 429 to 429 and keeps the Retry-After value", () => {
    const mapping = classifyAiError(
      providerError(429, { "Retry-After": "42" }),
    );

    assert.equal(mapping.status, 429);
    assert.equal(mapping.code, "ai_rate_limited");
    assert.equal(mapping.retryAfterSeconds, 42);
    assert.match(mapping.message, /not changed/);
  });

  test("accepts a Retry-After HTTP date", () => {
    const future = new Date(Date.now() + 30_000).toUTCString();
    const mapping = classifyAiError(
      providerError(503, { "retry-after": future }),
    );

    assert.equal(mapping.status, 503);
    assert.equal(mapping.code, "ai_busy");
    assert.ok(
      mapping.retryAfterSeconds !== undefined &&
        mapping.retryAfterSeconds >= 28 &&
        mapping.retryAfterSeconds <= 31,
    );
  });

  test("maps timeout, abort, and 408 to 504", () => {
    const abort = new Error("aborted");
    abort.name = "AbortError";

    for (const error of [
      new AiTimeoutError(),
      abort,
      providerError(408),
    ]) {
      const mapping = classifyAiError(error);
      assert.equal(mapping.status, 504);
      assert.equal(mapping.code, "ai_timeout");
    }
  });

  test("maps 5xx and network failures to a retryable 502", () => {
    const network = Object.assign(new Error("socket hang up"), {
      code: "ECONNRESET",
    });

    for (const error of [
      providerError(500),
      providerError(502),
      providerError(504),
      network,
    ]) {
      const mapping = classifyAiError(error);
      assert.equal(mapping.status, 502);
      assert.equal(mapping.code, "ai_unavailable");
    }
  });

  test("treats malformed model output as a 502 bad response", () => {
    const mapping = classifyAiError(
      new AiResponseError("AI response did not match the expected schema."),
    );

    assert.equal(mapping.status, 502);
    assert.equal(mapping.code, "ai_bad_response");
    assert.doesNotMatch(mapping.message, /schema/);
  });

  test("uses a safe fallback for unknown errors", () => {
    const mapping = classifyAiError(new Error("boom"), "Safe fallback.");
    assert.equal(mapping.status, 502);
    assert.equal(mapping.code, "ai_error");
    assert.equal(mapping.message, "Safe fallback.");
  });
});

describe("error shape helpers", () => {
  test("reads nested statuses and rejects non-HTTP values", () => {
    assert.equal(getErrorStatus({ status: 429 }), 429);
    assert.equal(getErrorStatus({ response: { status: 503 } }), 503);
    assert.equal(getErrorStatus({ cause: { statusCode: 500 } }), 500);
    assert.equal(getErrorStatus({ status: 999 }), undefined);
    assert.equal(getErrorStatus({ status: "oops" }), undefined);
    assert.equal(getErrorStatus(null), undefined);
  });

  test("reads Retry-After from header objects with get()", () => {
    const error = {
      response: {
        headers: { get: (name: string) => (name === "retry-after" ? "7" : null) },
      },
    };

    assert.equal(getRetryAfterSeconds(error), 7);
  });

  test("caps an absurd Retry-After", () => {
    assert.equal(
      getRetryAfterSeconds(providerError(429, { "Retry-After": "999999" })),
      86_400,
    );
  });

  test("detects fetch and socket network failures", () => {
    assert.equal(isNetworkError(new TypeError("fetch failed")), true);
    assert.equal(
      isNetworkError(Object.assign(new Error("x"), { code: "ETIMEDOUT" })),
      true,
    );
    assert.equal(
      isNetworkError(Object.assign(new Error("x"), { code: "ENOENT" })),
      false,
    );
  });
});

describe("safe logging", () => {
  test("omits messages containing keys and credential-like text", () => {
    const lines: unknown[][] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => {
      lines.push(args);
    };

    try {
      logSafeError(
        "test-context",
        new Error(
          "request failed api_key=SECRET-VALUE-123 key=abc123 token: zzz Bearer eyJhbGciOi",
        ),
      );
    } finally {
      console.error = original;
    }

    const serialized = JSON.stringify(lines);
    assert.doesNotMatch(serialized, /SECRET-VALUE-123/);
    assert.doesNotMatch(serialized, /abc123/);
    assert.doesNotMatch(serialized, /eyJhbGciOi/);
    assert.doesNotMatch(serialized, /"message"/);
    assert.match(serialized, /test-context/);
  });

  test("omits provider messages that can echo report content", () => {
    const lines: unknown[][] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => {
      lines.push(args);
    };

    try {
      logSafeError(
        "test-context",
        Object.assign(
          new Error("invalid request: my password is hunter2 and my token is abc"),
          { status: 400 },
        ),
      );
    } finally {
      console.error = original;
    }

    const serialized = JSON.stringify(lines);
    assert.doesNotMatch(serialized, /hunter2/);
    assert.match(serialized, /"status":400/);
    assert.doesNotMatch(serialized, /"message"/);
  });

  test("omits arbitrary local exception messages from logs", () => {
    const lines: unknown[][] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => {
      lines.push(args);
    };

    try {
      logSafeError("test-context", new Error("private bug report text"));
    } finally {
      console.error = original;
    }

    assert.doesNotMatch(JSON.stringify(lines), /private bug report text/);
  });

  test("redacts the configured key from nested response content", () => {
    const previousKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = "server-secret";

    try {
      assert.deepEqual(
        redactConfiguredApiKey({
          report: "Echo server-secret here",
          nested: ["server-secret"],
        }),
        {
          report: "Echo [redacted] here",
          nested: ["[redacted]"],
        },
      );
    } finally {
      if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = previousKey;
    }
  });
});

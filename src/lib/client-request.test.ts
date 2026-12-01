import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  ClientRequestError,
  getErrorMessage,
  parseRetryAfter,
  postJson,
} from "./client-request";

function jsonResponse(body: unknown, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("postJson", () => {
  test("posts JSON and returns the parsed body", async () => {
    let captured: RequestInit | undefined;
    const value = await postJson<{ ok: boolean }>(
      "/api/analyze",
      { description: "x" },
      {
        fetchImpl: async (_url, init) => {
          captured = init;
          return jsonResponse({ ok: true });
        },
      },
    );

    assert.deepEqual(value, { ok: true });
    assert.equal(captured?.method, "POST");
    assert.equal(
      new Headers(captured?.headers).get("content-type"),
      "application/json",
    );
    assert.equal(captured?.body, JSON.stringify({ description: "x" }));
  });

  test("surfaces the server message and retry delay", async () => {
    const error = await postJson("/api/analyze", {}, {
      fetchImpl: async () =>
        jsonResponse(
          {
            error: "Too many requests. Please wait and retry.",
            code: "rate_limited",
            retryAfter: 12,
          },
          429,
        ),
    }).catch((caught: unknown) => caught);

    assert.ok(error instanceof ClientRequestError);
    assert.equal(error.status, 429);
    assert.equal(error.retryAfterSeconds, 12);
    assert.equal(
      getErrorMessage(error, "fallback"),
      "Too many requests. Please wait and retry. Try again in 12 seconds.",
    );
  });

  test("falls back to the Retry-After header", async () => {
    const error = await postJson("/api/analyze", {}, {
      fetchImpl: async () =>
        jsonResponse({ error: "Busy." }, 503, { "Retry-After": "8" }),
    }).catch((caught: unknown) => caught);

    assert.ok(error instanceof ClientRequestError);
    assert.equal(error.retryAfterSeconds, 8);
  });

  test("uses a generic status message for a non-JSON error body", async () => {
    const error = await postJson("/api/analyze", {}, {
      fetchImpl: async () => new Response("<html>bad gateway</html>", { status: 502 }),
    }).catch((caught: unknown) => caught);

    assert.ok(error instanceof ClientRequestError);
    assert.equal(error.status, 502);
    assert.equal(
      getErrorMessage(error, "fallback"),
      "Request failed with status 502.",
    );
  });

  test("rejects an empty or unreadable success body", async () => {
    for (const response of [
      new Response("", { status: 200 }),
      jsonResponse(null),
      jsonResponse("text"),
    ]) {
      const error = await postJson("/api/analyze", {}, {
        fetchImpl: async () => response,
      }).catch((caught: unknown) => caught);

      assert.ok(error instanceof Error);
      assert.match(
        getErrorMessage(error, "fallback"),
        /empty or unreadable response/,
      );
    }
  });

  test("aborts a slow request and reports a timeout", async () => {
    const error = await postJson(
      "/api/analyze",
      {},
      {
        timeoutMs: 10,
        fetchImpl: (_url, init) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () => {
              reject(new DOMException("aborted", "AbortError"));
            });
          }),
      },
    ).catch((caught: unknown) => caught);

    assert.match(
      getErrorMessage(error, "fallback"),
      /timed out. Your input is unchanged/,
    );
  });
});

describe("getErrorMessage", () => {
  test("maps network failures without losing the user's input", () => {
    assert.equal(
      getErrorMessage(new TypeError("fetch failed"), "fallback"),
      "Network error. Your input is unchanged. Please retry.",
    );
  });

  test("uses the fallback for values that are not errors", () => {
    assert.equal(getErrorMessage("nope", "fallback"), "fallback");
    assert.equal(getErrorMessage(undefined, "fallback"), "fallback");
  });

  test("does not append a retry hint for zero seconds", () => {
    const error = new ClientRequestError("Busy.", 503, 0);
    assert.equal(getErrorMessage(error, "fallback"), "Busy.");
  });
});

describe("parseRetryAfter", () => {
  test("accepts whole seconds and rejects invalid values", () => {
    assert.equal(parseRetryAfter("30"), 30);
    assert.equal(parseRetryAfter("0"), 0);
    assert.equal(parseRetryAfter("1.2"), 2);
    assert.equal(parseRetryAfter("-1"), undefined);
    assert.equal(parseRetryAfter("later"), undefined);
    assert.equal(parseRetryAfter(null), undefined);
  });
});

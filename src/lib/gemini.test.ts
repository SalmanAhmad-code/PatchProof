import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { AiResponseError, AiTimeoutError } from "./ai-errors";
import { generateWithRetry, isRetryableAiError, parseAiResponse } from "./gemini";

function providerError(status: number, retryAfter?: string) {
  return Object.assign(new Error(`provider ${status}`), {
    status,
    headers: retryAfter ? { "retry-after": retryAfter } : {},
  });
}

function recorder() {
  const delays: number[] = [];
  return {
    delays,
    dependencies: {
      sleep: async (milliseconds: number) => {
        delays.push(milliseconds);
      },
      random: () => 0.5,
    },
  };
}

const ANALYSIS = {
  title: "Login does nothing",
  summary: "The user reports that submitting the form does nothing.",
  confirmedFacts: [],
  missingInformation: [],
  reproductionSteps: [],
  possibleCauses: [],
  testChecklist: [],
};

describe("generateWithRetry", () => {
  test("retries transient 503 and then succeeds", async () => {
    const { delays, dependencies } = recorder();
    let calls = 0;

    const value = await generateWithRetry(
      async () => {
        calls += 1;
        if (calls < 3) throw providerError(503);
        return "ok";
      },
      { maxAttempts: 3, dependencies },
    );

    assert.equal(value, "ok");
    assert.equal(calls, 3);
    assert.equal(delays.length, 2);
    assert.ok(delays.every((delay) => delay >= 0 && delay <= 5_000));
  });

  test("retries malformed model output", async () => {
    let calls = 0;
    const { dependencies } = recorder();

    const value = await generateWithRetry(
      async () => {
        calls += 1;
        if (calls === 1) throw new AiResponseError("bad schema");
        return ANALYSIS;
      },
      { maxAttempts: 2, dependencies },
    );

    assert.equal(calls, 2);
    assert.deepEqual(value, ANALYSIS);
  });

  test("does not retry quota (429) errors", async () => {
    let calls = 0;
    const { dependencies } = recorder();

    await assert.rejects(
      generateWithRetry(
        async () => {
          calls += 1;
          throw providerError(429);
        },
        { maxAttempts: 4, dependencies },
      ),
      /provider 429/,
    );

    assert.equal(calls, 1);
  });

  test("does not retry auth or model errors", async () => {
    for (const status of [400, 401, 403, 404]) {
      let calls = 0;
      const { dependencies } = recorder();

      await assert.rejects(
        generateWithRetry(
          async () => {
            calls += 1;
            throw providerError(status);
          },
          { maxAttempts: 4, dependencies },
        ),
      );

      assert.equal(calls, 1, `status ${status} should not retry`);
    }
  });

  test("honors Retry-After when it fits the wait budget", async () => {
    const { delays, dependencies } = recorder();
    let calls = 0;

    await generateWithRetry(
      async () => {
        calls += 1;
        if (calls === 1) throw providerError(503, "2");
        return "ok";
      },
      { maxAttempts: 2, maxRetryAfterMs: 5_000, dependencies },
    );

    assert.equal(delays.length, 1);
    assert.ok(delays[0] >= 2_000);
  });

  test("stops instead of sleeping past a long Retry-After", async () => {
    const { delays, dependencies } = recorder();

    await assert.rejects(
      generateWithRetry(
        async () => {
          throw providerError(503, "120");
        },
        { maxAttempts: 3, maxRetryAfterMs: 1_000, dependencies },
      ),
      /provider 503/,
    );

    assert.equal(delays.length, 0);
  });

  test("aborts a hanging attempt and reports a timeout", async () => {
    const { dependencies } = recorder();

    await assert.rejects(
      generateWithRetry(
        (signal) =>
          new Promise((resolve) => {
            signal.addEventListener("abort", () => resolve("late"));
          }),
        { maxAttempts: 1, timeoutMs: 10, dependencies },
      ),
      (error: unknown) =>
        error instanceof AiTimeoutError && /timed out/i.test(error.message),
    );
  });

  test("exhausts the attempt budget on persistent transient errors", async () => {
    let calls = 0;
    const { dependencies } = recorder();

    await assert.rejects(
      generateWithRetry(
        async () => {
          calls += 1;
          throw providerError(500);
        },
        { maxAttempts: 3, dependencies },
      ),
    );

    assert.equal(calls, 3);
  });
});

describe("retryability", () => {
  test("treats only transient statuses and output failures as retryable", () => {
    assert.equal(isRetryableAiError(providerError(500)), true);
    assert.equal(isRetryableAiError(providerError(502)), true);
    assert.equal(isRetryableAiError(providerError(503)), true);
    assert.equal(isRetryableAiError(providerError(504)), true);
    assert.equal(isRetryableAiError(new AiResponseError("bad")), true);
    assert.equal(
      isRetryableAiError(new TypeError("fetch failed")),
      true,
    );

    for (const status of [400, 401, 403, 404, 429]) {
      assert.equal(
        isRetryableAiError(providerError(status)),
        false,
        `status ${status}`,
      );
    }
  });
});

describe("parseAiResponse", () => {
  test("rejects non-JSON and schema mismatches", () => {
    assert.throws(() => parseAiResponse("not json"), AiResponseError);
    assert.throws(
      () => parseAiResponse(JSON.stringify({ ...ANALYSIS, title: "" })),
      AiResponseError,
    );
    assert.throws(
      () =>
        parseAiResponse(
          JSON.stringify({
            ...ANALYSIS,
            missingInformation: [{ question: "q", reason: "r", priority: "URGENT" }],
          }),
        ),
      AiResponseError,
    );
  });

  test("returns validated model output", () => {
    const parsed = parseAiResponse(JSON.stringify(ANALYSIS));
    assert.equal(parsed.title, ANALYSIS.title);
  });
});

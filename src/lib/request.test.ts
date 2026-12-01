import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { RequestBodyError, readJsonBody } from "./request";
import {
  bugInputSchema,
  refinementRequestSchema,
} from "./schemas";

function jsonRequest(body: string, contentType = "application/json") {
  return new Request("http://localhost/api/analyze", {
    method: "POST",
    headers: { "Content-Type": contentType },
    body,
  });
}

async function expectBodyError(
  promise: Promise<unknown>,
  status: number,
  code: string,
) {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof RequestBodyError);
    assert.equal(error.status, status);
    assert.equal(error.code, code);
    return true;
  });
}

describe("readJsonBody", () => {
  test("parses a valid JSON object", async () => {
    const parsed = await readJsonBody(jsonRequest('{"a":1}'), 1_000);
    assert.deepEqual(parsed, { a: 1 });
  });

  test("rejects a non-JSON content type", async () => {
    await expectBodyError(
      readJsonBody(jsonRequest("a=1", "text/plain"), 1_000),
      415,
      "unsupported_media_type",
    );
  });

  test("rejects malformed JSON", async () => {
    await expectBodyError(
      readJsonBody(jsonRequest("{nope"), 1_000),
      400,
      "invalid_json",
    );
  });

  test("rejects an empty body", async () => {
    await expectBodyError(
      readJsonBody(jsonRequest(""), 1_000),
      400,
      "empty_body",
    );
  });

  test("rejects a body over the streaming limit", async () => {
    await expectBodyError(
      readJsonBody(jsonRequest(JSON.stringify({ text: "x".repeat(500) })), 50),
      413,
      "payload_too_large",
    );
  });

  test("does not trust a small Content-Length", async () => {
    const request = new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": "1",
      },
      body: JSON.stringify({ text: "x".repeat(500) }),
    });

    await expectBodyError(
      readJsonBody(request, 50),
      413,
      "payload_too_large",
    );
  });

  test("rejects invalid UTF-8 bytes", async () => {
    const request = new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: new Uint8Array([0xff, 0xfe, 0xfd]),
    });

    await expectBodyError(
      readJsonBody(request, 1_000),
      400,
      "invalid_encoding",
    );
  });
});

describe("request schema validation", () => {
  const valid = {
    description: "Clicking submit on the login form does nothing at all.",
    expected: "The dashboard should load.",
    environment: "Chrome on Windows",
  };

  test("accepts a valid bug report and trims fields", () => {
    const parsed = bugInputSchema.safeParse({
      ...valid,
      description: `  ${valid.description}  `,
      expected: `  ${valid.expected} `,
    });

    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.description, valid.description);
      assert.equal(parsed.data.expected, valid.expected);
    }
  });

  test("rejects unknown fields", () => {
    const parsed = bugInputSchema.safeParse({ ...valid, admin: true });
    assert.equal(parsed.success, false);
  });

  test("rejects a short description and oversized fields", () => {
    assert.equal(
      bugInputSchema.safeParse({ ...valid, description: "too short" }).success,
      false,
    );
    assert.equal(
      bugInputSchema.safeParse({
        ...valid,
        expected: "x".repeat(2001),
      }).success,
      false,
    );
    assert.equal(
      bugInputSchema.safeParse({
        ...valid,
        environment: "x".repeat(501),
      }).success,
      false,
    );
  });

  test("rejects unknown refinement question IDs and duplicate answers", () => {
    const base = {
      input: valid,
      originalFacts: [],
    };

    assert.equal(
      refinementRequestSchema.safeParse({
        ...base,
        answers: [{ questionId: "made_up_id", answer: "yes" }],
      }).success,
      false,
    );

    assert.equal(
      refinementRequestSchema.safeParse({
        ...base,
        answers: [
          { questionId: "reproduction-details", answer: "one" },
          { questionId: "reproduction-details", answer: "two" },
        ],
      }).success,
      false,
    );
  });

  test("rejects an empty answer array and blank answers", () => {
    assert.equal(
      refinementRequestSchema.safeParse({
        input: valid,
        answers: [],
      }).success,
      false,
    );
    assert.equal(
      refinementRequestSchema.safeParse({
        input: valid,
        answers: [{ questionId: "reproduction-details", answer: "   " }],
      }).success,
      false,
    );
  });

  test("bounds originalFacts and answer count", () => {
    const fact = {
      statement: "A fact.",
      sourceField: "description",
    };
    const answers = Array.from({ length: 99 }, () => ({
      questionId: "reproduction-details",
      answer: "x",
    }));

    assert.equal(
      refinementRequestSchema.safeParse({
        input: valid,
        answers: [{ questionId: "reproduction-details", answer: "x" }],
        originalFacts: Array.from({ length: 13 }, () => fact),
      }).success,
      false,
    );

    assert.equal(
      refinementRequestSchema.safeParse({ input: valid, answers }).success,
      false,
    );
  });
});

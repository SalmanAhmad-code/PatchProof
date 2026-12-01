import { GoogleGenAI } from "@google/genai";
import {
  AiResponseError,
  AiTimeoutError,
  getErrorStatus,
  getRetryAfterSeconds,
  isAbortError,
  isNetworkError,
} from "./ai-errors";
import { analysisSchema } from "./schemas";

export { AiResponseError, AiTimeoutError } from "./ai-errors";

export const DEFAULT_MODEL = "gemini-3.8-flash";
// The input schema allows 7,500 characters and refinement answers add up to
// 12,000 more. Allow room for multi-byte characters and JSON overhead.
export const MAX_REQUEST_BYTES = 64_000;

const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_BASE_DELAY_MS = 500;
const DEFAULT_MAX_DELAY_MS = 5_000;
const DEFAULT_MAX_RETRY_AFTER_MS = 10_000;

export type RetryDependencies = {
  sleep?: (milliseconds: number) => Promise<void>;
  random?: () => number;
  now?: () => number;
};

export type RetryOptions = {
  maxAttempts?: number;
  timeoutMs?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  maxRetryAfterMs?: number;
  dependencies?: RetryDependencies;
};

export function parseAiResponse(text: string) {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new AiResponseError("AI response was not valid JSON.");
  }

  const parsed = analysisSchema.safeParse(json);
  if (!parsed.success) {
    console.warn(
      "PatchProof AI schema validation failed",
      parsed.error.issues.map((issue) => issue.path.join(".") || "(root)"),
    );
    throw new AiResponseError("AI response did not match the expected schema.");
  }

  return parsed.data;
}

export function isRetryableAiError(error: unknown) {
  if (error instanceof AiResponseError || error instanceof AiTimeoutError) {
    return true;
  }
  if (isAbortError(error) || isNetworkError(error)) return true;

  const status = getErrorStatus(error);
  return status === 500 || status === 502 || status === 503 || status === 504;
}

/**
 * Retry only transient failures. Quota (429) and auth/model errors are never
 * retried. Backoff is bounded exponential with full jitter; Retry-After is
 * honored only when it fits inside the caller's wait budget.
 */
export async function generateWithRetry<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  {
    maxAttempts = DEFAULT_MAX_ATTEMPTS,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    baseDelayMs = DEFAULT_BASE_DELAY_MS,
    maxDelayMs = DEFAULT_MAX_DELAY_MS,
    maxRetryAfterMs = DEFAULT_MAX_RETRY_AFTER_MS,
    dependencies = {},
  }: RetryOptions = {},
): Promise<T> {
  const attempts = Math.max(1, Math.floor(maxAttempts));
  const sleep =
    dependencies.sleep ??
    ((milliseconds: number) =>
      new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));
  const random = dependencies.random ?? Math.random;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const value = await operation(controller.signal);
      // Some SDK operations resolve instead of rejecting when their abort
      // signal fires; treat that as a timeout too.
      if (controller.signal.aborted) throw new AiTimeoutError();
      return value;
    } catch (caught) {
      const error = controller.signal.aborted
        ? new AiTimeoutError()
        : caught;

      if (attempt >= attempts || !isRetryableAiError(error)) {
        throw error;
      }

      const retryAfterSeconds = getRetryAfterSeconds(error);
      const retryAfterMs =
        retryAfterSeconds === undefined ? undefined : retryAfterSeconds * 1000;

      // A long Retry-After means retrying now would only burn another request.
      if (retryAfterMs !== undefined && retryAfterMs > maxRetryAfterMs) {
        throw error;
      }

      const exponential = Math.min(
        maxDelayMs,
        baseDelayMs * 2 ** (attempt - 1),
      );
      const jittered = Math.floor(random() * exponential);
      await sleep(Math.max(retryAfterMs ?? 0, jittered));
    } finally {
      clearTimeout(timer);
    }
  }

  throw new AiTimeoutError("AI request attempts exhausted.");
}

export function createGeminiClient() {
  if (typeof window !== "undefined") {
    throw new Error("The Gemini client can only be created on the server.");
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  return {
    ai: new GoogleGenAI({ apiKey }),
    model: process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL,
  };
}

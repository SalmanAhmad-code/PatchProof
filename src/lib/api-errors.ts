import { NextResponse } from "next/server";
import {
  classifyAiError,
  logSafeError,
  redactConfiguredApiKey,
  type AiErrorCode,
} from "./ai-errors";
import {
  getClientIdentifier,
  getRateLimitConfig,
  getRateLimiter,
  rateLimitHeaders,
  type RateLimitResult,
  type RateLimitScope,
} from "./rate-limit";

export const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export function errorResponse(
  message: string,
  status: number,
  {
    code = "request_error",
    retryAfterSeconds,
    headers = {},
  }: {
    code?: string;
    retryAfterSeconds?: number;
    headers?: Record<string, string>;
  } = {},
) {
  const responseHeaders: Record<string, string> = {
    ...NO_STORE_HEADERS,
    ...headers,
  };

  if (retryAfterSeconds !== undefined) {
    responseHeaders["Retry-After"] = String(retryAfterSeconds);
  }

  return NextResponse.json(
    redactConfiguredApiKey({
      error: message,
      code,
      ...(retryAfterSeconds !== undefined ? { retryAfter: retryAfterSeconds } : {}),
    }),
    { status, headers: responseHeaders },
  );
}

export async function enforceRateLimit(
  request: Request,
  scope: RateLimitScope,
): Promise<{ result: RateLimitResult } | { response: NextResponse }> {
  const config = getRateLimitConfig(scope);

  try {
    const limiter = getRateLimiter();
    const result = await limiter.check(
      `${scope}:${getClientIdentifier(request)}`,
      config.limit,
      config.windowSeconds,
    );

    if (!result.allowed) {
      return {
        response: errorResponse(
          "Too many requests. Your input was not changed. Please wait and retry.",
          429,
          {
            code: "rate_limited",
            retryAfterSeconds: result.retryAfterSeconds,
            headers: rateLimitHeaders(result),
          },
        ),
      };
    }

    return { result };
  } catch (error) {
    logSafeError("PatchProof rate limiter failed", error);
    return {
      response: errorResponse(
        "Request protection is temporarily unavailable. Your input was not changed. Please retry shortly.",
        503,
        { code: "rate_limit_unavailable" },
      ),
    };
  }
}

export function aiErrorResponse(
  error: unknown,
  fallbackMessage = "Analysis failed. Your report was not changed. Please retry shortly.",
) {
  const mapping = classifyAiError(error, fallbackMessage);
  logSafeError("PatchProof AI request failed", error);

  return errorResponse(mapping.message, mapping.status, {
    code: mapping.code satisfies AiErrorCode,
    retryAfterSeconds: mapping.retryAfterSeconds,
  });
}

export function safeJsonResponse(
  body: unknown,
  init: ResponseInit = {},
) {
  return NextResponse.json(redactConfiguredApiKey(body), init);
}

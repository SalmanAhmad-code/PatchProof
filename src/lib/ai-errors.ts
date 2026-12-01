export class AiResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiResponseError";
  }
}

export class AiTimeoutError extends Error {
  constructor(message = "AI request timed out.") {
    super(message);
    this.name = "AiTimeoutError";
  }
}

export class RateLimitUnavailableError extends Error {
  constructor(message = "Rate limit backend is unavailable.") {
    super(message);
    this.name = "RateLimitUnavailableError";
  }
}

export type AiErrorCode =
  | "ai_bad_response"
  | "ai_timeout"
  | "ai_rejected"
  | "ai_auth"
  | "ai_model_unavailable"
  | "ai_rate_limited"
  | "ai_busy"
  | "ai_unavailable"
  | "ai_error";

export type AiErrorMapping = {
  status: number;
  code: AiErrorCode;
  message: string;
  retryAfterSeconds?: number;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : null;
}

export function getErrorStatus(error: unknown): number | undefined {
  const record = asRecord(error);
  if (!record) return undefined;

  const candidates = [
    record.status,
    record.statusCode,
    asRecord(record.response)?.status,
    asRecord(record.cause)?.status,
    asRecord(record.cause)?.statusCode,
  ];

  for (const candidate of candidates) {
    const status = Number(candidate);
    if (Number.isFinite(status) && status >= 100 && status <= 599) {
      return status;
    }
  }

  return undefined;
}

export function getErrorCode(error: unknown): string | undefined {
  const record = asRecord(error);
  if (!record) return undefined;

  for (const candidate of [
    record.code,
    asRecord(record.cause)?.code,
    asRecord(record.error)?.code,
  ]) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.slice(0, 80);
    }
  }

  return undefined;
}

function readHeader(headers: unknown, name: string): string | null {
  if (!headers) return null;

  const withGet = asRecord(headers);
  if (withGet && typeof withGet.get === "function") {
    try {
      const value = (withGet.get as (key: string) => unknown)(name);
      return value === null || value === undefined ? null : String(value);
    } catch {
      return null;
    }
  }

  const record = asRecord(headers);
  if (!record) return null;

  for (const [key, value] of Object.entries(record)) {
    if (key.toLowerCase() !== name) continue;
    if (Array.isArray(value)) return value[0] === undefined ? null : String(value[0]);
    return value === null || value === undefined ? null : String(value);
  }

  return null;
}

/**
 * Read Retry-After from common provider error shapes. Returns whole seconds.
 * The value is advisory: callers must cap how long they are willing to wait.
 */
export function getRetryAfterSeconds(error: unknown): number | undefined {
  const record = asRecord(error);
  if (!record) return undefined;

  const headerSources = [
    record.headers,
    asRecord(record.response)?.headers,
    asRecord(record.cause)?.headers,
  ];

  for (const headers of headerSources) {
    const raw = readHeader(headers, "retry-after");
    if (!raw) continue;

    const numeric = Number(raw);
    if (Number.isFinite(numeric) && numeric >= 0) {
      return Math.min(86_400, Math.ceil(numeric));
    }

    const date = Date.parse(raw);
    if (Number.isFinite(date)) {
      return Math.min(
        86_400,
        Math.max(0, Math.ceil((date - Date.now()) / 1000)),
      );
    }
  }

  return undefined;
}

export function isAbortError(error: unknown): boolean {
  const record = asRecord(error);
  return (
    (error instanceof Error && error.name === "AbortError") ||
    record?.code === "ABORT_ERR"
  );
}

const NETWORK_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ECONNABORTED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ETIMEDOUT",
  "EPIPE",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_SOCKET",
]);

export function isNetworkError(error: unknown): boolean {
  if (isAbortError(error)) return true;

  const code = getErrorCode(error)?.toUpperCase();
  if (code && NETWORK_CODES.has(code)) return true;

  const messages: string[] = [];
  if (error instanceof Error) messages.push(error.message);
  const cause = asRecord(asRecord(error)?.cause);
  if (cause && typeof cause.message === "string") messages.push(cause.message);

  return messages.some((message) =>
    /fetch failed|network|socket hang up|connection (?:reset|refused)|timed out|timeout/i.test(
      message,
    ),
  );
}

export function classifyAiError(
  error: unknown,
  fallbackMessage = "Analysis failed. Your report was not changed. Please retry shortly.",
): AiErrorMapping {
  const retryAfterSeconds = getRetryAfterSeconds(error);

  if (error instanceof AiResponseError) {
    return {
      status: 502,
      code: "ai_bad_response",
      message:
        "The AI returned an unreadable response. Your report was not changed. Please retry.",
    };
  }

  if (error instanceof AiTimeoutError || isAbortError(error)) {
    return {
      status: 504,
      code: "ai_timeout",
      message:
        "The AI service took too long to respond. Your report was not changed. Please retry.",
    };
  }

  const status = getErrorStatus(error);

  if (status === 400) {
    return {
      status: 502,
      code: "ai_rejected",
      message:
        "The AI service could not process this request. Your report was not changed. Please shorten or rephrase it and retry.",
    };
  }

  if (status === 401 || status === 403) {
    return {
      status: 503,
      code: "ai_auth",
      message:
        "The AI service is not configured correctly. Please contact the site owner.",
    };
  }

  if (status === 404) {
    return {
      status: 503,
      code: "ai_model_unavailable",
      message:
        "The configured AI model is unavailable. Please contact the site owner.",
    };
  }

  if (status === 429) {
    return {
      status: 429,
      code: "ai_rate_limited",
      message:
        "AI request limit reached. Your report was not changed. Please wait and retry.",
      retryAfterSeconds,
    };
  }

  if (status === 503) {
    return {
      status: 503,
      code: "ai_busy",
      message:
        "The AI service is temporarily busy. Your report was not changed. Please retry shortly.",
      retryAfterSeconds,
    };
  }

  if (status === 408) {
    return {
      status: 504,
      code: "ai_timeout",
      message:
        "The AI service took too long to respond. Your report was not changed. Please retry.",
    };
  }

  if (
    status === 500 ||
    status === 502 ||
    status === 504 ||
    isNetworkError(error)
  ) {
    return {
      status: 502,
      code: "ai_unavailable",
      message:
        "The AI service had a temporary problem. Your report was not changed. Please retry.",
    };
  }

  return {
    status: 502,
    code: "ai_error",
    message: fallbackMessage,
  };
}

function redactSecrets(value: string, secret?: string) {
  let redacted = value;

  if (secret) {
    redacted = redacted.split(secret).join("[redacted]");
  }

  return redacted
    .replace(
      /((?:api[_-]?key|key|token|secret|authorization)\s*[=:]\s*)([^\s&,;]+)/gi,
      "$1[redacted]",
    )
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1[redacted]")
    .replace(/([?&](?:key|api_key|access_token)=)[^&\s]+/gi, "$1[redacted]");
}

export function redactConfiguredApiKey(value: unknown): unknown {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return value;
  const secret = apiKey;

  function redact(value: unknown): unknown {
    if (typeof value === "string") {
      return value.split(secret).join("[redacted]");
    }

    if (Array.isArray(value)) {
      return value.map(redact);
    }

    if (typeof value === "object" && value !== null) {
      const result: Record<string, unknown> = {};
      for (const [key, nestedValue] of Object.entries(value)) {
        result[key.split(secret).join("[redacted]")] = redact(nestedValue);
      }
      return result;
    }

    return value;
  }

  return redact(value);
}

/**
 * Log bounded error metadata only. Never log messages, request bodies, prompts,
 * provider payloads, headers, or raw error objects.
 */
export function logSafeError(context: string, error: unknown) {
  const status = getErrorStatus(error);
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const name = error instanceof Error ? error.name : typeof error;
  const code = getErrorCode(error);

  console.error(context, {
    name: redactSecrets(name, apiKey).slice(0, 80),
    status,
    ...(code ? { code: redactSecrets(code, apiKey).slice(0, 80) } : {}),
  });
}

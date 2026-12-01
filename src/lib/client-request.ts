export class ClientRequestError extends Error {
  readonly status: number;
  readonly retryAfterSeconds?: number;

  constructor(message: string, status: number, retryAfterSeconds?: number) {
    super(message);
    this.name = "ClientRequestError";
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

type ApiErrorPayload = {
  error?: unknown;
  retryAfter?: unknown;
};

export type FetchLike = (
  input: string,
  init: RequestInit,
) => Promise<Response>;

export function parseRetryAfter(value: string | null) {
  if (!value) return undefined;
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 0
    ? Math.ceil(seconds)
    : undefined;
}

/**
 * POST JSON and turn every failure mode into a message that is safe to show.
 * The browser never receives provider internals: the route already maps them
 * to a safe error body.
 */
export async function postJson<T>(
  url: string,
  body: unknown,
  {
    fetchImpl = globalThis.fetch,
    timeoutMs = 90_000,
  }: { fetchImpl?: FetchLike; timeoutMs?: number } = {},
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const data = (await response.json().catch(() => null)) as
      | (T & ApiErrorPayload)
      | null;

    if (!response.ok) {
      const message =
        typeof data?.error === "string" && data.error.trim()
          ? data.error
          : `Request failed with status ${response.status}.`;
      const retryAfterSeconds =
        typeof data?.retryAfter === "number"
          ? Math.ceil(data.retryAfter)
          : parseRetryAfter(response.headers.get("retry-after"));

      throw new ClientRequestError(
        message,
        response.status,
        retryAfterSeconds,
      );
    }

    if (!data || typeof data !== "object") {
      throw new Error("The server returned an empty or unreadable response.");
    }

    return data;
  } finally {
    clearTimeout(timer);
  }
}

export function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof ClientRequestError) {
    const retryAfter = error.retryAfterSeconds;
    const retryHint =
      retryAfter && retryAfter > 0
        ? ` Try again in ${retryAfter} second${retryAfter === 1 ? "" : "s"}.`
        : "";
    return `${error.message}${retryHint}`;
  }

  if (error instanceof DOMException && error.name === "AbortError") {
    return "The request timed out. Your input is unchanged. Please retry.";
  }

  if (error instanceof TypeError) {
    return "Network error. Your input is unchanged. Please retry.";
  }

  return error instanceof Error ? error.message : fallback;
}

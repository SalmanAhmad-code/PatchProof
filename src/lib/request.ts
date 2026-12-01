export class RequestBodyError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "RequestBodyError";
    this.status = status;
    this.code = code;
  }
}

export function isJsonContentType(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  return /^application\/json(?:\s*;|$)/i.test(contentType);
}

/**
 * Read and parse a JSON request without buffering more than maxBytes. The
 * Content-Length check is advisory; the streaming byte count is authoritative
 * because headers can be absent or incorrect.
 */
export async function readJsonBody(
  request: Request,
  maxBytes: number,
): Promise<unknown> {
  if (!isJsonContentType(request)) {
    throw new RequestBodyError(
      415,
      "unsupported_media_type",
      "Send the report as an application/json request.",
    );
  }

  const declaredLength = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new RequestBodyError(
      413,
      "payload_too_large",
      "Request body is too large.",
    );
  }

  if (!request.body) {
    throw new RequestBodyError(400, "empty_body", "Request body is empty.");
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new RequestBodyError(
          413,
          "payload_too_large",
          "Request body is too large.",
        );
      }

      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // The stream may already be cancelled; the size error above is the
      // actionable failure.
    }
  }

  if (total === 0) {
    throw new RequestBodyError(400, "empty_body", "Request body is empty.");
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new RequestBodyError(
      400,
      "invalid_encoding",
      "Request body must be valid UTF-8 JSON.",
    );
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new RequestBodyError(400, "invalid_json", "Invalid JSON request.");
  }
}

export type ChecklistState = Record<string, boolean>;

export const NOT_PROVIDED = "_Not provided._";

export function normalizeNewlines(value: string) {
  return value.replace(/\r\n?/g, "\n");
}

export function toSingleLine(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

/**
 * Escape text so GitHub renders it literally instead of interpreting it as
 * Markdown or HTML. Angle brackets and ampersands become entities; the
 * remaining CommonMark punctuation is backslash-escaped.
 */
export function escapeInlineMarkdown(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/([`*_[\]{}#|~])/g, "\\$1");
}

function defuseBlockLine(line: string) {
  const escaped = escapeInlineMarkdown(line);

  if (/^\s*(?:-{3,}|={3,})\s*$/.test(escaped)) {
    return `\\${escaped}`;
  }

  return escaped
    .replace(/^(\s*)([-+])(\s+)/, "$1\\$2$3")
    .replace(/^(\s*)(\d+)([.)])(\s+)/, "$1$2\\$3$4");
}

/**
 * Format multi-line prose. Each line is escaped independently and block
 * markers that survive inline escaping (lists, thematic breaks) are defused.
 */
export function formatMarkdownText(value: string) {
  const normalized = normalizeNewlines(value).trim();
  if (!normalized) return "";

  return normalized.split("\n").map(defuseBlockLine).join("\n");
}

/**
 * Wrap untrusted text in a fenced code block whose fence is longer than any
 * backtick run in the text, so logs containing ``` cannot break out.
 */
export function toMarkdownCodeBlock(value: string, language = "") {
  const normalized = normalizeNewlines(value)
    .replace(/[ \t]+$/gm, "")
    .replace(/\s+$/, "");
  if (!normalized) return "";

  const longestRun = Math.max(
    0,
    ...(normalized.match(/`+/g) ?? []).map((run) => run.length),
  );
  const fence = "`".repeat(Math.max(3, longestRun + 1));
  const label = language.replace(/[^a-z0-9+-]/gi, "").slice(0, 20);

  return `${fence}${label}\n${normalized}\n${fence}`;
}

/**
 * Heuristic: only fence content that looks like a log or stack trace. Ordinary
 * multi-paragraph prose stays prose so it remains readable.
 */
export function looksLikeLog(value: string) {
  const normalized = normalizeNewlines(value).trim();
  if (!normalized.includes("\n")) return false;

  return /(^|\n)\s*(?:at\s+\S+|Caused by:|Traceback\b|(?:[A-Za-z_$][\w.$]*)?(?:Error|Exception)\b|HTTP\/\d|(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+\S+|\d{3}\s+\S+|\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2})/.test(
    normalized,
  );
}

/**
 * Use a fenced block for log-like content or text that already contains a
 * fence, and escaped inline prose for everything else.
 */
export function formatMarkdownValue(value: string) {
  const normalized = normalizeNewlines(value).trim();
  if (!normalized) return "";

  if (/```/.test(normalized) || looksLikeLog(normalized)) {
    return toMarkdownCodeBlock(normalized);
  }

  return formatMarkdownText(normalized);
}

export function formatMarkdownValueOrFallback(value: string) {
  return formatMarkdownValue(value) || NOT_PROVIDED;
}

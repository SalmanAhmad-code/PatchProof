import {
  NOT_PROVIDED,
  formatMarkdownText,
  formatMarkdownValue,
  type ChecklistState,
} from "./markdown-format";
import type { Analysis } from "./schemas";

export type { ChecklistState } from "./markdown-format";

const WINDOWS_RESERVED_NAMES =
  /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

function stepLabel(evidenceLevel: "confirmed" | "suggested") {
  return evidenceLevel === "confirmed" ? "user-reported" : "AI-suggested";
}

export function toChecklistMarkdown(
  data: Analysis,
  checked: ChecklistState = {},
) {
  if (data.testChecklist.length === 0) {
    return "## Suggested test checklist\n\n_No suggested checks were generated._";
  }

  return [
    "## Suggested test checklist",
    "_These are suggested checks. PatchProof did not run them. [x] means you marked the item as checked._",
    "",
    ...data.testChecklist.map(
      (item) =>
        `- [${checked[item.test] ? "x" : " "}] ${formatMarkdownText(item.test)} — Expected: ${formatMarkdownText(item.expectedResult)}`,
    ),
  ].join("\n");
}

export function toReproductionStepsMarkdown(data: Analysis) {
  if (data.reproductionSteps.length === 0) {
    return "## Suggested reproduction steps\n\n_No reproduction steps were generated._";
  }

  return [
    "## Suggested reproduction steps",
    "_No step was executed or verified. user-reported = reported by you; AI-suggested = inferred by the model._",
    "",
    ...data.reproductionSteps.map((step, index) => {
      const value = formatMarkdownValue(step.instruction);
      const label = stepLabel(step.evidenceLevel);

      if (!value) return `${index + 1}. ${NOT_PROVIDED} *(${label})*`;

      return `${index + 1}. ${value} *(${label})*`;
    }),
  ].join("\n");
}

/**
 * Produce a downloadable filename that is safe on Windows, macOS, and Linux:
 * ASCII-only, no path separators or leading dots, bounded length, and never a
 * reserved Windows device name.
 */
export function toReportFilename(title: string) {
  const maxSlugLength = 60;
  const rawSlug = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  let slug = rawSlug.slice(0, maxSlugLength).replace(/-+$/g, "");

  if (rawSlug.length > maxSlugLength) {
    const lastHyphen = slug.lastIndexOf("-");
    if (lastHyphen > 0) slug = slug.slice(0, lastHyphen);
  }

  const safe =
    slug.length > 0 && !WINDOWS_RESERVED_NAMES.test(slug)
      ? slug
      : "patchproof-report";

  return `${safe}.md`;
}

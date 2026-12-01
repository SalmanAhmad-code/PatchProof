import {
  NOT_PROVIDED,
  escapeInlineMarkdown,
  formatMarkdownText,
  formatMarkdownValue,
  formatMarkdownValueOrFallback,
  toSingleLine,
  type ChecklistState,
} from "./markdown-format";
import type { RefinementQuestionId } from "./refinement-types";
import type { Analysis } from "./schemas";

const STEP_LABELS = {
  confirmed: "user-reported",
  suggested: "AI-suggested",
} as const;

function factsFor(data: Analysis, id: RefinementQuestionId) {
  return data.refinementFacts
    .filter((fact) => fact.questionId === id)
    .map((fact) => fact.statement);
}

function joinParts(parts: string[]) {
  return parts.map((part) => part.trim()).filter(Boolean).join("\n\n");
}

function indentBlock(block: string, spaces: number) {
  const pad = " ".repeat(spaces);
  return block
    .split("\n")
    .map((line) => (line.length > 0 ? `${pad}${line}` : line))
    .join("\n");
}

function renderLabelledItem(statement: string, label: string) {
  const value = formatMarkdownValue(statement);
  if (!value) return null;

  const safeLabel = escapeInlineMarkdown(label);
  if (value.startsWith("```")) {
    return `- Source: ${safeLabel}\n${indentBlock(value, 2)}`;
  }

  return `- ${value} (${safeLabel})`;
}

function renderFacts(
  facts: Array<{ statement: string; label: string }>,
): string[] {
  if (facts.length === 0) return [NOT_PROVIDED];

  const rendered = facts
    .map((fact) => renderLabelledItem(fact.statement, fact.label))
    .filter((item): item is string => item !== null);

  return rendered.length > 0 ? rendered : [NOT_PROVIDED];
}

function renderSteps(data: Analysis) {
  if (data.reproductionSteps.length === 0) return [NOT_PROVIDED];

  return data.reproductionSteps.map((step, index) => {
    const value = formatMarkdownValue(step.instruction);
    const label = STEP_LABELS[step.evidenceLevel];

    if (!value) return `${index + 1}. ${NOT_PROVIDED} *(${label})*`;
    if (value.startsWith("```")) {
      return `${index + 1}. *(${label})*\n\n${indentBlock(value, 3)}`;
    }

    return `${index + 1}. ${value} *(${label})*`;
  });
}

function renderChecklist(data: Analysis, checkedTests: ChecklistState) {
  if (data.testChecklist.length === 0) return [NOT_PROVIDED];

  return data.testChecklist.map((item) => {
    const mark = checkedTests[item.test] ? "x" : " ";
    return `- [${mark}] ${formatMarkdownText(item.test)} — Expected: ${formatMarkdownText(item.expectedResult)}`;
  });
}

function toBlockquote(value: string) {
  const formatted = formatMarkdownValueOrFallback(value);
  return formatted
    .split("\n")
    .map((line) => (line.length > 0 ? `> ${line}` : ">"))
    .join("\n");
}

function titleCase(value: string) {
  return value.length > 0
    ? `${value.charAt(0).toUpperCase()}${value.slice(1)}`
    : value;
}

export function toMarkdown(
  data: Analysis,
  checkedTests: ChecklistState = {},
) {
  const title =
    escapeInlineMarkdown(toSingleLine(data.title)) || "PatchProof report";

  const expected = joinParts([
    data.originalInput?.expected ?? "",
    ...factsFor(data, "expected-behavior"),
  ]);
  const actual = joinParts([
    data.originalInput?.description ?? "",
    ...factsFor(data, "actual-behavior"),
  ]);
  const environment = joinParts([
    data.originalInput?.environment ?? "",
    ...factsFor(data, "environment"),
  ]);
  const readinessExplanation = formatMarkdownValue(
    data.readiness.explanation,
  );

  const sections: string[] = [
    `# ${title}`,
    "",
    "## Summary",
    formatMarkdownValueOrFallback(data.summary),
    "",
    "## Expected vs actual behavior",
    "_Both are user-reported. Neither is a verified test result._",
    "",
    "### Expected behavior",
    formatMarkdownValueOrFallback(expected),
    "",
    "### Actual behavior",
    formatMarkdownValueOrFallback(actual),
    "",
    "## Environment",
    "_User-provided; not independently verified._",
    "",
    formatMarkdownValueOrFallback(environment),
    "",
    "## User-reported facts (original input)",
    "_Extracted from your original input; not independently verified._",
    "",
    ...renderFacts(
      data.confirmedFacts.map((fact) => ({
        statement: fact.statement,
        label: fact.sourceField,
      })),
    ),
    "",
  ];

  if (data.refinementFacts.length > 0) {
    sections.push(
      "## Details you added during refinement",
      "_Provided by you; not independently verified. Only these user-provided details and the original input affect the readiness score._",
      "",
      ...renderFacts(
        data.refinementFacts.map((fact) => ({
          statement: fact.statement,
          label: fact.questionId,
        })),
      ),
      "",
    );
  }

  sections.push(
    "## Suggested reproduction steps",
    "_No step was executed or verified. user-reported = reported by you; AI-suggested = inferred by the model._",
    "",
    ...renderSteps(data),
    "",
    "## Missing information",
    ...(data.missingInformation.length === 0
      ? [NOT_PROVIDED]
      : data.missingInformation.map(
          (item) =>
            `- **${escapeInlineMarkdown(titleCase(item.priority))}:** ${formatMarkdownText(item.question)} — ${formatMarkdownText(item.reason)}`,
        )),
    "",
    "## Unverified possible causes (AI hypotheses)",
    "_These are model hypotheses, not facts confirmed by you or by testing._",
    "",
    ...(data.possibleCauses.length === 0
      ? [NOT_PROVIDED]
      : data.possibleCauses.map(
          (cause) =>
            `- ${formatMarkdownText(cause.hypothesis)} — Verify: ${formatMarkdownText(cause.verificationMethod)}`,
        )),
    "",
    "## Suggested test checklist",
    "_These are suggested checks. PatchProof did not run them. [x] means you marked the item as checked._",
    "",
    ...renderChecklist(data, checkedTests),
    "",
    "## Report readiness",
    `**${data.readiness.score}/100 — ${escapeInlineMarkdown(data.readiness.statusLabel)}**`,
    "",
    formatMarkdownValue(data.readiness.explanation)
      ? `_${readinessExplanation}_`
      : NOT_PROVIDED,
    "",
    ...data.readiness.categories.map(
      (category) =>
        `- **${formatMarkdownText(category.label)}:** ${category.points}/${category.maxPoints} — ${formatMarkdownText(category.reason)}`,
    ),
    "",
  );

  if (data.refinementFacts.length > 0) {
    sections.push(
      `**Readiness includes ${data.refinementFacts.length} detail${data.refinementFacts.length === 1 ? "" : "s"} you added during refinement. AI output is not scored.**`,
      "",
    );
  }

  sections.push(
    `**Completeness:** ${data.completeness.score}/100 (heuristic)`,
    "",
    toBlockquote(data.disclaimer),
  );

  return sections.join("\n");
}

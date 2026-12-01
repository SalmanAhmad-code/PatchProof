"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { toMarkdown } from "@/lib/markdown";
import type {
  RefinementQuestion,
  RefinementQuestionId,
} from "@/lib/refinement-types";
import {
  toChecklistMarkdown,
  toReproductionStepsMarkdown,
  toReportFilename,
  type ChecklistState,
} from "@/lib/report-export";
import type { Analysis } from "@/lib/schemas";
import type { ReportReadiness } from "@/lib/scoring";

export type RefinementPanelProps = {
  questions: RefinementQuestion[];
  answers: Record<string, string>;
  onAnswer: (questionId: RefinementQuestionId, value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onSkipAll: () => void;
  onRetry: () => void;
  canRetry: boolean;
  onToggle: () => void;
  refining: boolean;
  error: string;
  notice: string;
  open: boolean;
  answeredCount: number;
};

type ReportDashboardProps = {
  result: Analysis;
  checkedTests: ChecklistState;
  onToggleTest: (test: string) => void;
  onOpenRefinement: () => void;
  refinement: RefinementPanelProps;
};

type Tone = "neutral" | "blue" | "emerald" | "amber" | "purple" | "cyan";

const toneClasses: Record<Tone, string> = {
  neutral: "border-white/10 bg-white/[.03]",
  blue: "border-blue-400/20 bg-blue-500/[.035]",
  emerald: "border-emerald-400/20 bg-emerald-500/[.035]",
  amber: "border-amber-400/20 bg-amber-500/[.035]",
  purple: "border-purple-400/20 bg-purple-500/[.035]",
  cyan: "border-cyan-400/20 bg-cyan-500/[.035]",
};

const badgeClasses: Record<Tone, string> = {
  neutral: "border-white/15 bg-white/5 text-slate-300",
  blue: "border-blue-400/30 bg-blue-500/10 text-blue-200",
  emerald: "border-emerald-400/30 bg-emerald-500/10 text-emerald-200",
  amber: "border-amber-400/30 bg-amber-500/10 text-amber-200",
  purple: "border-purple-400/30 bg-purple-500/10 text-purple-200",
  cyan: "border-cyan-400/30 bg-cyan-500/10 text-cyan-200",
};

const SOURCE_LABELS: Record<
  Analysis["confirmedFacts"][number]["sourceField"],
  string
> = {
  description: "Original description",
  expected: "Expected behavior",
  environment: "Environment",
};

const LEGEND: { tone: Tone; label: string; description: string }[] = [
  {
    tone: "emerald",
    label: "User-reported",
    description:
      "Comes from your input or your refinement answers. Not independently verified.",
  },
  {
    tone: "blue",
    label: "Added by you",
    description:
      "Provided during refinement. These details count toward the readiness score.",
  },
  {
    tone: "amber",
    label: "AI-identified",
    description:
      "Model-generated gaps or suggestions. Not verified facts or test results.",
  },
  {
    tone: "purple",
    label: "Unverified",
    description:
      "A hypothesis to investigate. Not a confirmed cause or a fix.",
  },
];

function factsFor(result: Analysis, ids: RefinementQuestionId[]) {
  return result.refinementFacts
    .filter((fact) => ids.includes(fact.questionId))
    .map((fact) => fact.statement);
}

export function ReportDashboard({
  result,
  checkedTests,
  onToggleTest,
  onOpenRefinement,
  refinement,
}: ReportDashboardProps) {
  const [copied, setCopied] = useState<string | null>(null);
  const [copyError, setCopyError] = useState("");
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, []);

  async function copy(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setCopyError("");
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(null), 2200);
    } catch {
      setCopyError(
        "Clipboard access failed. Open “Preview Markdown” and copy the text manually, or use Download .md.",
      );
    }
  }

  function download() {
    const blob = new Blob([markdown], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = toReportFilename(result.title);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const canRefine = refinement.questions.length > 0;
  const refineAction = canRefine ? onOpenRefinement : undefined;

  const expectedFacts = factsFor(result, ["expected-behavior"]);
  const actualFacts = factsFor(result, ["actual-behavior"]);
  const environmentFacts = factsFor(result, ["environment"]);
  const evidenceFacts = factsFor(result, ["evidence"]);
  const contextFacts = factsFor(result, [
    "problem-context",
    "reproduction-details",
  ]);
  const evidenceCategory = result.readiness.categories.find(
    (category) => category.id === "evidence",
  );

  const expectedOriginal = result.originalInput?.expected.trim() ?? "";
  const environmentOriginal = result.originalInput?.environment.trim() ?? "";
  const description = result.originalInput?.description.trim() ?? "";
  const markdown = toMarkdown(result, checkedTests);

  return (
    <section className="mt-10 space-y-6">
      <p className="sr-only" role="status" aria-live="polite">
        {copied ? `${copied} copied to clipboard.` : ""}
      </p>

      {copyError && (
        <p
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200"
        >
          {copyError}
        </p>
      )}

      <ReportOverview
        result={result}
        copied={copied === "report"}
        onCopyReport={() => copy("report", markdown)}
      />

      <ReadinessCard
        readiness={result.readiness}
        refinementFactCount={result.refinementFacts.length}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-6">
          <FactsCard
            facts={result.confirmedFacts}
            onOpenRefinement={refineAction}
          />

          <BehaviorCard
            expectedOriginal={expectedOriginal}
            expectedFacts={expectedFacts}
            description={description}
            actualFacts={actualFacts}
            onOpenRefinement={refineAction}
          />

          <MissingInformationCard
            items={result.missingInformation}
            onOpenRefinement={refineAction}
          />

          <RefinementPanel {...refinement} />

          <ReproductionStepsCard
            steps={result.reproductionSteps}
            copied={copied === "steps"}
            onCopy={() =>
              copy("steps", toReproductionStepsMarkdown(result))
            }
          />

          <EnvironmentEvidenceCard
            environmentOriginal={environmentOriginal}
            environmentFacts={environmentFacts}
            evidenceFacts={evidenceFacts}
            evidenceScore={evidenceCategory?.points ?? 0}
            evidenceReason={evidenceCategory?.reason ?? ""}
            onOpenRefinement={refineAction}
          />

          {contextFacts.length > 0 && (
            <AdditionalContextCard facts={contextFacts} />
          )}

          <HypothesesCard causes={result.possibleCauses} />

          <TestChecklistCard
            items={result.testChecklist}
            checked={checkedTests}
            onToggle={onToggleTest}
            copied={copied === "checklist"}
            onCopy={() => copy("checklist", toChecklistMarkdown(result, checkedTests))}
          />
        </div>

        <aside className="space-y-6 lg:sticky lg:top-6 lg:self-start">
          <ExportCard
            copied={copied}
            markdown={markdown}
            filename={toReportFilename(result.title)}
            onCopyReport={() => copy("report", markdown)}
            onCopyChecklist={() =>
              copy("checklist", toChecklistMarkdown(result, checkedTests))
            }
            onCopySteps={() =>
              copy("steps", toReproductionStepsMarkdown(result))
            }
            onDownload={download}
          />
          <LegendCard />
          <NotesCard disclaimer={result.disclaimer} />
        </aside>
      </div>
    </section>
  );
}

function ReportOverview({
  result,
  copied,
  onCopyReport,
}: {
  result: Analysis;
  copied: boolean;
  onCopyReport: () => void;
}) {
  return (
    <header className="rounded-2xl border border-white/10 bg-gradient-to-br from-white/[.07] to-white/[.02] p-5 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[.18em] text-blue-300">
            Analysis result
          </p>
          <h2 className="mt-2 break-words text-2xl font-bold tracking-tight sm:text-3xl">
            {result.title}
          </h2>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-300 sm:text-base">
            {result.summary}
          </p>
        </div>
        <div className="flex flex-col items-start gap-3 sm:items-end">
          <StatusBadge status={result.status} />
          <CopyButton
            label="Copy Markdown"
            copied={copied}
            onClick={onCopyReport}
            ariaLabel="Copy the full report as Markdown"
          />
        </div>
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Confirmed facts" value={result.confirmedFacts.length} />
        <Stat label="Missing details" value={result.missingInformation.length} />
        <Stat label="Suggested steps" value={result.reproductionSteps.length} />
        <Stat label="Test checks" value={result.testChecklist.length} />
      </dl>
    </header>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-white/10 bg-[#0b1323]/70 p-3">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
        {label}
      </dt>
      <dd className="mt-1 text-xl font-semibold tabular-nums text-white">
        {value}
      </dd>
    </div>
  );
}

function StatusBadge({ status }: { status: Analysis["status"] }) {
  const ready = status === "ready_for_testing";

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${
        ready
          ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
          : "border-amber-400/30 bg-amber-500/10 text-amber-200"
      }`}
    >
      <span
        className={`size-1.5 rounded-full ${ready ? "bg-emerald-400" : "bg-amber-400"}`}
        aria-hidden="true"
      />
      {ready ? "Ready for testing" : "Needs information"}
    </span>
  );
}

function ReadinessCard({
  readiness,
  refinementFactCount,
}: {
  readiness: ReportReadiness;
  refinementFactCount: number;
}) {
  return (
    <section
      aria-labelledby="readiness-heading"
      className="rounded-2xl border border-blue-400/20 bg-blue-500/[.04] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[.18em] text-blue-300">
            Report readiness
          </p>
          <h3 id="readiness-heading" className="mt-2 text-lg font-semibold">
            {readiness.statusLabel}
          </h3>
          <p className="mt-1 text-sm text-slate-300">{readiness.statusSummary}</p>
        </div>
        <p className="text-4xl font-bold tabular-nums text-blue-200">
          {readiness.score}
          <span className="text-base font-medium text-slate-400">/100</span>
        </p>
      </div>

      <div
        role="progressbar"
        aria-label="Report readiness score"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={readiness.score}
        aria-valuetext={`${readiness.score} out of 100`}
        className="mt-5 h-2.5 overflow-hidden rounded-full bg-slate-700"
      >
        <div
          className="h-full rounded-full bg-blue-500"
          style={{ width: `${readiness.score}%` }}
        />
      </div>

      <p className="mt-3 text-xs leading-5 text-slate-400">
        {readiness.explanation}
      </p>
      {refinementFactCount > 0 && (
        <p className="mt-2 text-xs leading-5 text-slate-400">
          Includes {refinementFactCount} detail
          {refinementFactCount === 1 ? "" : "s"} you added during refinement.
          AI output is not scored.
        </p>
      )}

      <details className="mt-5 rounded-xl border border-white/10 bg-[#0b1323]/60 p-4">
        <summary className="cursor-pointer text-sm font-semibold text-slate-200">
          Score breakdown
        </summary>
        <ul
          className="mt-4 space-y-3"
          aria-label="Report readiness score breakdown"
        >
          {readiness.categories.map((category) => (
            <li key={category.id}>
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="font-medium text-slate-200">
                  {category.label}
                </span>
                <span className="tabular-nums text-slate-300">
                  {category.points}/{category.maxPoints}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label={`${category.label} score`}
                aria-valuemin={0}
                aria-valuemax={category.maxPoints}
                aria-valuenow={category.points}
                aria-valuetext={`${category.points} out of ${category.maxPoints}`}
                className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-700"
              >
                <div
                  className="h-full rounded-full bg-blue-400"
                  style={{
                    width: `${(category.points / category.maxPoints) * 100}%`,
                  }}
                />
              </div>
              <p className="mt-1.5 text-xs leading-5 text-slate-400">
                {category.reason}
              </p>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

function SectionCard({
  id,
  eyebrow,
  title,
  badge,
  description,
  tone = "neutral",
  actions,
  busy,
  children,
}: {
  id: string;
  eyebrow?: string;
  title: string;
  badge?: ReactNode;
  description?: string;
  tone?: Tone;
  actions?: ReactNode;
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      aria-busy={busy}
      className={`rounded-2xl border p-5 sm:p-6 ${toneClasses[tone]}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {eyebrow && (
            <p className="text-[11px] font-semibold uppercase tracking-[.18em] text-slate-400">
              {eyebrow}
            </p>
          )}
          <h3 id={`${id}-heading`} className="mt-1 text-lg font-semibold">
            {title}
          </h3>
          {description && (
            <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-400">
              {description}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {badge}
          {actions}
        </div>
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  return (
    <span
      className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold ${badgeClasses[tone]}`}
    >
      {children}
    </span>
  );
}

function PriorityBadge({ priority }: { priority: "high" | "medium" | "low" }) {
  const tone: Tone =
    priority === "high" ? "amber" : priority === "medium" ? "blue" : "neutral";
  return <Badge tone={tone}>{priority} priority</Badge>;
}

function CopyButton({
  label,
  copied,
  onClick,
  ariaLabel,
}: {
  label: string;
  copied: boolean;
  onClick: () => void;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel ?? label}
      className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
    >
      {copied ? "Copied" : label}
    </button>
  );
}

function EmptyState({
  message,
  action,
}: {
  message: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-white/15 bg-white/[.02] p-4">
      <p className="text-sm leading-6 text-slate-400">{message}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

function AddDetailsButton({
  label,
  onClick,
}: {
  label: string;
  onClick?: () => void;
}) {
  if (!onClick) return null;

  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-lg border border-blue-400/40 px-3 py-1.5 text-xs font-semibold text-blue-200 transition hover:bg-blue-500/10"
    >
      {label}
    </button>
  );
}

function FactsCard({
  facts,
  onOpenRefinement,
}: {
  facts: Analysis["confirmedFacts"];
  onOpenRefinement?: () => void;
}) {
  return (
    <SectionCard
      id="confirmed-facts"
      eyebrow="What you reported"
      title="Confirmed facts"
      badge={<Badge tone="emerald">User-reported</Badge>}
      description="Extracted from your original input. These facts are not independently verified."
      tone="emerald"
    >
      {facts.length > 0 ? (
        <ul className="space-y-3">
          {facts.map((fact, index) => (
            <li
              key={`${fact.statement}-${index}`}
              className="rounded-xl border border-emerald-400/15 bg-[#0b1323]/60 p-4"
            >
              <p className="break-words text-sm leading-6 text-slate-100">
                {fact.statement}
              </p>
              <p className="mt-1.5 text-[11px] uppercase tracking-wide text-emerald-300/80">
                Source: {SOURCE_LABELS[fact.sourceField]}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          message="No confirmed facts were extracted from your input."
          action={
            <AddDetailsButton
              label="Add details"
              onClick={onOpenRefinement}
            />
          }
        />
      )}
    </SectionCard>
  );
}

function BehaviorCard({
  expectedOriginal,
  expectedFacts,
  description,
  actualFacts,
  onOpenRefinement,
}: {
  expectedOriginal: string;
  expectedFacts: string[];
  description: string;
  actualFacts: string[];
  onOpenRefinement?: () => void;
}) {
  const hasExpected = expectedOriginal.length > 0 || expectedFacts.length > 0;
  const hasActual = description.length > 0 || actualFacts.length > 0;

  return (
    <SectionCard
      id="behavior"
      eyebrow="What you expected vs what happened"
      title="Expected vs actual behavior"
      description="Both columns are user-reported. Neither is a verified test result."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-emerald-400/15 bg-emerald-500/[.03] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-emerald-100">Expected</h4>
            <Badge tone="emerald">User-reported</Badge>
          </div>
          {expectedOriginal && (
            <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-200">
              {expectedOriginal}
            </p>
          )}
          {expectedFacts.length > 0 && (
            <ul className="mt-3 space-y-2">
              {expectedFacts.map((fact, index) => (
                <li
                  key={`${fact}-${index}`}
                  className="break-words text-sm leading-6 text-slate-200"
                >
                  • {fact}
                </li>
              ))}
            </ul>
          )}
          {!hasExpected && (
            <div className="mt-3">
              <EmptyState
                message="Expected behavior was not provided."
                action={
                  <AddDetailsButton
                    label="Add expected behavior"
                    onClick={onOpenRefinement}
                  />
                }
              />
            </div>
          )}
        </div>

        <div className="rounded-xl border border-blue-400/15 bg-blue-500/[.03] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-blue-100">Actual</h4>
            <Badge tone="blue">User-reported</Badge>
          </div>
          {description && (
            <div className="mt-3">
              <p className="text-[11px] uppercase tracking-wide text-slate-400">
                From your original description
              </p>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-200">
                {description}
              </p>
            </div>
          )}
          {actualFacts.length > 0 && (
            <div className="mt-3">
              <p className="text-[11px] uppercase tracking-wide text-slate-400">
                Added during refinement
              </p>
              <ul className="mt-1 space-y-2">
                {actualFacts.map((fact, index) => (
                  <li
                    key={`${fact}-${index}`}
                    className="break-words text-sm leading-6 text-slate-200"
                  >
                    • {fact}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!hasActual && (
            <div className="mt-3">
              <EmptyState message="No original description is available in this report." />
            </div>
          )}
        </div>
      </div>
    </SectionCard>
  );
}

function MissingInformationCard({
  items,
  onOpenRefinement,
}: {
  items: Analysis["missingInformation"];
  onOpenRefinement?: () => void;
}) {
  const priorityOrder = { high: 0, medium: 1, low: 2 } as const;
  const sortedItems = [...items].sort(
    (a, b) => priorityOrder[a.priority] - priorityOrder[b.priority],
  );

  return (
    <SectionCard
      id="missing-information"
      eyebrow="Gaps to close"
      title="Missing information"
      badge={<Badge tone="amber">AI-identified</Badge>}
      description="Model-generated questions about information that is still missing. They are not verified facts or test results."
      tone="amber"
    >
      {items.length > 0 ? (
        <ul className="space-y-3">
          {sortedItems.map((item, index) => (
            <li
              key={`${item.question}-${index}`}
              className="rounded-xl border border-amber-400/15 bg-[#0b1323]/60 p-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <PriorityBadge priority={item.priority} />
                <p className="min-w-0 break-words text-sm font-medium leading-6 text-slate-100">
                  {item.question}
                </p>
              </div>
              <p className="mt-2 break-words text-xs leading-5 text-slate-400">
                {item.reason}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          message="No missing information was identified by the model."
          action={
            <AddDetailsButton
              label="Add details anyway"
              onClick={onOpenRefinement}
            />
          }
        />
      )}
    </SectionCard>
  );
}

function ReproductionStepsCard({
  steps,
  copied,
  onCopy,
}: {
  steps: Analysis["reproductionSteps"];
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <SectionCard
      id="reproduction-steps"
      eyebrow="How to reproduce"
      title="Reproduction steps"
      badge={<Badge tone="amber">Not executed</Badge>}
      description="No step was executed or verified by PatchProof. AI-suggested steps are inferred by the model; user-reported steps came from you."
      tone="amber"
      actions={
        <CopyButton label="Copy steps" copied={copied} onClick={onCopy} />
      }
    >
      {steps.length > 0 ? (
        <ol className="space-y-3">
          {steps.map((step, index) => (
            <li
              key={`${step.instruction}-${index}`}
              className="flex gap-3 rounded-xl border border-white/10 bg-[#0b1323]/60 p-4"
            >
              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-amber-500/10 text-xs font-bold text-amber-200">
                {index + 1}
              </span>
              <div className="min-w-0">
                <p className="break-words text-sm leading-6 text-slate-100">
                  {step.instruction}
                </p>
                <div className="mt-2">
                  <Badge
                    tone={step.evidenceLevel === "confirmed" ? "emerald" : "amber"}
                  >
                    {step.evidenceLevel === "confirmed"
                      ? "User-reported"
                      : "AI-suggested"}
                  </Badge>
                </div>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <EmptyState message="No reproduction steps were generated." />
      )}
    </SectionCard>
  );
}

function EnvironmentEvidenceCard({
  environmentOriginal,
  environmentFacts,
  evidenceFacts,
  evidenceScore,
  evidenceReason,
  onOpenRefinement,
}: {
  environmentOriginal: string;
  environmentFacts: string[];
  evidenceFacts: string[];
  evidenceScore: number;
  evidenceReason: string;
  onOpenRefinement?: () => void;
}) {
  const hasEnvironment =
    environmentOriginal.length > 0 || environmentFacts.length > 0;

  return (
    <SectionCard
      id="environment-evidence"
      eyebrow="Context"
      title="Environment & evidence"
      badge={<Badge tone="cyan">User-reported</Badge>}
      description="Environment details and evidence are user-provided. They are not independently verified."
      tone="cyan"
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-cyan-400/15 bg-[#0b1323]/60 p-4">
          <h4 className="text-sm font-semibold text-cyan-100">Environment</h4>
          {environmentOriginal && (
            <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-200">
              {environmentOriginal}
            </p>
          )}
          {environmentFacts.length > 0 && (
            <ul className="mt-2 space-y-2">
              {environmentFacts.map((fact, index) => (
                <li
                  key={`${fact}-${index}`}
                  className="break-words text-sm leading-6 text-slate-200"
                >
                  • {fact}
                </li>
              ))}
            </ul>
          )}
          {!hasEnvironment && (
            <div className="mt-2">
              <EmptyState
                message="No environment was provided."
                action={
                  <AddDetailsButton
                    label="Add environment"
                    onClick={onOpenRefinement}
                  />
                }
              />
            </div>
          )}
        </div>

        <div className="rounded-xl border border-cyan-400/15 bg-[#0b1323]/60 p-4">
          <h4 className="text-sm font-semibold text-cyan-100">Evidence</h4>
          {evidenceFacts.length > 0 ? (
            <ul className="mt-2 space-y-2">
              {evidenceFacts.map((fact, index) => (
                <li
                  key={`${fact}-${index}`}
                  className="break-words text-sm leading-6 text-slate-200"
                >
                  • {fact}
                </li>
              ))}
            </ul>
          ) : evidenceScore > 0 ? (
            <div className="mt-2 rounded-xl border border-cyan-400/15 bg-cyan-500/[.03] p-3">
              <p className="break-words text-sm leading-6 text-slate-200">
                Your original description includes evidence or an error
                reference. Review the description above for the exact text.
              </p>
              <p className="mt-1 break-words text-xs leading-5 text-slate-400">
                {evidenceReason}
              </p>
            </div>
          ) : (
            <div className="mt-2">
              <EmptyState
                message="No exact error text, status code, or log line was provided."
                action={
                  <AddDetailsButton
                    label="Add evidence"
                    onClick={onOpenRefinement}
                  />
                }
              />
            </div>
          )}
        </div>
      </div>
    </SectionCard>
  );
}

function AdditionalContextCard({ facts }: { facts: string[] }) {
  return (
    <SectionCard
      id="additional-context"
      eyebrow="More from you"
      title="Additional context"
      badge={<Badge tone="blue">Added by you</Badge>}
      description="Details you provided during refinement. They are not independently verified."
      tone="blue"
    >
      <ul className="space-y-3">
        {facts.map((fact, index) => (
          <li
            key={`${fact}-${index}`}
            className="rounded-xl border border-blue-400/15 bg-[#0b1323]/60 p-4 break-words text-sm leading-6 text-slate-100"
          >
            {fact}
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

function HypothesesCard({ causes }: { causes: Analysis["possibleCauses"] }) {
  return (
    <SectionCard
      id="hypotheses"
      eyebrow="Possible causes"
      title="Unverified hypotheses"
      badge={<Badge tone="purple">Unverified</Badge>}
      description="AI hypotheses only. They are not facts confirmed by you or by testing."
      tone="purple"
    >
      {causes.length > 0 ? (
        <ul className="space-y-3">
          {causes.map((cause, index) => (
            <li
              key={`${cause.hypothesis}-${index}`}
              className="rounded-xl border border-purple-400/15 bg-[#0b1323]/60 p-4"
            >
              <p className="break-words text-sm font-medium leading-6 text-slate-100">
                {cause.hypothesis}
              </p>
              <p className="mt-2 break-words text-xs leading-5 text-slate-400">
                <span className="font-semibold text-purple-200">
                  How to verify:
                </span>{" "}
                {cause.verificationMethod}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState message="No possible causes were generated." />
      )}
    </SectionCard>
  );
}

function TestChecklistCard({
  items,
  checked,
  onToggle,
  copied,
  onCopy,
}: {
  items: Analysis["testChecklist"];
  checked: ChecklistState;
  onToggle: (test: string) => void;
  copied: boolean;
  onCopy: () => void;
}) {
  const checkedCount = items.filter((item) => checked[item.test]).length;

  return (
    <SectionCard
      id="test-checklist"
      eyebrow="Verification"
      title="Test checklist"
      badge={<Badge tone="emerald">Suggested checks</Badge>}
      description="These are suggested checks. PatchProof did not run them. Checking an item only records that you marked it."
      actions={
        <CopyButton
          label="Copy checklist"
          copied={copied}
          onClick={onCopy}
          ariaLabel="Copy the test checklist as Markdown"
        />
      }
    >
      {items.length > 0 ? (
        <>
          <ul className="space-y-3">
            {items.map((item, index) => (
              <li key={`${item.test}-${index}`}>
                <label className="flex cursor-pointer gap-3 rounded-xl border border-white/10 bg-[#0b1323]/60 p-4 transition hover:border-emerald-400/25 hover:bg-emerald-500/[.03]">
                  <input
                    type="checkbox"
                    checked={Boolean(checked[item.test])}
                    onChange={() => onToggle(item.test)}
                    className="mt-1 size-4 shrink-0 accent-emerald-500"
                  />
                  <span className="min-w-0">
                    <span className="block break-words text-sm font-medium leading-6 text-slate-100">
                      {item.test}
                    </span>
                    <span className="mt-1 block break-words text-xs leading-5 text-slate-400">
                      Expected: {item.expectedResult}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-400">
            {checkedCount} of {items.length} marked by you. PatchProof did not
            run any test.
          </p>
        </>
      ) : (
        <EmptyState message="No suggested checks were generated." />
      )}
    </SectionCard>
  );
}

function RefinementPanel({
  questions,
  answers,
  onAnswer,
  onSubmit,
  onSkipAll,
  onRetry,
  canRetry,
  onToggle,
  refining,
  error,
  notice,
  open,
  answeredCount,
}: RefinementPanelProps) {
  if (questions.length === 0) {
    return (
      <SectionCard
        id="refinement"
        eyebrow="Close the gaps"
        title="Follow-up questions"
        badge={<Badge tone="emerald">Complete</Badge>}
        description="Prioritized questions generated from missing scored categories, not AI guesses."
        tone="blue"
      >
        <p className="text-sm text-slate-300">No missing details detected.</p>
        <p className="mt-1 text-xs text-slate-400">
          {answeredCount > 0
            ? "Your answers already cover the scored categories."
            : "The report already covers the scored categories."}
        </p>
        {notice && (
          <p role="status" className="mt-3 text-xs text-emerald-300">
            {notice}
          </p>
        )}
      </SectionCard>
    );
  }

  if (!open) {
    return (
      <SectionCard
        id="refinement"
        eyebrow="Close the gaps"
        title="Follow-up questions"
        badge={<Badge tone="blue">Needs your input</Badge>}
        description="Prioritized questions generated from missing scored categories, not AI guesses."
        tone="blue"
        actions={
          <button
            type="button"
            onClick={onToggle}
            className="rounded-lg border border-blue-400/40 px-3 py-1.5 text-xs font-semibold text-blue-200 transition hover:bg-blue-500/10"
          >
            Answer questions
          </button>
        }
      >
        <p className="text-sm text-slate-400">
          {questions.length} follow-up question
          {questions.length === 1 ? "" : "s"} available. Answer only what you
          know, or skip.
        </p>
        {notice && (
          <p role="status" className="mt-3 text-xs text-emerald-300">
            {notice}
          </p>
        )}
      </SectionCard>
    );
  }

  const hasAnyAnswer = questions.some(
    (question) => (answers[question.id] ?? "").trim().length > 0,
  );

  return (
    <SectionCard
      id="refinement"
      eyebrow="Close the gaps"
      title="Follow-up questions"
      badge={
        <Badge tone="blue">
          {questions.length} question{questions.length === 1 ? "" : "s"}
        </Badge>
      }
      description="Answer only what you know. Your answers are treated as user-confirmed details, never AI guesses. You can skip all."
      tone="blue"
      busy={refining}
    >
      {notice && (
        <p role="status" className="mb-4 text-xs text-emerald-300">
          {notice}
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200"
        >
          <p>{error}</p>
          {canRetry && (
            <button
              type="button"
              onClick={onRetry}
              disabled={refining}
              className="mt-3 rounded-lg border border-red-300/40 px-3 py-1.5 text-xs font-semibold text-red-100 hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {refining && (
        <p role="status" className="mb-4 text-xs text-blue-200">
          Updating the report with your answers…
        </p>
      )}

      <form onSubmit={onSubmit} className="space-y-4">
        {questions.map((question) => {
          const descriptionIds = [
            `refinement-${question.id}-why`,
            question.examples.length > 0
              ? `refinement-${question.id}-examples`
              : null,
          ]
            .filter(Boolean)
            .join(" ");

          return (
            <fieldset
              key={question.id}
              disabled={refining}
              className="rounded-xl border border-white/10 bg-[#0b1323] p-4"
            >
              <legend className="px-1 text-sm font-semibold text-slate-100">
                <span className="mr-2 rounded-full border border-blue-400/30 bg-blue-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-200">
                  {question.priority}
                </span>
                {question.question}
              </legend>
              <p
                id={`refinement-${question.id}-why`}
                className="mt-2 text-xs leading-5 text-slate-400"
              >
                {question.whyItMatters}
              </p>
              {question.examples.length > 0 && (
                <div
                  id={`refinement-${question.id}-examples`}
                  className="mt-2 text-xs text-slate-400"
                >
                  <span className="font-medium text-slate-300">Examples:</span>
                  <ul className="mt-1 list-disc space-y-1 pl-5">
                    {question.examples.map((example) => (
                      <li key={example}>{example}</li>
                    ))}
                  </ul>
                </div>
              )}
              <label
                htmlFor={`refinement-${question.id}`}
                className="sr-only"
              >
                Your answer
              </label>
              <textarea
                id={`refinement-${question.id}`}
                value={answers[question.id] ?? ""}
                onChange={(event) =>
                  onAnswer(question.id, event.target.value)
                }
                maxLength={2000}
                rows={3}
                aria-describedby={descriptionIds}
                placeholder="Optional — leave blank to skip this question."
                className="mt-2 w-full rounded-xl border border-white/15 bg-white/5 p-4 text-white outline-none placeholder:text-slate-500 focus:border-blue-400"
              />
            </fieldset>
          );
        })}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={refining || !hasAnyAnswer}
            className="rounded-xl bg-blue-500 px-5 py-2.5 font-semibold text-white transition hover:bg-blue-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {refining ? "Updating report…" : "Update report"}
          </button>
          <button
            type="button"
            onClick={onSkipAll}
            disabled={refining}
            className="rounded-xl border border-white/15 px-5 py-2.5 text-sm text-slate-300 transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Skip all
          </button>
          <p className="text-xs text-slate-400">
            The readiness score is recalculated from your original input and
            the answers you provide. AI output is not scored.
          </p>
        </div>
      </form>
    </SectionCard>
  );
}

function ExportCard({
  copied,
  markdown,
  filename,
  onCopyReport,
  onCopyChecklist,
  onCopySteps,
  onDownload,
}: {
  copied: string | null;
  markdown: string;
  filename: string;
  onCopyReport: () => void;
  onCopyChecklist: () => void;
  onCopySteps: () => void;
  onDownload: () => void;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);

  return (
    <section
      aria-labelledby="export-heading"
      className="rounded-2xl border border-white/10 bg-white/[.03] p-5"
    >
      <h3 id="export-heading" className="text-sm font-semibold">
        Export & share
      </h3>
      <p className="mt-1 text-xs leading-5 text-slate-400">
        Copy the report or download it as Markdown. Your checklist marks are
        included.
      </p>
      <div className="mt-4 flex flex-col gap-2">
        <button
          type="button"
          onClick={onCopyReport}
          className="rounded-xl bg-blue-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-400"
        >
          {copied === "report" ? "Copied Markdown" : "Copy Markdown"}
        </button>
        <button
          type="button"
          onClick={onCopyChecklist}
          className="rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/5"
        >
          {copied === "checklist" ? "Copied checklist" : "Copy checklist"}
        </button>
        <button
          type="button"
          onClick={onCopySteps}
          className="rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/5"
        >
          {copied === "steps" ? "Copied steps" : "Copy reproduction steps"}
        </button>
        <button
          type="button"
          onClick={onDownload}
          className="rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/5"
        >
          Download .md
        </button>
        <button
          type="button"
          onClick={() => setPreviewOpen((open) => !open)}
          aria-expanded={previewOpen}
          aria-controls="markdown-preview"
          className="rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/5"
        >
          {previewOpen ? "Hide preview" : "Preview Markdown"}
        </button>
      </div>

      <p className="mt-3 break-all text-[11px] text-slate-500">
        File: {filename}
      </p>

      {previewOpen && (
        <div className="mt-3">
          <label
            htmlFor="markdown-preview"
            className="text-[11px] font-semibold uppercase tracking-wide text-slate-400"
          >
            Plain-text Markdown preview
          </label>
          <textarea
            id="markdown-preview"
            readOnly
            value={markdown}
            rows={12}
            spellCheck={false}
            onFocus={(event) => event.currentTarget.select()}
            className="mt-1 w-full resize-y rounded-xl border border-white/15 bg-[#080e1b] p-3 font-mono text-[11px] leading-5 text-slate-300 outline-none focus:border-blue-400"
          />
        </div>
      )}
    </section>
  );
}

function LegendCard() {
  return (
    <section
      aria-labelledby="legend-heading"
      className="rounded-2xl border border-white/10 bg-white/[.03] p-5"
    >
      <h3 id="legend-heading" className="text-sm font-semibold">
        How to read this report
      </h3>
      <ul className="mt-3 space-y-3">
        {LEGEND.map((item) => (
          <li key={item.label}>
            <Badge tone={item.tone}>{item.label}</Badge>
            <p className="mt-1 text-xs leading-5 text-slate-400">
              {item.description}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function NotesCard({ disclaimer }: { disclaimer: string }) {
  return (
    <section
      aria-labelledby="notes-heading"
      className="rounded-2xl border border-amber-400/20 bg-amber-500/[.05] p-5"
    >
      <h3 id="notes-heading" className="text-sm font-semibold text-amber-100">
        Report notes
      </h3>
      <p className="mt-2 text-xs leading-5 text-amber-100/80">{disclaimer}</p>
      <p className="mt-3 text-xs leading-5 text-amber-100/80">
        The readiness score measures input completeness, not correctness,
        confidence, severity, or whether the bug is fixed.
      </p>
    </section>
  );
}

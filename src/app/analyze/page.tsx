"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { Analysis } from "@/lib/schemas";

const inputClass =
  "mt-2 w-full rounded-xl border border-white/15 bg-white/5 p-4 text-white outline-none placeholder:text-slate-500 focus:border-blue-400";

function toMarkdown(data: Analysis) {
  return [
    `# ${data.title}`,
    "",
    "## Summary",
    data.summary,
    "",
    "## User-reported facts",
    ...data.confirmedFacts.map((f) => `- ${f.statement} (${f.sourceField})`),
    "",
    "## Missing information",
    ...data.missingInformation.map(
      (x) => `- **${x.priority}:** ${x.question} — ${x.reason}`,
    ),
    "",
    "## Suggested reproduction steps",
    ...data.reproductionSteps.map(
      (x, i) => `${i + 1}. ${x.instruction} *(${x.evidenceLevel})*`,
    ),
    "",
    "## Unverified possible causes",
    ...data.possibleCauses.map(
      (x) => `- ${x.hypothesis} — Verify: ${x.verificationMethod}`,
    ),
    "",
    "## Suggested test checklist",
    ...data.testChecklist.map(
      (x) => `- [ ] ${x.test} — Expected: ${x.expectedResult}`,
    ),
    "",
    `**Completeness:** ${data.completeness.score}/100 (heuristic)`,
    "",
    `> ${data.disclaimer}`,
  ].join("\n");
}

export default function AnalyzePage() {
  const [description, setDescription] = useState("");
  const [expected, setExpected] = useState("");
  const [environment, setEnvironment] = useState("");
  const [result, setResult] = useState<Analysis | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setResult(null);
    setLoading(true);
    setCopied(false);
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description, expected, environment }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error ?? "Unable to analyze report");
      setResult(data as Analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }
  async function copyReport() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(toMarkdown(result));
      setCopied(true);
    } catch {
      setError("Clipboard access failed. Try another browser or HTTPS.");
    }
  }
  return (
    <main className="min-h-screen bg-[#080e1b] px-5 py-10 text-white">
      <div className="mx-auto max-w-4xl">
        <Link href="/" className="text-sm text-blue-400 hover:text-blue-300">
          ← Back to PatchProof
        </Link>
        <h1 className="mt-10 text-4xl font-bold">Analyze a bug</h1>
        <p className="mt-3 text-slate-400">
          Turn a rough description into a clearer, evidence-aware bug report.
        </p>
        <form
          onSubmit={handleSubmit}
          className="mt-8 space-y-5 rounded-2xl border border-white/10 bg-white/[.03] p-6"
        >
          <label className="block text-sm font-medium">
            What went wrong? <span className="text-blue-400">*</span>
            <textarea
              required
              minLength={15}
              maxLength={5000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={5}
              placeholder="The login button doesn't work after entering my email and password..."
              className={inputClass}
            />
          </label>
          <label className="block text-sm font-medium">
            What did you expect?
            <textarea
              maxLength={2000}
              value={expected}
              onChange={(e) => setExpected(e.target.value)}
              rows={3}
              placeholder="I should be redirected to the dashboard."
              className={inputClass}
            />
          </label>
          <label className="block text-sm font-medium">
            Environment
            <input
              maxLength={500}
              value={environment}
              onChange={(e) => setEnvironment(e.target.value)}
              placeholder="Chrome on Windows"
              className={inputClass}
            />
          </label>
          <p className="text-xs text-slate-400">
            Avoid including passwords, tokens, personal data, or private source
            code.
          </p>
          <button
            disabled={loading || description.trim().length < 15}
            className="rounded-xl bg-blue-500 px-6 py-3 font-semibold text-white hover:bg-blue-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "Analyzing…" : "Analyze bug →"}
          </button>
          {error && (
            <p
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200"
            >
              {error}
            </p>
          )}
        </form>
        {result && (
          <section aria-live="polite" className="mt-10 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-sm font-semibold uppercase tracking-widest text-blue-400">
                  Analysis result
                </p>
                <h2 className="mt-2 text-2xl font-bold">{result.title}</h2>
                <p className="mt-2 text-slate-300">{result.summary}</p>
              </div>
              <button
                onClick={copyReport}
                className="rounded-xl border border-blue-400/40 px-4 py-2 text-blue-300 hover:bg-blue-500/10"
              >
                {copied ? "Copied!" : "Copy GitHub Markdown"}
              </button>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-5">
              <div className="flex justify-between gap-2">
                <strong>Report completeness</strong>
                <span>{result.completeness.score}/100</span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-700">
                <div
                  className="h-full rounded-full bg-blue-500"
                  style={{ width: `${result.completeness.score}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-slate-400">
                Rule-based information score, not bug severity or AI confidence.
                Status: {result.status.replaceAll("_", " ")}.
              </p>
            </div>
            <ReportSection
              title="User-reported facts"
              items={result.confirmedFacts.map(
                (x) => `${x.statement} (${x.sourceField})`,
              )}
            />
            <ReportSection
              title="Missing information"
              items={result.missingInformation.map(
                (x) => `[${x.priority}] ${x.question} — ${x.reason}`,
              )}
            />
            <ReportSection
              title="Suggested reproduction steps"
              items={result.reproductionSteps.map(
                (x, i) => `${i + 1}. ${x.instruction} (${x.evidenceLevel})`,
              )}
            />
            <ReportSection
              title="Possible causes — unverified"
              items={result.possibleCauses.map(
                (x) => `${x.hypothesis} — Check: ${x.verificationMethod}`,
              )}
            />
            <ReportSection
              title="Suggested test checklist"
              items={result.testChecklist.map(
                (x) => `${x.test} — Expected: ${x.expectedResult}`,
              )}
            />
            <p className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-4 text-sm text-amber-100">
              {result.disclaimer}
            </p>
          </section>
        )}
      </div>
    </main>
  );
}
function ReportSection({ title, items }: { title: string; items: string[] }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[.03] p-6">
      <h3 className="text-lg font-semibold">{title}</h3>
      {items.length ? (
        <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-300">
          {items.map((item, i) => (
            <li key={i} className="border-l-2 border-blue-400/40 pl-3">
              {item}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-slate-400">None identified.</p>
      )}
    </section>
  );
}

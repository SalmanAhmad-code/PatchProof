"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { ReportDashboard } from "./report-dashboard";
import type {
  RefinementAnswer,
  RefinementQuestionId,
} from "@/lib/refinement-types";
import {
  getErrorMessage,
  postJson,
} from "@/lib/client-request";
import type {
  Analysis,
  BugInput,
} from "@/lib/schemas";

const inputClass =
  "mt-2 w-full rounded-xl border border-white/15 bg-white/5 p-4 text-white outline-none placeholder:text-slate-500 focus:border-blue-400";

type RefinementPayload = {
  input: BugInput;
  answers: RefinementAnswer[];
  originalFacts: Analysis["confirmedFacts"];
};

export default function AnalyzePage() {
  const [description, setDescription] = useState("");
  const [expected, setExpected] = useState("");
  const [environment, setEnvironment] = useState("");
  const [result, setResult] = useState<Analysis | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [checkedTests, setCheckedTests] = useState<Record<string, boolean>>({});
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [refining, setRefining] = useState(false);
  const [refineError, setRefineError] = useState("");
  const [refineNotice, setRefineNotice] = useState("");
  const [refinementOpen, setRefinementOpen] = useState(true);
  const [lastRefinement, setLastRefinement] =
    useState<RefinementPayload | null>(null);
  const analyzingRef = useRef(false);
  const refiningRef = useRef(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (analyzingRef.current) return;

    analyzingRef.current = true;
    setError("");
    setLoading(true);

    try {
      const data = await postJson<Analysis>("/api/analyze", {
        description,
        expected,
        environment,
      });
      setResult(data);
      setCheckedTests({});
      setAnswers({});
      setRefineError("");
      setRefineNotice("");
      setRefinementOpen(true);
      setLastRefinement(null);
    } catch (err) {
      setError(getErrorMessage(err, "Something went wrong"));
    } finally {
      analyzingRef.current = false;
      setLoading(false);
    }
  }

  async function submitRefinement(payload: RefinementPayload) {
    if (refiningRef.current) return;

    refiningRef.current = true;
    setRefining(true);
    setRefineError("");
    setRefineNotice("");
    setLastRefinement(payload);

    try {
      const data = await postJson<Analysis>("/api/refine", payload);

      setResult(data);
      setAnswers({});
      setLastRefinement(null);
      setCheckedTests((current) => {
        const next: Record<string, boolean> = {};
        for (const item of data.testChecklist) {
          if (current[item.test]) next[item.test] = true;
        }
        return next;
      });
      setRefineNotice(
        "Report updated with the details you provided. The readiness score was recalculated from your input and answers only.",
      );
    } catch (err) {
      setRefineError(
        getErrorMessage(err, "Unable to refine the report. Please retry."),
      );
    } finally {
      refiningRef.current = false;
      setRefining(false);
    }
  }

  function handleRefine(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!result || refiningRef.current) return;

    const newAnswers = result.refinementQuestions
      .map((question) => ({
        questionId: question.id,
        answer: (answers[question.id] ?? "").trim(),
      }))
      .filter((answer) => answer.answer.length > 0);

    if (newAnswers.length === 0) {
      setRefineError("Add at least one answer, or choose Skip all.");
      return;
    }

    const answersById = new Map<RefinementQuestionId, string>();
    for (const fact of result.refinementFacts) {
      answersById.set(fact.questionId, fact.statement);
    }
    for (const answer of newAnswers) {
      answersById.set(answer.questionId, answer.answer);
    }

    const input = result.originalInput ?? {
      description,
      expected,
      environment,
    };

    void submitRefinement({
      input,
      answers: [...answersById].map(([questionId, answer]) => ({
        questionId,
        answer,
      })),
      originalFacts: result.confirmedFacts,
    });
  }

  function handleSkipAll() {
    setAnswers({});
    setRefinementOpen(false);
    setRefineError("");
    setLastRefinement(null);
    setRefineNotice("Refinement skipped. The current report is unchanged.");
  }

  function openRefinement() {
    setRefinementOpen(true);
    window.setTimeout(() => {
      document
        .getElementById("refinement")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 0);
  }

  function toggleTest(test: string) {
    setCheckedTests((current) => ({
      ...current,
      [test]: !current[test],
    }));
  }

  return (
    <main className="min-h-screen bg-[#080e1b] px-5 py-10 text-white">
      <div className="mx-auto max-w-6xl">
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
            Your description, expected behavior, environment, and any refinement
            answers are sent to Google&apos;s Gemini API to generate the report.
            Do not include passwords, tokens, personal data, or private source
            code. See the{" "}
            <Link href="/#privacy" className="text-blue-400 hover:text-blue-300">
              privacy note
            </Link>{" "}
            for details, including how Google may process this content.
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
          <ReportDashboard
            result={result}
            checkedTests={checkedTests}
            onToggleTest={toggleTest}
            onOpenRefinement={openRefinement}
            refinement={{
              questions: result.refinementQuestions,
              answers,
              onAnswer: (questionId, value) =>
                setAnswers((current) => ({ ...current, [questionId]: value })),
              onSubmit: handleRefine,
              onSkipAll: handleSkipAll,
              onRetry: () => {
                if (lastRefinement) void submitRefinement(lastRefinement);
              },
              canRetry: lastRefinement !== null,
              onToggle: () => setRefinementOpen(true),
              refining,
              error: refineError,
              notice: refineNotice,
              open: refinementOpen,
              answeredCount: result.refinementFacts.length,
            }}
          />
        )}
      </div>
    </main>
  );
}

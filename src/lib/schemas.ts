import { z } from "zod";
import {
  REFINEMENT_QUESTION_IDS,
  type RefinementFact,
  type RefinementQuestion,
} from "./refinement-types";
import { scoreReport, type ReportReadiness } from "./scoring";

export const bugInputSchema = z
  .object({
    description: z
      .string()
      .trim()
      .min(15, "Describe the bug in at least 15 characters.")
      .max(5000),
    expected: z.string().trim().max(2000).default(""),
    environment: z.string().trim().max(500).default(""),
  })
  .strict();

// Keep model output bounded so a malformed or hostile response cannot produce
// an unbounded UI or Markdown export.
const modelText = (max: number) => z.string().trim().min(1).max(max);

export const confirmedFactSchema = z.object({
  statement: modelText(1000),
  sourceField: z.enum(["description", "expected", "environment"]),
});

export const analysisSchema = z.object({
  title: modelText(200),
  summary: modelText(2000),
  confirmedFacts: z.array(confirmedFactSchema).max(12),
  missingInformation: z
    .array(
      z.object({
        question: modelText(1000),
        reason: modelText(1000),
        priority: z.enum(["high", "medium", "low"]),
      }),
    )
    .max(12),
  reproductionSteps: z
    .array(
      z.object({
        instruction: modelText(1000),
        evidenceLevel: z.enum(["confirmed", "suggested"]),
      }),
    )
    .max(12),
  possibleCauses: z
    .array(
      z.object({
        hypothesis: modelText(1000),
        verificationMethod: modelText(1000),
      }),
    )
    .max(8),
  testChecklist: z
    .array(
      z.object({
        test: modelText(1000),
        expectedResult: modelText(1000),
      }),
    )
    .max(12),
});

export type BugInput = z.infer<typeof bugInputSchema>;
export type ModelAnalysis = z.infer<typeof analysisSchema>;

// JSON Schema passed to Gemini so structured output is constrained at
// generation time; the Zod parse below remains the final authority.
export const analysisJsonSchema = z.toJSONSchema(analysisSchema);

export const refinementAnswerSchema = z
  .object({
    questionId: z.enum(REFINEMENT_QUESTION_IDS),
    answer: z
      .string()
      .trim()
      .min(1, "Answer cannot be empty.")
      .max(2000, "Answer is too long."),
  })
  .strict();

export const refinementRequestSchema = z
  .object({
    input: bugInputSchema,
    answers: z
      .array(refinementAnswerSchema)
      .min(1, "Add at least one answer or skip refinement.")
      .max(
        REFINEMENT_QUESTION_IDS.length,
        "Too many refinement answers were submitted.",
      ),
    originalFacts: z.array(confirmedFactSchema).max(12).default([]),
  })
  .strict()
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    value.answers.forEach((answer, index) => {
      if (seen.has(answer.questionId)) {
        ctx.addIssue({
          code: "custom",
          message: "Each question can only be answered once.",
          path: ["answers", index, "questionId"],
        });
      }
      seen.add(answer.questionId);
    });
  });

export type RefinementRequest = z.infer<typeof refinementRequestSchema>;

export type Completeness = {
  score: number;
  maximum: 100;
  missingFields: string[];
};

export type Analysis = ModelAnalysis & {
  completeness: Completeness;
  readiness: ReportReadiness;
  status: "needs_information" | "ready_for_testing";
  disclaimer: string;
  refinementQuestions: RefinementQuestion[];
  refinementFacts: RefinementFact[];
  originalInput?: BugInput;
};

// Deterministic heuristic; NOT a confidence score or a verified bug severity.
export function calculateCompleteness(input: BugInput): Completeness {
  const readiness = scoreReport(input);

  return {
    score: readiness.score,
    maximum: 100,
    missingFields: readiness.categories
      .filter((category) => category.points === 0)
      .map((category) => category.label),
  };
}

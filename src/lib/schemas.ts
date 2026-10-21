import { z } from "zod";

export const bugInputSchema = z.object({
  description: z.string().trim().min(15, "Describe the bug in at least 15 characters.").max(5000),
  expected: z.string().trim().max(2000).default(""),
  environment: z.string().trim().max(500).default(""),
});

export const analysisSchema = z.object({
  title: z.string().min(1),
  summary: z.string().min(1),
  confirmedFacts: z.array(z.object({ statement: z.string(), sourceField: z.enum(["description", "expected", "environment"]) })).max(12),
  missingInformation: z.array(z.object({ question: z.string(), reason: z.string(), priority: z.enum(["high", "medium", "low"]) })).max(12),
  reproductionSteps: z.array(z.object({ instruction: z.string(), evidenceLevel: z.enum(["confirmed", "suggested"]) })).max(12),
  possibleCauses: z.array(z.object({ hypothesis: z.string(), verificationMethod: z.string() })).max(8),
  testChecklist: z.array(z.object({ test: z.string(), expectedResult: z.string() })).max(12),
});
export type BugInput = z.infer<typeof bugInputSchema>;
export type Analysis = z.infer<typeof analysisSchema> & {
  completeness: { score: number; maximum: 100; missingFields: string[] };
  status: "needs_information" | "ready_for_testing";
  disclaimer: string;
};

// Deterministic heuristic; NOT a confidence score or a verified bug severity.
export function calculateCompleteness(input: BugInput) {
  const missingFields: string[] = [];
  let score = 0;
  if (input.description.length >= 15) score += 20;
  if (input.description.length >= 80) score += 10;
  if (input.expected.length >= 10) score += 20;
  else missingFields.push("Expected behavior");
  if (input.environment.length >= 5) score += 15;
  else missingFields.push("Environment");
  if (/error|message|status|blank|nothing happens|stuck|freeze|redirect|crash|loading/i.test(input.description)) score += 15;
  else missingFields.push("Specific observed behavior / error");
  if (/every time|sometimes|always|intermittent|reproduc/i.test(input.description)) score += 10;
  else missingFields.push("Reproduction frequency");
  if (/step|click|navigate|open|enter|submit|press/i.test(input.description)) score += 10;
  else missingFields.push("Actions taken");
  return { score, maximum: 100, missingFields };
}

import type { ReadinessCategoryId } from "./scoring";

export const REFINEMENT_QUESTION_IDS = [
  "problem-context",
  "expected-behavior",
  "actual-behavior",
  "environment",
  "reproduction-details",
  "evidence",
] as const;

export type RefinementQuestionId = (typeof REFINEMENT_QUESTION_IDS)[number];

export type RefinementQuestion = {
  id: RefinementQuestionId;
  question: string;
  whyItMatters: string;
  examples: string[];
  priority: "high" | "medium" | "low";
  relatedCategory: ReadinessCategoryId;
};

export type RefinementAnswer = {
  questionId: RefinementQuestionId;
  answer: string;
};

export type RefinementFact = {
  statement: string;
  questionId: RefinementQuestionId;
};

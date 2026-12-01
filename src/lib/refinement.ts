import {
  calculateCompleteness,
  type Analysis,
  type BugInput,
  type ModelAnalysis,
} from "./schemas";
import {
  type RefinementAnswer,
  type RefinementFact,
  type RefinementQuestion,
  type RefinementQuestionId,
} from "./refinement-types";
import {
  scoreReport,
  type ReadinessCategoryId,
} from "./scoring";

const CATEGORY_ORDER: ReadinessCategoryId[] = [
  "problemDescription",
  "actualBehavior",
  "reproductionDetails",
  "expectedBehavior",
  "environmentContext",
  "evidence",
];

const CATEGORY_TO_QUESTION: Record<
  ReadinessCategoryId,
  RefinementQuestionId
> = {
  problemDescription: "problem-context",
  expectedBehavior: "expected-behavior",
  actualBehavior: "actual-behavior",
  environmentContext: "environment",
  reproductionDetails: "reproduction-details",
  evidence: "evidence",
};

type QuestionTemplate = Omit<RefinementQuestion, "priority">;

const QUESTION_CATALOG: Record<RefinementQuestionId, QuestionTemplate> = {
  "problem-context": {
    id: "problem-context",
    relatedCategory: "problemDescription",
    question: "What additional context can you share about the problem?",
    whyItMatters:
      "A fuller description helps a reviewer understand the scope and impact of the problem.",
    examples: [
      "It started after the latest deployment.",
      "It affects every user who signs in with SSO.",
    ],
  },
  "expected-behavior": {
    id: "expected-behavior",
    relatedCategory: "expectedBehavior",
    question: "What did you expect to happen?",
    whyItMatters:
      "Expected behavior separates a bug from a deliberate change or a misunderstanding.",
    examples: [
      "I expected to be redirected to the dashboard.",
      "The save button should persist the form and show a confirmation.",
    ],
  },
  "actual-behavior": {
    id: "actual-behavior",
    relatedCategory: "actualBehavior",
    question: "What exactly happened instead?",
    whyItMatters:
      "A specific observed outcome is needed to reproduce and verify the issue.",
    examples: [
      "The page stayed on the login screen with no message.",
      "The API returned HTTP 500 and the UI showed a blank page.",
    ],
  },
  environment: {
    id: "environment",
    relatedCategory: "environmentContext",
    question: "Where did this happen?",
    whyItMatters:
      "Browser, OS, version, and deployment environment often determine whether a bug is reproducible.",
    examples: [
      "Chrome 120 on Windows 11, production.",
      "Safari 17 on iOS 17.2, staging.",
    ],
  },
  "reproduction-details": {
    id: "reproduction-details",
    relatedCategory: "reproductionDetails",
    question: "What steps reproduce it, and how often does it happen?",
    whyItMatters:
      "Steps and frequency let a reviewer confirm the bug and judge its impact.",
    examples: [
      "1. Open /login 2. Enter valid credentials 3. Click Submit — every time.",
      "Happens intermittently after switching accounts.",
    ],
  },
  evidence: {
    id: "evidence",
    relatedCategory: "evidence",
    question: "Can you share the exact error text, status code, or log line?",
    whyItMatters:
      "Concrete evidence narrows down the failure and distinguishes it from a guess.",
    examples: [
      '"TypeError: Cannot read properties of undefined (reading \'id\')"',
      "POST /api/login returned HTTP 500; request id abc123.",
    ],
  },
};

const REFINEMENT_DISCLAIMER =
  "Based on user-reported information from the original report and the details you added. No bug was reproduced and no tests or reproduction steps were executed. Possible causes are unverified AI hypotheses; original facts and refinement details are user-reported and not independently verified.";

function appendText(base: string, addition: string): string {
  const cleanBase = base.trim();
  const cleanAddition = addition.trim();

  if (!cleanAddition) return cleanBase;
  return cleanBase ? `${cleanBase}\n\n${cleanAddition}` : cleanAddition;
}

function questionPriority(
  deficit: number,
): RefinementQuestion["priority"] {
  if (deficit >= 15) return "high";
  if (deficit >= 8) return "medium";
  return "low";
}

export function buildRefinementQuestions(
  input: BugInput,
): RefinementQuestion[] {
  const readiness = scoreReport(input);
  const order = new Map(
    CATEGORY_ORDER.map((categoryId, index) => [categoryId, index]),
  );

  return readiness.categories
    .filter((category) => category.points < category.maxPoints)
    .map((category) => ({
      category,
      deficit: category.maxPoints - category.points,
    }))
    .sort(
      (a, b) =>
        b.deficit - a.deficit ||
        (order.get(a.category.id) ?? 0) - (order.get(b.category.id) ?? 0),
    )
    .slice(0, 5)
    .map(({ category, deficit }) => ({
      ...QUESTION_CATALOG[CATEGORY_TO_QUESTION[category.id]],
      priority: questionPriority(deficit),
    }));
}

export function mergeRefinementAnswers(
  input: BugInput,
  answers: RefinementAnswer[],
): BugInput {
  const answersById = new Map<RefinementQuestionId, string>();

  for (const answer of answers) {
    const text = answer.answer.trim();
    if (text) answersById.set(answer.questionId, text);
  }

  let description = input.description;
  let expected = input.expected;
  let environment = input.environment;

  for (const [questionId, text] of answersById) {
    if (questionId === "expected-behavior") {
      expected = appendText(expected, text);
    } else if (questionId === "environment") {
      environment = appendText(environment, text);
    } else {
      description = appendText(description, text);
    }
  }

  return { description, expected, environment };
}

export function buildRefinementFacts(
  answers: RefinementAnswer[],
): RefinementFact[] {
  const answersById = new Map<RefinementQuestionId, string>();

  for (const answer of answers) {
    const text = answer.answer.trim();
    if (text) answersById.set(answer.questionId, text);
  }

  return [...answersById].map(([questionId, statement]) => ({
    statement,
    questionId,
  }));
}

export function buildRefinedAnalysis({
  input,
  answers,
  originalFacts,
  analysis,
}: {
  input: BugInput;
  answers: RefinementAnswer[];
  originalFacts: Analysis["confirmedFacts"];
  analysis: ModelAnalysis;
}): Analysis {
  const mergedInput = mergeRefinementAnswers(input, answers);
  const readiness = scoreReport(mergedInput);
  const completeness = calculateCompleteness(mergedInput);
  const confirmedFacts = originalFacts.filter(
    (fact) => input[fact.sourceField].trim().length > 0,
  );

  return {
    ...analysis,
    confirmedFacts,
    refinementFacts: buildRefinementFacts(answers),
    refinementQuestions: buildRefinementQuestions(mergedInput),
    originalInput: input,
    completeness,
    readiness,
    status:
      completeness.missingFields.length > 0
        ? "needs_information"
        : "ready_for_testing",
    disclaimer: REFINEMENT_DISCLAIMER,
  };
}

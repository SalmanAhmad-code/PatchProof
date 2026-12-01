import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  buildRefinedAnalysis,
  buildRefinementFacts,
  buildRefinementQuestions,
  mergeRefinementAnswers,
} from "./refinement";
import { refinementRequestSchema, type BugInput, type ModelAnalysis } from "./schemas";
import { scoreReport } from "./scoring";

const COMPLETE_INPUT: BugInput = {
  description:
    'When I open the login page in Chrome and enter my email and password, I click the Submit button and nothing happens every time. The page stays on the login screen and shows no error message. The console displays "Invalid credentials" after the request.',
  expected:
    "After I submit valid credentials, I should be redirected to the dashboard.",
  environment: "Chrome 120 on Windows 11",
};

const PARTIAL_INPUT: BugInput = {
  description: "The login button does not work when I click it.",
  expected: "Redirect to dashboard",
  environment: "",
};

const MODEL_ANALYSIS: ModelAnalysis = {
  title: "Login submission does not complete",
  summary: "The user reports that submitting the login form does nothing.",
  confirmedFacts: [
    { statement: "AI-extracted fact that must be replaced", sourceField: "description" },
  ],
  missingInformation: [],
  reproductionSteps: [
    { instruction: "Open the login page", evidenceLevel: "suggested" },
    { instruction: "Submit valid credentials", evidenceLevel: "suggested" },
  ],
  possibleCauses: [
    {
      hypothesis: "The submit handler throws before sending the request.",
      verificationMethod: "Check the browser console for an exception.",
    },
  ],
  testChecklist: [
    {
      test: "Submit valid credentials and observe the network request.",
      expectedResult: "A request is sent and the dashboard loads.",
    },
  ],
};

describe("buildRefinementQuestions", () => {
  test("returns 3-5 prioritized questions for an empty report", () => {
    const questions = buildRefinementQuestions({
      description: "",
      expected: "",
      environment: "",
    });

    assert.equal(questions.length, 5);
    assert.equal(new Set(questions.map((question) => question.id)).size, 5);
    assert.deepEqual(
      questions.map((question) => question.id),
      [
        "problem-context",
        "actual-behavior",
        "reproduction-details",
        "expected-behavior",
        "environment",
      ],
    );
    assert.ok(questions.every((question) => question.priority === "high"));
    assert.ok(questions.every((question) => question.whyItMatters.length > 0));
    assert.ok(questions.every((question) => question.examples.length > 0));
  });

  test("returns only genuine gaps for a partial report", () => {
    const questions = buildRefinementQuestions(PARTIAL_INPUT);

    assert.deepEqual(
      questions.map((question) => question.id),
      ["environment", "problem-context", "evidence", "actual-behavior"],
    );
    assert.deepEqual(
      questions.map((question) => question.priority),
      ["high", "medium", "medium", "medium"],
    );
    assert.ok(!questions.some((question) => question.id === "expected-behavior"));
  });

  test("returns no questions when the report is complete", () => {
    assert.deepEqual(buildRefinementQuestions(COMPLETE_INPUT), []);
  });

  test("produces stable IDs across repeated calls", () => {
    assert.deepEqual(
      buildRefinementQuestions(PARTIAL_INPUT),
      buildRefinementQuestions(PARTIAL_INPUT),
    );
  });
});

describe("mergeRefinementAnswers", () => {
  const input: BugInput = {
    description: "The login button does not work when I click it.",
    expected: "",
    environment: "",
  };

  test("maps expected and environment answers to their fields", () => {
    const merged = mergeRefinementAnswers(input, [
      { questionId: "expected-behavior", answer: "I should reach the dashboard." },
      { questionId: "environment", answer: "Chrome 120 on Windows 11" },
    ]);

    assert.equal(merged.expected, "I should reach the dashboard.");
    assert.equal(merged.environment, "Chrome 120 on Windows 11");
    assert.equal(merged.description, input.description);
  });

  test("appends other answers to the description without mutating input", () => {
    const merged = mergeRefinementAnswers(input, [
      { questionId: "actual-behavior", answer: "The page stays blank." },
      { questionId: "evidence", answer: 'The console shows "TypeError: x".' },
    ]);

    assert.equal(
      merged.description,
      `${input.description}\n\nThe page stays blank.\n\nThe console shows "TypeError: x".`,
    );
    assert.equal(input.description, "The login button does not work when I click it.");
    assert.equal(input.expected, "");
    assert.equal(input.environment, "");
  });

  test("ignores blank answers and returns the original input unchanged", () => {
    assert.deepEqual(
      mergeRefinementAnswers(input, [
        { questionId: "expected-behavior", answer: "   " },
      ]),
      input,
    );
    assert.deepEqual(mergeRefinementAnswers(input, []), input);
  });

  test("deduplicates repeated question IDs with the last answer", () => {
    const merged = mergeRefinementAnswers(input, [
      { questionId: "expected-behavior", answer: "First answer" },
      { questionId: "expected-behavior", answer: "Second answer" },
    ]);

    assert.equal(merged.expected, "Second answer");
  });
});

describe("buildRefinementFacts", () => {
  test("records only user-provided answers", () => {
    const facts = buildRefinementFacts([
      { questionId: "expected-behavior", answer: "  Reach the dashboard.  " },
      { questionId: "environment", answer: "   " },
    ]);

    assert.deepEqual(facts, [
      { questionId: "expected-behavior", statement: "Reach the dashboard." },
    ]);
  });
});

describe("buildRefinedAnalysis", () => {
  const input: BugInput = {
    description: "The login button does not work when I click it.",
    expected: "",
    environment: "",
  };
  const answers = [
    {
      questionId: "expected-behavior" as const,
      answer: "I should be redirected to the dashboard.",
    },
    { questionId: "environment" as const, answer: "Chrome 120 on Windows 11" },
    {
      questionId: "actual-behavior" as const,
      answer: "The page stays on the login screen with no message.",
    },
    {
      questionId: "evidence" as const,
      answer: 'The console shows "TypeError: Cannot read properties of undefined".',
    },
  ];
  const originalFacts = [
    {
      statement: "The login button does not work when clicked.",
      sourceField: "description" as const,
    },
  ];

  test("preserves original facts and separates user answers from AI output", () => {
    const refined = buildRefinedAnalysis({
      input,
      answers,
      originalFacts,
      analysis: MODEL_ANALYSIS,
    });

    assert.deepEqual(refined.confirmedFacts, originalFacts);
    assert.deepEqual(
      refined.refinementFacts,
      answers.map((answer) => ({
        questionId: answer.questionId,
        statement: answer.answer,
      })),
    );
    assert.equal(refined.originalInput, input);
    assert.equal(refined.possibleCauses[0]?.hypothesis, MODEL_ANALYSIS.possibleCauses[0]?.hypothesis);
    assert.notDeepEqual(refined.confirmedFacts, MODEL_ANALYSIS.confirmedFacts);
  });

  test("recalculates readiness from user input and answers only", () => {
    const refined = buildRefinedAnalysis({
      input,
      answers,
      originalFacts,
      analysis: MODEL_ANALYSIS,
    });
    const expectedScore = scoreReport(mergeRefinementAnswers(input, answers)).score;

    assert.equal(refined.readiness.score, expectedScore);
    assert.equal(refined.completeness.score, expectedScore);
    assert.equal(
      refined.status,
      refined.completeness.missingFields.length > 0
        ? "needs_information"
        : "ready_for_testing",
    );
  });

  test("does not let rich AI output inflate the score", () => {
    const sparseAnalysis: ModelAnalysis = {
      ...MODEL_ANALYSIS,
      confirmedFacts: [],
      possibleCauses: [],
      testChecklist: [],
      reproductionSteps: [],
    };

    const rich = buildRefinedAnalysis({
      input,
      answers,
      originalFacts,
      analysis: MODEL_ANALYSIS,
    });
    const sparse = buildRefinedAnalysis({
      input,
      answers,
      originalFacts,
      analysis: sparseAnalysis,
    });

    assert.equal(rich.readiness.score, sparse.readiness.score);
    assert.equal(rich.completeness.score, sparse.completeness.score);
  });

  test("drops original facts attributed to fields left blank", () => {
    const refined = buildRefinedAnalysis({
      input,
      answers,
      originalFacts: [
        { statement: "A fact about an empty field.", sourceField: "expected" },
      ],
      analysis: MODEL_ANALYSIS,
    });

    assert.deepEqual(refined.confirmedFacts, []);
  });

  test("returns no refinement questions when the answers close every gap", () => {
    const refined = buildRefinedAnalysis({
      input: COMPLETE_INPUT,
      answers: [
        {
          questionId: "problem-context",
          answer: "Additional context that is not needed.",
        },
      ],
      originalFacts: [],
      analysis: MODEL_ANALYSIS,
    });

    assert.deepEqual(refined.refinementQuestions, []);
  });
});

describe("refinementRequestSchema", () => {
  const valid = {
    input: {
      description: "The login button does not work when I click it.",
      expected: "",
      environment: "",
    },
    answers: [
      {
        questionId: "expected-behavior",
        answer: "I should reach the dashboard.",
      },
    ],
    originalFacts: [
      {
        statement: "The login button does not work.",
        sourceField: "description",
      },
    ],
  };

  test("accepts a valid refinement request", () => {
    const parsed = refinementRequestSchema.safeParse(valid);

    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.answers.length, 1);
      assert.equal(parsed.data.originalFacts.length, 1);
    }
  });

  test("defaults originalFacts to an empty array", () => {
    const parsed = refinementRequestSchema.safeParse({
      input: valid.input,
      answers: valid.answers,
    });

    assert.equal(parsed.success, true);
    if (parsed.success) assert.deepEqual(parsed.data.originalFacts, []);
  });

  test("rejects an empty answer list", () => {
    assert.equal(
      refinementRequestSchema.safeParse({ ...valid, answers: [] }).success,
      false,
    );
  });

  test("rejects blank answers", () => {
    assert.equal(
      refinementRequestSchema.safeParse({
        ...valid,
        answers: [{ questionId: "expected-behavior", answer: "   " }],
      }).success,
      false,
    );
  });

  test("rejects unknown question IDs", () => {
    assert.equal(
      refinementRequestSchema.safeParse({
        ...valid,
        answers: [{ questionId: "invented-question", answer: "Answer" }],
      }).success,
      false,
    );
  });

  test("rejects duplicate answers for the same question", () => {
    assert.equal(
      refinementRequestSchema.safeParse({
        ...valid,
        answers: [
          { questionId: "expected-behavior", answer: "First" },
          { questionId: "expected-behavior", answer: "Second" },
        ],
      }).success,
      false,
    );
  });

  test("rejects invalid original facts", () => {
    assert.equal(
      refinementRequestSchema.safeParse({
        ...valid,
        originalFacts: [
          { statement: "Fact", sourceField: "refinement" },
        ],
      }).success,
      false,
    );
  });

  test("rejects an invalid original input", () => {
    assert.equal(
      refinementRequestSchema.safeParse({
        ...valid,
        input: { description: "too short", expected: "", environment: "" },
      }).success,
      false,
    );
  });
});

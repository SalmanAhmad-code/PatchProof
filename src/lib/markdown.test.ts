import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { toMarkdown } from "./markdown";
import { calculateCompleteness, type Analysis } from "./schemas";
import { scoreReport } from "./scoring";

const INPUT = {
  description:
    'When I open the login page in Chrome and enter my email and password, I click the Submit button and nothing happens every time. The page stays on the login screen and shows no error message. The console displays "Invalid credentials" after the request.',
  expected:
    "After I submit valid credentials, I should be redirected to the dashboard.",
  environment: "Chrome 120 on Windows 11",
};

function makeAnalysis(overrides: Partial<Analysis> = {}): Analysis {
  return {
    title: "Login submission does not complete",
    summary: "The user reports that submitting the login form does nothing.",
    confirmedFacts: [
      {
        statement: "The login button does not complete the redirect.",
        sourceField: "description",
      },
    ],
    missingInformation: [],
    reproductionSteps: [
      { instruction: "Open the login page", evidenceLevel: "suggested" },
    ],
    possibleCauses: [
      {
        hypothesis: "The submit handler throws before sending the request.",
        verificationMethod: "Check the browser console for an exception.",
      },
    ],
    testChecklist: [
      {
        test: "Submit valid credentials.",
        expectedResult: "The dashboard loads.",
      },
    ],
    completeness: calculateCompleteness(INPUT),
    readiness: scoreReport(INPUT),
    status: "ready_for_testing",
    disclaimer: "No bug was reproduced and no tests were executed.",
    refinementQuestions: [],
    refinementFacts: [],
    originalInput: INPUT,
    ...overrides,
  };
}

describe("toMarkdown", () => {
  test("preserves the existing report sections", () => {
    const markdown = toMarkdown(makeAnalysis());

    assert.match(markdown, /^# Login submission does not complete/m);
    assert.match(markdown, /## Summary/);
    assert.match(markdown, /## User-reported facts \(original input\)/);
    assert.match(markdown, /## Missing information/);
    assert.match(markdown, /## Suggested reproduction steps/);
    assert.match(markdown, /## Unverified possible causes \(AI hypotheses\)/);
    assert.match(markdown, /## Suggested test checklist/);
    assert.match(markdown, /## Report readiness/);
    assert.match(markdown, /\*\*Completeness:\*\* 100\/100/);
    assert.match(markdown, /> No bug was reproduced/);
  });

  test("never claims a suggested step was executed", () => {
    const markdown = toMarkdown(makeAnalysis());

    assert.match(
      markdown,
      /No step was executed or verified\. user-reported = reported by you; AI-suggested = inferred by the model\./,
    );
    assert.match(markdown, /Open the login page \*\(AI-suggested\)\*/);
    assert.doesNotMatch(markdown, /step was executed successfully/i);
  });

  test("labels possible causes as AI hypotheses", () => {
    const markdown = toMarkdown(makeAnalysis());

    assert.match(markdown, /Unverified possible causes \(AI hypotheses\)/);
    assert.match(
      markdown,
      /These are model hypotheses, not facts confirmed by you or by testing\./,
    );
  });

  test("adds a separate refinement section only when answers exist", () => {
    const withoutAnswers = toMarkdown(makeAnalysis());
    assert.doesNotMatch(withoutAnswers, /## Details you added during refinement/);

    const withAnswers = toMarkdown(
      makeAnalysis({
        refinementFacts: [
          {
            statement: "Chrome 120 on Windows 11",
            questionId: "environment",
          },
          {
            statement: 'The console shows "TypeError: x is undefined".',
            questionId: "evidence",
          },
        ],
      }),
    );

    assert.match(withAnswers, /## Details you added during refinement/);
    assert.match(withAnswers, /Chrome 120 on Windows 11 \(environment\)/);
    assert.match(
      withAnswers,
      /The console shows "TypeError: x is undefined"\. \(evidence\)/,
    );
    assert.match(
      withAnswers,
      /Readiness includes 2 details you added during refinement\. AI output is not scored\./,
    );
  });

  test("includes the readiness breakdown and explanation", () => {
    const markdown = toMarkdown(makeAnalysis());

    assert.match(markdown, /\*\*100\/100 — Well documented\*\*/);
    assert.match(markdown, /This score measures how completely your input/);
    assert.match(markdown, /\*\*Problem description:\*\* 20\/20/);
    assert.match(markdown, /\*\*Evidence in description:\*\* 10\/10/);
  });

  test("includes user checklist marks without claiming a test ran", () => {
    const markdown = toMarkdown(makeAnalysis(), {
      "Submit valid credentials.": true,
    });

    assert.match(markdown, /- \[x\] Submit valid credentials\./);
    assert.match(markdown, /PatchProof did not run them/);
    assert.doesNotMatch(markdown, /tests? passed/i);
  });

  test("includes summary, expected vs actual behavior, and environment", () => {
    const markdown = toMarkdown(makeAnalysis());

    assert.match(markdown, /## Summary/);
    assert.match(markdown, /expected vs actual behavior/i);
    assert.match(markdown, /### Expected behavior/);
    assert.match(markdown, /### Actual behavior/);
    assert.match(markdown, /## Environment/);
    assert.match(
      markdown,
      /After I submit valid credentials, I should be redirected to the dashboard\./,
    );
    assert.match(markdown, /Chrome 120 on Windows 11/);
  });

  test("escapes Markdown special characters and HTML-like strings", () => {
    const markdown = toMarkdown(
      makeAnalysis({
        title: "# Not a heading",
        summary: '<script>alert("x")</script> *bold*',
        confirmedFacts: [
          {
            statement: "[click](https://example.test) | pipe",
            sourceField: "description",
          },
        ],
      }),
    );

    assert.ok(markdown.startsWith("# \\# Not a heading"));
    assert.ok(
      markdown.includes(
        '&lt;script&gt;alert("x")&lt;/script&gt; \\*bold\\*',
      ),
    );
    assert.ok(
      markdown.includes(
        "\\[click\\](https://example.test) \\| pipe",
      ),
    );
    assert.doesNotMatch(markdown, /<script>/);
  });

  test("fences multiline logs and handles embedded code fences", () => {
    const markdown = toMarkdown(
      makeAnalysis({
        confirmedFacts: [
          {
            statement:
              "TypeError: x is undefined\n    at login (app.js:10:3)\nstatus 500",
            sourceField: "description",
          },
        ],
        summary: "log:\n```\nraw output\n```",
      }),
    );

    assert.ok(markdown.includes("  ```\n  TypeError: x is undefined"));
    assert.match(markdown, /at login \(app\.js:10:3\)/);
    assert.ok(markdown.includes("````\nlog:\n```\nraw output"));
  });

  test("marks empty sections as not provided instead of inventing content", () => {
    const markdown = toMarkdown(
      makeAnalysis({
        confirmedFacts: [],
        missingInformation: [],
        reproductionSteps: [],
        possibleCauses: [],
        testChecklist: [],
        refinementFacts: [],
        originalInput: undefined,
      }),
    );

    const fallbacks = markdown.match(/_Not provided\._/g) ?? [];
    assert.ok(
      fallbacks.length >= 8,
      `expected at least 8 fallbacks, got ${fallbacks.length}`,
    );
    assert.doesNotMatch(markdown, /## Details you added during refinement/);
  });

  test("uses refinement answers in the expected, actual, and environment sections", () => {
    const markdown = toMarkdown(
      makeAnalysis({
        originalInput: {
          description: "Login fails.",
          expected: "",
          environment: "",
        },
        refinementFacts: [
          {
            statement: "Show a success toast.",
            questionId: "expected-behavior",
          },
          {
            statement: "The page reloads instead.",
            questionId: "actual-behavior",
          },
          {
            statement: "Firefox 121 on Ubuntu",
            questionId: "environment",
          },
        ],
      }),
    );

    assert.match(
      markdown,
      /### Expected behavior\nShow a success toast\./,
    );
    assert.match(
      markdown,
      /### Actual behavior\nLogin fails\.\n\nThe page reloads instead\./,
    );
    assert.match(
      markdown,
      /## Environment\n_User-provided; not independently verified\._\n\nFirefox 121 on Ubuntu/,
    );
  });
});

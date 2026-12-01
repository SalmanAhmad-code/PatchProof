import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  toChecklistMarkdown,
  toReproductionStepsMarkdown,
  toReportFilename,
} from "./report-export";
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
    confirmedFacts: [],
    missingInformation: [],
    reproductionSteps: [
      { instruction: "Open the login page", evidenceLevel: "suggested" },
      { instruction: "Click Submit", evidenceLevel: "confirmed" },
    ],
    possibleCauses: [],
    testChecklist: [
      {
        test: "Submit valid credentials.",
        expectedResult: "The dashboard loads.",
      },
      {
        test: "Submit invalid credentials.",
        expectedResult: "An error message appears.",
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

describe("toChecklistMarkdown", () => {
  test("marks only user-checked items and says PatchProof did not run them", () => {
    const markdown = toChecklistMarkdown(makeAnalysis(), {
      "Submit valid credentials.": true,
    });

    assert.match(markdown, /- \[x\] Submit valid credentials\./);
    assert.match(markdown, /- \[ \] Submit invalid credentials\./);
    assert.match(markdown, /PatchProof did not run them/);
    assert.match(markdown, /\[x\] means you marked the item as checked/);
    assert.doesNotMatch(markdown, /tests? passed/i);
  });

  test("has a clear empty state", () => {
    const markdown = toChecklistMarkdown(
      makeAnalysis({ testChecklist: [] }),
    );

    assert.match(markdown, /No suggested checks were generated/);
  });

  test("escapes Markdown and HTML-like checklist text", () => {
    const markdown = toChecklistMarkdown(
      makeAnalysis({
        testChecklist: [
          {
            test: "<b>Submit</b> *valid* credentials",
            expectedResult: "The [dashboard](https://example.test) loads",
          },
        ],
      }),
    );

    assert.ok(
      markdown.includes(
        "- [ ] &lt;b&gt;Submit&lt;/b&gt; \\*valid\\* credentials",
      ),
    );
    assert.ok(
      markdown.includes(
        "Expected: The \\[dashboard\\](https://example.test) loads",
      ),
    );
    assert.doesNotMatch(markdown, /<b>Submit<\/b>/);
  });
});

describe("toReproductionStepsMarkdown", () => {
  test("labels suggested steps as AI-suggested and confirmed steps as user-reported", () => {
    const markdown = toReproductionStepsMarkdown(makeAnalysis());

    assert.match(markdown, /Open the login page \*\(AI-suggested\)\*/);
    assert.match(markdown, /Click Submit \*\(user-reported\)\*/);
    assert.match(markdown, /No step was executed or verified/);
    assert.doesNotMatch(markdown, /step was executed successfully/i);
  });

  test("has a clear empty state", () => {
    const markdown = toReproductionStepsMarkdown(
      makeAnalysis({ reproductionSteps: [] }),
    );

    assert.match(markdown, /No reproduction steps were generated/);
  });
});

describe("toReportFilename", () => {
  test("slugifies the report title", () => {
    assert.equal(
      toReportFilename("Login submission does not complete!"),
      "login-submission-does-not-complete.md",
    );
  });

  test("falls back for a title with no usable characters", () => {
    assert.equal(toReportFilename("!!!"), "patchproof-report.md");
  });

  test("removes path separators and traversal segments", () => {
    assert.equal(
      toReportFilename("../../etc/passwd"),
      "etc-passwd.md",
    );
    assert.equal(
      toReportFilename("..\\..\\Windows\\System32"),
      "windows-system32.md",
    );
  });

  test("falls back for reserved Windows device names", () => {
    assert.equal(toReportFilename("CON"), "patchproof-report.md");
    assert.equal(toReportFilename("aux"), "patchproof-report.md");
    assert.equal(toReportFilename("LPT1"), "patchproof-report.md");
  });

  test("strips accents and bounds the filename length", () => {
    assert.equal(toReportFilename("Café login failure"), "cafe-login-failure.md");

    const filename = toReportFilename("a".repeat(200));
    assert.equal(filename, `${"a".repeat(60)}.md`);
  });

  test("truncates long titles at a word boundary", () => {
    assert.equal(
      toReportFilename(
        "Login button does not work and shows invalid credentials in the console",
      ),
      "login-button-does-not-work-and-shows-invalid-credentials.md",
    );
  });

  test("never leaves a leading dot or trailing separator", () => {
    assert.equal(toReportFilename(".hidden title"), "hidden-title.md");
    assert.equal(toReportFilename("title - "), "title.md");
  });
});

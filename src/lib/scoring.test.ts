import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  getReadinessLevel,
  READINESS_CATEGORY_MAX,
  READINESS_LEVELS,
  scoreReport,
  type ReadinessCategoryId,
  type ReadinessInput,
  type ReportReadiness,
} from "./scoring";

function getCategory(result: ReportReadiness, id: ReadinessCategoryId) {
  const category = result.categories.find((item) => item.id === id);

  if (!category) {
    throw new Error(`Missing readiness category: ${id}`);
  }

  return category;
}

const COMPLETE_INPUT: ReadinessInput = {
  description:
    'When I open the login page in Chrome and enter my email and password, I click the Submit button and nothing happens every time. The page stays on the login screen and shows no error message. The console displays "Invalid credentials" after the request.',
  expected:
    "After I submit valid credentials, I should be redirected to the dashboard.",
  environment: "Chrome 120 on Windows 11",
};

const PARTIAL_INPUT: ReadinessInput = {
  description: "The login button does not work when I click it.",
  expected: "Redirect to dashboard",
  environment: "",
};

describe("scoreReport", () => {
  test("empty input scores zero and reports missing key details", () => {
    const result = scoreReport({
      description: "",
      expected: "",
      environment: "",
    });

    assert.equal(result.score, 0);
    assert.equal(result.maximum, 100);
    assert.equal(result.status, "missing_details");
    assert.equal(result.statusLabel, "Missing key details");
    assert.equal(result.categories.length, 6);
    assert.ok(result.categories.every((category) => category.points === 0));
  });

  test("an empty object is handled like empty input", () => {
    const result = scoreReport({});

    assert.equal(result.score, 0);
    assert.equal(result.status, "missing_details");
  });

  test("complete input scores 100 across every category", () => {
    const result = scoreReport(COMPLETE_INPUT);

    assert.equal(result.score, 100);
    assert.equal(result.status, "well_documented");
    assert.equal(result.statusLabel, "Well documented");
    assert.deepEqual(
      result.categories.map((category) => category.points),
      [20, 15, 20, 15, 20, 10],
    );
    assert.ok(
      result.categories.every(
        (category) => category.points === category.maxPoints,
      ),
    );
  });

  test("partial input receives partial credit and identifies missing categories", () => {
    const result = scoreReport(PARTIAL_INPUT);

    assert.equal(result.score, 55);
    assert.equal(result.status, "needs_details");
    assert.equal(result.statusLabel, "Needs more detail");
    assert.deepEqual(
      result.categories.map((category) => category.points),
      [8, 15, 12, 0, 20, 0],
    );
    assert.equal(getCategory(result, "environmentContext").points, 0);
    assert.equal(getCategory(result, "evidence").points, 0);
  });

  test("whitespace-only input scores zero", () => {
    const result = scoreReport({
      description: "   \n\t  ",
      expected: " \n ",
      environment: "\t  ",
    });

    assert.equal(result.score, 0);
    assert.ok(result.categories.every((category) => category.points === 0));
  });

  test("does not award expected-behavior or environment points from the description alone", () => {
    const result = scoreReport({
      description:
        "On Chrome I click login and it stays blank every time. I expected a dashboard.",
    });

    assert.equal(getCategory(result, "expectedBehavior").points, 0);
    assert.equal(getCategory(result, "environmentContext").points, 0);
    assert.ok(getCategory(result, "actualBehavior").points > 0);
    assert.ok(getCategory(result, "reproductionDetails").points > 0);
  });

  test("handles description length boundaries deterministically", () => {
    const fourteen = scoreReport({ description: "x".repeat(14) });
    const fifteen = scoreReport({ description: "x".repeat(15) });
    const fiftyNine = scoreReport({ description: "x".repeat(59) });
    const sixty = scoreReport({ description: "x".repeat(60) });
    const oneNineteen = scoreReport({ description: "x".repeat(119) });
    const oneTwenty = scoreReport({ description: "x".repeat(120) });

    assert.equal(getCategory(fourteen, "problemDescription").points, 0);
    assert.equal(getCategory(fifteen, "problemDescription").points, 8);
    assert.equal(getCategory(fiftyNine, "problemDescription").points, 8);
    assert.equal(getCategory(sixty, "problemDescription").points, 14);
    assert.equal(getCategory(oneNineteen, "problemDescription").points, 14);
    assert.equal(getCategory(oneTwenty, "problemDescription").points, 20);
  });

  test("handles expected-behavior and environment boundaries", () => {
    const shortExpected = scoreReport({ expected: "123456789" });
    const longExpected = scoreReport({ expected: "1234567890" });
    const shortEnvironment = scoreReport({ environment: "x" });
    const genericEnvironment = scoreReport({ environment: "asdf" });
    const specificEnvironment = scoreReport({ environment: "iOS" });

    assert.equal(getCategory(shortExpected, "expectedBehavior").points, 8);
    assert.equal(getCategory(longExpected, "expectedBehavior").points, 15);
    assert.equal(getCategory(shortEnvironment, "environmentContext").points, 5);
    assert.equal(
      getCategory(genericEnvironment, "environmentContext").points,
      10,
    );
    assert.equal(
      getCategory(specificEnvironment, "environmentContext").points,
      15,
    );
  });

  test("long input never exceeds the 100-point maximum", () => {
    const result = scoreReport({
      description: "x".repeat(5000),
      expected: "y".repeat(2000),
      environment: "z".repeat(500),
    });

    assert.ok(result.score >= 0 && result.score <= 100);
    assert.ok(
      result.categories.every(
        (category) =>
          category.points >= 0 && category.points <= category.maxPoints,
      ),
    );
  });

  test("category maximums sum to 100 and category points sum to the score", () => {
    const maximum = Object.values(READINESS_CATEGORY_MAX).reduce(
      (total, value) => total + value,
      0,
    );
    assert.equal(maximum, 100);

    const inputs: ReadinessInput[] = [
      {},
      { description: "x".repeat(15) },
      { description: "The app crashes", expected: "It should load" },
      { description: "I click save and nothing happens every time" },
      COMPLETE_INPUT,
      PARTIAL_INPUT,
    ];

    for (const input of inputs) {
      const result = scoreReport(input);
      const categoryTotal = result.categories.reduce(
        (total, category) => total + category.points,
        0,
      );

      assert.equal(categoryTotal, result.score);
      assert.equal(result.status, getReadinessLevel(result.score).status);
      assert.ok(result.score >= 0 && result.score <= 100);
    }
  });

  test("thresholds map to centralized status labels", () => {
    assert.equal(getReadinessLevel(0).status, "missing_details");
    assert.equal(getReadinessLevel(49).status, "missing_details");
    assert.equal(getReadinessLevel(50).status, "needs_details");
    assert.equal(getReadinessLevel(79).status, "needs_details");
    assert.equal(getReadinessLevel(80).status, "well_documented");
    assert.equal(getReadinessLevel(100).status, "well_documented");
    assert.equal(getReadinessLevel(-10).status, "missing_details");
    assert.equal(getReadinessLevel(120).status, "well_documented");
    assert.equal(getReadinessLevel(Number.NaN).status, "missing_details");
    assert.equal(READINESS_LEVELS.length, 3);
  });
});

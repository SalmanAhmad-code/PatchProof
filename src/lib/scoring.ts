export type ReadinessInput = {
  description?: string | null;
  expected?: string | null;
  environment?: string | null;
};

export const READINESS_CATEGORY_MAX = {
  problemDescription: 20,
  expectedBehavior: 15,
  actualBehavior: 20,
  environmentContext: 15,
  reproductionDetails: 20,
  evidence: 10,
} as const;

export type ReadinessCategoryId = keyof typeof READINESS_CATEGORY_MAX;

export const READINESS_LEVELS = [
  {
    status: "well_documented",
    minScore: 80,
    label: "Well documented",
    summary: "The report covers the main details a reviewer needs.",
  },
  {
    status: "needs_details",
    minScore: 50,
    label: "Needs more detail",
    summary: "Some important context is still missing.",
  },
  {
    status: "missing_details",
    minScore: 0,
    label: "Missing key details",
    summary: "Several core details are missing.",
  },
] as const;

export type ReadinessStatus = (typeof READINESS_LEVELS)[number]["status"];

export type ReadinessCategory = {
  id: ReadinessCategoryId;
  label: string;
  points: number;
  maxPoints: number;
  reason: string;
};

export type ReportReadiness = {
  score: number;
  maximum: 100;
  status: ReadinessStatus;
  statusLabel: string;
  statusSummary: string;
  categories: ReadinessCategory[];
  explanation: string;
};

export const READINESS_EXPLANATION =
  "This score measures how completely your input describes the problem. It does not use AI guesses and does not measure correctness, confidence, severity, or whether the bug is fixed.";

const CATEGORY_LABELS: Record<ReadinessCategoryId, string> = {
  problemDescription: "Problem description",
  expectedBehavior: "Expected behavior",
  actualBehavior: "Actual behavior",
  environmentContext: "Environment / context",
  reproductionDetails: "Reproduction details",
  evidence: "Evidence in description",
};

const SYMPTOM_PATTERN =
  /\b(?:nothing happens|does nothing|no action|no response|not responding|unresponsive|doesn't work|does not work|not working|broken|fails?|failure|errors?|exceptions?|crash(?:es|ed)?|freez(?:e|es|ing)|stuck|timeouts?|timed out|blank|wrong|incorrect|missing|unable|cannot|can't|won't|redirect(?:s|ed|ing)?|loading|disabled|unexpected|http\s*[45]\d{2})\b/i;

const OUTCOME_DETAIL_PATTERN =
  /\b(?:nothing happens|does nothing|no action|no response|not responding|errors?|exceptions?|crash(?:es|ed)?|freez(?:e|es|ing)|stuck|timeouts?|timed out|blank|wrong|incorrect|missing|unresponsive|status(?:\s+code)?\s*[:=]?\s*[1-5]\d{2}|http\s*[45]\d{2}|[45]\d{2}\s+(?:error|response)|console|log(?:s)?|message)\b/i;

const ENVIRONMENT_CONTEXT_PATTERN =
  /\b(?:chrome|chromium|firefox|safari|edge|opera|brave|windows|macos|mac os|linux|ubuntu|android|ios|iphone|ipad|mobile|desktop|tablet|laptop|browser|version|v?\d+\.\d+|production|prod|staging|stage|development|dev|test|qa|server|localhost|api|database|db)\b/i;

const ACTION_PATTERN =
  /\b(?:step|steps|click(?:ed|ing)?|tap(?:ped|ping)?|press(?:ed|ing)?|submit(?:ted|ting)?|enter(?:ed|ing)?|type(?:d|ing)?|open(?:ed|ing)?|navigate(?:d|ing)?|go to|visit(?:ed|ing)?|load(?:ed|ing)?|refresh(?:ed|ing)?|reload(?:ed|ing)?|select(?:ed|ing)?|choose|scroll(?:ed|ing)?|upload(?:ed|ing)?|download(?:ed|ing)?|login|log in|sign in|sign up|search(?:ed|ing)?|drag(?:ged|ging)?|drop(?:ped|ping)?|toggle(?:d|ing)?|enable(?:d|ing)?|disable(?:d|ing)?)\b/i;

const REPRODUCTION_CONDITION_PATTERN =
  /\b(?:every time|always|sometimes|intermittent(?:ly)?|reproduc(?:e|ed|ible|ibly)?|consistently|randomly|occasionally|rarely|once|twice|first time|when|whenever|after|before|while|if|on (?:the )?[^.!?]{1,40}(?:page|screen|view))\b/i;

const EVIDENCE_STRONG_PATTERN =
  /["“][^"”]{3,}["”]|\b(?:error|exception|warning|failed)\s*[:\-]\s*\S+|\b(?:http|status(?:\s+code)?)\s*[:=]?\s*[1-5]\d{2}\b|\b(?:type|reference|syntax|range|nullpointer)error\b|\b(?:stack trace|traceback|console(?: log)?|devtools|network tab|request id|correlation id|screenshot|screen recording|error code)\b|\b[45]\d{2}\s+(?:error|response)\b/i;

const EVIDENCE_GENERIC_PATTERN =
  /\b(?:error|exception|warning|log|console|status|message|traceback|stack)\b/i;

function normalizeText(value: string | null | undefined): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

function clampScore(score: number): number {
  if (!Number.isFinite(score)) return 0;
  return Math.max(0, Math.min(100, Math.round(score)));
}

function makeCategory(
  id: ReadinessCategoryId,
  points: number,
  reason: string,
): ReadinessCategory {
  return {
    id,
    label: CATEGORY_LABELS[id],
    points: Math.max(0, Math.min(points, READINESS_CATEGORY_MAX[id])),
    maxPoints: READINESS_CATEGORY_MAX[id],
    reason,
  };
}

function scoreProblemDescription(description: string): ReadinessCategory {
  const length = description.length;

  if (length >= 120) {
    return makeCategory(
      "problemDescription",
      20,
      "The description is detailed and provides enough context.",
    );
  }

  if (length >= 60) {
    return makeCategory(
      "problemDescription",
      14,
      "The description is present but could use more context.",
    );
  }

  if (length >= 15) {
    return makeCategory(
      "problemDescription",
      8,
      "The description is brief; add more context about the problem.",
    );
  }

  return makeCategory(
    "problemDescription",
    0,
    "The description is empty or shorter than 15 characters.",
  );
}

function scoreExpectedBehavior(expected: string): ReadinessCategory {
  const length = expected.length;

  if (length === 0) {
    return makeCategory(
      "expectedBehavior",
      0,
      "Expected behavior was not provided.",
    );
  }

  if (length < 10) {
    return makeCategory(
      "expectedBehavior",
      8,
      "Expected behavior is present but very short.",
    );
  }

  return makeCategory(
    "expectedBehavior",
    15,
    "Expected behavior is described.",
  );
}

function scoreActualBehavior(description: string): ReadinessCategory {
  const hasSymptom = SYMPTOM_PATTERN.test(description);
  const hasOutcomeDetail = OUTCOME_DETAIL_PATTERN.test(description);

  if (hasSymptom && hasOutcomeDetail) {
    return makeCategory(
      "actualBehavior",
      20,
      "The description states a specific observed behavior or error.",
    );
  }

  if (hasSymptom) {
    return makeCategory(
      "actualBehavior",
      12,
      "The description mentions a symptom but lacks a specific observed outcome.",
    );
  }

  return makeCategory(
    "actualBehavior",
    0,
    "The description does not state what actually happened.",
  );
}

function scoreEnvironmentContext(environment: string): ReadinessCategory {
  const length = environment.length;

  if (length === 0) {
    return makeCategory(
      "environmentContext",
      0,
      "Environment or context was not provided.",
    );
  }

  if (length < 3) {
    return makeCategory(
      "environmentContext",
      5,
      "Environment or context is present but too short to be useful.",
    );
  }

  if (ENVIRONMENT_CONTEXT_PATTERN.test(environment)) {
    return makeCategory(
      "environmentContext",
      15,
      "Environment or context identifies a platform, version, or environment.",
    );
  }

  return makeCategory(
    "environmentContext",
    10,
    "Environment or context is present but does not identify a platform, version, or environment.",
  );
}

function scoreReproductionDetails(description: string): ReadinessCategory {
  const hasActions = ACTION_PATTERN.test(description);
  const hasConditions = REPRODUCTION_CONDITION_PATTERN.test(description);

  if (hasActions && hasConditions) {
    return makeCategory(
      "reproductionDetails",
      20,
      "Actions and reproduction frequency or conditions are described.",
    );
  }

  if (hasActions || hasConditions) {
    return makeCategory(
      "reproductionDetails",
      10,
      "Only actions or only reproduction frequency or conditions are described.",
    );
  }

  return makeCategory(
    "reproductionDetails",
    0,
    "No actions or reproduction frequency or conditions are described.",
  );
}

function scoreEvidence(description: string): ReadinessCategory {
  if (EVIDENCE_STRONG_PATTERN.test(description)) {
    return makeCategory(
      "evidence",
      10,
      "Specific error text, code, log, or quoted output is included.",
    );
  }

  if (EVIDENCE_GENERIC_PATTERN.test(description)) {
    return makeCategory(
      "evidence",
      5,
      "A generic error or log reference is included, but no specific evidence.",
    );
  }

  return makeCategory(
    "evidence",
    0,
    "No textual evidence such as error text, code, log, or quoted output is included.",
  );
}

export function getReadinessLevel(score: number) {
  const safeScore = clampScore(score);

  return (
    READINESS_LEVELS.find((level) => safeScore >= level.minScore) ??
    READINESS_LEVELS[READINESS_LEVELS.length - 1]
  );
}

export function scoreReport(input: ReadinessInput): ReportReadiness {
  const description = normalizeText(input.description);
  const expected = normalizeText(input.expected);
  const environment = normalizeText(input.environment);

  const categories = [
    scoreProblemDescription(description),
    scoreExpectedBehavior(expected),
    scoreActualBehavior(description),
    scoreEnvironmentContext(environment),
    scoreReproductionDetails(description),
    scoreEvidence(description),
  ];

  const score = clampScore(
    categories.reduce((total, category) => total + category.points, 0),
  );
  const level = getReadinessLevel(score);

  return {
    score,
    maximum: 100,
    status: level.status,
    statusLabel: level.label,
    statusSummary: level.summary,
    categories,
    explanation: READINESS_EXPLANATION,
  };
}

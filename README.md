# PatchProof

PatchProof turns a rough bug description into a structured, evidence-aware bug
report. It suggests reproduction steps, missing information, possible causes,
and a test checklist, then exports the result as GitHub-ready Markdown.

The app deliberately separates **user-reported facts** from **unverified AI
hypotheses**. It does not claim to reproduce the bug or run tests.

## Stack

- Next.js 16 App Router with Cache Components and Partial Prefetching
- React 19 and TypeScript
- Tailwind CSS v4
- Google Gemini through `@google/genai`
- Zod validation for both request input and model output

## How it works

1. `/analyze` collects a description, expected behavior, and environment.
2. The browser sends `POST /api/analyze` with JSON.
3. The route validates the request with `bugInputSchema` and rejects oversized
   or malformed input.
4. The server calls Gemini with a system prompt that treats the report as
   untrusted data and requires a JSON response.
5. `analysisSchema` validates and bounds the model output. Invalid or empty
   model output returns a `502` instead of being rendered.
6. `scoreReport` produces a deterministic 0–100 Report Readiness Score from the
   validated input only, with a category breakdown and reasons. It is not a
   correctness, confidence, severity, or fix-verification score.
7. `buildRefinementQuestions` returns up to five prioritized questions for the
   categories that are genuinely incomplete. Questions have stable IDs, an
   explanation of why the detail matters, and optional examples.
8. The user can answer some questions or skip all. `POST /api/refine` validates
   the request with Zod, sends the original input plus the answers to Gemini,
   and returns a regenerated report in place.
9. Refinement facts are recorded as user-provided text. Original facts are
   preserved, AI hypotheses stay separate, and the readiness score is
   recalculated from the original input plus the answers only.
10. The result is rendered in the UI and can be copied as Markdown.

### Facts versus hypotheses

- `confirmedFacts` means **reported by the user**, not independently verified.
  The UI labels these as user-reported and adds a note that they were extracted
  from the original input.
- `refinementFacts` are the exact answers the user typed during refinement.
  They are labelled separately from original facts and from AI output.
- `possibleCauses` are explicitly labelled as unverified AI hypotheses.
- Reproduction steps carry an `evidenceLevel` of `confirmed` or `suggested`.
  The UI and Markdown export state that no step was executed or verified.
- Every response includes a disclaimer stating that nothing was reproduced or
  executed.

### Report Readiness Score

The score is deterministic and uses only the validated form fields. It never
uses Gemini output or inferred facts. Blank or whitespace-only fields earn zero
points for their category.

| Category | Max | What earns points |
| --- | --- | --- |
| Problem description | 20 | Description length and context (15+, 60+, and 120+ character tiers). |
| Expected behavior | 15 | The `expected` field is present and at least 10 characters. |
| Actual behavior | 20 | The description states a symptom and a specific observed outcome/error. |
| Environment / context | 15 | The `environment` field identifies a platform, version, or environment. |
| Reproduction details | 20 | The description includes actions and reproduction frequency/conditions. |
| Evidence in description | 10 | The description contains specific error text, code, log, or quoted output. |
| **Total** | **100** | |

Thresholds and labels are centralized in `src/lib/scoring.ts`:

- `80–100`: **Well documented**
- `50–79`: **Needs more detail**
- `0–49`: **Missing key details**

The score measures **completeness of the report**, not correctness, confidence,
bug severity, or whether a bug is fixed. A high score only means the input
contains the information a reviewer usually needs; it does not prove the report
is accurate.

### Refinement flow

Questions are generated deterministically from the same readiness categories, so
they only cover information that is actually missing or weak. The IDs are stable:

| ID | Asked when |
| --- | --- |
| `problem-context` | The description is short on context. |
| `expected-behavior` | Expected behavior is missing or very short. |
| `actual-behavior` | The observed outcome is missing or lacks a specific detail. |
| `environment` | Environment or context is missing or too generic. |
| `reproduction-details` | Actions or reproduction frequency/conditions are missing. |
| `evidence` | No specific error text, code, log, or quoted output is present. |

The API returns up to five questions, ordered by point deficit. A complete report
returns none rather than padding the list with invented gaps.

When the user answers:

- Only non-empty answers are sent and stored. Blank answers are ignored.
- `POST /api/refine` re-validates the original input, the answers, and the
  preserved original facts with Zod.
- The server sends the original input and the answers to Gemini as untrusted
  data. Gemini is told not to invent details or claim any step was executed.
- `confirmedFacts` remains the original set. The answers are returned separately
  as `refinementFacts`, and `possibleCauses` remains the AI-hypothesis section.
- `scoreReport` runs on the original input plus the user's answers. Model output,
  including generated facts and causes, is never scored.
- If the request fails, the current report and the form input stay in place. The
  UI shows an error with a retry action.
- On success, the report is replaced in place and the user can refine again. A
  `Skip all` action leaves the report unchanged.

### Results dashboard

The analyze page renders the result as a responsive developer dashboard:

- **Overview and readiness** — title, summary, status, report counts, and the
  deterministic 0–100 readiness score with a category breakdown.
- **Confirmed facts** — original user-reported facts, labelled as not
  independently verified.
- **Expected vs actual behavior** — the expected text and original description,
  plus any answers added during refinement.
- **Missing information and follow-up questions** — model-identified gaps and
  the deterministic refinement form, kept visually separate.
- **Reproduction steps** — each step is labelled `user-reported` or
  `AI-suggested`; the UI states that no step was executed.
- **Environment and evidence** — user-provided context, with empty states and
  actions that jump to the refinement questions.
- **Unverified hypotheses** — possible causes are labelled as AI hypotheses.
- **Test checklist** — interactive checkboxes. A checked box means the user
  marked it; PatchProof did not run the test.
- **Exports** — copy the full report, checklist, or reproduction steps as
  Markdown, preview the plain-text Markdown, or download the report as `.md`
  with a safe filename. Checklist marks are included as `[x]` with a note that
  PatchProof did not run the tests. If clipboard access fails, the UI points to
  the preview and download fallbacks.

The full Markdown export includes the summary, expected vs actual behavior,
environment, confirmed facts, reproduction steps, missing information, AI
hypotheses, the test checklist, and the readiness explanation. Empty sections
are marked `_Not provided._`; no details are invented. User and model text is
escaped so Markdown punctuation and HTML-like strings render literally, and
multiline logs are placed in fenced code blocks whose fence is longer than any
backtick run in the content.

The layout is a single column on mobile, keeps the behavior comparison in two
columns from the tablet breakpoint, and adds the sticky export/legend sidebar
from the desktop breakpoint. The report remains rendered while a refinement
request is in flight and if it fails. Checklist marks are preserved for checks
whose text is unchanged; regenerated checks start unchecked so a mark is never
attributed to a different test.

## Setup

Requirements:

- Node.js 20.9 or newer
- npm
- A Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create the local environment file:

   ```bash
   # macOS / Linux
   cp .env.example .env.local
   ```

   ```powershell
   # Windows PowerShell
   Copy-Item .env.example .env.local
   ```

3. Set `GEMINI_API_KEY` in `.env.local`. Do not commit this file and do not share
   the key.

4. Start the development server:

   ```bash
   npm run dev
   ```

5. Open [http://localhost:3000/analyze](http://localhost:3000/analyze).

## Environment variables

| Variable                    | Required | Description                                                                 |
| --------------------------- | -------- | --------------------------------------------------------------------------- |
| `GEMINI_API_KEY`            | Yes      | Server-only Gemini API key. Never use a `NEXT_PUBLIC_` prefix.              |
| `GEMINI_MODEL`              | No       | Gemini model name. Defaults to `gemini-3.8-flash` if unset or blank.        |
| `ANALYZE_RATE_LIMIT`        | No       | Requests per window for `/api/analyze`. Default `10`.                       |
| `REFINE_RATE_LIMIT`         | No       | Requests per window for `/api/refine`. Default `20`.                        |
| `RATE_LIMIT_WINDOW_SECONDS` | No       | Fixed-window length in seconds. Default `60`.                               |
| `RATE_LIMIT_BACKEND`        | No       | `memory` (default) or `upstash`.                                            |
| `UPSTASH_REDIS_REST_URL`    | No       | Upstash Redis REST URL. Required when the Upstash backend is used.          |
| `UPSTASH_REDIS_REST_TOKEN`  | No       | Upstash Redis REST token. Server-only.                                      |

Model availability depends on the API key and Google account. If the default
model is unavailable, set `GEMINI_MODEL` to a model enabled for your key.

## Scripts

```bash
npm run dev        # development server
npm run build      # production build
npm run start      # serve the production build
npm run lint       # ESLint
npm run typecheck  # TypeScript without emitting files
npm test           # scoring, refinement, export, API error, and limiter tests
```

The tests cover empty, complete, partial, whitespace-only, boundary, and long
scoring inputs, plus refinement question generation, answer merging, preserved
facts, score isolation from AI output, Zod request validation, request-body
size/encoding limits, provider error mapping (400/401/403/404/429/503/timeout/
network/malformed output), bounded retries with jitter and `Retry-After`,
memory and Upstash rate limiters, client retry hints, Markdown export, Markdown
escaping for special characters and HTML-like strings, multiline log fences,
empty-section fallbacks, safe filenames, and the interactive checklist and
reproduction-step export helpers. `tsx` is a dev-only runner used to execute the
TypeScript tests with Node's built-in test runner.

## Project structure

```text
src/
  app/
    page.tsx                 landing page
    analyze/page.tsx         client form and report state
    analyze/report-dashboard.tsx  responsive results dashboard, refinement form, exports
    api/analyze/route.ts     initial analysis route
    api/refine/route.ts      validated refinement route
    layout.tsx               root layout and metadata
    globals.css              Tailwind entry point
  lib/
    schemas.ts               Zod schemas, types, completeness compatibility
    scoring.ts               pure Report Readiness Score and rubric
    refinement-types.ts      stable question IDs and shared types
    refinement.ts            question generation, answer merging, refined report
    markdown.ts              pure GitHub Markdown report export
    markdown-format.ts       escaping and code-fence helpers
    report-export.ts         checklist, steps, and safe filename helpers
    gemini.ts                shared Gemini client, bounded retries, timeout
    ai-errors.ts             pure provider error classification and safe logging
    api-errors.ts            safe HTTP error responses and rate-limit guard
    request.ts               streaming JSON body reader with a byte cap
    rate-limit.ts            memory and Upstash fixed-window limiters
    client-request.ts        browser POST helper and safe client messages
    scoring.test.ts          scoring unit tests
    refinement.test.ts       refinement unit tests
    markdown.test.ts         report export tests
    markdown-format.test.ts  escaping, logging, and empty-field tests
    report-export.test.ts    checklist, step, and filename export tests
    ai-errors.test.ts        error mapping, retry hints, and redaction tests
    gemini.test.ts           retry, timeout, and output validation tests
    request.test.ts          body limits and schema validation tests
    rate-limit.test.ts       limiter, config, and header tests
    client-request.test.ts   client error mapping and retry-hint tests
```

`next.config.ts` enables `cacheComponents`, `partialPrefetching`, and the
security upgrade marker (`experimental.agentUpgrade`), with the Tailwind
Turbopack loader. The analyze page is a static shell; the POST routes are
dynamic and never cached.

## API

`POST /api/analyze`

Request body:

```json
{
  "description": "The login button does nothing after I enter my email.",
  "expected": "I should reach the dashboard.",
  "environment": "Chrome on Windows"
}
```

`description` is required (15–5,000 characters). `expected` and `environment`
are optional. Responses use `Cache-Control: no-store`.

`POST /api/refine`

Request body:

```json
{
  "input": {
    "description": "The login button does nothing after I enter my email.",
    "expected": "I should reach the dashboard.",
    "environment": "Chrome on Windows"
  },
  "answers": [
    {
      "questionId": "evidence",
      "answer": "The console shows \"TypeError: x is undefined\"."
    }
  ],
  "originalFacts": [
    {
      "statement": "The login button does nothing after entering an email.",
      "sourceField": "description"
    }
  ]
}
```

`answers` must contain at least one non-empty answer and at most one answer per
question ID. `originalFacts` is optional and defaults to an empty array. The
server returns the regenerated report plus `refinementQuestions`,
`refinementFacts`, and the recalculated `readiness` and `completeness` values.
The original input is echoed in `originalInput`.

Both routes share these error responses:

- `400` invalid JSON, invalid UTF-8, invalid input, blank/duplicate answers, or
  an unknown question ID
- `413` request body larger than 64 KB
- `415` non-JSON `Content-Type`
- `429` per-client rate limit or Gemini quota limit, with `Retry-After`
- `502` provider rejection, network failure, or invalid model output
- `503` missing API key, auth/model configuration problem, Gemini temporarily
  unavailable, or the rate-limit backend being unreachable
- `504` Gemini request timeout

Error bodies are `{ "error": string, "code": string, "retryAfter"?: number }`.
Provider messages, prompts, request bodies, and credentials are never returned
or logged.

## Request protection and error handling

### Validation and size limits

`src/lib/request.ts` reads the body as a stream and counts bytes itself, so a
missing or incorrect `Content-Length` cannot bypass the 64 KB cap. It requires
`application/json`, rejects invalid UTF-8, and returns a structured error before
Zod runs.

`bugInputSchema` and `refinementRequestSchema` are strict: unknown fields are
rejected, field lengths match the UI limits (5,000 / 2,000 / 500 characters and
2,000 per answer), arrays are bounded, and `questionId`, `sourceField`,
`priority`, and `evidenceLevel` accept only their allowed values.

### Rate limiting

Each route calls a per-client fixed-window limiter before reading the body.
Limits default to 10 requests/minute for `/api/analyze` and 20/minute for
`/api/refine`. Responses include `X-RateLimit-Limit`, `X-RateLimit-Remaining`,
`X-RateLimit-Reset`, and, when blocked, `Retry-After`.

Two backends are available:

- **Upstash Redis** (`RATE_LIMIT_BACKEND=upstash`, or set both Upstash
  variables). This is the shared backend for serverless or multi-instance
  deployments. Client identifiers are SHA-256 hashed before being sent to Redis.
- **In-memory** (default). This is only per process/instance and is **not
  globally reliable on serverless or multi-instance deployments**. It is
  suitable for local development or a single long-lived server.

If the configured limiter is unreachable, the route fails closed with `503`
instead of silently allowing the request.

Client identity comes from `X-Forwarded-For` (first hop), then `X-Real-IP`, then
`CF-Connecting-IP`. Only deploy behind a proxy that overwrites these headers;
otherwise a direct client can spoof them.

### Gemini failures and retries

`src/lib/ai-errors.ts` is a pure mapping module and `src/lib/gemini.ts` applies
bounded retries:

- Retried (up to 3 attempts total): timeouts, network errors, `500`, `502`,
  `503`, `504`, and malformed model output.
- Never retried: `400`, `401`, `403`, `404`, and `429` (quota or auth problems
  would only burn more requests).
- Backoff is exponential with full jitter, capped at 5 seconds.
- `Retry-After` is honored when it fits within a 10-second budget; a longer
  value stops retries and returns `429`/`503` with `Retry-After` instead.
- Each attempt has a 20-second abort timeout.

The client shows a safe message and keeps the form, report, and previous
refinement answers intact. Duplicate submits are blocked by refs in
`src/app/analyze/page.tsx`, and a server `Retry-After` value is appended to the
message as “Try again in N seconds.”

### Privacy

The description, expected behavior, environment, and refinement answers are sent
from the server to Google's Gemini API to generate the report. PatchProof itself
has no database and does not store report text after the request completes.
Google's handling of API requests is governed by its own terms and policies;
this project makes no claim about Google's retention or deletion behavior.

The API key is read from `GEMINI_API_KEY` only on the server and is never
returned in API responses; an accidental exact echo is redacted. Server logs
record only a bounded error name, status, and code — never exception messages,
report content, prompts, or provider payloads.

Do not submit passwords, tokens, personal data, customer records, or private
source code.

## Limitations and deployment

- There is **no authentication**. Rate limiting is per client, not per account,
  and the in-memory backend is not shared across instances. Use the Upstash
  backend and add authentication before exposing the app publicly.
- There is no database or persistence; results live only in the browser tab.
- AI output can still be wrong even when it passes schema validation. Review
  every report before using it.
- The completeness score is a heuristic based on keyword and length checks.
- The Report Readiness Score measures completeness of the submitted input, not
  correctness, confidence, severity, or whether a bug is fixed. Refinement
  answers increase the score only because the user supplied more information;
  AI-generated text never does.
- Refinement questions are deterministic and only cover scored gaps. A report
  that already covers every category returns no questions.
- Test checklist marks are local UI state only. A checked item means the user
  marked it; it does not mean PatchProof ran or passed a test. Marks are not
  persisted and reset for any regenerated check whose text changes.
- The model is instructed not to claim execution, but AI output can still be
  wrong. Review the regenerated report before using it.
- The API key is read only in the server route. Never move it into a client
  component, a `NEXT_PUBLIC_` variable, a commit, or a screenshot.
- When deploying, set `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`) in the
  hosting provider's environment settings. Keep `.env.local` out of version
  control.
- Keep Next.js patched. This repository uses Next.js 16.4.6, which resolves the
  previously reported security advisory (`npm audit --omit=dev` reports zero
  production vulnerabilities).

## Troubleshooting

- **`AI service is not configured`**: `GEMINI_API_KEY` is missing from the
  server environment. Restart the dev server after editing `.env.local`.
- **`Gemini is currently busy` or quota errors**: retry later or check the
  Gemini API quota for the key.
- **Model not found**: set `GEMINI_MODEL` to a model available to your key.
- **`The AI returned an unreadable response`**: the model returned empty, invalid
  JSON, or output outside the schema. Retry the analysis.

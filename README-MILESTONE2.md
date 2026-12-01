# PatchProof — Milestone 2

The milestone 2 implementation is included in the main application. See
[`README.md`](./README.md) for current setup and architecture details.

Included in this milestone:

- `/analyze` form for description, expected behavior, and environment
- `POST /api/analyze` server route using `@google/genai`
- Zod validation for request input and model output
- Deterministic 0–100 Report Readiness Score with category breakdown and tests
- User-controlled refinement flow with stable question IDs and Zod validation
- Responsive developer dashboard with readiness, facts, expected vs actual
  behavior, missing information, follow-up questions, reproduction steps,
  environment/evidence, and unverified hypotheses kept visually distinct
- Interactive test checklist that records only what the user marked; PatchProof
  never claims to have run a test
- Copy, preview, and download exports for the full report, checklist, and
  reproduction steps, including user checklist marks; empty sections are marked
  not provided and untrusted text is escaped

Operational notes:

- `GEMINI_API_KEY` is server-only. Never expose it with `NEXT_PUBLIC_`, in a
  client component, or in a commit. It is never returned in a response and is
  redacted from logs.
- Request bodies are size-limited, JSON-only, and validated with strict Zod
  schemas. Provider errors are mapped to safe status codes and messages.
- Rate limiting is per client. The default in-memory backend is per-instance and
  not globally reliable on serverless or multi-instance deployments; configure
  Upstash Redis for those environments. There is still no authentication.
- Report content is sent from the server to Google's Gemini API. PatchProof does
  not persist it. Google's own retention and deletion behavior is governed by
  its terms; this project makes no claim about it.
- The Report Readiness Score measures input completeness, not correctness,
  confidence, severity, or whether a bug is fixed.
- Gemini output is validated with Zod but can still be wrong. Review all
  results.

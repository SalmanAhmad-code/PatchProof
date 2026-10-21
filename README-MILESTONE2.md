# PatchProof — Milestone 2

1. From your existing project directory, install dependencies:
   `npm install @google/genai zod`
2. Copy the included `src` folder into your existing `src` folder (merge, replace `src/app/analyze/page.tsx`). Do **not** delete the landing page.
3. Copy `.env.example` to `.env.local`, and replace the placeholder with a Gemini API key from Google AI Studio.
4. Start with `npm run dev` and open `http://localhost:3000/analyze`.
5. Check with `npx tsc --noEmit`, `npm run lint`, `npm run build`.

Never expose `GEMINI_API_KEY` with `NEXT_PUBLIC_`, in client components, or in GitHub.

For a public hackathon deployment, add rate limiting and abuse controls before publishing: unauthenticated API calls can consume your paid or free Gemini quota. This starter deliberately does not claim to have rate limiting.

The completeness score is a deterministic heuristic, not a validated quality metric. Gemini output is validated using Zod, but it can still be wrong. Review all results.

import Link from "next/link";

const features = [
  {
    number: "01",
    title: "Clear reproduction steps",
    description:
      "Turn scattered descriptions into an ordered set of steps a developer can follow.",
  },
  {
    number: "02",
    title: "Find missing details",
    description:
      "Identify unanswered questions before a bug gets passed between teammates.",
  },
  {
    number: "03",
    title: "Test with confidence",
    description:
      "Get suggested checks to help verify the issue and confirm a future fix.",
  },
  {
    number: "04",
    title: "Ready for GitHub",
    description:
      "Export a structured issue without rewriting the same report from scratch.",
  },
];

export default function Home() {
  return (
    <main className="min-h-screen bg-[#080e1b] text-white">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[680px] bg-[radial-gradient(ellipse_at_55%_10%,rgba(53,99,236,.19),transparent_60%)]" />
      <div className="relative mx-auto max-w-7xl px-5 sm:px-8">
        <header className="flex h-20 items-center justify-between border-b border-white/10">
          <Link
            href="/"
            className="flex items-center gap-3 text-xl font-bold tracking-tight"
          >
            <span className="grid size-9 place-items-center rounded-xl bg-blue-500 text-white">
              ✳
            </span>{" "}
            PatchProof<span className="text-blue-400">.</span>
          </Link>
          <nav className="hidden items-center gap-8 text-sm text-slate-400 md:flex">
            <a href="#features" className="hover:text-white">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-white">
              How it works
            </a>
            <a href="#privacy" className="hover:text-white">
              Privacy
            </a>
            <a
              href="https://github.com"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-white"
            >
              GitHub
            </a>
          </nav>
          <Link
            href="/analyze"
            className="rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold transition hover:bg-white/10"
          >
            Launch app ↗
          </Link>
        </header>
        <section className="grid items-center gap-14 py-20 lg:grid-cols-[1.05fr_.95fr] lg:py-28">
          <div>
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-blue-400/25 bg-blue-500/10 px-4 py-2 text-xs font-semibold tracking-wide text-blue-300">
              <span className="size-2 rounded-full bg-blue-400" /> BUILT FOR
              DEVELOPERS & QA TEAMS
            </div>
            <h1 className="max-w-2xl text-5xl font-bold leading-[1.08] tracking-[-.055em] sm:text-6xl xl:text-7xl">
              Less guessing.
              <br />
              <span className="text-blue-400">Better bug reports.</span>
            </h1>
            <p className="mt-7 max-w-xl text-lg leading-8 text-slate-400">
              Turn vague bug descriptions into structured reports with suggested
              reproduction steps, missing details, and testing checklists.
              Powered by AI, guided by evidence.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link
                href="/analyze"
                className="rounded-xl bg-blue-500 px-6 py-3.5 font-semibold text-white shadow-[0_12px_40px_rgba(59,130,246,.2)] transition hover:bg-blue-400"
              >
                Analyze a bug →
              </Link>
              <a
                href="#how-it-works"
                className="rounded-xl border border-white/15 px-6 py-3.5 font-semibold text-slate-200 hover:bg-white/10"
              >
                See how it works
              </a>
            </div>
            <p className="mt-6 text-xs text-slate-500">
              No signup required for the first version · AI suggestions are not
              verified tests
            </p>
          </div>
          <div className="relative rounded-3xl border border-white/10 bg-[#101a2c] p-4 shadow-2xl shadow-black/30 sm:p-6">
            <div className="mb-5 flex items-center justify-between border-b border-white/10 pb-4">
              <div className="flex items-center gap-2">
                <span className="size-2.5 rounded-full bg-rose-400" />
                <span className="size-2.5 rounded-full bg-amber-400" />
                <span className="size-2.5 rounded-full bg-emerald-400" />
              </div>
              <span className="text-xs text-slate-500">
                patchproof / example analysis
              </span>
            </div>
            <div className="rounded-2xl border border-white/10 bg-[#0b1323] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-bold uppercase tracking-wider text-blue-400">
                  Bug report
                </span>
                <span className="rounded-full bg-amber-400/10 px-3 py-1 text-xs text-amber-300">
                  Needs information
                </span>
              </div>
              <h3 className="mt-3 text-lg font-semibold">
                Login button doesn’t respond
              </h3>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                “I enter my email and password, but I can’t get to the
                dashboard.”
              </p>
              <div className="mt-5 flex items-center justify-between text-xs">
                <span className="text-slate-400">Example readiness</span>
                <span className="font-bold text-blue-300">45 / 100</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div className="h-full w-[45%] rounded-full bg-blue-500" />
              </div>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-[#0b1323] p-4">
                <div className="mb-3 text-xs font-semibold text-emerald-300">
                  ✓ Reported facts
                </div>
                <p className="text-sm leading-6 text-slate-300">
                  Chrome on Windows
                  <br />
                  Dashboard redirect expected
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#0b1323] p-4">
                <div className="mb-3 text-xs font-semibold text-amber-300">
                  ? Missing details
                </div>
                <p className="text-sm leading-6 text-slate-300">
                  Any error message?
                  <br />
                  Does a request fire?
                </p>
              </div>
            </div>
            <div className="mt-3 rounded-xl border border-blue-400/15 bg-blue-400/5 px-4 py-3 text-xs leading-5 text-slate-400">
              ✦ Example only. PatchProof distinguishes reported facts from
              unverified suggestions.
            </div>
          </div>
        </section>
        <section id="features" className="border-t border-white/10 py-20">
          <p className="text-sm font-semibold uppercase tracking-[.18em] text-blue-400">
            Everything you need
          </p>
          <h2 className="mt-3 max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">
            From “it’s broken” to a report your team can use.
          </h2>
          <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {features.map((f) => (
              <div
                key={f.number}
                className="rounded-2xl border border-white/10 bg-white/[.035] p-6"
              >
                <span className="text-sm font-semibold text-blue-400">
                  {f.number}
                </span>
                <h3 className="mt-7 text-lg font-semibold">{f.title}</h3>
                <p className="mt-3 text-sm leading-7 text-slate-400">
                  {f.description}
                </p>
              </div>
            ))}
          </div>
        </section>
        <section id="how-it-works" className="border-t border-white/10 py-20">
          <p className="text-sm font-semibold uppercase tracking-[.18em] text-blue-400">
            A simpler workflow
          </p>
          <h2 className="mt-3 text-3xl font-bold sm:text-4xl">
            Three steps to clarity.
          </h2>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {[
              {
                n: "1",
                title: "Describe the issue",
                body: "Tell us what happened, what you expected, and your environment.",
              },
              {
                n: "2",
                title: "Review AI suggestions",
                body: "Inspect the facts, open questions, suggested steps, and possible tests.",
              },
              {
                n: "3",
                title: "Share a better report",
                body: "Copy the structured issue to your team or GitHub.",
              },
            ].map((s) => (
              <div key={s.n} className="flex gap-4">
                <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-500/15 font-bold text-blue-300">
                  {s.n}
                </div>
                <div>
                  <h3 className="font-semibold">{s.title}</h3>
                  <p className="mt-2 text-sm leading-7 text-slate-400">
                    {s.body}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
        <section id="privacy" className="border-t border-white/10 py-16">
          <p className="text-sm font-semibold uppercase tracking-[.18em] text-blue-400">
            Privacy
          </p>
          <h2 className="mt-3 text-3xl font-bold sm:text-4xl">
            What happens to your report.
          </h2>
          <div className="mt-8 grid gap-6 text-sm leading-7 text-slate-400 md:grid-cols-2">
            <div>
              <h3 className="font-semibold text-slate-200">
                Sent to Google Gemini
              </h3>
              <p className="mt-2">
                The description, expected behavior, environment, and any
                refinement answers you submit are sent from the PatchProof
                server to Google&apos;s Gemini API so a report can be generated.
                They are not processed only inside your browser.
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-slate-200">
                Not stored by PatchProof
              </h3>
              <p className="mt-2">
                PatchProof has no database and does not save your report text
                after the request completes. Google&apos;s own handling of API
                requests is governed by its terms and policies. We make no
                promise about how long Google retains request content or whether
                it can be deleted on request.
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-slate-200">
                Avoid sensitive content
              </h3>
              <p className="mt-2">
                Do not submit passwords, API keys, access tokens, personal data,
                customer records, or private source code. Redact logs and
                screenshots before pasting them.
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-slate-200">
                Server-side key
              </h3>
              <p className="mt-2">
                The Gemini API key is read only on the server and is never sent
                to the browser. Requests are rate limited, and server logs omit
                report content and credentials.
              </p>
            </div>
          </div>
        </section>
        <section className="my-10 rounded-3xl border border-blue-400/20 bg-gradient-to-r from-blue-600/20 to-indigo-500/10 px-8 py-12 text-center">
          <h2 className="text-3xl font-bold">
            Your next bug report can be better.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-slate-400">
            Spend less time clarifying issues and more time solving them.
          </p>
          <Link
            href="/analyze"
            className="mt-7 inline-flex rounded-xl bg-blue-500 px-6 py-3.5 font-semibold hover:bg-blue-400"
          >
            Get started →
          </Link>
        </section>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 py-8 text-sm text-slate-500">
          <span>© 2026 PatchProof</span>
          <span>Built to make debugging clearer.</span>
        </footer>
      </div>
    </main>
  );
}

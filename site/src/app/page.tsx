const CAPABILITIES = [
  {
    title: "Structured Work Requests",
    description:
      "Capture, prioritize, and track cross-team requests across operations, finance, support, and engineering with clear status transitions.",
  },
  {
    title: "Operations Console",
    description:
      "Monitor organization-wide workload counts, inspect recent activity, and keep operational settings visible from one unified workspace.",
  },
  {
    title: "Company Policy Knowledge Base",
    description:
      "Publish versioned, team-scoped internal policies in Markdown so every team member can look up reliable rules without guesswork.",
  },
] as const;

export default function Home() {
  return (
    <div className="flex flex-1 flex-col bg-background font-sans text-foreground">
      <header className="border-b border-zinc-200 dark:border-zinc-800">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <span className="text-base font-semibold tracking-tight">
            WorkBot
          </span>
          <span className="rounded-full border border-zinc-200 px-3 py-1 text-xs font-medium text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
            Enterprise Workflow Platform
          </span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-16 px-4 py-16 sm:px-6 sm:py-24">
        <section className="max-w-2xl space-y-5">
          <p className="font-mono text-xs uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
            WorkBot
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-5xl">
            Automate internal operations with clarity.
          </h1>
          <p className="text-base leading-relaxed text-zinc-600 dark:text-zinc-400 sm:text-lg">
            WorkBot is an enterprise AI workflow platform that automates
            repetitive operations, connects internal tools, and keeps team
            processes reliable at scale.
          </p>
        </section>

        <section aria-labelledby="capabilities-heading" className="space-y-6">
          <h2
            id="capabilities-heading"
            className="text-sm font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
          >
            Core Capabilities
          </h2>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {CAPABILITIES.map((capability, index) => (
              <article
                key={capability.title}
                className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-zinc-50/60 p-6 dark:border-zinc-800 dark:bg-zinc-900/50"
              >
                <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  0{index + 1}
                </span>
                <h3 className="text-lg font-semibold tracking-tight text-foreground">
                  {capability.title}
                </h3>
                <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {capability.description}
                </p>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-200 dark:border-zinc-800">
        <div className="mx-auto flex w-full max-w-5xl flex-col items-start justify-between gap-2 px-4 py-6 text-xs text-zinc-500 sm:flex-row sm:items-center sm:px-6 dark:text-zinc-400">
          <span>WorkBot</span>
          <span>Reliable enterprise workflows at scale.</span>
        </div>
      </footer>
    </div>
  );
}

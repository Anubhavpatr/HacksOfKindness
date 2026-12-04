import Link from "next/link";

const stages = [
  {
    number: "01",
    title: "One clear handover",
    description: "A proposed shared starting point for transfer information, so rural teams can spend less time repeating the same details.",
  },
  {
    number: "02",
    title: "A coordinated response",
    description: "A future view of receiving-team readiness and transport coordination, with each responsibility made clear.",
  },
  {
    number: "03",
    title: "People make the call",
    description: "Clinical acceptance and transport decisions remain with the people responsible for care, at every stage.",
  },
];

export default function Home() {
  return (
    <div className="min-h-screen">
      <header className="border-b border-[#d8e1d9]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-6 sm:px-10">
          <a href="#main" className="text-2xl font-bold tracking-tight" aria-label="Relay home">
            <span aria-hidden="true" className="mr-2 text-[#276452]">↗</span>Relay
          </a>
          <span className="rounded-full border border-[#bccfc1] px-3 py-1 text-xs font-semibold tracking-wide text-[#305846]">
            Synthetic-data demo
          </span>
        </div>
      </header>

      <main id="main" className="mx-auto max-w-6xl px-6 sm:px-10">
        <section className="grid gap-10 py-16 sm:py-24 lg:grid-cols-[1.5fr_1fr] lg:items-end lg:gap-16" aria-labelledby="relay-title">
          <div>
            <p className="mb-6 text-xs font-semibold uppercase tracking-[0.18em] text-[#476655]">Rural care. Shared purpose.</p>
            <h1 id="relay-title" className="text-6xl font-semibold tracking-tighter sm:text-8xl">Relay</h1>
            <p className="mt-6 max-w-xl text-3xl leading-tight tracking-tight sm:text-5xl">One handover.<br />Coordinated care.</p>
            <p className="mt-8 max-w-lg text-base leading-7 text-[#4b6256] sm:text-lg">
              Exploring a simpler way for rural healthcare teams to coordinate patient transfers — from the first handover to the next team in care.
            </p>
            <Link href="/transfers" prefetch={false} className="mt-8 inline-block rounded-lg bg-[#183f33] px-6 py-3 font-semibold text-white">Open transfer drafts <span aria-hidden="true">→</span></Link>
          </div>
          <aside className="rounded-2xl bg-[#183f33] p-8 text-[#f5f6ee] sm:p-10" aria-labelledby="foundation-title">
            <span aria-hidden="true" className="text-4xl text-[#c3db94]">↗</span>
            <h2 id="foundation-title" className="mt-8 text-2xl font-medium tracking-tight">A foundation for better handovers.</h2>
            <p className="mt-4 text-sm leading-6 text-[#d3e1d5]">
              Create and edit synthetic handover drafts in this local prototype. Transfer coordination, clinical tools, and hospital integrations are not available yet.
            </p>
            <p className="mt-8 border-t border-[#638573] pt-5 text-xs font-medium uppercase tracking-widest text-[#c3db94]">Built around human decisions</p>
          </aside>
        </section>

        <section className="border-t border-[#d8e1d9] py-12 sm:py-16" aria-labelledby="direction-title">
          <div className="mb-10 flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="direction-title" className="text-2xl font-semibold tracking-tight">The direction we’re exploring</h2>
            <p className="text-sm text-[#52695b]">Proposed workflow · Not yet implemented</p>
          </div>
          <ol className="grid gap-8 md:grid-cols-3 md:gap-10">
            {stages.map((stage) => (
              <li key={stage.number}>
                <span className="font-mono text-sm text-[#476655]">{stage.number} /</span>
                <h3 className="mt-4 text-lg font-semibold">{stage.title}</h3>
                <p className="mt-3 text-sm leading-6 text-[#4b6256]">{stage.description}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="border-t border-[#d8e1d9]">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-6 py-7 text-xs leading-5 text-[#4b6256] sm:flex-row sm:justify-between sm:px-10">
          <p>Relay · A HacksOfKindness project</p>
          <p>Synthetic data only. Not for clinical use or real patient information.</p>
        </div>
      </footer>
    </div>
  );
}

import Link from "next/link";

export default function TransfersLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <a href="#draft-content" className="sr-only focus:not-sr-only focus:block focus:p-4">Skip to content</a>
      <header className="border-b border-[#d8e1d9]">
        <nav aria-label="Main navigation" className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-6 sm:px-10">
          <Link href="/" className="text-2xl font-bold tracking-tight"><span aria-hidden="true" className="mr-2 text-[#276452]">↗</span>Relay</Link>
          <Link href="/transfers" prefetch={false} className="font-semibold underline underline-offset-4">Transfer drafts</Link>
        </nav>
      </header>
      <main id="draft-content" className="mx-auto max-w-6xl px-6 py-8 sm:px-10 sm:py-12">
        <p className="mb-8 rounded-xl border border-[#bccfc1] bg-[#edf2e8] px-4 py-3 text-sm leading-6 text-[#305846]">
          <strong>Synthetic-data demo · Local use only.</strong> Never enter real patient information. Drafts do not request care or confirm acceptance or transport.
        </p>
        {children}
      </main>
      <footer className="mx-auto max-w-6xl px-6 py-8 text-xs text-[#4b6256] sm:px-10">Relay · Human-controlled decisions. Not for clinical use.</footer>
    </div>
  );
}

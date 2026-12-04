"use client";

import Link from "next/link";

export default function TransfersError({ retry }: { retry: () => void }) {
  return (
    <section role="alert" className="rounded-2xl border border-[#d8e1d9] p-8">
      <h1 className="text-2xl font-semibold">Drafts are temporarily unavailable</h1>
      <p className="my-4 text-[#4b6256]">We could not load transfer drafts. Please try again when the local database is available.</p>
      <button onClick={() => retry()} className="mr-6 rounded-lg bg-[#183f33] px-5 py-3 font-semibold text-white">Try again</button>
      <Link href="/transfers" prefetch={false} className="inline-block py-3 underline underline-offset-4">Back to drafts</Link>
    </section>
  );
}

import Link from "next/link";
import { listDrafts } from "@/features/transfers/service";
import { TransferTime } from "@/components/transfers/transfer-time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata = { title: "Transfer drafts — Relay" };

export default async function TransfersPage() {
  const drafts = await listDrafts();
  return (
    <>
      <div className="mb-8 flex flex-wrap items-start justify-between gap-5">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-[#476655]">Your workspace</p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Transfer drafts</h1>
          <p className="mt-3 text-sm text-[#4b6256]">The 100 most recently updated drafts. All times are UTC.</p>
        </div>
        <Link href="/transfers/new" className="rounded-lg bg-[#183f33] px-5 py-3 font-semibold text-white">New transfer</Link>
      </div>
      {drafts.length === 0 ? (
        <section className="rounded-2xl border border-[#d8e1d9] bg-white/60 p-8 sm:p-12">
          <h2 className="text-xl font-semibold">No drafts yet</h2>
          <p className="mt-3 max-w-lg leading-7 text-[#4b6256]">Start a synthetic transfer draft to keep a fictional handover and proposed facilities together. Nothing is sent to a hospital.</p>
          <Link href="/transfers/new" className="mt-6 inline-block font-semibold underline underline-offset-4">Create your first draft</Link>
        </section>
      ) : (
        <ol className="grid gap-5 lg:grid-cols-2" aria-label="Transfer drafts">
          {drafts.map((draft) => (
            <li key={draft.id} className="min-w-0 rounded-2xl border border-[#d8e1d9] bg-white/60 p-5 sm:p-6">
              <div className="mb-5 flex items-start justify-between gap-4">
                <h2 className="min-w-0 font-mono text-sm font-semibold leading-6">
                  <Link href={`/transfers/${draft.id}`} prefetch={false} className="break-all underline underline-offset-4">{draft.reference}</Link>
                </h2>
                <span className="shrink-0 rounded-full bg-[#e3edda] px-3 py-1 text-xs font-semibold">Draft</span>
              </div>
              <dl className="space-y-3 text-sm">
                <div><dt className="text-xs text-[#4b6256]">Sending facility</dt><dd className="mt-1 font-medium">{draft.sendingFacility ?? "Not provided — legacy draft"}</dd></div>
                <div><dt className="text-xs text-[#4b6256]">Proposed receiving facility</dt><dd className="mt-1 font-medium">{draft.receivingFacility ?? "Not provided — legacy draft"}</dd></div>
                <div className="border-t border-[#d8e1d9] pt-3 text-xs text-[#4b6256]"><dt className="inline">Updated </dt><dd className="inline"><TransferTime value={draft.updatedAt} /></dd></div>
              </dl>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

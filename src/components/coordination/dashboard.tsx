"use client";
import Link from "next/link";
import { listResponseSchema } from "@/features/workspace/responses";
import { usePolling } from "./use-polling";
import { RefreshStatus } from "./refresh-status";
import { TransferTime } from "@/components/transfers/transfer-time";
export function CoordinationDashboard() {
  const view = usePolling("/api/coordination",listResponseSchema);
  const rows=view.data?.transfers ?? [];
  return <>
    <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-widest text-[#476655]">Doctor workspace</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Coordination dashboard</h1><p className="mt-3 text-sm text-[#4b6256]">The latest 100 approved fictional transfers. Open a transfer for task progress and blocked decisions.</p></div><Link href="/transfers/new" className="rounded-lg bg-[#183f33] px-5 py-3 font-semibold text-white">New transfer</Link></div>
    <RefreshStatus stale={view.stale} lastSuccess={view.lastSuccess} onRefresh={()=>void view.refresh()} />
    {view.loading && <p role="status">Loading coordination…</p>}
    {!view.data && view.stale && <p role="alert" className="rounded-lg border border-amber-300 p-4 text-sm">Could not load coordination. Check your connection or local database, then refresh.</p>}
    {view.data && <><dl className="mb-7 grid grid-cols-3 gap-3">{[["Listed",rows.length],["Coordinating",rows.filter(t=>t.status==="coordinating").length],["Ready",rows.filter(t=>t.status==="ready").length]].map(([label,value])=><div key={label} className="rounded-lg border border-[#d8e1d9] bg-white/60 p-4"><dt className="text-xs text-[#4b6256]">{label}</dt><dd className="mt-2 text-2xl font-semibold">{value}</dd></div>)}</dl>
    {rows.length===0 ? <section className="rounded-xl border border-[#d8e1d9] p-7"><h2 className="text-xl font-semibold">No approved transfers yet</h2><p className="mt-3 text-sm leading-7">Save a draft, review its ISBAR, and approve it to start simulated coordination.</p><Link href="/transfers" className="mt-4 inline-block font-semibold underline">Open transfer drafts</Link></section> : <ol aria-label="Coordinated transfers" className="grid gap-4 lg:grid-cols-2">{rows.map(row=><li key={row.id} className="min-w-0 rounded-xl border border-[#d8e1d9] bg-white/60 p-5"><div className="flex flex-wrap justify-between gap-3"><Link href={`/coordination/${row.id}`} className="break-all font-mono text-sm font-semibold underline underline-offset-4">{row.reference}</Link><span className="rounded-full bg-[#e3edda] px-3 py-1 text-xs font-semibold">{row.status==="ready"?"Ready · simulated":"Coordinating"}</span></div><dl className="mt-4 space-y-3 text-sm"><div><dt className="text-xs text-[#4b6256]">Sending → Receiving</dt><dd className="mt-1">{row.sendingFacility} → {row.receivingFacility}</dd></div><div className="text-xs text-[#4b6256]"><dt className="inline">Updated </dt><dd className="inline"><TransferTime value={row.updatedAt} /></dd></div></dl></li>)}</ol>}</>}
  </>;
}

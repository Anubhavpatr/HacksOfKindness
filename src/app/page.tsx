import Link from "next/link";
const stages = [
  ["01", "Capture the handover", "Choose fictional facilities. Type notes or review a voice transcript, then save a draft."],
  ["02", "Review and approve", "Generate labelled ISBAR or enter it manually. Check every field before starting simulated coordination."],
  ["03", "Coordinate three teams", "Open specialist, transport and nursing demo portals. Follow their acknowledgements in one shared timeline."],
];
export default function Home() {
  return <>
    <section className="grid gap-10 py-8 lg:grid-cols-[1.4fr_1fr] lg:items-center">
      <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#476655]">Rural care. Shared purpose.</p>
        <h1 className="mt-5 text-4xl font-semibold leading-tight tracking-tight sm:text-6xl">One handover.<br />A shared next step.</h1>
        <p className="mt-6 max-w-xl text-lg leading-8 text-[#4b6256]">Bring a fictional transfer from draft to reviewed handover and three team acknowledgements. People make each decision.</p>
        <div className="mt-7 flex flex-wrap gap-3"><Link className="rounded-lg bg-[#183f33] px-5 py-3 font-semibold text-white" href="/transfers/new">Start a transfer</Link><Link className="rounded-lg border border-[#a8bdae] px-5 py-3 font-semibold" href="/coordination">Open coordination</Link></div>
      </div>
      <aside className="rounded-xl bg-[#183f33] p-7 text-[#f6f7f0]"><p className="text-xs uppercase tracking-widest text-[#c3db94]">The demo workflow</p><h2 className="mt-4 text-2xl font-semibold">Clear responsibilities.<br />Visible decisions.</h2><p className="mt-4 text-sm leading-7 text-[#d3e1d5]">Save → Review ISBAR → Approve → Specialist, transport and nursing respond. A decline stays visibly blocked; three acceptances mark simulated readiness.</p><p className="mt-5 border-t border-[#638573] pt-4 text-xs leading-6">Local synthetic prototype. Recipient portals are demo roles, not authenticated hospital accounts.</p></aside>
    </section>
    <section aria-label="Transfer workflow" className="mt-10 grid gap-7 border-t border-[#d8e1d9] py-8 md:grid-cols-3">{stages.map(([number,title,text])=><div key={number}><span className="font-mono text-sm text-[#476655]">{number} /</span><h2 className="mt-3 text-lg font-semibold">{title}</h2><p className="mt-2 text-sm leading-7 text-[#4b6256]">{text}</p></div>)}</section>
  </>;
}

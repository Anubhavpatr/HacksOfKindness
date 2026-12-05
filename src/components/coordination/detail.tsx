"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { COORDINATION_ROLES, type CoordinationRole } from "@/features/coordination/contracts";
import { ISBAR_KEYS, ISBAR_LABELS } from "@/features/handover/validation";
import { ApiError, detailResponseSchema, requestJson } from "@/features/workspace/responses";
import { coordinationProgress, canRespond } from "@/features/workspace/progress";
import { actionClass } from "@/components/transfers/handover-review";
import { TransferTime } from "@/components/transfers/transfer-time";
import { usePolling } from "./use-polling";
import { RefreshStatus } from "./refresh-status";
const roleLabel = {specialist:"Specialist",transport:"Transport",nursing:"Nursing"};
const taskLabel = {pending:"Pending — awaiting simulated acknowledgement",accepted:"Accepted — simulated acknowledgement received",declined:"Declined — simulated coordination blocked"};
export function CoordinationView({ id, role }: { id: string; role?: CoordinationRole }) {
  const view=usePolling(`/api/coordination/${id}`,detailResponseSchema);
  const [busy,setBusy]=useState(false), [uncertain,setUncertain]=useState(false), [message,setMessage]=useState("");
  const mutation=useRef<AbortController|null>(null);
  useEffect(()=>()=>{mutation.current?.abort(); mutation.current = null;},[]);
  const detail=view.data;
  async function refresh() { const success=await view.refresh(); if(success)setUncertain(false); }
  async function decide(decision:"accepted"|"declined") {
    if(!role||!detail||mutation.current)return;
    const task=detail.tasks.find(task=>task.role===role);
    if(!task||!canRespond(task.status,view.stale,busy,uncertain))return;
    const controller=new AbortController();mutation.current=controller;
    const timer=setTimeout(()=>controller.abort(),15000);
    setBusy(true);setMessage("");view.pause();
    try {
      const updated=await requestJson(`/api/coordination/${id}/tasks/${role}`,detailResponseSchema,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({decision}),signal:controller.signal});
      if(updated.id!==id)throw new Error("Unexpected transfer");
      if(mutation.current!==controller)return;
      view.publish(updated);setUncertain(false);setMessage("Simulated decision recorded.");
    } catch(error) {
      if(mutation.current!==controller)return;
      setUncertain(true);
      setMessage(error instanceof ApiError&&error.status===409?"The task changed in another view. Retrieving the latest state.":"Decision outcome is uncertain. Retrieve the server state before trying another action.");
      view.resume();
      const success=await view.refresh();if(success)setUncertain(false);
    } finally {clearTimeout(timer);if(mutation.current===controller){mutation.current=null;setBusy(false);view.resume();}}
  }
  if(!detail)return <><h1 className="text-3xl font-semibold">{role?`${roleLabel[role]} demo portal`:"Transfer coordination"}</h1><RefreshStatus stale={view.stale} lastSuccess={view.lastSuccess} onRefresh={()=>void refresh()} />{view.loading?<p role="status">Loading transfer…</p>:<p role="alert">{view.status===404?"Coordinated transfer not found. It may still be a draft.":"Transfer unavailable. Check your connection or local database and refresh."}</p>}<Link href="/coordination" className="mt-4 inline-block underline">Back to dashboard</Link></>;
  const progress=coordinationProgress(detail), task=detail.tasks.find(task=>task.role===role);
  return <>
    <Link href="/coordination" className="text-sm underline">← Coordination dashboard</Link>
    <p className="mt-6 text-xs font-semibold uppercase tracking-widest text-[#476655]">{role?`${roleLabel[role]} · simulated recipient portal`:"Doctor · coordination detail"}</p>
    <h1 className="mt-2 text-3xl font-semibold">{progress.blocked?"Simulated coordination blocked":progress.ready?"Ready for simulated coordination":"Awaiting team acknowledgements"}</h1>
    <p className="mt-3 break-all font-mono text-sm">{detail.reference}</p>
    {role&&<p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><strong>Demo role only — no authentication or authorization.</strong> This page records a simulated {roleLabel[role].toLowerCase()} acknowledgement, not an action by a real hospital or transport service.</p>}
    <RefreshStatus stale={view.stale} lastSuccess={view.lastSuccess} onRefresh={()=>void refresh()} disabled={busy} />
    <section className="rounded-xl border border-[#a8bdae] bg-white/60 p-5"><h2 className="text-lg font-semibold">Fictional transfer route</h2><p className="mt-3 text-lg">{detail.sendingFacility} <span aria-hidden="true">→</span> {detail.receivingFacility}</p><dl className="mt-4 flex flex-wrap gap-x-8 gap-y-3 text-xs text-[#4b6256]"><div><dt>Approved</dt><dd className="mt-1"><TransferTime value={detail.approvedAt}/></dd></div><div><dt>Updated</dt><dd className="mt-1"><TransferTime value={detail.updatedAt}/></dd></div></dl></section>
    {role&&task&&<section className="mt-6 space-y-4 rounded-xl border border-[#a8bdae] p-5" aria-labelledby="recipient-actions"><h2 id="recipient-actions" className="text-xl font-semibold">{roleLabel[role]} acknowledgement</h2><p className="text-sm leading-7">{role==="transport"?"Review the fictional sending and receiving facilities above before recording simulated transport acknowledgement.":role==="nursing"?"Review the approved handover below before recording simulated receiving-team acknowledgement.":"Review the approved handover below before recording simulated specialist acknowledgement."}</p><p className="font-semibold">{taskLabel[task.status]}</p><div className="flex flex-wrap gap-3">{(["accepted","declined"] as const).map(decision=><button key={decision} type="button" disabled={!canRespond(task.status,view.stale,busy,uncertain)} className={actionClass} onClick={()=>void decide(decision)}>{decision==="accepted"?"Accept — simulated acknowledgement":"Decline — simulated acknowledgement"}</button>)}</div>{task.status!=="pending"&&<p className="text-xs">This decision is terminal and cannot be changed.</p>}{(message||uncertain)&&<p role="status" className="text-sm">{message}{uncertain&&" Actions remain disabled until a successful refresh."}</p>}</section>}
    <section className="mt-7" aria-labelledby="progress-title"><h2 id="progress-title" className="text-xl font-semibold">Team progress · {progress.accepted} of 3 accepted</h2><progress className="mt-3 h-3 w-full accent-[#276452]" value={progress.accepted} max={3} aria-label={`${progress.accepted} of 3 accepted`} />{progress.blocked&&<p role="status" className="mt-3 rounded-lg bg-red-50 p-4 font-semibold text-red-900">Blocked: a recipient recorded a simulated decline. This transfer remains coordinating.</p>}<div className="mt-4 grid gap-3 md:grid-cols-3">{COORDINATION_ROLES.map(role=>{const task=detail.tasks.find(task=>task.role===role)!;return <article key={role} className="rounded-lg border border-[#d8e1d9] bg-white/60 p-4"><h3 className="font-semibold">{roleLabel[role]}</h3><p className={`mt-3 text-sm leading-6 ${task.status==="declined"?"text-red-900":"text-[#4b6256]"}`}>{taskLabel[task.status]}</p><Link href={`/coordination/${id}/recipient/${role}`} className="mt-4 inline-block text-sm font-semibold underline">Open {roleLabel[role].toLowerCase()} demo portal</Link></article>;})}</div></section>
    <div className="mt-8 grid items-start gap-6 lg:grid-cols-[1.3fr_1fr]"><section className="min-w-0 rounded-xl border border-[#d8e1d9] bg-white/60 p-5"><h2 className="text-xl font-semibold">Approved ISBAR · read-only</h2><dl className="mt-4 space-y-5">{ISBAR_KEYS.map(key=><div key={key}><dt className="text-sm font-semibold">{ISBAR_LABELS[key]}</dt><dd className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-[#4b6256]">{detail.handover[key]??"Not provided"}</dd></div>)}</dl></section><section className="rounded-xl border border-[#d8e1d9] p-5"><h2 className="text-xl font-semibold">Audit timeline</h2><ol className="mt-5 space-y-5">{detail.events.map(event=><li key={event.id} className="border-l-2 border-[#a8bdae] pl-4"><p className="text-sm leading-6">{event.type==="approved"?"Reviewed handover approved.":event.type==="ready"?"All three simulated acknowledgements received.":`${event.role?roleLabel[event.role]:"Recipient"} recorded simulated ${event.type==="task_accepted"?"acceptance":"decline"}.`}</p><p className="mt-1 text-xs text-[#4b6256]"><TransferTime value={event.createdAt}/></p></li>)}</ol></section></div>
  </>;
}

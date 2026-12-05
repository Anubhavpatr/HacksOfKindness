"use client";
import { TransferTime } from "@/components/transfers/transfer-time";
import { actionClass } from "@/components/transfers/handover-review";
export function RefreshStatus({stale,lastSuccess,onRefresh,disabled=false}:{stale:boolean;lastSuccess:string|null;onRefresh:()=>void;disabled?:boolean}) {
 return <div className="my-5 flex flex-wrap items-center justify-between gap-3 border-y border-[#d8e1d9] py-3 text-xs text-[#4b6256]"><div aria-live="polite">{stale ? <strong className="text-amber-900">Offline or stale — showing the last known data. </strong> : "Updates every 2 seconds while visible. "}{lastSuccess ? <>Last refreshed <TransferTime value={lastSuccess} /></> : "Waiting for the first successful refresh."}</div><button type="button" className={actionClass} disabled={disabled} onClick={onRefresh}>Refresh</button></div>;
}

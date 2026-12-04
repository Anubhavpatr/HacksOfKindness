import Link from "next/link";
import { notFound } from "next/navigation";
import { getDraft } from "@/features/transfers/service";
import { TransferError } from "@/features/transfers/errors";
import { TransferForm } from "@/components/transfers/transfer-form";
import { TransferTime } from "@/components/transfers/transfer-time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata = { title: "Edit transfer draft — Relay" };

export default async function TransferDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const draft = await getDraft(id).catch((error: unknown) => {
    if (error instanceof TransferError && (error.code === "not_found" || error.code === "invalid_id")) notFound();
    throw error;
  });
  const legacy = draft.sendingFacility === null || draft.receivingFacility === null || draft.rawHandover === null;
  return (
    <div className="max-w-3xl">
      <Link href="/transfers" prefetch={false} className="text-sm underline underline-offset-4">← Back to drafts</Link>
      <div className="mb-8 mt-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Transfer draft</h1>
          <span className="rounded-full bg-[#e3edda] px-3 py-1 text-xs font-semibold">Draft</span>
        </div>
        <p className="mt-4 break-all font-mono text-sm">{draft.reference}</p>
        <p className="mt-3 text-xs text-[#4b6256]">Last saved <TransferTime value={draft.updatedAt} /></p>
        {legacy && <div className="mt-5 rounded-xl border border-[#bccfc1] p-4 text-sm leading-6">
          <p className="font-semibold">This legacy draft has missing information.</p>
          <ul className="mt-2 list-inside list-disc">
            {draft.sendingFacility === null && <li>Sending facility: not provided.</li>}
            {draft.receivingFacility === null && <li>Proposed receiving facility: not provided.</li>}
            {draft.rawHandover === null && <li>Synthetic handover notes: not provided.</li>}
          </ul>
          <p className="mt-2">Fill all three fields to save. No missing details have been invented.</p>
        </div>}
      </div>
      <TransferForm key={draft.id} draft={draft} />
    </div>
  );
}

import Link from "next/link";
import { TransferForm } from "@/components/transfers/transfer-form";

import { getAiCapabilities } from "@/features/ai/capabilities";
export const dynamic = "force-dynamic";
export const metadata = { title: "New transfer draft — Relay" };

export default function NewTransferPage() {
  return (
    <div className="max-w-3xl">
      <Link href="/transfers" prefetch={false} className="text-sm underline underline-offset-4">← Back to drafts</Link>
      <h1 className="mt-6 text-3xl font-semibold tracking-tight sm:text-4xl">New transfer draft</h1>
      <p className="mb-8 mt-3 leading-7 text-[#4b6256]">Capture a fictional handover. All three fields are required. A reference is assigned when you save.</p>
      <TransferForm capabilities={getAiCapabilities()} />
    </div>
  );
}

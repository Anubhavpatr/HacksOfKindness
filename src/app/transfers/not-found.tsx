import Link from "next/link";

export default function TransferNotFound() {
  return (
    <section className="rounded-2xl border border-[#d8e1d9] p-8">
      <h1 className="text-2xl font-semibold">Draft not found</h1>
      <p className="my-4 text-[#4b6256]">This link does not point to an available transfer draft. Check the link or return to your list.</p>
      <Link href="/transfers" prefetch={false} className="font-semibold underline underline-offset-4">Back to drafts</Link>
    </section>
  );
}

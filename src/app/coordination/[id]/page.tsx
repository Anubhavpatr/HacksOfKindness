import { notFound } from "next/navigation";
import { coordinationIdSchema } from "@/features/coordination/validation";
import { CoordinationView } from "@/components/coordination/detail";
export const metadata = { title: "Transfer coordination — Relay" };
export default async function DetailPage({ params }: { params: Promise<{ id: string }> }) {
  const {id}=await params;
  if(!coordinationIdSchema.safeParse(id).success)notFound();
  return <CoordinationView key={id} id={id}/>;
}

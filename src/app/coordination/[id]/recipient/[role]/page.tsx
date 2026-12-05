import { notFound } from "next/navigation";
import { coordinationIdSchema, roleSchema } from "@/features/coordination/validation";
import { CoordinationView } from "@/components/coordination/detail";
export const metadata = { title: "Simulated recipient portal — Relay" };
export default async function RecipientPage({ params }: { params: Promise<{ id: string; role: string }> }) {
  const {id,role}=await params; const parsed=roleSchema.safeParse(role);
  if(!coordinationIdSchema.safeParse(id).success||!parsed.success)notFound();
  return <CoordinationView key={`${id}/${role}`} id={id} role={parsed.data}/>;
}

import { handoverResponse, readStructureInput } from "@/features/handover/http";
import { structureHandover } from "@/features/handover/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handoverResponse(async () => structureHandover(await readStructureInput(request)));
}

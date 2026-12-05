import { getCoordinationDetail } from "@/features/coordination/service";
import { coordinationResponse, requireId } from "@/features/coordination/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return coordinationResponse(async () => getCoordinationDetail(requireId((await context.params).id)));
}

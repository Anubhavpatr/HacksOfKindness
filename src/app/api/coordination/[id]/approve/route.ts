import { approveTransfer } from "@/features/coordination/service";
import { coordinationResponse, readApproval, requireId } from "@/features/coordination/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return coordinationResponse(async () => {
    const id = requireId((await context.params).id);
    return approveTransfer(id, await readApproval(request));
  });
}

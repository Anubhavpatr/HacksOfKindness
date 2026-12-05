import { respondToTask } from "@/features/coordination/service";
import { coordinationResponse, readDecision, requireId, requireRole } from "@/features/coordination/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request, context: { params: Promise<{ id: string; role: string }> }) {
  return coordinationResponse(async () => {
    const params = await context.params;
    const id = requireId(params.id), role = requireRole(params.role);
    return respondToTask(id, role, await readDecision(request));
  });
}

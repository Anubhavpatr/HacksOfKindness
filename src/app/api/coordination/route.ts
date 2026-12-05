import { listCoordinationTransfers } from "@/features/coordination/service";
import { coordinationResponse } from "@/features/coordination/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() { return coordinationResponse(listCoordinationTransfers); }

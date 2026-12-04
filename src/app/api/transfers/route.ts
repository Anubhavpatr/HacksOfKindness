import { createDraft, listDrafts } from "@/features/transfers/service";
import { readDraftInput, transferResponse } from "@/features/transfers/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return transferResponse(listDrafts);
}

export async function POST(request: Request) {
  return transferResponse(async () => createDraft(await readDraftInput(request)), 201);
}

import { getDraft, updateDraft } from "@/features/transfers/service";
import { readDraftInput, requireTransferId, transferResponse } from "@/features/transfers/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return transferResponse(async () => getDraft(requireTransferId((await context.params).id)));
}

export async function PATCH(request: Request, context: Context) {
  return transferResponse(async () => {
    const id = requireTransferId((await context.params).id);
    return updateDraft(id, await readDraftInput(request));
  });
}

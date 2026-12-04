import "server-only";
import { TransferError } from "./errors";
import { draftInputSchema, getDraftFieldErrors, transferIdSchema } from "./validation";

const MAX_BODY_BYTES = 48 * 1024;

class RequestError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

export function requireTransferId(id: string): string {
  if (!transferIdSchema.safeParse(id).success) throw new TransferError("invalid_id");
  return id;
}

export async function readDraftInput(request: Request) {
  const origin = request.headers.get("origin");
  if ((origin && origin !== new URL(request.url).origin) || request.headers.get("sec-fetch-site") === "cross-site") {
    throw new RequestError(403, "Cross-origin writes are not allowed.");
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new RequestError(415, "Use application/json for draft requests.");
  }
  const length = request.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_BODY_BYTES)) {
    throw new RequestError(413, "The request body is too large.");
  }
  if (!request.body) throw new RequestError(400, "Provide a valid JSON draft.");

  // Count actual streamed bytes rather than trusting Content-Length or reading
  // an unbounded request.json(). The limit also permits escaped Unicode notes.
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  let input: unknown;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new RequestError(413, "The request body is too large.");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    input = JSON.parse(text);
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError(400, "Provide a valid JSON draft.");
  } finally {
    reader.releaseLock();
  }
  const parsed = draftInputSchema.safeParse(input);
  if (!parsed.success) throw new TransferError("invalid", getDraftFieldErrors(parsed.error));
  return parsed.data;
}

export async function transferResponse<T>(operation: () => Promise<T>, status = 200): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  try {
    return Response.json(await operation(), { status, headers });
  } catch (error) {
    if (error instanceof RequestError) {
      return Response.json({ error: error.message }, { status: error.status, headers });
    }
    if (error instanceof TransferError) {
      const statuses = { invalid: 400, invalid_id: 400, not_found: 404, conflict: 409, unavailable: 503 };
      return Response.json(
        { error: error.message, ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}) },
        { status: statuses[error.code], headers },
      );
    }
    return Response.json({ error: "Transfers are temporarily unavailable. Please try again." }, { status: 503, headers });
  }
}

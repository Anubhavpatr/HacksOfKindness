import "server-only";
import { BodyReadError, readBoundedText } from "./body";
import { HANDOVER_ERROR_STATUS, HandoverError } from "./errors";
import { MAX_REQUEST_BYTES, structureRequestSchema, type StructureRequest } from "./validation";

export async function readStructureInput(request: Request): Promise<StructureRequest> {
  const origin = request.headers.get("origin");
  if ((origin !== null && origin !== new URL(request.url).origin) || request.headers.get("sec-fetch-site") === "cross-site") {
    throw new HandoverError("cross_origin");
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new HandoverError("unsupported_type");
  }
  const declared = request.headers.get("content-length");
  if (declared !== null && !/^\d+$/.test(declared)) throw new HandoverError("invalid_json");
  if (declared !== null && Number(declared) > MAX_REQUEST_BYTES) throw new HandoverError("too_large");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  let input: unknown;
  try {
    const signal = AbortSignal.any([controller.signal, request.signal]);
    input = JSON.parse(await readBoundedText(request.body, MAX_REQUEST_BYTES, signal));
  } catch (error) {
    if (error instanceof BodyReadError && error.code === "too_large") throw new HandoverError("too_large");
    if (error instanceof BodyReadError && error.code === "aborted") throw new HandoverError("request_timeout");
    throw new HandoverError("invalid_json");
  } finally {
    clearTimeout(timer);
  }
  const parsed = structureRequestSchema.safeParse(input);
  if (!parsed.success) throw new HandoverError("invalid_input");
  return parsed.data;
}

export async function handoverResponse<T>(operation: () => Promise<T>): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  try {
    return Response.json(await operation(), { headers });
  } catch (error) {
    if (error instanceof HandoverError) {
      return Response.json({ error: error.message }, { status: HANDOVER_ERROR_STATUS[error.code], headers });
    }
    // Never return or log raw request data, provider errors or exception causes.
    return Response.json({ error: "Handover structuring is temporarily unavailable." }, { status: 503, headers });
  }
}

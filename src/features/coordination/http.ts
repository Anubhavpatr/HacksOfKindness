import "server-only";
import { BodyReadError, readBoundedText } from "./body";
import { CoordinationError, COORDINATION_ERROR_STATUS } from "./errors";
import { approvalRequestSchema, coordinationIdSchema, decisionRequestSchema, MAX_APPROVAL_BYTES, MAX_DECISION_BYTES, roleSchema } from "./validation";

export function requireId(id: string) {
  if (!coordinationIdSchema.safeParse(id).success) throw new CoordinationError("invalid");
  return id;
}
export function requireRole(role: string) {
  const parsed = roleSchema.safeParse(role);
  if (!parsed.success) throw new CoordinationError("invalid");
  return parsed.data;
}
async function readJson(request: Request, limit: number): Promise<unknown> {
  const origin = request.headers.get("origin");
  if ((origin !== null && origin !== new URL(request.url).origin) || request.headers.get("sec-fetch-site") === "cross-site") throw new CoordinationError("cross_origin");
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") throw new CoordinationError("unsupported_type");
  const length = request.headers.get("content-length");
  if (length !== null && !/^\d+$/.test(length)) throw new CoordinationError("invalid_json");
  if (length !== null && Number(length) > limit) throw new CoordinationError("too_large");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try { return JSON.parse(await readBoundedText(request.body, limit, AbortSignal.any([request.signal, controller.signal]))); }
  catch (error) {
    if (error instanceof BodyReadError && error.code === "too_large") throw new CoordinationError("too_large");
    if (error instanceof BodyReadError && error.code === "aborted") throw new CoordinationError("request_timeout");
    throw new CoordinationError("invalid_json");
  } finally { clearTimeout(timer); }
}
export async function readApproval(request: Request) {
  const parsed = approvalRequestSchema.safeParse(await readJson(request, MAX_APPROVAL_BYTES));
  if (!parsed.success) throw new CoordinationError("invalid");
  return parsed.data;
}
export async function readDecision(request: Request) {
  const parsed = decisionRequestSchema.safeParse(await readJson(request, MAX_DECISION_BYTES));
  if (!parsed.success) throw new CoordinationError("invalid");
  return parsed.data;
}
export async function coordinationResponse<T>(operation: () => Promise<T>): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  try { return Response.json(await operation(), { headers }); }
  catch (error) {
    const safe = error instanceof CoordinationError ? error : new CoordinationError("unavailable");
    return Response.json({ error: safe.message }, { status: COORDINATION_ERROR_STATUS[safe.code], headers });
  }
}

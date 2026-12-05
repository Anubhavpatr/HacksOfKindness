import { safeErrorMessage } from "@/features/ai/error-message";
import { z } from "zod";
import { isbarSchema } from "@/features/handover/validation";
import { COORDINATION_EVENT_TYPES, COORDINATION_ROLES, COORDINATION_STATUSES, TASK_STATUSES } from "@/features/coordination/contracts";
const iso = z.iso.datetime({ precision: 3 });
export const draftResponseSchema = z.strictObject({
  id: z.uuid(), reference: z.string().min(1), status: z.literal("draft"),
  sendingFacility: z.string().nullable(), receivingFacility: z.string().nullable(), rawHandover: z.string().nullable(),
  createdAt: iso, updatedAt: iso,
});
export const structureResponseSchema = z.strictObject({ handover: isbarSchema, mode: z.enum(["ai", "demo"]) });
export const summarySchema = z.strictObject({ id: z.uuid(), reference: z.string().min(1), status: z.enum(COORDINATION_STATUSES), sendingFacility: z.string(), receivingFacility: z.string(), updatedAt: iso });
export const listResponseSchema = z.strictObject({ transfers: z.array(summarySchema).max(100) });
export const detailResponseSchema = summarySchema.extend({
  approvedAt: iso, handover: isbarSchema,
  tasks: z.array(z.strictObject({ role: z.enum(COORDINATION_ROLES), status: z.enum(TASK_STATUSES), respondedAt: iso.nullable() })).length(3),
  events: z.array(z.strictObject({ id: z.uuid(), type: z.enum(COORDINATION_EVENT_TYPES), role: z.enum(COORDINATION_ROLES).nullable(), createdAt: iso })),
}).refine(value => new Set(value.tasks.map(task => task.role)).size === 3);
export class ApiError extends Error {
  constructor(public readonly status: number, message = "The request could not be completed.") { super(message); }
}
export async function requestJson<T>(url: string, schema: z.ZodType<T>, options: RequestInit = {}, safeMessages?: Readonly<Record<string,string>>): Promise<T> {
  const response = await fetch(url, { ...options, cache: "no-store", signal: options.signal ?? AbortSignal.timeout(45_000) });
  if (!response.ok) throw new ApiError(response.status, safeMessages ? await safeErrorMessage(response, safeMessages, "AI request failed. Your reviewed fields are preserved; use manual entry or try again later.") : undefined);
  return schema.parse(await response.json());
}

import { z } from "zod";
import { isbarSchema } from "@/features/handover/validation";
import { DEMO_FACILITIES, transferIdSchema } from "@/features/transfers/validation";
import { COORDINATION_ROLES } from "./contracts";

export const MAX_APPROVAL_BYTES = 192 * 1024;
export const MAX_DECISION_BYTES = 8 * 1024;
export const coordinationIdSchema = transferIdSchema;
export const roleSchema = z.enum(COORDINATION_ROLES);
export const taskDecisionSchema = z.enum(["accepted", "declined"]);
export const decisionRequestSchema = z.strictObject({ decision: taskDecisionSchema });
export const expectedDraftSchema = z.strictObject({
  // Snapshot values must be compared exactly, never normalized before comparison.
  sendingFacility: z.enum(DEMO_FACILITIES),
  receivingFacility: z.enum(DEMO_FACILITIES),
  rawHandover: z.string().min(1).max(6000).refine(value => value.trim().length > 0 && !value.includes("\0")),
  updatedAt: z.iso.datetime({ precision: 3 }).refine(value => {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) && date.toISOString() === value;
  }),
}).refine(value => value.sendingFacility !== value.receivingFacility);
export const reviewedIsbarSchema = isbarSchema.refine(value => value.situation !== null && value.recommendation !== null);
export const approvalRequestSchema = z.strictObject({
  expectedDraft: expectedDraftSchema,
  handover: reviewedIsbarSchema,
  reviewConfirmed: z.literal(true),
});
export type ApprovalRequest = z.infer<typeof approvalRequestSchema>;
export type TaskDecision = z.infer<typeof decisionRequestSchema>;

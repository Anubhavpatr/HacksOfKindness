import type { Isbar } from "@/features/handover/validation";

export const COORDINATION_ROLES = ["specialist", "transport", "nursing"] as const;
export const TASK_STATUSES = ["pending", "accepted", "declined"] as const;
export const COORDINATION_STATUSES = ["coordinating", "ready"] as const;
export const COORDINATION_EVENT_TYPES = ["approved", "task_accepted", "task_declined", "ready"] as const;
export type CoordinationRole = (typeof COORDINATION_ROLES)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type CoordinationStatus = (typeof COORDINATION_STATUSES)[number];
export type CoordinationEventType = (typeof COORDINATION_EVENT_TYPES)[number];
export type CoordinationSummary = {
  id: string; reference: string; status: CoordinationStatus;
  sendingFacility: string; receivingFacility: string; updatedAt: string;
};
export type CoordinationTask = { role: CoordinationRole; status: TaskStatus; respondedAt: string | null };
export type CoordinationEvent = { id: string; type: CoordinationEventType; role: CoordinationRole | null; createdAt: string };
export type CoordinationDetail = CoordinationSummary & {
  approvedAt: string; handover: Isbar; tasks: CoordinationTask[]; events: CoordinationEvent[];
};

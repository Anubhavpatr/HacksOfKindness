import { sql } from "drizzle-orm";
import { check, index, jsonb, pgSchema, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { Isbar } from "@/features/handover/validation";
import type { CoordinationEventType, CoordinationRole, TaskStatus } from "@/features/coordination/contracts";

// Keep this schema outside the Supabase Data API's exposed schemas.
export const relaySchema = pgSchema("relay");

export const transfers = relaySchema.table("transfers", {
  id: uuid("id").defaultRandom().primaryKey(),
  reference: text("reference").notNull().unique(),
  status: text("status").notNull().default("draft"),
  // Nullable only to preserve legacy foundation rows without inventing details.
  sendingFacility: text("sending_facility"),
  receivingFacility: text("receiving_facility"),
  rawHandover: text("raw_handover"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  // The transfer service explicitly updates this on every successful edit.
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("transfers_status_updated_idx").on(table.status, table.updatedAt.desc(), table.id.desc()),
]);

export const approvedHandover = relaySchema.table("approved_handover", {
  transferId: uuid("transfer_id").primaryKey().references(() => transfers.id),
  handover: jsonb("handover").$type<Isbar>().notNull(),
  approvedAt: timestamp("approved_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  check("approved_handover_object_check", sql`jsonb_typeof(${table.handover}) = 'object'`),
]);

export const transferTasks = relaySchema.table("transfer_tasks", {
  id: uuid("id").defaultRandom().primaryKey(),
  transferId: uuid("transfer_id").notNull().references(() => transfers.id),
  role: text("role").$type<CoordinationRole>().notNull(),
  status: text("status").$type<TaskStatus>().default("pending").notNull(),
  respondedAt: timestamp("responded_at", { withTimezone: true }),
}, table => [
  uniqueIndex("transfer_tasks_transfer_role_unique").on(table.transferId, table.role),
  check("transfer_tasks_role_check", sql`${table.role} IN ('specialist', 'transport', 'nursing')`),
  check("transfer_tasks_status_check", sql`${table.status} IN ('pending', 'accepted', 'declined')`),
  check("transfer_tasks_response_check", sql`(${table.status} = 'pending' AND ${table.respondedAt} IS NULL) OR (${table.status} IN ('accepted', 'declined') AND ${table.respondedAt} IS NOT NULL)`),
]);

export const transferEvents = relaySchema.table("transfer_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  transferId: uuid("transfer_id").notNull().references(() => transfers.id),
  type: text("type").$type<CoordinationEventType>().notNull(),
  role: text("role").$type<CoordinationRole>(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, table => [
  index("transfer_events_timeline_idx").on(table.transferId, table.createdAt, table.id),
  uniqueIndex("transfer_events_transition_unique").on(table.transferId, table.type).where(sql`${table.role} IS NULL`),
  uniqueIndex("transfer_events_decision_unique").on(table.transferId, table.role).where(sql`${table.role} IS NOT NULL`),
  check("transfer_events_type_check", sql`${table.type} IN ('approved', 'task_accepted', 'task_declined', 'ready')`),
  check("transfer_events_role_check", sql`(${table.type} IN ('approved', 'ready') AND ${table.role} IS NULL) OR (${table.type} IN ('task_accepted', 'task_declined') AND ${table.role} IS NOT NULL AND ${table.role} IN ('specialist', 'transport', 'nursing'))`),
]);

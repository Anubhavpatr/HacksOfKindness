import { index, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";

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

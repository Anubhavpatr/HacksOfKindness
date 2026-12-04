import { pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";

// Keep this schema outside the Supabase Data API's exposed schemas.
export const relaySchema = pgSchema("relay");

export const transfers = relaySchema.table("transfers", {
  id: uuid("id").defaultRandom().primaryKey(),
  reference: text("reference").notNull().unique(),
  status: text("status").notNull().default("draft"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  // This default is not an update trigger. Transitions/auditing are future work.
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

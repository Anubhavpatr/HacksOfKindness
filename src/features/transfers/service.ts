import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { transfers } from "@/db/schema";
import { TransferError } from "./errors";
import { draftInputSchema, getDraftFieldErrors, transferIdSchema } from "./validation";

type TransferRow = typeof transfers.$inferSelect;
export type TransferDraft = Omit<TransferRow, "createdAt" | "updatedAt"> & {
  createdAt: string;
  updatedAt: string;
};

function serialize(row: TransferRow): TransferDraft {
  return { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}

function validateInput(input: unknown) {
  const result = draftInputSchema.safeParse(input);
  if (!result.success) throw new TransferError("invalid", getDraftFieldErrors(result.error));
  return result.data;
}

function validateId(id: string) {
  if (!transferIdSchema.safeParse(id).success) throw new TransferError("invalid_id");
}

// Drizzle errors can include SQL and parameters. Discard the original error,
// including its cause, before it reaches Next.js page rendering or server logs.
async function databaseOperation<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof TransferError) throw error;
    throw new TransferError("unavailable");
  }
}

export async function createDraft(input: unknown): Promise<TransferDraft> {
  const values = validateInput(input);
  return databaseOperation(async () => {
    const db = getDb();
    for (let attempt = 0; attempt < 3; attempt++) {
      const [created] = await db.insert(transfers).values({
        ...values,
        reference: `TR-${randomUUID()}`,
        status: "draft",
      }).onConflictDoNothing({ target: transfers.reference }).returning();
      // A reference collision is retried without aborting a surrounding transaction.
      if (created) return serialize(created);
    }
    throw new TransferError("unavailable");
  });
}

export async function listDrafts(): Promise<TransferDraft[]> {
  return databaseOperation(async () => {
    const rows = await getDb().select().from(transfers)
      .where(eq(transfers.status, "draft"))
      .orderBy(desc(transfers.updatedAt), desc(transfers.id)).limit(100);
    return rows.map(serialize);
  });
}

export async function getDraft(id: string): Promise<TransferDraft> {
  validateId(id);
  return databaseOperation(async () => {
    const [row] = await getDb().select().from(transfers)
      .where(and(eq(transfers.id, id), eq(transfers.status, "draft"))).limit(1);
    if (!row) throw new TransferError("not_found");
    return serialize(row);
  });
}

export async function updateDraft(id: string, input: unknown): Promise<TransferDraft> {
  validateId(id);
  const values = validateInput(input);
  return databaseOperation(async () => {
    const db = getDb();
    // The status predicate belongs in UPDATE, not in a prior read: a competing
    // status change must never let this write modify a non-draft transfer.
    const [updated] = await db.update(transfers).set({ ...values, updatedAt: sql`clock_timestamp()` })
      .where(and(eq(transfers.id, id), eq(transfers.status, "draft"))).returning();
    if (updated) return serialize(updated);
    const [existing] = await db.select({ id: transfers.id }).from(transfers)
      .where(eq(transfers.id, id)).limit(1);
    throw new TransferError(existing ? "conflict" : "not_found");
  });
}

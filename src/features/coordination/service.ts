import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { approvedHandover, transfers, transferTasks, transferEvents } from "@/db/schema";
import { CoordinationError } from "./errors";
import { COORDINATION_ROLES, type CoordinationDetail, type CoordinationSummary } from "./contracts";
import { approvalRequestSchema, coordinationIdSchema, decisionRequestSchema, expectedDraftSchema, roleSchema } from "./validation";

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Row = typeof transfers.$inferSelect;
const active = (row: Row) => row.status === "coordinating" || row.status === "ready";
function summary(row: Row): CoordinationSummary {
  if (!active(row) || !row.sendingFacility || !row.receivingFacility) throw new CoordinationError("unavailable");
  return { id: row.id, reference: row.reference, status: row.status as CoordinationSummary["status"], sendingFacility: row.sendingFacility, receivingFacility: row.receivingFacility, updatedAt: row.updatedAt.toISOString() };
}
function idValue(id: string) {
  if (!coordinationIdSchema.safeParse(id).success) throw new CoordinationError("invalid");
  return id;
}
async function operation<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); }
  catch (error) { if (error instanceof CoordinationError) throw error; throw new CoordinationError("unavailable"); }
}
async function detail(tx: Tx, row: Row): Promise<CoordinationDetail> {
  const [approved] = await tx.select().from(approvedHandover).where(eq(approvedHandover.transferId, row.id));
  const tasks = await tx.select().from(transferTasks).where(eq(transferTasks.transferId, row.id));
  const events = await tx.select().from(transferEvents).where(eq(transferEvents.transferId, row.id)).orderBy(asc(transferEvents.createdAt), asc(transferEvents.id));
  if (!approved || tasks.length !== 3) throw new CoordinationError("unavailable");
  return { ...summary(row), approvedAt: approved.approvedAt.toISOString(), handover: approved.handover,
    tasks: COORDINATION_ROLES.map(role => {
      const task = tasks.find(task => task.role === role);
      if (!task) throw new CoordinationError("unavailable");
      return { role, status: task.status, respondedAt: task.respondedAt?.toISOString() ?? null };
    }), events: events.map(event => ({ id: event.id, type: event.type, role: event.role, createdAt: event.createdAt.toISOString() })) };
}
export async function approveTransfer(id: string, input: unknown): Promise<CoordinationDetail> {
  idValue(id);
  const parsed = approvalRequestSchema.safeParse(input);
  if (!parsed.success) throw new CoordinationError("invalid");
  return operation(() => getDb().transaction(async tx => {
    const [row] = await tx.select().from(transfers).where(eq(transfers.id, id)).for("update");
    if (!row) throw new CoordinationError("not_found");
    if (row.status !== "draft") throw new CoordinationError("conflict");
    const current = { sendingFacility: row.sendingFacility, receivingFacility: row.receivingFacility, rawHandover: row.rawHandover, updatedAt: row.updatedAt.toISOString() };
    if (!expectedDraftSchema.safeParse(current).success || Object.entries(parsed.data.expectedDraft).some(([key, value]) => current[key as keyof typeof current] !== value)) throw new CoordinationError("conflict");
    await tx.insert(approvedHandover).values({ transferId: id, handover: parsed.data.handover, approvedAt: sql`clock_timestamp()` });
    await tx.insert(transferTasks).values(COORDINATION_ROLES.map(role => ({ transferId: id, role })));
    const [updated] = await tx.update(transfers).set({ status: "coordinating", updatedAt: sql`clock_timestamp()` }).where(eq(transfers.id, id)).returning();
    await tx.insert(transferEvents).values({ transferId: id, type: "approved", createdAt: sql`clock_timestamp()` });
    return detail(tx, updated);
  }));
}
export async function respondToTask(id: string, role: string, input: unknown): Promise<CoordinationDetail> {
  idValue(id);
  const recipient = roleSchema.safeParse(role), parsed = decisionRequestSchema.safeParse(input);
  if (!recipient.success || !parsed.success) throw new CoordinationError("invalid");
  return operation(() => getDb().transaction(async tx => {
    const [row] = await tx.select().from(transfers).where(eq(transfers.id, id)).for("update");
    if (!row) throw new CoordinationError("not_found");
    if (!active(row)) throw new CoordinationError("conflict");
    const tasks = await tx.select().from(transferTasks).where(eq(transferTasks.transferId, id));
    const task = tasks.find(task => task.role === recipient.data);
    if (!task || tasks.length !== 3) throw new CoordinationError("unavailable");
    if (task.status !== "pending") {
      if (task.status !== parsed.data.decision) throw new CoordinationError("conflict");
      return detail(tx, row);
    }
    if (row.status !== "coordinating") throw new CoordinationError("conflict");
    await tx.update(transferTasks).set({ status: parsed.data.decision, respondedAt: sql`clock_timestamp()` }).where(eq(transferTasks.id, task.id));
    await tx.insert(transferEvents).values({ transferId: id, type: parsed.data.decision === "accepted" ? "task_accepted" : "task_declined", role: recipient.data, createdAt: sql`clock_timestamp()` });
    const ready = tasks.every(item => (item.role === recipient.data ? parsed.data.decision : item.status) === "accepted");
    const [updated] = await tx.update(transfers).set({ status: ready ? "ready" : "coordinating", updatedAt: sql`clock_timestamp()` }).where(eq(transfers.id, id)).returning();
    if (ready) await tx.insert(transferEvents).values({ transferId: id, type: "ready", createdAt: sql`clock_timestamp()` });
    return detail(tx, updated);
  }));
}
export async function listCoordinationTransfers(): Promise<{ transfers: CoordinationSummary[] }> {
  return operation(async () => ({ transfers: (await getDb().select().from(transfers).where(inArray(transfers.status, ["coordinating", "ready"])).orderBy(desc(transfers.updatedAt), desc(transfers.id)).limit(100)).map(summary) }));
}
export async function getCoordinationDetail(id: string): Promise<CoordinationDetail> {
  idValue(id);
  return operation(() => getDb().transaction(async tx => {
    const [row] = await tx.select().from(transfers).where(and(eq(transfers.id, id), inArray(transfers.status, ["coordinating", "ready"])));
    if (!row) throw new CoordinationError("not_found");
    return detail(tx, row);
  }, { isolationLevel: "repeatable read", accessMode: "read only" }));
}

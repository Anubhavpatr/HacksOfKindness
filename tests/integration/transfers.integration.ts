import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { config } from "dotenv";
import { Pool, type PoolClient } from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import * as schema from "../../src/db/schema";
import { getPoolConfig } from "../../src/db/config";
import { randomUUID } from "node:crypto";

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({ getDb: () => db }));
vi.mock("node:crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:crypto")>();
  return { ...actual, randomUUID: vi.fn(actual.randomUUID) };
});

import { createDraft, getDraft, listDrafts, updateDraft } from "../../src/features/transfers/service";

let pool: Pool;
let client: PoolClient;
let db: NodePgDatabase<typeof schema>;
const input = {
  sendingFacility: "Demo Rural Hospital",
  receivingFacility: "Demo Regional Medical Centre",
  rawHandover: "DEMO CASE. Integration fixture only.",
};

beforeAll(async () => {
  config({ path: ".env.local", quiet: true });
  const options = getPoolConfig(process.env);
  // Fail closed. Do not let this harness write to a hosted or shared database.
  if (options.host !== "127.0.0.1" || options.port !== 5432 ||
      options.database !== "relay" || options.user !== "relay" ||
      process.env.RELAY_LOCAL_DB_TESTS !== "1") {
    throw new Error("Integration tests require RELAY_LOCAL_DB_TESTS=1 and the local Compose relay database.");
  }
  pool = new Pool(options);
  client = await pool.connect();
  await client.query("BEGIN");
  db = drizzle(client, { schema });
});

beforeEach(async () => { await client.query("SAVEPOINT feature_test"); });
afterEach(async () => {
  vi.mocked(randomUUID).mockReset();
  vi.restoreAllMocks();
  if (client) await client.query("ROLLBACK TO SAVEPOINT feature_test");
});
afterAll(async () => {
  if (client) { await client.query("ROLLBACK"); client.release(); }
  if (pool) await pool.end();
});

describe("draft persistence in PostgreSQL (all fixtures rolled back)", () => {
  it("retries a reference collision without overwriting the existing row", async () => {
    const collision = "b9eeac4c-4df6-4209-bab0-c16a3c666886";
    const [existing] = await db.insert(schema.transfers).values({ reference: `TR-${collision}` }).returning();
    vi.mocked(randomUUID).mockReturnValueOnce(collision);
    const created = await createDraft(input);
    expect(created.id).not.toBe(existing.id);
    expect(created.reference).not.toBe(existing.reference);
    expect((await getDraft(existing.id)).rawHandover).toBe(null);
    expect(randomUUID).toHaveBeenCalledTimes(2);
  });

  it("bounds repeated collisions and returns a sanitized availability error", async () => {
    const collision = "b9eeac4c-4df6-4209-bab0-c16a3c666886";
    await db.insert(schema.transfers).values({ reference: `TR-${collision}` });
    vi.mocked(randomUUID).mockReturnValue(collision);
    await expect(createDraft(input)).rejects.toMatchObject({ code: "unavailable" });
    expect(randomUUID).toHaveBeenCalledTimes(3);
  });

  it("removes database error messages and causes before page rendering", async () => {
    vi.spyOn(db, "select").mockImplementationOnce(() => { throw new Error("SQL and secret handover parameters"); });
    const error = await listDrafts().catch((error: unknown) => error);
    expect(error).toMatchObject({ code: "unavailable", message: "Transfers are temporarily unavailable. Please try again." });
    expect(error).not.toHaveProperty("cause");
  });

  it("creates, reads, lists and edits a draft with generated fields and ISO dates", async () => {
    const created = await createDraft(input);
    expect(created).toMatchObject({ ...input, status: "draft" });
    expect(created.reference).toMatch(/^TR-[0-9a-f-]{36}$/);
    expect(created.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(new Date(created.createdAt).toISOString()).toBe(created.createdAt);
    expect(await getDraft(created.id)).toEqual(created);
    expect((await listDrafts()).some((row) => row.id === created.id)).toBe(true);
    const edited = await updateDraft(created.id, { ...input, rawHandover: " Updated synthetic notes. " });
    expect(edited.rawHandover).toBe("Updated synthetic notes.");
    expect(edited.reference).toBe(created.reference);
    expect(edited.createdAt).toBe(created.createdAt);
    expect(Date.parse(edited.updatedAt)).toBeGreaterThan(Date.parse(created.updatedAt));
    expect(await getDraft(created.id)).toEqual(edited);
  });

  it("rejects non-draft updates and hides non-drafts from reads", async () => {
    const created = await createDraft(input);
    // Test fixture only: Feature 01 has no status transition API.
    await db.update(schema.transfers).set({ status: "fixture_locked" }).where(eq(schema.transfers.id, created.id));
    await expect(updateDraft(created.id, { ...input, rawHandover: "Must not persist" })).rejects.toMatchObject({ code: "conflict" });
    await expect(getDraft(created.id)).rejects.toMatchObject({ code: "not_found" });
    expect((await listDrafts()).some((row) => row.id === created.id)).toBe(false);
    const [stored] = await db.select().from(schema.transfers).where(eq(schema.transfers.id, created.id));
    expect(stored.rawHandover).toBe(input.rawHandover);
    expect(stored.updatedAt.toISOString()).toBe(created.updatedAt);
  });

  it("reports missing IDs and invalid server input", async () => {
    const missing = "b3eca0ca-cde0-4168-87b8-26e0b20fcb62";
    await expect(getDraft(missing)).rejects.toMatchObject({ code: "not_found" });
    await expect(updateDraft(missing, input)).rejects.toMatchObject({ code: "not_found" });
    await expect(createDraft({ ...input, status: "approved" })).rejects.toMatchObject({ code: "invalid" });
    await expect(updateDraft("bad-id", input)).rejects.toMatchObject({ code: "invalid_id" });
  });

  it("preserves nullable legacy values and supports filling them by editing", async () => {
    const [legacy] = await db.insert(schema.transfers).values({ reference: `LEGACY-${crypto.randomUUID()}` }).returning();
    expect(await getDraft(legacy.id)).toMatchObject({ sendingFacility: null, receivingFacility: null, rawHandover: null });
    expect(await updateDraft(legacy.id, input)).toMatchObject(input);
  });

  it("caps list results at 100 with deterministic updated-time ordering", async () => {
    const stamp = new Date("2090-01-01T00:00:00.000Z");
    await db.insert(schema.transfers).values(Array.from({ length: 105 }, () => ({
      reference: `LIST-${crypto.randomUUID()}`, updatedAt: stamp,
    })));
    const rows = await listDrafts();
    expect(rows).toHaveLength(100);
    expect(rows.every((row) => row.updatedAt === stamp.toISOString())).toBe(true);
    expect(rows.map((row) => row.id)).toEqual(rows.map((row) => row.id).sort().reverse());
  });
});

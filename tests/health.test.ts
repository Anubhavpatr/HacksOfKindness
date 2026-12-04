import { beforeEach, describe, expect, it, vi } from "vitest";

const { execute, getDb } = vi.hoisted(() => {
  const execute = vi.fn();
  return { execute, getDb: vi.fn(() => ({ execute })) };
});
vi.mock("@/db/client", () => ({ getDb }));

import { GET } from "../src/app/api/health/route";

describe("GET /api/health", () => {
  beforeEach(() => {
    getDb.mockImplementation(() => ({ execute }));
    execute.mockReset();
  });

  it("reports database readiness without caching a successful probe", async () => {
    execute.mockResolvedValue({ rows: [{ "?column?": 1 }] });
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", database: "connected" });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("sanitizes database failures and prevents caching the outage", async () => {
    execute.mockRejectedValue(new Error("password=secret at internal-host:5432"));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable", database: "disconnected" });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("also sanitizes errors before a pool can be created", async () => {
    getDb.mockImplementation(() => { throw new Error("DATABASE_URL contains secret"); });
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable", database: "disconnected" });
  });
});

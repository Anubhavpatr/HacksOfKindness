import { beforeEach, describe, expect, it, vi } from "vitest";
import { TransferError } from "../src/features/transfers/errors";
vi.mock("server-only", () => ({}));

const service = vi.hoisted(() => ({
  createDraft: vi.fn(), listDrafts: vi.fn(), getDraft: vi.fn(), updateDraft: vi.fn(),
}));
vi.mock("@/features/transfers/service", () => service);

import { GET as list, POST } from "../src/app/api/transfers/route";
import { GET as detail, PATCH } from "../src/app/api/transfers/[id]/route";

const id = "22f46df0-99c2-413c-b002-a88e45575485";
const input = { sendingFacility: "Demo Rural Hospital", receivingFacility: "Demo District Hospital", rawHandover: "DEMO CASE. Synthetic notes." };
const row = { id, reference: `TR-${id}`, status: "draft", ...input, createdAt: "2026-12-05T00:00:00.000Z", updatedAt: "2026-12-05T00:00:00.000Z" };
const context = (value = id) => ({ params: Promise.resolve({ id: value }) });
function request(body: unknown = input, method = "POST", headers: Record<string, string> = {}) {
  return new Request(`http://localhost/api/transfers${method === "PATCH" ? `/${id}` : ""}`, {
    method, headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
  });
}
async function expectError(response: Response, status: number) {
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body = await response.json();
  expect(typeof body.error).toBe("string");
  return body;
}

beforeEach(() => {
  vi.resetAllMocks();
  service.createDraft.mockResolvedValue(row);
  service.listDrafts.mockResolvedValue([row]);
  service.getDraft.mockResolvedValue(row);
  service.updateDraft.mockResolvedValue({ ...row, rawHandover: "Edited synthetic notes." });
});

describe("transfer API", () => {
  it("creates with HTTP 201 and delegates trimmed editable fields only", async () => {
    const response = await POST(request({ ...input, rawHandover: ` ${input.rawHandover} ` }));
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(row);
    expect(service.createDraft).toHaveBeenCalledWith(input);
  });

  it("lists uncached draft rows", async () => {
    const response = await list();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual([row]);
  });

  it("reads a detail using asynchronous UUID params", async () => {
    const response = await detail(new Request(`http://localhost/api/transfers/${id}`), context());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(row);
    expect(service.getDraft).toHaveBeenCalledWith(id);
  });

  it("replaces all editable fields", async () => {
    const edited = { ...input, rawHandover: "Edited synthetic notes." };
    const response = await PATCH(request(edited, "PATCH"), context());
    expect(response.status).toBe(200);
    expect((await response.json()).rawHandover).toBe(edited.rawHandover);
    expect(service.updateDraft).toHaveBeenCalledWith(id, edited);
  });

  it.each([
    { ...input, status: "approved" }, { ...input, receivingFacility: input.sendingFacility },
    { ...input, rawHandover: " " }, { ...input, rawHandover: "x".repeat(6001) },
    { ...input, sendingFacility: "Real Hospital" }, { rawHandover: "Incomplete patch" },
    null, [],
  ])("rejects invalid create and patch input before calling the service (%j)", async (payload) => {
    await expectError(await POST(request(payload)), 400);
    await expectError(await PATCH(request(payload, "PATCH"), context()), 400);
    expect(service.createDraft).not.toHaveBeenCalled();
    expect(service.updateDraft).not.toHaveBeenCalled();
  });

  it("returns useful field errors without echoing the handover", async () => {
    const body = await expectError(await POST(request({ ...input, receivingFacility: input.sendingFacility })), 400);
    expect(body.fieldErrors.receivingFacility).toHaveLength(1);
    expect(JSON.stringify(body)).not.toContain(input.rawHandover);
  });

  it("rejects malformed JSON", async () => {
    await expectError(await POST(new Request("http://localhost/api/transfers", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{broken",
    })), 400);
    expect(service.createDraft).not.toHaveBeenCalled();
  });

  it("requires JSON content type", async () => {
    await expectError(await POST(request(input, "POST", { "Content-Type": "text/plain" })), 415);
    expect(service.createDraft).not.toHaveBeenCalled();
  });

  it("accepts application/json with a charset", async () => {
    expect((await POST(request(input, "POST", { "Content-Type": "application/json; charset=utf-8" }))).status).toBe(201);
  });

  it("rejects oversized bodies even without Content-Length", async () => {
    await expectError(await POST(request({ ...input, rawHandover: "x".repeat(50_000) })), 413);
    expect(service.createDraft).not.toHaveBeenCalled();
  });

  it("rejects an oversized declared length without reading the body", async () => {
    await expectError(await POST(request(input, "POST", { "Content-Length": "100000" })), 413);
    expect(service.createDraft).not.toHaveBeenCalled();
  });

  it("rejects cross-origin browser writes", async () => {
    await expectError(await POST(request(input, "POST", { Origin: "https://external.example" })), 403);
    expect(service.createDraft).not.toHaveBeenCalled();
  });

  it.each(["not-a-uuid", "123", "../health"])("rejects invalid UUID %s on both item handlers", async (value) => {
    await expectError(await detail(new Request("http://localhost"), context(value)), 400);
    await expectError(await PATCH(request(input, "PATCH"), context(value)), 400);
    expect(service.getDraft).not.toHaveBeenCalled();
    expect(service.updateDraft).not.toHaveBeenCalled();
  });

  it("maps missing drafts to 404 and edit conflicts to 409", async () => {
    service.getDraft.mockRejectedValue(new TransferError("not_found"));
    await expectError(await detail(new Request("http://localhost"), context()), 404);
    service.updateDraft.mockRejectedValue(new TransferError("not_found"));
    await expectError(await PATCH(request(input, "PATCH"), context()), 404);
    service.updateDraft.mockRejectedValue(new TransferError("conflict"));
    await expectError(await PATCH(request(input, "PATCH"), context()), 409);
  });

  it("sanitizes unexpected failures for every handler", async () => {
    for (const operation of Object.values(service)) operation.mockRejectedValue(new Error("SQL PASSWORD HANDOVER_CONTENT"));
    for (const response of [await POST(request()), await list(), await detail(new Request("http://localhost"), context()), await PATCH(request(input, "PATCH"), context())]) {
      expect(await expectError(response, 503)).toEqual({ error: "Transfers are temporarily unavailable. Please try again." });
    }
  });
});

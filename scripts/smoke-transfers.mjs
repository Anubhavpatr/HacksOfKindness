import assert from "node:assert/strict";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
const base = new URL(process.env.RELAY_SMOKE_BASE_URL || "http://127.0.0.1:3000");
if (process.env.RELAY_LOCAL_DB_TESTS !== "1" || base.hostname !== "127.0.0.1" || base.protocol !== "http:") {
  throw new Error("Smoke tests require RELAY_LOCAL_DB_TESTS=1 and a loopback HTTP server.");
}
for (const value of [process.env.DATABASE_URL, process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL]) {
  if (!value) throw new Error("Configure the local demo database before running smoke tests.");
  const url = new URL(value);
  if (url.hostname !== "127.0.0.1" || (url.port || "5432") !== "5432" || url.pathname !== "/relay" || url.username !== "relay") {
    throw new Error("Smoke tests require the local Compose relay database; remote targets are refused.");
  }
}

async function api(path, expected, { method = "GET", body } = {}) {
  const response = await fetch(new URL(path, base), {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, expected, `${method} ${path} returned an unexpected status`);
  assert.equal(response.headers.get("cache-control"), "no-store");
  return response.json();
}

await api("/api/health", 200);
const values = {
  sendingFacility: "Demo Rural Hospital",
  receivingFacility: "Demo Regional Medical Centre",
  rawHandover: "DEMO CASE. Automated local persistence check; fictional notes only.",
};
const created = await api("/api/transfers", 201, { method: "POST", body: values });
assert.match(created.reference, /^TR-[0-9a-f-]{36}$/);
assert.equal(created.status, "draft");
assert.equal(new Date(created.createdAt).toISOString(), created.createdAt);
assert.equal(created.rawHandover, values.rawHandover);
assert.deepEqual(await api(`/api/transfers/${created.id}`, 200), created);
assert.ok((await api("/api/transfers", 200)).some((row) => row.id === created.id));
const updated = await api(`/api/transfers/${created.id}`, 200, {
  method: "PATCH",
  body: { ...values, receivingFacility: "Demo District Hospital", rawHandover: "DEMO CASE. Updated synthetic persistence-check notes." },
});
assert.equal(updated.receivingFacility, "Demo District Hospital");
assert.equal(updated.reference, created.reference);
assert.equal(updated.createdAt, created.createdAt);
assert.ok(Date.parse(updated.updatedAt) >= Date.parse(created.updatedAt));
assert.deepEqual(await api(`/api/transfers/${created.id}`, 200), updated);
await api("/api/transfers", 400, { method: "POST", body: { ...values, status: "approved" } });
await api("/api/transfers/not-a-uuid", 400);
await api("/api/transfers/96d99c4d-d540-45d8-9a94-26a5297cebf7", 404);
console.log("Transfer create/list/detail/edit and rejection smoke checks passed.");
console.log(`Synthetic draft retained for inspection: ${created.id}`);

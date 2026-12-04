# Transfer Drafts Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Implement only Feature 01: validated synthetic transfer draft creation, listing, detail and editing.

**Architecture:** Reuse the existing Next.js modular monolith and lazy database pool. Server components read a server-only transfer service directly; a shared client form submits to JSON route handlers. A single shared validation schema and service enforce all data invariants.

**Tech Stack:** Existing Next.js 16.5, React 19, Drizzle, PostgreSQL 17, Zod and Vitest. No new runtime dependencies.

**Spec:** `RELAY_FEATURE_01.md`.

## Global constraints

- Preserve existing user changes, including removal of RELAY_SETUP.md; no commits or pushes.
- Localhost, synthetic data only; no auth, external dispatch, AI or new statuses.
- Preserve existing DB configuration and migration 0000; three new nullable text columns.
- Validate all writes, never accept client-generated identity/status/timestamps, and update drafts atomically.
- List at most 100 drafts, sorted by updatedAt descending with a deterministic ID tie-breaker.
- All responses are uncached; data errors and handover contents never enter logs.

## Review focus

- Oversized streaming bodies, malformed JSON and unknown keys are rejected before database writes.
- A status change racing an edit cannot allow a non-draft update.
- Legacy null fields remain explicit rather than invented.
- Errors from Drizzle may contain SQL parameters; sanitize at the service boundary before page rendering.
- Save errors retain typed form content; successful edits refresh server data and navigation.

### Task 1: Validation, persistence and additive migration

Files: src/features/transfers/{validation,errors,service}.ts, src/db/schema.ts, drizzle/*, tests/transfer-validation.test.ts, tests/integration/transfers.integration.ts, vitest.integration.config.mts.

- [ ] Write failing validation tests for required/trimmed/allowlisted/distinct fields, 1–6000 notes, unknown keys and UUIDs.
- [ ] Add the three nullable columns and an index supporting bounded draft list ordering; generate and review migration.
- [ ] Implement createDraft(input), listDrafts(), getDraft(id), updateDraft(id,input) with ISO responses, bounded reference-collision handling and conditional SQL update.
- [ ] Confirm loopback demo DB before migration. Run rollback-only integration checks against it: create/read/list/edit, missing/non-draft, collision, cap/order, legacy data and timestamps.

### Task 2: API boundary and UI

Files: src/features/transfers/http.ts, src/app/api/transfers/**, src/app/transfers/**, src/components/transfers/transfer-form.tsx, src/app/page.tsx, tests/transfer-routes.test.ts.

- [ ] Write failing route tests for success, bad IDs/JSON/body size/content type, validation, not-found, conflict and sanitized DB errors.
- [ ] Implement JSON handlers with a 48 KiB streaming body limit, no-store headers and shared error mapping.
- [ ] Add server-rendered list/detail, shared accessible form, explicit example-fill button, loading/not-found/error states and landing navigation.
- [ ] Keep reference/status read-only, preserve failed form edits, and label receiving facility as proposed.

### Task 3: Verification and runbook

Files: README.md, package.json, .github/workflows/ci.yml, scripts/smoke-transfers.mjs.

- [ ] Add a local-only API persistence smoke script and isolated transaction integration checks to CI.
- [ ] Run tests, integration checks, lint, typecheck, build without DB credentials and browser create/edit/reload/mobile checks.
- [ ] Review changes independently, fix material findings and report actual checks and limitations.

## Execution record

- Existing foundation is committed; user changes are the deleted setup guide and new feature specification. Work remains in this checkout and uncommitted as requested.
- Database inspection (credential-free): DATABASE_URL targets loopback port 5432, database relay; MIGRATION_DATABASE_URL unset. Only this confirmed local demo database may be mutated.
- The specification supplies the design and implementation authorization; no additional approval round is needed.

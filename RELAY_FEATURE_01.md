# Relay — Feature 01: Create and manage transfer drafts

Repository: https://github.com/Anubhavpatr/HacksOfKindness/tree/main

## Goal and stopping rule

Implement **only Feature 01** in the existing Next.js application: a doctor can create, list, open and edit synthetic patient-transfer drafts backed by PostgreSQL. This is a local, synthetic-data-only demonstration, not a clinical application. Do not implement AI, voice recording, approval, recipient dispatch, status transitions beyond draft, authentication, real-time streams, notifications, or hospital integrations in this task. Stop after the acceptance criteria; report results and blockers. Do not commit or push automatically.

## 1. Inspect the existing project

Read `AGENTS.md`, `README.md`, `package.json`, `src/db/schema.ts`, `src/db/client.ts`, `src/db/config.ts`, `drizzle.config.ts`, `src/app/page.tsx`, `src/app/globals.css`, existing migrations, tests and CI. Read the relevant installed Next.js documentation in `node_modules/next/dist/docs/` as required by AGENTS.md. Use `git status --short` and preserve existing user changes. If dependencies are missing run `npm ci`.

The reviewed main branch has Next.js 16.5.0, React 19, Tailwind, Drizzle, pg, Zod, Vitest, Docker PostgreSQL 17, and an existing `relay.transfers` table. `getDb()` lazily provides the server-only Drizzle client. Existing fields: UUID id, unique reference, status (default `draft`), createdAt and updatedAt. Reuse these; do not scaffold a new project or replace the DB configuration. If the current checkout differs, adapt to actual code and explain differences.

## 2. User experience

Keep the current Relay visual identity (green, cream, restrained clinical dashboard), accessibility and synthetic-data warning. Add a prominent link from the existing landing page to `/transfers`. The pages below are real DB-backed UI, not hardcoded mock cards.

- `/transfers`: draft list, most recently updated first, with reference, sending facility, proposed destination, status and updated time; empty state, loading/error handling, and a New transfer button.
- `/transfers/new`: form with synthetic sending facility, proposed receiving facility, and free-text handover. Use fixed fictional facility choices (e.g. Demo Rural Hospital, Demo District Hospital, Demo Regional Medical Centre). Reject identical sending/destination choices. No patient name, DOB, address, Medicare number or other real identifiers. Label the text field **Synthetic handover notes — never enter real patient information**. Include a clearly labelled button to fill a fictional example; do not auto-save the example. Save draft and redirect to detail on success.
- `/transfers/[id]`: show stored data and allow editing draft fields using the same validation. Show the reference and draft status read-only. Save, show errors and a back-to-list link. On a missing record show a useful not-found screen. Do not add a send or approve button.

Example synthetic text: `DEMO CASE 01. Adult synthetic patient. Sending clinician reports a need for specialist assessment not available at the current facility. Current observations and treatments have not been supplied. Proposed destination is the demo regional centre.` This is a fictional example, not a clinical recommendation. Do not prefill invented vitals or imply a receiving hospital has accepted a patient.

## 3. Data model and migration

Extend `src/db/schema.ts` in the existing private `relay` PostgreSQL schema. Preserve `id`, `reference`, `status`, `createdAt`, `updatedAt`. Add:

| Drizzle property | SQL column | Type |
|---|---|---|
| sendingFacility | sending_facility | text, nullable for legacy rows |
| receivingFacility | receiving_facility | text, nullable for legacy rows |
| rawHandover | raw_handover | text, nullable for legacy rows |

New and edited drafts must have all three fields validated as non-empty on the server. Nullable DB columns are intentional to avoid inventing details for existing foundation rows. Display missing legacy data explicitly and allow filling it via edit. Do not delete/reset existing data. The receiving facility is proposed only, not a confirmed destination. Raw handover is the original user-authored text; later AI output will be a separate field or table.

Generate a new Drizzle migration with `npm run db:generate`. Review SQL and commit-ready metadata; do not rewrite the existing 0000 migration or use `drizzle-kit push`. Apply only to the confirmed local demo DB via `npm run db:migrate`; do not run migrations against a hosted/shared database without explicit user approval. If environment settings point to Supabase or another remote host, stop before mutation and report. Keep `DATABASE_URL`, `MIGRATION_DATABASE_URL`, TLS config and private schema handling unchanged. Do not expose `relay` via Supabase's Data API.

Generate a unique reference on the server using `crypto.randomUUID()` with a `TR-` prefix (full UUID is acceptable; render a shorter display only if unambiguous). Never accept reference/status/ID/timestamps from the client. Use the existing DB unique constraint; if a reference collision occurs, handle it safely. Explicitly set `updatedAt` on every successful edit. Dates in API responses are ISO 8601 strings.

## 4. Suggested implementation boundaries

Adapt names to current conventions; do not create unnecessary abstraction layers.

```text
src/
  app/
    transfers/
      page.tsx
      new/page.tsx
      [id]/page.tsx
    api/transfers/
      route.ts
      [id]/route.ts
  components/transfers/
    transfer-form.tsx
    transfer-list.tsx (only if useful)
  features/transfers/
    validation.ts       # shared Zod schema and synthetic facility options
    service.ts          # server-only Drizzle queries and domain checks
  db/
    schema.ts           # additive migration
    client.ts           # existing; reuse
```

Use Node.js runtime for database-backed route handlers and prevent caching stale drafts (`Cache-Control: no-store`, appropriate Next.js dynamic rendering). Prefer server components to call server-only service functions directly for reads; do not make HTTP requests to your own server during render. Use client components only where interactive form state is needed. Keep DB credentials and DB client out of browser bundles. Route handlers validate and delegate to service; no business logic duplicated in frontend. Follow installed Next.js conventions for async dynamic params.

### API contract

| Method | Path | Behavior |
|---|---|---|
| POST | `/api/transfers` | Create draft, HTTP 201 with created row |
| GET | `/api/transfers` | List drafts, HTTP 200, capped at 100 rows |
| GET | `/api/transfers/:id` | Return draft, HTTP 200 or 404 |
| PATCH | `/api/transfers/:id` | Replace the three editable fields, HTTP 200 or 404/409 |

For simplicity PATCH requires all three fields. Use JSON with camelCase fields. Example:

```json
{
  "sendingFacility": "Demo Rural Hospital",
  "receivingFacility": "Demo Regional Medical Centre",
  "rawHandover": "DEMO CASE 01. Synthetic handover for specialist assessment."
}
```

Use a strict Zod object with trimmed values, allowlisted fictional facility names, distinct facilities, rawHandover length 1–6000 characters. Reject unknown keys (including attempts to set status). Validate UUID path parameters. Invalid JSON or validation failure: 400 with a safe error and optional field errors. Missing transfer: 404. Non-draft mutation: 409. Unexpected DB errors: generic 500 or 503 without raw SQL, credentials or handover contents. Avoid logging free-text handovers. Ensure requests use the correct content type. Limit input size for demo; no arbitrary uploads. A non-draft update must never succeed: use an atomic conditional UPDATE WHERE id = ... AND status = 'draft' RETURNING, then distinguish missing from invalid state if needed. The list and detail feature are for drafts; don't expose non-draft records in this phase. No client-set status. Use normal Drizzle parameterised queries.

## 5. Demo and access boundary

This feature intentionally does not implement login/RBAC. Run it on localhost for the hackathon development stage; no public or real clinical deployment. Bind dev server to loopback if needed (`npm run dev -- --hostname 127.0.0.1`). Any public/shared deployment must first add server-enforced authentication and per-transfer authorisation; UI labels are not security controls. Never use real patient data, even on localhost. Do not add third-party AI calls or transmit handover data. Do not log handover content or credentials. Keep `.env.local` ignored and preserve current secure DB settings.

## 6. Tests and verification

Reuse Vitest and existing test conventions. Add tests for valid draft creation, whitespace/missing fields, invalid facility names, same facility, overlong notes, unknown keys including status, invalid UUID, 404, conditional edit conflict for non-draft rows, and generic error responses. Test create/list/detail/edit persistence with a local PostgreSQL integration test or documented manual smoke test. Ensure the test harness does not write to the real hosted DB. Mock the service for route unit tests where appropriate. Do not report unrun tests as passing.

Local commands (PowerShell-compatible, from repo root):

```powershell
npm ci
# Create .env.local from example ONLY if absent, then inspect locally.
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
# Confirm DATABASE_URL and MIGRATION_DATABASE_URL (if set) target the local demo DB before continuing.
npm run db:up
npm run db:generate
# Review generated migration before applying.
npm run db:migrate
npm test
npm run lint
npm run typecheck
npm run build
npm run dev -- --hostname 127.0.0.1
```

Run the following in a second PowerShell terminal while the app is running (use its actual port if different):

```powershell
$base = 'http://127.0.0.1:3000'
Invoke-RestMethod "$base/api/health"
$body = @{ sendingFacility='Demo Rural Hospital'; receivingFacility='Demo Regional Medical Centre'; rawHandover='DEMO CASE 01. Synthetic handover for specialist assessment.' } | ConvertTo-Json
$created = Invoke-RestMethod -Uri "$base/api/transfers" -Method Post -ContentType 'application/json' -Body $body
$created
Invoke-RestMethod "$base/api/transfers"
Invoke-RestMethod "$base/api/transfers/$($created.id)"
$updated = @{ sendingFacility='Demo Rural Hospital'; receivingFacility='Demo District Hospital'; rawHandover='DEMO CASE 01. Updated synthetic notes.' } | ConvertTo-Json
Invoke-RestMethod -Uri "$base/api/transfers/$($created.id)" -Method Patch -ContentType 'application/json' -Body $updated
```

API success responses for create/detail/edit should be the row object directly; list may be an array of rows. Verify via browser: create from `/transfers/new`, detail redirect, list after reload, edit persists after reload, bad fields show useful errors, no send button. Check health still passes. If Docker or other tools unavailable, run feasible checks and state exactly which checks could not run. Do not use `docker compose down -v`, reset or delete databases.

## 7. Definition of done

- [ ] Existing foundation is preserved and landing page links to transfers.
- [ ] New migration is additive and reviewed; existing rows remain intact.
- [ ] Create/list/detail/edit operate on actual PostgreSQL rows (not mock data).
- [ ] New records have generated IDs/references, status `draft`, valid notes and timestamps.
- [ ] Validation is enforced on the server and non-draft edits are rejected atomically.
- [ ] Synthetic-only UI, no real external recipients or data, no public deployment.
- [ ] Tests, lint, typecheck and build run; honest results reported.
- [ ] README documents Feature 01, local run instructions and limitations.
- [ ] No unrelated features implemented.

Return a concise summary of changed files, schema changes, API contract, test results, manual smoke test results, known limitations and suggested git commit message `feat: create and manage synthetic transfer drafts`. Stop. Do not start Feature 02.

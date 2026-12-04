# HacksOfKindness — Relay

**One handover. Coordinated care.**

A local rural patient-transfer coordination prototype. [Feature 01](RELAY_FEATURE_01.md) adds PostgreSQL-backed synthetic transfer drafts to the existing Next.js, Drizzle and PostgreSQL 17 foundation.

**Synthetic data only, localhost only.** Create, list, open and edit fictional transfer drafts. AI, authentication, clinical acceptance, transport booking, dispatch and hospital integrations are not implemented. Do not deploy publicly or enter real patient information. Public/shared use requires server-enforced authentication and per-transfer authorisation first.

## Local setup

Use Node.js 22.13+ (22 LTS) or 24 LTS, npm, and Docker with Compose v2. The app runs on the host; only PostgreSQL runs in Docker.

```bash
nvm use                       # optional; .nvmrc selects Node 22
npm ci
# Create only if absent. Never overwrite an existing environment file.
test -f .env.local || cp .env.example .env.local
npm run db:up
npm run db:migrate
npm run dev
```

PowerShell environment-file equivalent:

```powershell
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

Open the address printed by Next.js (normally http://localhost:3000).

```bash
curl -i http://localhost:3000/api/health
```

Healthy: HTTP 200, `{"status":"ok","database":"connected"}`. Unavailable or invalid configuration: HTTP 503, `{"status":"unavailable","database":"disconnected"}`. Responses use `Cache-Control: no-store` and never include raw database errors. This tests connectivity, not schema completeness; migration checks are a separate deployment step.

The local password in `.env.example` and Compose is intentionally a development placeholder. PostgreSQL binds only to `127.0.0.1:5432`. If that port is occupied, change the Compose mapping to `127.0.0.1:5433:5432` and the local URL to port 5433. Do not stop another database.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server bound to 127.0.0.1 |
| `npm run build` / `npm start` | Build / serve the production app |
| `npm test` | Configuration, health, transfer validation and API regression tests |
| `npm run test:integration` | Opt-in rollback-only PostgreSQL transfer tests |
| `npm run test:smoke` | Opt-in local HTTP persistence check; leaves one synthetic draft |
| `npm run lint` / `npm run typecheck` | ESLint / generated Next.js types and TypeScript |
| `npm run db:up` | Start PostgreSQL and wait for its healthcheck |
| `npm run db:down` | Stop Compose; retain the database volume |
| `npm run db:generate` | Generate SQL and snapshots after schema edits |
| `npm run db:migrate` | Apply pending migrations once |
| `npm run db:studio` | Local database inspection; do not expose publicly |

Do not use `docker compose down -v`: it deletes persisted data. Initial user/password/database variables do not reinitialize an existing volume. Migrations are explicit release operations, never app-start hooks. Review generated SQL before applying it, especially on a hosted database. Keep migration SQL and metadata in version control; do not use `drizzle-kit push` as the normal workflow.

## Configuration and server boundary

| Variable | Behavior |
| --- | --- |
| `DATABASE_URL` | Required when the server first accesses the database; never public |
| `MIGRATION_DATABASE_URL` | Optional separate session connection for CLI migrations |
| `DB_POOL_MAX` | Positive safe integer; defaults to 5 per Node process |
| `DB_SSL_CA` | Optional trusted CA in PEM format; literal `\n` becomes a newline |

Next.js and Drizzle load `.env.local`; existing process environment variables take precedence. Real credentials remain ignored by Git. There is no `NEXT_PUBLIC_DATABASE_URL`. The database client imports `server-only`, creates its pool lazily, and reuses it across requests (and development hot reloads). Builds need neither credentials nor a database. System fonts avoid build-time external font downloads.

Connections wait at most 5 seconds for acquisition; PostgreSQL statements time out at 5 seconds and client queries at 6 seconds. Idle clients expire after 30 seconds. Idle-connection failures are handled with a fixed, credential-free log message. Readiness is deliberately small and public for this demo; restrict it and add rate limits/monitoring as appropriate when deploying.

Remote connections always verify TLS certificates and hostnames. Only loopback hosts (`localhost`, `127.0.0.1`, `::1`) may use plaintext. Supported URL query parameter: `sslmode=verify-full` (or `disable` on loopback). Other query parameters are rejected to prevent driver overrides of hosts, TLS, credentials, or timeout policy. Configure custom CAs using `DB_SSL_CA`, with **all URL SSL parameters removed**. Never disable certificate verification.

`src/db/config.ts` shares validation and parsed credentials with Drizzle. Both consumers use the same host/port/user/password/database fields because Drizzle's URL form cannot carry explicit SSL options and its URL decoding differs from pg. URL-encoded credentials and database names are decoded once. An omitted port means 5432 for both consumers. Missing user/password fields are omitted, permitting pg's normal environment defaults; use explicit credentials in deployment URLs. The dedicated `relay` schema must stay outside Supabase's exposed Data API schemas. The transfer service sets `updatedAt` using the database clock on every edit. Status transitions and audit events remain future work.

## Supabase over IPv4

In the project's **Connect** panel, copy the exact **Session pooler** URI (port 5432). Host, region and username are project-specific; the direct connection generally requires IPv6. Set the URI in the deployment secret store or ignored `.env.local`, substituting a URL-encoded database password:

```dotenv
DATABASE_URL=postgresql://postgres.PROJECT_REF:URL_ENCODED_PASSWORD@POOLER_HOST:5432/postgres?sslmode=verify-full
DB_POOL_MAX=5
```

Use the database password, not an API key. If provider CA configuration is required, obtain the trusted CA from the provider, set `DB_SSL_CA`, and remove the URI's `sslmode` parameter. Review and run `npm run db:migrate`, then verify health. Switching URLs does not copy data; migrations create the schema only. Hosted connectivity requires real credentials and has not been tested as part of this bootstrap.

For transient/serverless deployments, use the dashboard's **Transaction pooler** URI on port 6543, with `DB_POOL_MAX=1` or `2`, and a separate `MIGRATION_DATABASE_URL` pointing to the session pooler on port 5432. Do not use named prepared statements or session-dependent features through transaction pooling. Pool limits apply per instance; size the total across replicas.

Reference: [Supabase connection methods](https://supabase.com/docs/guides/database/connecting-to-postgres) and [node-postgres TLS configuration](https://node-postgres.com/features/ssl).

## Verification and deployment

```bash
npm ci
npm run db:up
npm run db:generate          # unchanged schema should produce no new migration
npm run db:migrate
npm run db:migrate           # safely skips already applied migrations
npm test
npm run lint
npm run typecheck
npm run build
npm audit

docker compose exec -T postgres psql -U relay -d relay -c "SELECT current_database(), version();"
docker compose exec -T postgres psql -U relay -d relay -c "SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema = 'relay';"
git check-ignore .env.local
```

With the app running and **only this newly created local database** in use: verify HTTP 200, run `docker compose stop postgres`, verify HTTP 503, run `npm run db:up`, and verify HTTP 200 again. Never do outage testing against shared or hosted databases. `.github/workflows/ci.yml` runs checks and migration/recovery probes against its own PostgreSQL 17 container.

**Feature 01 is not for public deployment.** For local production-mode testing, use `npm run build` and `npm start` (loopback only). Before any eventual shared deployment, add server-enforced authentication and per-transfer authorisation. Run reviewed migrations once per release using an owner role; use a separate least-privilege application role in a real deployment. Configure HTTPS, access controls, audit logging, backups with restore tests, monitoring, retention and data residency before handling healthcare information, and obtain institutional approval.

Dependency notes: ESLint 9 matches the current Next.js plugins' peer ranges (ESLint 10 does not); upgrade when that compatibility gap closes. A scoped `esbuild` override patches Drizzle Kit's legacy loader dependency to the patched range Drizzle Kit itself uses. Keep the lockfile and recheck migration generation/application when updating this override.


## Feature 01: synthetic transfer drafts

Open `/transfers` from the landing page. Create a draft at `/transfers/new`, choose two different fictional facilities, and enter synthetic notes. **Fill fictional example** populates the form but never saves it. Saving creates a server-generated reference and redirects to `/transfers/:id`; edits persist on that page. References and draft status are read-only. Proposed destinations are not confirmations of acceptance.

The additive `0001` migration adds nullable `sending_facility`, `receiving_facility` and `raw_handover` text columns. Nulls preserve legacy rows without invented values; the UI explicitly labels missing data and requires all three fields on save. The `(status, updated_at DESC, id DESC)` index supports the capped list query. Migration `0000` and database credentials/TLS/pooling configuration are unchanged.

| Method | Endpoint | Success |
| --- | --- | --- |
| POST | `/api/transfers` | 201, created draft object |
| GET | `/api/transfers` | 200, up to 100 draft objects, most recently updated first |
| GET | `/api/transfers/:id` | 200, draft object |
| PATCH | `/api/transfers/:id` | 200, updated draft object; requires all three editable fields |

Write JSON with exactly `sendingFacility`, `receivingFacility`, and `rawHandover`. Values are trimmed. Facilities must come from the fictional allowlist and differ; notes must contain 1–6,000 characters and no null bytes. Unknown keys, including status/IDs/references/timestamps, are rejected. Dates are ISO 8601. Request bodies are capped at 48 KiB even without a Content-Length header. Use `Content-Type: application/json`; cross-origin browser writes are rejected. This origin check is not authentication.

Errors: 400 invalid JSON/fields/UUID, 403 cross-origin write, 404 missing or non-draft read, 409 non-draft edit, 413 oversized body, 415 unsupported content type, and a sanitized 503 for database failures. All responses use `Cache-Control: no-store`. Reads never expose non-draft records; edits use one atomic `UPDATE ... WHERE id = ... AND status = 'draft' RETURNING`. References use `TR-` plus a full UUID, with three bounded attempts on unique-reference collisions. No user-authored notes or database error parameters are logged by the feature.

The list/detail server components call the server-only service directly; only the shared interactive form is a client component. The form retains input after save failures and disables duplicate submissions while saving. A lost connection may leave save confirmation uncertain: check the draft list before retrying. Concurrent edits are last-successful-write-wins; edit-version checks, pagination beyond the newest 100 drafts, audit history and access control are outside Feature 01.

### Feature verification

First confirm both database URLs (if present) point to your local Compose demo database, never a hosted/shared instance. Review migration SQL before applying it.

```bash
npm run db:up
npm run db:migrate
npm test
RELAY_LOCAL_DB_TESTS=1 npm run test:integration
npm run lint
npm run typecheck
npm run build
npm run dev
# In another terminal, with that local app running:
RELAY_LOCAL_DB_TESTS=1 npm run test:smoke
```

PowerShell opt-in: `$env:RELAY_LOCAL_DB_TESTS="1"`, then `npm run test:integration` or `npm run test:smoke`. Integration tests require the `relay` user/database at `127.0.0.1:5432` and roll back every fixture, including simulated non-draft states. The HTTP smoke script additionally requires a loopback server and **retains one clearly synthetic draft** for inspection. Override its address with `RELAY_SMOKE_BASE_URL=http://127.0.0.1:3001` if needed. Never point either test harness at a real healthcare database.

Browser checks: fill the fictional example, verify it is unsaved, save and follow the detail redirect, edit and reload, return to the list and reload, test required/distinct facilities, and confirm no send/approve controls. Check a missing UUID displays the not-found screen. CI runs unit and rollback-only integration tests plus the local HTTP persistence smoke check.

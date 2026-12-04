# Relay — Next.js + PostgreSQL 17 setup

**Purpose:** Bootstrap the patient-transfer orchestration hackathon MVP quickly. Use a single full-stack Next.js application and standard PostgreSQL, so development uses Docker and later deployment can use a Supabase PostgreSQL connection string over IPv4.

**Scope:** Set up the foundation only. Do not build the entire transfer workflow, AI pipeline, authentication, or hospital integrations in this task. Use synthetic data only. The actual clinical acceptance and transport decisions will remain human-controlled in the eventual product.

## 1. Instructions for Codex

Act as the implementation agent. Inspect the current directory, existing Git repository, package manager and files before making changes. Preserve existing work. If a Next.js app already exists, reuse it. If the directory is empty, scaffold the app there; if it contains files that prevent scaffolding, create a `relay/` subdirectory or scaffold into a temporary sibling and merge carefully without overwriting existing files. Do not create nested apps unnecessarily. Use npm and commit the lockfile to version control (do not create a Git commit unless asked).

Implement the files and scripts below, run the verification steps, and fix errors that arise. If Docker Desktop is unavailable, network access is blocked, or credentials are missing, report the precise blocker and commands the developer should run. Do not claim a test passed if it was not executed. Never run destructive database commands, expose secrets, or disable TLS certificate checks.

### Architecture decision

Use a modular monolith, not separate microservices, because the hackathon is time-limited.

```text
Browser / React UI
        |
        v
Next.js App Router (Node.js runtime)
        |-- API route handlers
        |-- Domain services (future)
        |-- AI adapter (future)
        |-- Drizzle ORM + node-postgres (pg)
        v
PostgreSQL 17 in Docker (local)
        OR
Supabase PostgreSQL via IPv4 session pooler (hosted)
```

- Next.js App Router, TypeScript, Tailwind CSS and ESLint.
- Drizzle ORM and `pg` (node-postgres) for typed SQL and migrations. No Supabase client SDK is required for database access.
- Zod for future API validation; `server-only` to guard database imports.
- Keep database credentials and all database access on the server. No `NEXT_PUBLIC_DATABASE_URL`.
- Run the app directly on the host; containerise PostgreSQL only for now.
- Do not add Redis, Kafka, RabbitMQ, separate Express servers, Kubernetes or a vector database for setup.

## 2. Prerequisites and bootstrap commands

Run from Windows PowerShell (or use the equivalent terminal commands on Linux/WSL). Docker Desktop must be running with Linux containers. Use a supported Node.js LTS release (Node.js 22 or 24; Next.js currently requires at least 20.9).

```powershell
node --version
npm --version
docker version
docker compose version
codex --version
```

If starting from scratch, run the following from the parent directory of the project, not inside an existing application:

```powershell
npx create-next-app@latest relay --ts --tailwind --eslint --app --src-dir --use-npm --import-alias "@/*" --yes
cd relay
npm install drizzle-orm pg zod server-only dotenv
npm install -D drizzle-kit @types/pg
```

If an app already exists, skip `create-next-app` and install only the missing dependencies. Keep the generated Next.js versions and `package-lock.json`; don't unnecessarily upgrade an existing project.

## 3. Project structure

```text
relay/
  compose.yaml
  .env.example
  .env.local                 # ignored by Git
  .gitignore
  drizzle.config.ts
  drizzle/                   # generated SQL and migration metadata; commit
  package.json
  package-lock.json
  README.md
  RELAY_SETUP.md             # this guide
  src/
    app/
      api/
        health/
          route.ts
      layout.tsx
      page.tsx
      globals.css
    db/
      client.ts
      schema.ts
```

Future business logic can live under `src/features/transfers/` and `src/lib/ai/`; do not add empty services or implement those yet.

## 4. Docker PostgreSQL 17

Create `compose.yaml` at the project root:

```yaml
services:
  postgres:
    image: postgres:17
    restart: unless-stopped
    environment:
      POSTGRES_USER: relay
      POSTGRES_PASSWORD: relay_local_dev_only
      POSTGRES_DB: relay
    ports:
      - "127.0.0.1:5432:5432"
    volumes:
      - relay_pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U relay -d relay"]
      interval: 5s
      timeout: 3s
      retries: 10
      start_period: 5s

volumes:
  relay_pgdata:
```

The password is deliberately a local-only development placeholder, not a production secret. Bind to loopback so PostgreSQL is not exposed to the local network. If another service already uses port 5432, change the mapping to `127.0.0.1:5433:5432` and use port 5433 in the local connection string. Never stop someone else's database automatically.

```powershell
docker compose up -d --wait postgres
docker compose ps
docker compose logs postgres
docker compose exec -T postgres psql -U relay -d relay -c "SELECT current_database(), version();"
```

To stop the database without removing its persisted data:

```powershell
docker compose down
```

Do not use `docker compose down -v` unless intentionally deleting all local data with explicit approval. Changing the initial PostgreSQL password/user/database variables does not reinitialise an existing named volume.

## 5. Environment configuration

Create `.env.example` (safe to commit):

```dotenv
# Local Docker database. Replace only in your untracked .env.local.
DATABASE_URL=postgresql://relay:relay_local_dev_only@127.0.0.1:5432/relay

# Optional separate session connection for migrations.
# If unset, migrations use DATABASE_URL.
# MIGRATION_DATABASE_URL=

# Keep pool size small for both local and hosted environments.
DB_POOL_MAX=5

# Optional: trusted database CA certificate in PEM format, when required.
# DB_SSL_CA=
```

Create `.env.local` from the example only if it does not already exist:

```powershell
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

Ensure `.gitignore` contains equivalent rules:

```gitignore
.env*
!.env.example
/node_modules
/.next
```

Do not replace unrelated existing ignore rules. Do not log a full database URL or password. `dotenv` will load `.env.local` for Drizzle Kit; Next.js loads it automatically at runtime. Actual environment variables take precedence over the file.

## 6. Minimal PostgreSQL schema

Create `src/db/schema.ts`:

```ts
import { pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";

// A dedicated schema keeps app tables separate from Supabase-managed schemas.
// Do not expose this schema through the Supabase Data API for this MVP.
export const relaySchema = pgSchema("relay");

export const transfers = relaySchema.table("transfers", {
  id: uuid("id").defaultRandom().primaryKey(),
  reference: text("reference").notNull().unique(),
  status: text("status").notNull().default("draft"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});
```

This is only a minimal schema to prove migrations work. Do not add patient names, identifiers or medical records. Later, implement an explicit status state machine, authorised transitions, audit events and an update policy for `updatedAt` (the default above does not automatically update on edits).

## 7. Reusable server-only database client

Create `src/db/client.ts`:

```ts
import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const globalDb = globalThis as typeof globalThis & {
  relayPool?: Pool;
};
let productionPool: Pool | undefined;

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured");
  }

  const max = Number(process.env.DB_POOL_MAX ?? "5");
  if (!Number.isInteger(max) || max < 1) {
    throw new Error("DB_POOL_MAX must be a positive integer");
  }

  const ca = process.env.DB_SSL_CA;
  // If using a custom CA, remove URL-level SSL parameters (see section 10)
  // so node-postgres does not overwrite the explicit TLS options.
  return new Pool({
    connectionString,
    max,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    ...(ca ? { ssl: { ca: ca.replace(/\\n/g, "\n"), rejectUnauthorized: true } } : {}),
  });
}

export function getDb() {
  // Lazy creation avoids demanding a DB connection during Next.js builds.
  // In dev, reuse the pool across hot reloads.
  const pool =
    process.env.NODE_ENV === "production"
      ? (productionPool ??= createPool())
      : (globalDb.relayPool ??= createPool());

  return drizzle(pool, { schema });
}
```

Keep this module server-only. API handlers and server components may use `getDb()`; client components must call server endpoints instead. Do not construct a new pool for each request. A pool is per Node.js process/instance, not global across deployments.

## 8. Drizzle migrations

Create `drizzle.config.ts` at the root:

```ts
import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

config({ path: ".env.local" });
const url = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
if (!url) throw new Error("Database connection string is missing");

const ca = process.env.DB_SSL_CA;
export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url,
    ...(ca ? { ssl: { ca: ca.replace(/\\n/g, "\n"), rejectUnauthorized: true } } : {}),
  },
  strict: true,
  verbose: true,
});
```

Codex: verify installed Drizzle Kit types for `dbCredentials`. If URL plus separate SSL options is not supported by the installed version, use its documented host/port/user/password/database credential form with explicit CA verification, parsing the connection URL safely, or use a supported URL-based TLS configuration. Do not suppress types or turn off TLS verification.

Add these scripts to `package.json` without removing generated scripts:

```json
{
  "db:up": "docker compose up -d --wait postgres",
  "db:down": "docker compose down",
  "db:generate": "drizzle-kit generate",
  "db:migrate": "drizzle-kit migrate",
  "db:studio": "drizzle-kit studio",
  "typecheck": "tsc --noEmit"
}
```

Generate and apply the initial migration:

```powershell
npm run db:up
npm run db:generate
npm run db:migrate
```

Check that migration SQL creates the `relay` schema and `relay.transfers` table. Commit generated migration files and snapshots. For later schema changes, edit `schema.ts`, generate a new migration, review the SQL, then migrate. Do not use `drizzle-kit push` as the regular workflow. Do not automatically run migrations on app startup or every serverless invocation.

## 9. Health endpoint and starter page

Create `src/app/api/health/route.ts`:

```ts
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await getDb().execute(sql`select 1`);
    return Response.json({ status: "ok", database: "connected" });
  } catch {
    return Response.json(
      { status: "unavailable", database: "disconnected" },
      { status: 503 },
    );
  }
}
```

The public demo health endpoint must not return SQL errors, connection strings, user information or internal configuration. In a production deployment, restrict detailed readiness endpoints as appropriate.

Replace the generated starter `src/app/page.tsx` only if it is still untouched. Create a minimal responsive landing page with the title **Relay**, subtitle **One handover. Coordinated care.**, and a short description of the proposed rural patient-transfer workflow. Label it as a synthetic-data demo. Do not create fake working buttons or imply clinical functionality already exists.

Run:

```powershell
npm run dev
```

In a second terminal:

```powershell
Invoke-RestMethod http://localhost:3000/api/health
```

Expected JSON (when the database is available):

```json
{"status":"ok","database":"connected"}
```

If port 3000 is already in use, use the actual port shown by Next.js. Linux/WSL users can run `curl -fsS http://localhost:3000/api/health` instead.

## 10. Switch to Supabase later (IPv4-compatible)

**Recommended for a long-lived Node.js app: Supabase shared Session pooler, port 5432.** This is IPv4-compatible, unlike the default direct connection which generally requires IPv6 unless an IPv4 add-on is enabled.

1. Create a Supabase project and open its **Connect** panel.
2. Select **Session pooler**, not Direct connection. Copy the exact connection string from the dashboard (host, region, pooler index and username are project-specific).
3. Replace the database password placeholder with the URL-encoded database password. Do not encode the entire URL. This is the database password, not the anon key or service-role key.
4. Set the hosted URL in the deployment environment or local `.env.local`, not in Git.

Illustrative format only:

```dotenv
DATABASE_URL=postgresql://postgres.PROJECT_REF:URL_ENCODED_PASSWORD@aws-0-REGION.pooler.supabase.com:5432/postgres?sslmode=verify-full
DB_POOL_MAX=5
```

Use TLS with certificate verification. If the environment does not trust the server certificate, obtain the appropriate CA certificate from the provider and configure `DB_SSL_CA` (PEM, with literal `\n` escapes if needed). When passing explicit TLS options in `pg`, remove URL SSL parameters such as `sslmode`, `sslrootcert`, `sslcert`, and `sslkey`, which can override those options. Ensure migrations also use verified TLS. Do not use `rejectUnauthorized: false`, `NODE_TLS_REJECT_UNAUTHORIZED=0`, or an insecure TLS workaround. Check the installed driver's SSL parameter semantics if necessary.

Run the existing migrations against the new project:

```powershell
npm run db:migrate
npm run dev
```

Then verify `/api/health` again. No application code changes should be needed. Stop the old local database if desired; its volume remains intact.

**Important:** A new connection string switches databases; it does not move existing local data. Migrations create the schema. If synthetic records need to move, use an explicit seed or an audited export/import of the app schema, not a dump of all Supabase-managed schemas. Never run an unreviewed migration against a production database.

### If deploying to a serverless platform later

Supabase recommends the shared **Transaction pooler** (port `6543`) for transient/serverless connections. Use the exact IPv4 pooler URI from the dashboard, keep each instance's pool small (e.g. 1–2), and do not use named prepared statements or session-dependent features on transaction-pooled connections. The `pg` driver normally uses unnamed parameterised queries unless a statement name is explicitly configured. Use a separate session-mode connection on port `5432` for migrations:

```dotenv
DATABASE_URL=postgresql://postgres.PROJECT_REF:URL_ENCODED_PASSWORD@POOLER_HOST:6543/postgres?sslmode=verify-full
MIGRATION_DATABASE_URL=postgresql://postgres.PROJECT_REF:URL_ENCODED_PASSWORD@POOLER_HOST:5432/postgres?sslmode=verify-full
DB_POOL_MAX=2
```

The session-mode connection is the simplest option during development. Use transaction mode only if your hosting environment needs it. Pool limits depend on the project tier and number of running instances; tune them when deploying.

For an actual healthcare deployment, create a least-privilege application role separate from the migration owner, configure authentication/authorisation, audit access, confirm retention and data residency requirements, and obtain institutional approval. Do not treat this hackathon bootstrap as production-ready. Keep the dedicated `relay` schema outside exposed Data API schemas. Do not place real patient data in a demo Supabase instance.

## 11. Verification and definition of done

Codex must run the following from the app directory (where supported):

```powershell
npm run db:up
npm run db:generate
npm run db:migrate
npm run lint
npm run typecheck
npm run build
docker compose exec -T postgres psql -U relay -d relay -c "SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema = 'relay';"
```

Then start `npm run dev` and test `/api/health` with the database running. If safe to do so with the newly created local Docker database, stop only this Compose service (`docker compose stop postgres`), verify HTTP 503, restart it, and verify HTTP 200 again. Do not stop a shared or hosted database. Confirm `.env.local` is ignored (`git check-ignore .env.local` when inside a Git repository). Ensure no secrets are staged.

Acceptance criteria:

- Next.js starter page renders and is responsive.
- Docker PostgreSQL reports major version 17 and is healthy.
- The initial migration is committed-ready and can be reapplied without recreating existing tables.
- The `relay.transfers` table exists.
- Database access stays in server-only modules.
- Health endpoint correctly reports connectivity without exposing secrets.
- Lint, typecheck and production build pass, or blockers are explicitly reported.
- `.env.example`, README and migration files are present; real credentials are ignored.
- Supabase IPv4 switch is documented. Do not claim hosted connectivity is tested until actual credentials are supplied and a connection succeeds.

## 12. Commands to give Codex

### Easiest: interactive Codex

After creating the Next.js app (or navigating into the existing repo), save this Markdown file in the project root as `RELAY_SETUP.md`, then run:

```powershell
codex
```

Paste this prompt:

```text
Read RELAY_SETUP.md completely. Implement the setup in this repository now.
Inspect existing files first; preserve work and do not create another Next.js
app if one already exists. Configure PostgreSQL 17 with Docker Compose, Drizzle
ORM, server-only database access, migrations, env files, the health API and a
minimal Relay landing page. Use the Supabase IPv4 session pooler connection
string strategy documented in the guide. Run all feasible verification commands,
fix issues, and report actual results and any blockers. Do not implement the
rest of the product yet. Never commit secrets or delete database volumes.
```

### Non-interactive alternative

From the repository root, where Codex CLI is installed:

```powershell
codex exec --sandbox workspace-write "Read RELAY_SETUP.md completely and implement its setup instructions in this repository. Preserve existing work, run feasible checks, fix failures, and report actual results and blockers. Do not implement the remaining product or delete data."
```

Use the interactive mode if package downloads or Docker access need approval. If sandboxing blocks Docker or npm, approve the specific necessary operation through the normal CLI mechanism, or run the relevant command yourself in a trusted terminal. Do not bypass sandboxing globally. Run `codex --help` / `codex exec --help` if the installed CLI differs.

## Reference documentation

- Next.js installation: https://nextjs.org/docs/app/getting-started/installation
- Drizzle PostgreSQL setup: https://orm.drizzle.team/docs/get-started/postgresql-new
- Supabase connection methods: https://supabase.com/docs/guides/database/connecting-to-postgres
- Supabase IPv4 connectivity: https://supabase.com/docs/guides/platform/ipv4-address
- node-postgres SSL: https://node-postgres.com/features/ssl
- Docker Postgres image: https://hub.docker.com/_/postgres

The guide describes a proposed implementation. No local Docker service, app, or hosted database has been created or tested by the author of this guide.

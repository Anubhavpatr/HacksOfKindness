# Relay Foundation Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Implement the foundation in RELAY_SETUP.md with production-conscious configuration and verification.

**Architecture:** One Next.js App Router application at the repository root, with server-only Drizzle access to PostgreSQL 17. Docker hosts only the local database; hosted connections use verified TLS and the Supabase IPv4 session pooler.

**Tech Stack:** TypeScript, Next.js, Tailwind CSS, ESLint, npm, Drizzle, pg, Zod.

**Spec:** `RELAY_SETUP.md` (user-authorized implementation scope).

## Global Constraints

- Preserve existing files and use npm with a checked-in-ready lockfile; do not make Git commits.
- Foundation only: synthetic data, no authentication, clinical workflows, AI, or integrations.
- Never remove database volumes, log credentials, or disable TLS verification.
- Lazy server-only pool creation; build must work without database credentials.
- Node.js 22 or 24; PostgreSQL 17; generated SQL and metadata retained.

## Review Focus

- Malformed environment values fail with sanitized errors.
- Custom CA configuration cannot be overridden by URL TLS parameters.
- Unavailable or stalled databases produce bounded, noncached, sanitized health responses.
- Repeated migrations preserve existing tables and data.
- Production builds do not require network fonts or database access.

### Task 1: Application and local infrastructure

Files: package.json, package-lock.json, Next.js/TypeScript/ESLint/Tailwind configuration, compose.yaml, .env.example, .gitignore.

- [x] Scaffold into a temporary directory and merge generated files without overwriting README or RELAY_SETUP.md.
- [x] Install database dependencies and a test runner; add requested scripts and supported Node engines.
- [x] Configure loopback-only PostgreSQL 17 with persistent storage and healthcheck; create ignored .env.local only if absent.
- [x] Verify dependency installation and Compose configuration.

### Task 2: Database boundary and readiness

Files: src/db/config.ts, src/db/client.ts, src/db/schema.ts, drizzle.config.ts, drizzle/*, src/app/api/health/route.ts, tests/*.

Interfaces: getConnectionConfig(env, migration?) returns validated pg connection options; getDb() returns a reusable typed Drizzle database; GET() returns HTTP 200 or 503.

- [x] Write and run failing tests for invalid pool/URL values, verified remote TLS, custom CA conflicts, and sanitized health responses.
- [x] Implement shared configuration, lazy pool with idle-error handling and query timeouts, the exact minimal schema, and noncached health endpoint.
- [x] Verify installed Drizzle credential types; generate initial migration and review SQL.
- [x] Run tests; start PostgreSQL, apply migration twice, verify version/table and health recovery where available.

### Task 3: Landing page, operations, and verification

Files: src/app/page.tsx, src/app/layout.tsx, src/app/globals.css, README.md, .github/workflows/ci.yml.

- [x] Build an accessible responsive Relay page with required copy and honest synthetic-demo scope.
- [x] Document local setup, safe database operations, TLS, IPv4 hosted switch, deployment limits, and verification commands.
- [x] Add CI for locked installation, tests, lint, types, build, and migrations against PostgreSQL 17.
- [x] Run all feasible checks, test live HTTP responses, inspect ignored secrets and final changes, and obtain an independent code review.

## Execution record

- Ruling: work in the supplied checkout without commits, following the user's instruction to implement here and preserve the untracked setup guide. No additional app or Git worktree is needed for this empty codebase.
- Ruling: RELAY_SETUP.md supplies the design and explicit implementation authorization; proceed without another design approval round.

- Task 1 complete: root scaffold merged without replacing the supplied guide; PostgreSQL 17.11 healthy; clean npm ci and npm audit succeeded.
- Task 2 complete: configuration and health tests failed before implementation, then 40 passed. Migration generated, applied repeatedly, and relay.transfers verified. Both success and database outage/recovery exercised over production HTTP (200 → 503 → 200).
- Review fix: shared parsed credentials replace divergent runtime/CLI URL parsing. Three regressions reproduced the encoded database/default port/missing credentials mismatch, then all 43 tests passed. CI also asserts a synthetic row survives migration reapplication.
- Task 3 complete: required landing copy, responsive mobile/desktop Chromium rendering without overflow or runtime errors, README runbook, and CI created. Lint and TypeScript passed; a production build without database credentials passed. Final build after review changes passed with empty database credentials.
- Dependency decision: retain generated Next.js/React versions; use ESLint 9 and Node 22 types to satisfy actual peer constraints. ESLint 9 is deprecated, so future tooling upgrades should close this compatibility gap. Scoped patched esbuild override removes the legacy Drizzle loader advisory; generation and migration were rerun successfully.
- Environment finding: restricted socket creation caused a Turbopack failure cached in .next. Moving generated output aside and rebuilding with approved execution succeeded; no app configuration workaround was needed.
- Independent review: one important credential-parity finding fixed with regression tests; migration row-preservation check added. Hosted Supabase connectivity remains untested because no credentials were supplied. GitHub-hosted CI itself has not run; all shell steps passed syntax checks and the production HTTP/recovery script passed locally against the final build.
- Final verification: npm ci, npm audit (zero advisories), 43 tests, ESLint, TypeScript, production build, unchanged migration generation, repeated migration application, production 200/503/200 recovery, development page/health, and mobile/desktop browser checks passed. Verification app processes stopped; PostgreSQL remains healthy with its volume intact. No files staged or committed.

# Transfer coordination backend — Contract C

Implemented against HEAD `9ac371bfffdf16dde3a19e26974fe0de92e8f2cc`, starting from a clean tree. The transfer draft service, Groq providers, voice capture, UI, package files and old migrations are preserved. Only backend coordination is implemented.

## Schema and migration

Generated and reviewed `drizzle/0002_glamorous_lyja.sql`, `drizzle/meta/0002_snapshot.json` and the appended journal entry using `npm run db:generate`. The previous snapshot's transfer table definition is identical in the new snapshot; legacy nullable fields remain intact. Migration 0000 and 0001 are unchanged.

- `relay.approved_handover`: transfer UUID primary/foreign key, reviewed ISBAR JSONB object, timezone-aware approval timestamp. One snapshot per transfer.
- `relay.transfer_tasks`: generated UUID, transfer foreign key, role, status, nullable response timestamp. Unique transfer/role index; database checks restrict roles to specialist/transport/nursing, statuses to pending/accepted/declined, and require timestamps precisely for terminal statuses.
- `relay.transfer_events`: generated UUID, transfer foreign key, type, nullable role, timezone-aware timestamp. Checks enforce allowed types and role/type combinations. Approval/ready require null role; task events require an allowed role. Timeline index covers transfer/time/ID. Partial unique indexes allow at most one approval and one ready event per transfer and one terminal decision event per transfer/role.

Foreign keys use NO ACTION. Snapshot immutability and append-only audit behavior are enforced by the application API: there are no snapshot update/delete or event update/delete endpoints. A database owner can still administer these tables; this is not a database permissions or authentication implementation.

## Approval and concurrency

`approveTransfer(id,input)` validates before connecting, then runs one transaction. It locks the parent transfer using `SELECT ... FOR UPDATE` before reading child records. A missing parent returns 404. Non-drafts, incomplete legacy rows, and stale snapshots return 409. Expected sending/receiving facilities, raw notes and canonical ISO millisecond timestamp must exactly match the saved row; expected strings are not trimmed before comparison.

The transaction inserts the reviewed snapshot and exactly three pending tasks, sets coordinating status and updated time, appends one approval event, and returns detail. Any failure rolls back all writes. Reviewed text may include corrections that are not exact source quotes. Situation and recommendation must remain nonblank, and explicit `reviewConfirmed:true` is mandatory. No AI request or notification occurs.

`respondToTask(id,role,input)` locks the same parent first, providing a common serialization point for all recipient decisions. Pending can become accepted or declined. Both are terminal. An identical repeat returns current detail without changing response time, parent time, or audit events, including after ready. A different terminal decision returns 409. A draft cannot receive decisions.

A new decision sets the task time, appends one role event, and updates the parent timestamp. All three accepted transitions coordinating to ready and appends one readiness event. Any decline keeps coordinating. Parent locking prevents lost updates and duplicate readiness; unique indexes provide additional integrity checks. Existing draft updates retain their atomic draft-status predicate, so an edit racing with approval either wins first and invalidates the expected snapshot, or fails after approval.

Detail reads use a read-only repeatable-read transaction, ensuring parent, snapshot, tasks and audit come from one database snapshot during concurrent commits. Tasks are serialized specialist/transport/nursing. Events are sorted by full database timestamp ascending and UUID ascending as a deterministic tie-breaker. Mutation timestamps use `clock_timestamp()` after acquiring the lock.

## API

All four routes use Node.js runtime, dynamic behavior, thin handlers and no-store responses:

| Method and path | Input | Output |
| --- | --- | --- |
| GET `/api/coordination` | none | `{transfers:CoordinationSummary[]}`; latest 100, updatedAt DESC then ID DESC |
| GET `/api/coordination/[id]` | UUID | `CoordinationDetail`; missing/draft returns 404 |
| POST `/api/coordination/[id]/approve` | approval JSON below | `CoordinationDetail` |
| POST `/api/coordination/[id]/tasks/[role]` | `{decision:"accepted"\|"declined"}` | `CoordinationDetail` |

```json
{
  "expectedDraft": {
    "sendingFacility": "Demo Rural Hospital",
    "receivingFacility": "Demo Regional Medical Centre",
    "rawHandover": "Fictional saved draft.",
    "updatedAt": "2026-12-05T01:00:00.000Z"
  },
  "handover": {
    "identification": null,
    "situation": "Reviewed fictional situation.",
    "background": null,
    "assessment": null,
    "recommendation": "Sending clinician requests fictional specialist review."
  },
  "reviewConfirmed": true
}
```

Use the actual saved draft's timestamp and text, not the example timestamp. Strict schemas reject extra keys. Facilities use the existing fictional list and must differ. Notes/sections retain 6,000-character limits and null-byte rejection. Canonical timestamps require UTC ISO millisecond serialization. Other ISBAR fields can be null.

Client-safe types/constants are in `src/features/coordination/contracts.ts` and reuse the existing Isbar type. Summary contains exactly id, reference, status, sendingFacility, receivingFacility, updatedAt. Detail adds approvedAt, handover, tasks and events. Tasks contain role/status/respondedAt; events contain id/type/role/createdAt. Raw notes, database internals and credentials are excluded.

Mutation bodies require application/json, matching Origin when present, and non-cross-site Sec-Fetch-Site. Reads count actual streamed bytes before JSON parsing: approval max 192 KiB, decision max 8 KiB. Invalid UTF-8/JSON is rejected. Reading is bounded to 10 seconds, including stalled streams and client aborts.

Every error has exactly `{error:string}` with sanitized text and `Cache-Control:no-store`:

| Status | Meaning |
| --- | --- |
| 400 | Invalid ID, role, decision, approval, review confirmation or JSON |
| 403 | Cross-origin write |
| 404 | Missing transfer/detail or draft detail |
| 408 | Body read timeout/abort |
| 409 | Stale/incomplete draft, non-draft approval, invalid transition or conflicting terminal decision |
| 413 | Declared/streamed body exceeds limit |
| 415 | Unsupported content type |
| 503 | Database unavailable, inconsistent persisted coordination data or unexpected failure |

Raw PostgreSQL errors and causes are discarded at the service boundary. No raw notes, SQL parameters or credentials are logged.

## Isolated database verification

The existing `relay-agent3-db` container was inspected and used at 127.0.0.1:55433 (PostgreSQL 17.11, database/user relay). No main port-5432 database was used. Both effective connection configurations were checked for host, port, database and user without displaying passwords before migration. Existing local placeholder credentials were supplied through process environment; `.env.local` was not read or edited by task commands.

For a new isolated instance, a human can create one with the existing local placeholder credentials if port 55433 is unused:

```bash
docker run -d --name relay-coordination-db -e POSTGRES_USER=relay \
  -e POSTGRES_PASSWORD=relay_local_dev_only -e POSTGRES_DB=relay \
  -p 127.0.0.1:55433:5432 postgres:17
docker exec relay-coordination-db pg_isready -U relay -d relay
export DATABASE_URL='postgresql://relay:relay_local_dev_only@127.0.0.1:55433/relay'
export MIGRATION_DATABASE_URL="$DATABASE_URL"
export RELAY_COORDINATION_TESTS=1
```

Inspect the parsed effective target with `getConnectionConfig` for both runtime and migration before running:

```bash
npm run db:generate
# Review new SQL, snapshot and journal; subsequent generation should be empty.
npm run db:migrate
npm test
npm run test:integration -- tests/integration/coordination.integration.ts
npm run lint
npm run typecheck
npm run build
git diff --check
```

The new integration harness fails closed unless explicitly enabled, effective host is exactly 127.0.0.1, port is 55433/55434, database is relay and user is relay. It validates runtime and migration configurations before connecting. A pool provides independent connections for competing transactions. Fixtures use generated UUIDs; child-first cleanup deletes only collected fixture IDs. No truncation or unrelated deletion occurs. The existing transfer integration spec and its separate 5432 guard are unchanged and were not run.

Integration coverage includes approval counts/shapes, missing/legacy/stale rows, duplicate/concurrent approvals, rollback after a failed final audit insert, acceptance/decline, identical/conflicting repeats, all-accepted readiness, decline blocking, competing recipient decisions, no duplicate readiness, post-approval draft restrictions, draft-edit races, snapshot consistency during writes, deterministic list limits and database constraints.

## Manual verification and limits

Run the app locally with the isolated database settings and both Groq modes set to demo. Create a fictional draft with the existing draft API, copy its exact saved fields/timestamp into the approval payload, approve it, fetch detail, then submit accepted decisions for specialist, transport and nursing. Verify ready, one readiness event, unchanged reviewed snapshot and that the draft API no longer returns/edits the transfer. Repeat a decision and verify timestamps/audit do not change. On another fictional transfer decline a role and verify status stays coordinating. There is no frontend coordination page in this feature.

Ready means simulated coordination readiness; it does not authorize real transport. Recipient role selection is a demo action and does not provide authentication or access control. Keep the application loopback-only and use fictional synthetic data. No external providers, notifications, hospital connections or live credentials are needed for this backend.

## Actual verification results

- `npm run db:generate`: generated additive `0002_glamorous_lyja.sql`; SQL and metadata reviewed before applying.
- `npm run db:migrate`: passed against the isolated database at 127.0.0.1:55433 after explicit runtime/migration target checks.
- Final sequential run: `npm test` passed 331 tests across 16 files; the coordination PostgreSQL spec passed 17 tests across one file; lint, typecheck and production build passed. The first typecheck exposed a test-helper generic inference issue; it was fixed and the full sequence rerun successfully.
- `git diff --check`: passed. Existing features, old migrations and the original integration harness were verified unchanged.
- No remaining implementation or verification blockers. No frontend integration or live Groq calls were performed. No new dependencies, worktrees, delegation, commits or pushes. The existing isolated database/container was retained; only this suite's own fixture records were cleaned up.

Files created: coordination `contracts.ts`, `validation.ts`, `errors.ts`, `body.ts`, `http.ts`, `service.ts`; four API route files; four coordination unit test files and one PostgreSQL integration spec; this document; migration 0002 and its snapshot. Files modified: `src/db/schema.ts` and `drizzle/meta/_journal.json`.

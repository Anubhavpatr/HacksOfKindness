# Relay synthetic-data MVP

## Architecture

Next.js App Router supplies the shared navigation and doctor/recipient pages. `TransferForm` owns one reducer containing editable notes, the authoritative saved API response, reviewed fields, the review snapshot key, confirmation and revision. `HandoverReview` is a controlled view of that state. A successful save uses the returned draft rather than stale server props. New incoming server snapshots invalidate review and preserve unsaved local notes where safe. Any note/facility edit, save, refresh or reviewed-field edit clears confirmation. Late generated results are rejected by revision checks; cancellation aborts extraction. Approval is built only from a validated matching saved snapshot, complete reviewed fields and explicit confirmation.

VoiceCapture is reused with its existing recording/consent lifecycle. The integration asks before replacing nonempty notes, preserves cancellation, and never autosaves, appends or truncates transcripts. A deterministic labelled demo case contains all five ISBAR sections. Manual notes and reviewed fields work without providers.

The dashboard validates the existing latest-100 summary response and derives listed/coordinating/ready statistics without per-row detail requests. `CoordinationView` serves both doctor detail and role-specific portals. Runtime Zod schemas validate API responses before use. The approved snapshot is read-only. Progress and blocked state derive from actual tasks; the audit timeline preserves server ordering. Roles are demo views with no authentication.

`PollingController` prevents overlapping requests, uses abort deadlines, skips hidden pages, and discards cancelled/stale generations. The React hook cleans up timers and visibility/online listeners. Visibility restoration, reconnection and manual refresh reload data. Failed refreshes retain the latest known good data with a stale indicator and last-success time. Recipient mutations pause/cancel polling; successful returned detail is published immediately before polling resumes, preventing older reads from overwriting it. Conflicts and uncertain outcomes require an authoritative refresh before further actions. Approval similarly checks coordination then draft state after a conflict/network uncertainty; it never automatically retries.

The existing backend remains responsible for transactions, exact snapshot checks, parent-first locking, idempotent terminal decisions and immutable approval/audit API behavior. No database/provider/service rewrite or migration is needed for frontend integration.

## Setup and environment

Use Node matching package engines (Node 22.13+ in the 22 line or Node 24), npm, Docker and Bash/WSL. Follow the README setup in the current repository. Use an isolated PostgreSQL instance on **127.0.0.1:55434**, database/user **relay**, and verify both effective runtime/migration targets before migrating. Existing migrations through `0002_glamorous_lyja.sql` are applied with `npm run db:migrate`; do not generate a new migration for this integration.

```bash
export DATABASE_URL='postgresql://relay:relay_local_dev_only@127.0.0.1:55434/relay'
export MIGRATION_DATABASE_URL="$DATABASE_URL"
export RELAY_AI_MODE=demo RELAY_VOICE_MODE=demo GROQ_API_KEY=
export RELAY_HANDOVER_MODEL=openai/gpt-oss-20b
export RELAY_TRANSCRIPTION_MODEL=whisper-large-v3
export RELAY_COORDINATION_TESTS=1
npm run db:migrate
npm run dev -- --port 3004
```

Inspect existing containers/ports before creating a database; do not destroy unrelated data. When another Next dev server owns this checkout, use a built production server for the dedicated verification instance: `npm run build`, then `npm start -- --port 3004`, with the verified environment above. Never infer the server's database target solely from its local HTTP URL.

Demo mode performs deterministic labelled extraction and locally loads a separately labelled fictional voice sample. It does not transcribe actual audio; recording uploads in demo return a configuration message. Optional live Groq testing requires the shared server-only `GROQ_API_KEY` and explicit `RELAY_AI_MODE=live` / `RELAY_VOICE_MODE=live` for each desired feature, followed by server restart. Never put secrets in `NEXT_PUBLIC_`, prompts or tracked files. Use fictional content with explicit consent; live calls and physical microphones are not part of automated verification.

## Doctor and recipient walkthrough

1. From Home, select New transfer. Choose different fictional sending/receiving facilities. Fill the labelled fictional example, type notes, or open Voice recording or fictional sample.
2. For a local sample, load the fictional transcript, edit it, then Use transcript. If notes exist, cancel replacement once to verify preservation, then confirm if desired. Nothing saves automatically.
3. Save the draft. The editor shows Saved draft and its authoritative timestamp. Edit notes and observe Unsaved changes; generation/approval remain disabled until saving.
4. Confirm saved notes are fictional, then Generate ISBAR. Demo output is marked “Deterministic demo extraction — not AI-generated”. Alternatively select Review latest saved version manually and enter the sections yourself.
5. Compare the saved source and editable ISBAR side by side (stacked on mobile). Empty optional fields submit null. Situation and recommendation are mandatory. Any correction resets human confirmation.
6. Check the fictional human review confirmation and Approve for simulated coordination. The app navigates to detail. The transfer disappears from drafts. Approval is never automatically retried.
7. If approval conflicts, local notes/fields are retained where safe. Retrieve latest server state. If already approved, open existing coordination; otherwise rebind/review the latest saved draft. An uncertain outcome blocks another approval until server state is retrieved.
8. Keep doctor detail open. Open specialist, transport and nursing links in new tabs. Each portal emphasizes the relevant route/handover and declares demo-role limitations. Explicitly Accept in each. Actions become terminal and disabled; doctor polling shows 1/3, 2/3, then Ready for simulated coordination. The timeline records only server events.
9. Repeat with a second draft and Decline transport. Accept the other roles. Doctor detail shows Blocked, 2 of 3 accepted, database status coordinating, and no readiness event. Decisions cannot be reset.
10. Reload detail/portals to verify persistence. Hide the doctor tab and return to refresh. Disconnect networking and refresh: stale data remains visible; reconnect and refresh to recover.

## Verification commands

Run sequentially with the isolated database/demo environment:

```bash
npm run db:migrate
npm test
npm run test:integration -- tests/integration/coordination.integration.ts
npm run lint
npm run typecheck
npm run build
git diff --check
```

Start a dedicated local server on port 3004 with that exact verified configuration. From another terminal with matching database and demo settings:

```bash
RELAY_COORDINATION_SMOKE=1 RELAY_SMOKE_SERVER_VERIFIED=1 \
RELAY_SMOKE_BASE_URL=http://127.0.0.1:3004 \
node --experimental-strip-types scripts/smoke-coordination.mjs
```

The attestation flag means you checked the dedicated server process was launched with database port 55434 and both demo modes. The script separately validates effective connection configuration, refuses other HTTP hosts/ports and provider modes, and confirms each new draft exists in that database. It tests ready, blocked, idempotency, stale snapshot and terminal conflicts. Unique fixture IDs are printed and intentionally retained; no destructive cleanup occurs. The original draft integration spec is not run against 55434; its 5432 guard is unchanged.

Unit coverage targets reducer snapshot/confirmation rules, transcript replacement/cancellation, review field validation, progress/terminal states and polling lifecycle. Existing backend and voice tests remain intact. PostgreSQL integration tests continue to cover real locking and races.

Browser checklist: navigation/active workspace/skip link; manual draft create/edit/save; sample replacement cancellation/confirmation; demo generation and manual review; required fields; save/field edits invalidating review; stale/uncertain approval recovery; all role portals; acceptance/decline; cross-tab doctor polling; chronological timeline; reload; mobile overflow; offline/error/recovery states. Physical microphone and live Groq access need separate explicitly authorized manual checks.

## Known limits

The app is a local synthetic hackathon demonstration. Demo role selection is not authentication or access control. No real patient information, real hospital messages, ambulance booking or transport authorization is supported. Ready is simulated coordination readiness only. Production access controls, privacy assessment, clinical validation and real hospital/transport integrations remain outside this MVP. Polling pauses when hidden; no real-time infrastructure is added. The dashboard shows at most the existing 100 summaries; blocked state is available on detail. No performance/time-saving claims are made.

## Focused integration compatibility correction

Actual Chromium writes initially returned 403 despite using the same browser origin. A local diagnostic showed that this Next.js build normalizes the request URL to `http://localhost:3004` while the loopback browser sends `Origin: http://127.0.0.1:3004`. A shared `src/features/http/origin.ts` helper now handles that alias only when both hosts are loopback, scheme and port match, and the browser origin's host exactly matches the request Host header. It does not trust forwarded headers or arbitrary host overrides. `Sec-Fetch-Site: cross-site`, external origins, mismatched ports/schemes and empty/null origins remain rejected. Only the origin predicate/import changed in the four existing mutation HTTP helpers; providers, body limits, contracts, database schemas, migrations, persistence services and recorder lifecycle are unchanged. Regression tests cover acceptance/rejection cases.

## Implementation file inventory

Created shared navigation, `HandoverReview`, coordination dashboard/detail/refresh components and polling hook; `/coordination`, `/coordination/[id]`, `/coordination/[id]/recipient/[role]` pages; client-safe workspace state/response schemas/demo/progress/polling modules; the shared origin compatibility helper; four focused test files; `scripts/smoke-coordination.mjs`; and this guide.

Modified root layout/home, transfer layout/detail page/editor, README and the four HTTP origin checks described above. `.env.example`, provider configuration, package files, old tests, schema and migrations are preserved.

## Browser and API evidence

Actual Chromium runs against a dedicated production server on 127.0.0.1:3004 using isolated database port 55434 passed:

- Home navigation; labelled example; manual note editing; fictional voice sample replacement cancellation and confirmation; draft create/edit/save.
- Demo extraction; original/review comparison; correction resetting confirmation; unsaved changes and new saves invalidating approval; reviewed approval.
- All recipient portals; terminal controls disabled; doctor updates across tabs; ready/audit state; reload persistence; 390px mobile layout without horizontal overflow.
- Offline refresh preserving good data and automatic/manual recovery.
- Provider failure with manual review; stale approval recovery preserving reviewed fields; uncertain approval response checked against the server with exactly one POST; recipient conflict refresh; declined blocked state and timeline; invalid role not-found.

No physical microphone or live Groq calls were made. Provider-error and uncertain-response cases were intercepted locally; other UI operations used the actual local API and PostgreSQL backend. Screenshots were inspected for mobile detail and desktop review layout.

The guarded API smoke passed create → demo structure → approve → three acceptances → ready/audit, identical decision idempotency, terminal conflict, declined blocking and stale snapshot rejection. It intentionally retained synthetic fixture IDs `8eb8cd56-f816-424a-af9d-e9ec49a57fe7`, `146190c8-9cbb-4400-8b4f-757e05ff15f4`, `8734770e-8b29-4db5-81b7-8f7e88fa451a`. Browser verification retained `175421e3-c862-48ad-9209-8b19afc32a4b` (ready) and `e3cefab2-9dcc-4d48-bcbd-c44939db493b` (blocked), plus any partial fictional fixtures from diagnostic runs. No unrelated records were removed. The dedicated test server was stopped after verification; the pre-existing dev server on 3000 was left running.

The post-origin-fix API smoke also passed with retained synthetic fixture IDs `dcc5c939-6af8-4110-8266-086bac70f4ee`, `2a55567d-2454-4c52-9833-c19bf077ab35`, `4c6e90c8-4490-4323-9bf4-74b1685fddb9`.

## Final verification results

Sequential verification against the isolated 127.0.0.1:55434 relay database passed: existing migrations applied successfully; `npm test` passed **348 tests across 20 files**; the unchanged coordination PostgreSQL integration spec passed **17 tests**; `npm run lint`, `npm run typecheck`, `npm run build` and `git diff --check` passed. The production build includes all three new coordination page patterns and existing APIs. Original 331 unit tests and all 17 PostgreSQL tests are preserved. The port-5432 transfer integration suite was not run and should be verified separately on the trusted Compose database.

The API smoke and both actual Chromium walkthroughs passed. No live provider calls, physical microphone test, public deployment, new dependencies, worktrees, subagents, commits or pushes occurred. No remaining automated-check blockers. Authentication/access control and real clinical/transport integration remain intentionally outside the synthetic MVP scope. Real credentials were not read, printed or edited by task scripts; the verification processes explicitly used demo modes and an empty Groq key.

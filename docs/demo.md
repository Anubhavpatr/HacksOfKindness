# Relay synthetic-data MVP

## Architecture

Next.js App Router supplies the shared navigation and doctor/recipient pages. `TransferForm` owns one reducer containing editable notes, the authoritative saved API response, reviewed fields, the review snapshot key, confirmation and revision. `HandoverReview` is a controlled view of that state. A successful save uses the returned draft rather than stale server props. New incoming server snapshots invalidate review and preserve unsaved local notes where safe. Any note/facility edit, save, refresh or reviewed-field edit clears confirmation. Late generated results are rejected by revision checks; cancellation aborts extraction. Approval is built only from a validated matching saved snapshot, complete reviewed fields and explicit confirmation.

VoiceCapture supports local recording with asynchronous finalization, validated audio file selection and preview in all capability modes; external transcription is independently gated by live configuration and explicit consent. The integration asks before replacing nonempty notes, preserves cancellation, and never autosaves, appends or truncates transcripts. A deterministic labelled demo case contains all five ISBAR sections. Manual notes and reviewed fields work without providers.

The dashboard validates the existing latest-100 summary response and derives listed/coordinating/ready statistics without per-row detail requests. `CoordinationView` serves both doctor detail and role-specific portals. Runtime Zod schemas validate API responses before use. The approved snapshot is read-only. Progress and blocked state derive from actual tasks; the audit timeline preserves server ordering. Roles are demo views with no authentication.

`PollingController` prevents overlapping requests, uses abort deadlines, skips hidden pages, and discards cancelled/stale generations. The React hook cleans up timers and visibility/online listeners. Visibility restoration, reconnection and manual refresh reload data. Failed refreshes retain the latest known good data with a stale indicator and last-success time. Recipient mutations pause/cancel polling; successful returned detail is published immediately before polling resumes, preventing older reads from overwriting it. Conflicts and uncertain outcomes require an authoritative refresh before further actions. Approval similarly checks coordination then draft state after a conflict/network uncertainty; it never automatically retries.

The existing backend remains responsible for transactions, exact snapshot checks, parent-first locking, idempotent terminal decisions and immutable approval/audit API behavior. No database/provider/service rewrite or migration is needed for frontend integration.

## Setup and environment

Use Node matching package engines (Node 22.13+ in the 22 line or Node 24), npm, Docker and Bash/WSL. Follow the README setup in the current repository. Use an isolated PostgreSQL instance on **127.0.0.1:55434**, database/user **relay**, and verify both effective runtime/migration targets before migrating. Existing migrations through `0002_glamorous_lyja.sql` are applied with `npm run db:migrate`; do not generate a new migration for this integration.

```bash
export DATABASE_URL='postgresql://relay:relay_local_dev_only@127.0.0.1:55434/relay'
export MIGRATION_DATABASE_URL="$DATABASE_URL"
export RELAY_HANDOVER_MODEL=openai/gpt-oss-20b
export RELAY_TRANSCRIPTION_MODEL=whisper-large-v3
export RELAY_COORDINATION_TESTS=1
npm run db:migrate
RELAY_AI_MODE=demo RELAY_VOICE_MODE=demo npm run dev -- --port 3004
```

Inspect existing containers/ports before creating a database; do not destroy unrelated data. When another Next dev server owns this checkout, use a built production server for the dedicated verification instance: `npm run build`, then `RELAY_AI_MODE=demo RELAY_VOICE_MODE=demo npm start -- --port 3004`, with the verified environment above. Never infer the server's database target solely from its local HTTP URL.

Demo mode performs deterministic labelled extraction and locally loads a separately labelled fictional voice sample. It does not transcribe actual audio; recording uploads in demo return a configuration message. Optional live Groq testing requires the shared server-only `GROQ_API_KEY` and explicit `RELAY_AI_MODE=live` / `RELAY_VOICE_MODE=live` for each desired feature, followed by server restart. Never put secrets in `NEXT_PUBLIC_`, prompts or tracked files. Use fictional content with explicit consent; live calls and physical microphones are not part of automated verification.

## Doctor and recipient walkthrough

1. From Home, select New transfer. Choose different fictional sending/receiving facilities. Fill the labelled fictional example, type notes, or open Record audio, upload audio or use a fictional sample.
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
RELAY_AI_MODE=demo RELAY_VOICE_MODE=demo \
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

## Live readiness and configuration troubleshooting

The UI reports only **demo**, **live configured**, or **misconfigured** from runtime server configuration. “Live configured” means the mode and required nonblank key are locally present. It does not prove credential validity, model access, Groq connectivity or account quota. No provider call is made to determine this status. Dynamic new/edit draft pages pass minimal safe statuses into VoiceCapture and ISBAR review; no credential metadata or raw environment values reach the browser.

Run the secret-safe diagnostic from the repository:

```bash
node scripts/check-ai-config.mjs                # matches next dev loading
node scripts/check-ai-config.mjs --production   # matches next start loading
```

It uses Next's installed `@next/env` loader and the same configuration policy as the actual providers. It prints only normalized modes, safe model names, local readiness, a key-present boolean, and names of inherited overrides. It does not print credentials, prefixes, lengths, database URLs or file contents and never calls Groq. It describes a **new process**; it cannot inspect the environment of an already-running server. Ports 3000 and 3004 may belong to processes started with different settings. Restart the intended server after changing configuration, then reload the page.

Bash exports override `.env.local`, including an exported empty `GROQ_API_KEY`. Persistent demo-mode exports intentionally disable external requests. If your intended configuration is already stored in ignored `.env.local`, remove stale shell overrides before checking and launching:

```bash
unset GROQ_API_KEY
unset RELAY_AI_MODE
unset RELAY_VOICE_MODE
unset RELAY_HANDOVER_MODEL
unset RELAY_TRANSCRIPTION_MODEL
node scripts/check-ai-config.mjs
npm run dev -- --port 3004
```

Use these unsets only when `.env.local` or another intended Next environment file supplies the values. If secrets are deliberately supplied by your deployment environment, preserve those intended settings. Never paste a real key into browser controls, logs, agent prompts or tracked files.

Keep `.env.example` in demo mode. For optional manual live testing, configure ignored server environment values as follows (replace the placeholder privately; do not commit it):

```dotenv
GROQ_API_KEY=YOUR_PRIVATE_GROQ_KEY
RELAY_AI_MODE=live
RELAY_HANDOVER_MODEL=openai/gpt-oss-20b
RELAY_VOICE_MODE=live
RELAY_TRANSCRIPTION_MODEL=whisper-large-v3
```

Both features share the server-only key and can be enabled independently. Do not use `NEXT_PUBLIC_` for any provider credential. ISBAR posts to `https://api.groq.com/openai/v1/chat/completions`; voice posts multipart audio to `https://api.groq.com/openai/v1/audio/transcriptions`. Default models remain unchanged. Model overrides require provider support; the local diagnostic does not verify that support.

For automated/demo verification, use temporary command-scoped settings, which leave your shell's key and live settings untouched:

```bash
RELAY_AI_MODE=demo RELAY_VOICE_MODE=demo npm run dev -- --port 3004
# Or, after a build:
RELAY_AI_MODE=demo RELAY_VOICE_MODE=demo npm start -- --port 3004
```

Demo voice permits local recording, audio file selection and preview. External transcription is disabled; the explicitly fictional sample and manual entry remain available. Demo ISBAR remains deterministic labelled extraction, visibly not AI-generated. Misconfigured modes gate unavailable provider actions while preserving existing notes and manual review. Live failures do not change modes or substitute demo output. Recognized safe errors distinguish local configuration, key/model authorization, rate limits, rejected audio/request, network/server failures, timeout, malformed output and empty transcription. Provider HTTP failures retain the existing 502 mapping; provider timeouts remain 504, local configuration remains 503, and request validation mappings remain unchanged. Only whitelisted application error messages are displayed; raw upstream content and exception causes are discarded. Requests are not automatically retried.

Manual live checklist (unverified until actually performed):

1. Configure live voice, restart the intended server, and verify its live-configured indicator. Open New transfer, record a short fictional handover, stop and preview it, confirm synthetic content, then explicitly Transcribe audio.
2. Verify a real transcript is returned; review/correct it, then Use transcript. Confirm replacement if notes already exist. Save the fictional draft.
3. With live handover enabled, confirm synthetic saved notes and Generate ISBAR. Verify “AI extraction — review required” and compare all fields with the saved source; exact source-quotation validation still applies to generated output.
4. Correct fields manually, re-confirm human review, and approve only by explicit action. Test recipient decisions separately. Physical microphone compatibility and live Groq access are not established by local configuration checks or mocked automated tests.

## Readiness investigation evidence

On 2026-12-05, safe diagnostics for fresh development and production processes reported both features `live_configured`, the expected default model names and a nonblank shared key, with no inherited AI overrides in the diagnostic shell. No credential value was displayed. In contrast, the existing server on port 3000 rendered safe runtime capability values `{handover:"demo",voice:"demo"}` on its new-transfer page. This confirms that server was deliberately disabling external transcription and explains the reported configuration error. Persistent shell exports or an older server launch environment are plausible causes of the mismatch; its raw process environment was not inspected, so the exact source is unconfirmed. Restarting the intended server with the intended environment is required; configured status alone does not verify live Groq access.

The shared configuration policy is `src/features/ai/config.mjs`, reused by both existing provider getters and `scripts/check-ai-config.mjs`. The server-only `capabilities.ts` module serializes only status enums; dynamic new/edit pages pass these into the client. The Node diagnostic uses installed Next environment loading and no network calls. Error-message whitelisting prevents arbitrary server/upstream text from being displayed. Existing response shapes/status mappings, deadlines, byte limits, request validation, snapshot/review consistency and no-retry behavior are preserved.

Created: AI contracts/config/capabilities/safe-error modules, CapabilityNotice, diagnostic script and four focused test files. Modified: provider configuration getters and sanitized provider classifications/errors, VoiceCapture and handover review capability UI, transfer form/page capability plumbing, safe optional AI errors in requestJson, provider regression expectations, README and both AI feature documents. Database schemas, migrations, persistence services, recipient/polling code, recorder lifecycle and `.env.example` are unchanged.

## Readiness verification results

Final sequential checks passed: `npm test` **367 tests across 24 files**, then lint, typecheck, production build and `git diff --check`. The unchanged coordination PostgreSQL suite passed **17 tests** against the explicitly verified isolated database on port **55434**. Database schemas/migrations, dependency files, `.env.example`, persistence/coordination logic, recorder/validation and workspace consistency/polling were checked unchanged.

Actual Chromium verification passed for demo, synthetic mocked-live and deliberately misconfigured live readiness states, unavailable-action gates, fictional/manual fallbacks, consent, rate-limit feedback preserving text, mocked live transcript review, credential-error feedback, and mobile layout. The full doctor/recipient happy path and stale/conflict/uncertain/declined browser regressions also passed, including dashboard polling, audit history, ready/blocked state, replacement confirmation and offline recovery. Every AI request in mocked-live browser verification was intercepted locally; no actual Groq request was made. Physical microphone behavior, real credential validity, model/account access and provider connectivity remain unverified.

The existing guarded demo API smoke passed, retaining synthetic fixture IDs `1f857925-e500-4449-bf74-9249c53c1a8d`, `468a2512-1c9d-411f-97ac-811ab248d7e6`, `abe910fd-994c-4c67-bdaa-bb6539de61b1`. Browser checks retained `fe0a3c59-0540-4437-81e0-1ebbefc18c29` (ready), `9b4a1c86-3eb7-439a-bd5a-5f82c8e1ad79` (blocked), and readiness-only drafts `f75cea46-a9f0-422d-b742-cfe91618d6db`, `95448307-5fd2-4d81-9155-f6c00f180edb`, `a5828560-0aab-438f-a15f-bbe8769d32ae`. No unrelated data was deleted. Dedicated test servers on 3004 were stopped; the pre-existing demo server on 3000 was retained.

No remaining implementation/automated-check blockers. Restarting the intended user server with the intended environment is a manual operational step. No credentials were overwritten, new dependencies installed, database migrations generated, worktrees/subagents used, public deployment performed or Git commits/pushes made.

## Voice workflow repair verification — 2026-12-05

This verification supersedes the earlier runtime configuration observations above. HEAD at the start was `8780b14c110f7c7fd661a70f87a5bb3a7acd3ab9` with a clean working tree. The existing repository server on **127.0.0.1:3000** rendered **demo** capabilities. Fresh development and production diagnostics also reported both features **demo**, the expected model names, no configured shared key and no inherited AI shell overrides. No Relay server was listening on 3004 initially. The old server was left running; its raw environment and secret values were not inspected. The investigation found no current new-process/server mode mismatch, and cannot attribute the original stale configuration to a specific shell export.

Implemented local recording/preview independently of provider readiness, an explicit bounded finalizing state, late-event cancellation and track cleanup, browser-default container negotiation, validated audio file selection with conservative generic-MIME recovery, replacement confirmations, transcript provenance, a canonical five-section fictional example and a responsive forest-green panel. Existing server API, provider endpoint/model, consent, deadlines, request/response caps and no-store protections remain in place. Audio is not persisted. No new dependencies or database changes were introduced; .env.example remains in demo mode and .env.local was not changed.

Checks passed: **434 unit tests across 25 files**, lint without warnings, Next route/TypeScript checks, production build and diff whitespace checks. The initial sandbox build hit a preferences-write restriction, then the sandboxed compiler stalled; only that dedicated build was stopped. The build succeeded outside the sandbox with telemetry disabled. No other process was terminated.

Mocked Chromium checks passed for demo/live/misconfigured capture gates, asynchronous finalization, upload consent/reset, transcript/sample replacement and cancellation, manual/AI/fictional/human-edited labels, explicit callback gating, provider failure, cancelled/obsolete responses, late microphone permission results, unmount/disabled cleanup, object URL revocation and non-submit controls. A generated WAV was decoded by the browser from an in-memory local preview. Actual Next transfer-page checks passed for note replacement/cancellation, no autosave, demo recording/upload controls and desktop/390px layouts. These checks mocked microphone streams and intercepted every transcription request.

A dedicated built demo server on 3004 passed a production page/API smoke check: demo capability rendered correctly; transcription returned 503 in demo mode and 400 for false/missing consent, all with no-store JSON errors. That dedicated server was stopped afterward. The existing server on 3000 was retained. No audio was sent to Groq and no draft/database writes were made by these browser/API checks.

Remaining live demonstration steps: privately supply the intended live configuration, restart the intended server as described in [the voice guide](agent-voice.md#live-demonstration-setup), reload its exact port and verify its rendered live-configured indicator. Physical microphone recording/playback and real Groq credentials/model access/connectivity/quota remain unverified. Use the explicitly fictional sample if live access is unavailable; never present it as a transcription.

# Relay — one handover, a shared next step

Relay is a local synthetic-data hackathon MVP for rural patient-transfer coordination. A doctor captures fictional notes, saves a draft, reviews an ISBAR handover, and explicitly approves simulated coordination. Specialist, transport and nursing demo portals record decisions; the doctor sees progress and an audit timeline.

The app uses Next.js, React, TypeScript, Tailwind, PostgreSQL and Drizzle. Native server-only fetch integrates Groq GPT-OSS 20B for extraction and Whisper Large V3 for transcription. Demo modes require no provider key and make no external provider requests.

## Local setup (Bash / WSL)

Use Node 22.13+ within the declared package engines and Docker. Work in this single repository; no worktrees or parallel agents are required.

```bash
npm ci
# For an isolated demonstration database, if this name/port is unused:
docker run -d --name relay-integration-db \
  -e POSTGRES_USER=relay -e POSTGRES_PASSWORD=relay_local_dev_only \
  -e POSTGRES_DB=relay -p 127.0.0.1:55434:5432 postgres:17
docker exec relay-integration-db pg_isready -U relay -d relay

export DATABASE_URL='postgresql://relay:relay_local_dev_only@127.0.0.1:55434/relay'
export MIGRATION_DATABASE_URL="$DATABASE_URL"
npm run db:migrate
RELAY_AI_MODE=demo RELAY_VOICE_MODE=demo npm run dev -- --port 3004
```

If the container already exists, inspect/reuse the intended instance. Do not delete existing containers or data. Open **http://127.0.0.1:3004**. The app binds to loopback. Database credentials above are disposable local placeholders; never print real credentials. The existing Compose workflow remains available for normal local development on port 5432, separately from guarded coordination verification on 55434.

## Demonstrate the workflow

1. Choose **New transfer**, then **Fill fictional example**, or enter fictional notes and facilities manually.
2. Optionally open **Record audio, upload audio or use a fictional sample**. A reviewed transcript replaces existing notes only after confirmation; it never automatically saves.
3. Save the draft. Confirm fictional content and **Generate ISBAR**, or use **Review latest saved version manually**. Demo extraction is explicitly labelled as not AI-generated.
4. Review/edit all five sections. Situation and recommendation are required. Check the human review confirmation and **Approve for simulated coordination**.
5. Open the three demo recipient portals in separate tabs and explicitly accept. Doctor detail updates every two seconds while visible. All three accepted produces simulated readiness.
6. On another transfer, decline one task. Detail shows blocked and remains coordinating. Terminal decisions cannot be changed.

See [complete demo setup, architecture, checks and limitations](docs/demo.md).

## Audio input

Record up to 90 seconds or choose **Upload audio file** for WebM, Ogg, MP4/M4A, MP3 or WAV (nonempty, 8 MiB maximum). Selected file duration is not checked. Preview and remove/replace audio locally in demo, live-configured or misconfigured mode. File selection never uploads automatically. Live transcription requires fictional-data confirmation and **Transcribe audio**; reviewed text is replaced only after confirmation. **Use transcript** is the only action that offers text to the handover editor, which still requires explicit saving. The fictional sample contains all five ISBAR sections and is never described as extracted from audio.

See the [voice lifecycle, format validation and exact server restart instructions](docs/agent-voice.md).

## Environment

`.env.example` preserves database settings and safe defaults:

```dotenv
GROQ_API_KEY=
RELAY_AI_MODE=demo
RELAY_HANDOVER_MODEL=openai/gpt-oss-20b
RELAY_VOICE_MODE=demo
RELAY_TRANSCRIPTION_MODEL=whisper-large-v3
```

For optional manual live testing, supply your own Groq key in ignored server configuration and explicitly enable the desired modes with `live`, then restart. Handover and voice share the server-only key; never use `NEXT_PUBLIC_` for credentials. Live handover uses Groq `/openai/v1/chat/completions` with strict structured outputs and exact quotation validation; voice uses `/openai/v1/audio/transcriptions`. Both require explicit synthetic consent. Account/model access and quotas depend on your Groq account. Automated checks use demo modes or mocked requests.

## Verify

After verifying both effective database targets are the isolated 127.0.0.1:55434 relay database/user:

```bash
export RELAY_COORDINATION_TESTS=1
npm run db:migrate
npm test
npm run test:integration -- tests/integration/coordination.integration.ts
npm run lint
npm run typecheck
npm run build
git diff --check
```

For a dedicated production-mode smoke server, keep the database/demo environment above and run `RELAY_AI_MODE=demo RELAY_VOICE_MODE=demo npm start -- --port 3004` after building. In another terminal with identical environment settings, attest that you checked the server's database configuration and run:

```bash
RELAY_AI_MODE=demo RELAY_VOICE_MODE=demo \
RELAY_COORDINATION_SMOKE=1 RELAY_SMOKE_SERVER_VERIFIED=1 \
RELAY_SMOKE_BASE_URL=http://127.0.0.1:3004 \
node --experimental-strip-types scripts/smoke-coordination.mjs
```

Smoke fixtures are intentionally retained in the isolated demo database; their IDs are printed. The original transfer integration suite retains its port-5432 guard and must be run separately on the trusted local Compose database.

## Boundaries

Use fictional synthetic data only. Keep the application local. Recipient roles are demo views, not authenticated accounts. Ready means simulated readiness, not transport authorization. Authentication, production access controls, privacy assessment, clinical validation, real hospital connections, real transport integrations and notifications are outside this MVP. No measured time-saving claims are made.

Feature contracts and implementation notes: [handover](docs/agent-ai.md), [voice](docs/agent-voice.md), [coordination backend](docs/agent-coordination.md). The [agent-kit playbook](relay-agent-kit/README.md) describes the historical parallel-worktree approach; current development is sequential in this repository.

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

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
export RELAY_AI_MODE=demo RELAY_VOICE_MODE=demo GROQ_API_KEY=
npm run db:migrate
npm run dev -- --port 3004
```

If the container already exists, inspect/reuse the intended instance. Do not delete existing containers or data. Open **http://127.0.0.1:3004**. The app binds to loopback. Database credentials above are disposable local placeholders; never print real credentials. The existing Compose workflow remains available for normal local development on port 5432, separately from guarded coordination verification on 55434.

## Demonstrate the workflow

1. Choose **New transfer**, then **Fill fictional example**, or enter fictional notes and facilities manually.
2. Optionally open **Voice recording or fictional sample**. A reviewed transcript replaces existing notes only after confirmation; it never automatically saves.
3. Save the draft. Confirm fictional content and **Generate ISBAR**, or use **Review latest saved version manually**. Demo extraction is explicitly labelled as not AI-generated.
4. Review/edit all five sections. Situation and recommendation are required. Check the human review confirmation and **Approve for simulated coordination**.
5. Open the three demo recipient portals in separate tabs and explicitly accept. Doctor detail updates every two seconds while visible. All three accepted produces simulated readiness.
6. On another transfer, decline one task. Detail shows blocked and remains coordinating. Terminal decisions cannot be changed.

See [complete demo setup, architecture, checks and limitations](docs/demo.md).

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

For a dedicated production-mode smoke server, keep the database/demo environment above and run `npm start -- --port 3004` after building. In another terminal with identical environment settings, attest that you checked the server's database configuration and run:

```bash
RELAY_COORDINATION_SMOKE=1 RELAY_SMOKE_SERVER_VERIFIED=1 \
RELAY_SMOKE_BASE_URL=http://127.0.0.1:3004 \
node --experimental-strip-types scripts/smoke-coordination.mjs
```

Smoke fixtures are intentionally retained in the isolated demo database; their IDs are printed. The original transfer integration suite retains its port-5432 guard and must be run separately on the trusted local Compose database.

## Boundaries

Use fictional synthetic data only. Keep the application local. Recipient roles are demo views, not authenticated accounts. Ready means simulated readiness, not transport authorization. Authentication, production access controls, privacy assessment, clinical validation, real hospital connections, real transport integrations and notifications are outside this MVP. No measured time-saving claims are made.

Feature contracts and implementation notes: [handover](docs/agent-ai.md), [voice](docs/agent-voice.md), [coordination backend](docs/agent-coordination.md). The [agent-kit playbook](relay-agent-kit/README.md) describes the historical parallel-worktree approach; current development is sequential in this repository.

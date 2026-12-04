# Relay — Autohand parallel implementation playbook

Repository: https://github.com/Anubhavpatr/HacksOfKindness . Checked main at eaacd98e78cabb03cdb560656ef9120b6d9cfe22 (Feature 01 drafts implemented). These are instructions, not executed changes. Windows PowerShell, Git, Docker Desktop, Node and installed autohand-cli assumed. Run commands in the indicated directories, stop on errors. Do not expose the synthetic app publicly. Actual live AI requires your own API key and compatible model.

## 1. Prepare
From repository root, ensure `git status --short` is empty; commit/review any local changes yourself first. Do not discard them. Check `autohand --help` for --prompt and `autohand --about`; sign in interactively with `autohand` if needed, then exit. Extract this ZIP into the parent of the repo (folder `relay-agent-kit` should sit next to repo). If downloaded elsewhere change ZIP path.

```powershell
# Main checkout, e.g. C:\Projects\HacksOfKindness
Expand-Archive -Path "$HOME\Downloads\relay-agent-kit.zip" -DestinationPath ..
git status --short
git switch main
git pull --ff-only origin main
git log -1 --oneline
New-Item -ItemType Directory -Force ..\relay-worktrees | Out-Null
git worktree add -b feat/ai-handover ..\relay-worktrees\ai main
git worktree add -b feat/voice ..\relay-worktrees\voice main
git worktree add -b feat/coordination ..\relay-worktrees\coordination main
git worktree list
```

These commands assume fresh branches and directories; if a name exists, inspect `git worktree list` and reuse the intended checkout or choose a new name. Never force checkout. Each directory shares Git history but has its own working files, dependencies, ignored env files and Next build output. No need for `autohand --worktree` because we already created them manually. Do not use --yes, --unrestricted or --auto-mode. Approve legitimate scoped edits yourself. Run each block in a separate PowerShell terminal initially opened at the main checkout. No need to copy real .env.local into worktrees.

## 2. Run three agents at once

### Terminal 1 (AI handover)
```powershell
Set-Location ..\relay-worktrees\ai
npm ci
$kit = (Resolve-Path ..\..\relay-agent-kit).Path
$prompt = (Get-Content -Raw "$kit\00-CONTRACT.md") + "`n`n" + (Get-Content -Raw "$kit\01-AI-HANDOVER.md")
autohand --prompt $prompt
```

### Terminal 2 (voice)
```powershell
Set-Location ..\relay-worktrees\voice
npm ci
$kit = (Resolve-Path ..\..\relay-agent-kit).Path
$prompt = (Get-Content -Raw "$kit\00-CONTRACT.md") + "`n`n" + (Get-Content -Raw "$kit\02-VOICE.md")
autohand --prompt $prompt
```

### Terminal 3 (coordination)
Use a fresh isolated PostgreSQL instance; Compose's fixed project name and port would otherwise collide. These are local placeholder credentials. Use a fresh name if container exists; do not delete existing containers to fix conflicts. Confirm port is unused.
```powershell
Set-Location ..\relay-worktrees\coordination
npm ci
docker run -d --name relay-agent3-db -e POSTGRES_USER=relay -e POSTGRES_PASSWORD=relay_local_dev_only -e POSTGRES_DB=relay -p 127.0.0.1:55433:5432 postgres:17
docker exec relay-agent3-db pg_isready -U relay -d relay
# Repeat pg_isready until accepting connections before continuing.
$env:DATABASE_URL = 'postgresql://relay:relay_local_dev_only@127.0.0.1:55433/relay'
$env:MIGRATION_DATABASE_URL = $env:DATABASE_URL
$env:RELAY_COORDINATION_TESTS = '1'
$kit = (Resolve-Path ..\..\relay-agent-kit).Path
$prompt = (Get-Content -Raw "$kit\00-CONTRACT.md") + "`n`n" + (Get-Content -Raw "$kit\03-COORDINATION.md")
autohand --prompt $prompt
```
If command mode cannot complete due to permissions, run `autohand` interactively inside that same worktree, and paste the combined prompt (`$prompt | Set-Clipboard`). Only approve commands you understand. Avoid running all agents in the same folder.

## 3. Review and commit each branch
In each agent terminal after the agent stops, inspect `git status --short`, `git diff`, `git diff --check`, untracked files, and reported test results. Run `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` sequentially. Agent 3 must also generate/review/apply its migration to its own DB and run new integration tests. Do not stage secrets, node_modules or build output. Then run the corresponding commit below (only after review; `git add -A` stages all changes in that tree).

```powershell
# Terminal 1
git add -A
git diff --cached --check
git diff --cached --stat
git commit -m "feat: structure synthetic handovers"
# Terminal 2
git add -A
git diff --cached --check
git diff --cached --stat
git commit -m "feat: capture and transcribe synthetic handovers"
# Terminal 3
git add -A
git diff --cached --check
git diff --cached --stat
git commit -m "feat: coordinate reviewed transfers"
```

## 4. Integrate in a fourth worktree
From main checkout:
```powershell
git worktree add -b integration/relay-mvp ..\relay-worktrees\integration main
Set-Location ..\relay-worktrees\integration
git merge --no-ff feat/ai-handover
git merge --no-ff feat/voice
git merge --no-ff feat/coordination
npm ci
```
Stop at any conflict. Inspect `git status`; resolve intentionally or `git merge --abort` and investigate. Do not blindly choose ours/theirs. Create integration database:
```powershell
docker run -d --name relay-integration-db -e POSTGRES_USER=relay -e POSTGRES_PASSWORD=relay_local_dev_only -e POSTGRES_DB=relay -p 127.0.0.1:55434:5432 postgres:17
docker exec relay-integration-db pg_isready -U relay -d relay
# Repeat until accepting connections.
$env:DATABASE_URL = 'postgresql://relay:relay_local_dev_only@127.0.0.1:55434/relay'
$env:MIGRATION_DATABASE_URL = $env:DATABASE_URL
$env:RELAY_COORDINATION_TESTS = '1'
npm run db:migrate
$kit = (Resolve-Path ..\..\relay-agent-kit).Path
$prompt = (Get-Content -Raw "$kit\00-CONTRACT.md") + "`n`n" + (Get-Content -Raw "$kit\04-INTEGRATION.md")
autohand --prompt $prompt
```
If you want browser testing, use `npm run dev -- --port 3004` in integration worktree (same database environment), visit http://127.0.0.1:3004. Default demo modes require no provider key; actual AI mode requires configuration in ignored .env.local or process environment; never paste a real key into agent prompts. Avoid running multiple app instances on 3000.

## 5. Final verification and merge
Review Agent 4 diff and run:
```powershell
npm test
npm run lint
npm run typecheck
npm run build
npm run test:integration -- tests/integration/coordination.integration.ts
git diff --check
git status --short
```
Verify end-to-end in browser: create synthetic draft → voice sample/manual input → structure → correct and review → approve → three simulated recipient decisions → doctor dashboard changes to ready; second transfer decline remains blocked. Test reload, stale draft rejection, no provider key, and duplicate acknowledgements. Run smoke commands documented by agent 4. Existing draft integration suite only accepts local port 5432 and explicit RELAY_LOCAL_DB_TESTS=1; do not bypass guard or point it at hosted DB. On your trusted local Compose instance only, after stopping other DB users, apply reviewed migrations and run the existing suite separately with proper local config. Record skipped checks honestly.

After review in integration worktree:
```powershell
git add -A
git diff --cached --check
git diff --cached --stat
git commit -m "feat: integrate Relay transfer demo"
```
Return to main checkout (from integration folder this example assumes main folder named HacksOfKindness):
```powershell
Set-Location ..\..\HacksOfKindness
git status --short
git switch main
git pull --ff-only origin main
git merge --ff-only integration/relay-mvp
# If this fails, integrate new main into integration branch, resolve and rerun checks.
# Only after local and final checks:
git push origin main
```
If using protected branches, push integration branch and open a PR instead. Before applying migrations to any database verify connection target; use Supabase session pooler for eventual migrations and do not expose demo publicly. Do not run `docker compose down -v` or destructive cleanup. Stop only your own named disposable test containers when finished (`docker stop relay-agent3-db relay-integration-db`); retain until no longer needed. Optional: remove clean worktrees via `git worktree remove ../relay-worktrees/ai` etc. Keep branches until verified merged. No forced removal.

References: https://docs.autohand.ai/working-with-autohand-code/cli-reference ; https://docs.autohand.ai/working-with-autohand-code/worktrees ; https://git-scm.com/docs/git-worktree . CLI flags may vary by installed version; verify `autohand --help`. No commands executed on your PC by this guide.

## Voice transcription configuration

Voice capture uses Groq Whisper Large V3 through server-only native fetch. Set `GROQ_API_KEY`, `RELAY_TRANSCRIPTION_MODEL=whisper-large-v3`, and explicitly opt in with `RELAY_VOICE_MODE=live`; the default is `demo`. `OPENAI_API_KEY` remains separate for AI handover. Use fictional synthetic audio only. Demo mode offers a labelled local sample, not a transcription of a recording. See [voice setup, API contract, and verification](docs/agent-voice.md). The standalone component is ready for later UI integration.

# AI handover — contract A

## Migration scope and implementation

Inspected baseline `d9d825c94d1b0fb7b6687a28d6230affa0af3eb2` with a clean working tree. The handover provider, deterministic demo extractor, validation, bounded reader, service, and route already existed. Voice was already on Groq. This migration preserves both features and changes only the handover configuration, request/response adapter, tests, environment example, and provider documentation/instructions.

Implementation sequence: adapt provider/route regression tests to Groq and observe expected failures; migrate the provider while retaining the prompt and guards; update shared configuration and future agent instructions; search tracked files for obsolete provider dependencies; run tests, lint, typecheck, build and diff checks sequentially. No live provider calls, new dependencies, worktrees, delegation, commits or pushes are part of verification.

## HTTP contract

`POST /api/handover/structure`, `Content-Type: application/json`:

```json
{
  "rawHandover": "Identification: DEMO CASE 01.\nSituation: Fictional review request.\nBackground: History not supplied.\nAssessment: Observations not supplied.\nRecommendation: Sending clinician requests specialist assessment.",
  "syntheticConfirmed": true
}
```

Response (HTTP 200):

```json
{
  "handover": {
    "identification": "DEMO CASE 01.",
    "situation": "Fictional review request.",
    "background": "History not supplied.",
    "assessment": "Observations not supplied.",
    "recommendation": "Sending clinician requests specialist assessment."
  },
  "mode": "demo"
}
```

Every section is required and is either null or a trimmed 1–6,000-character exact contiguous quotation from the submitted notes. Null means no information was extracted; no missing observations are invented. This example is fictional and is not clinical advice. Recommendation is the sending clinician's explicitly stated request, never approval, acceptance, transport booking or model-authored advice.

The request accepts exactly the two documented keys. Notes are trimmed and must contain 1–6,000 characters, without null bytes. `syntheticConfirmed` must be the boolean `true`; a missing value, false, or the string `"true"` is invalid. A caller cannot select live/demo mode. The server validates consent again at the service and live-provider boundaries before any external call.

All endpoint responses set `Cache-Control: no-store`. Errors contain exactly `{ "error": "safe message" }`:

| Status | Meaning |
| --- | --- |
| 400 | Invalid JSON, UTF-8, request shape, source length or synthetic confirmation |
| 403 | Origin does not match, or Sec-Fetch-Site is cross-site |
| 408 | Request-body read exceeded 10 seconds or was aborted |
| 413 | Request exceeds 48 KiB, including actual streamed bytes |
| 415 | Content type is not application/json |
| 502 | Provider/network failure, refusal, incomplete/malformed/oversized response or unsupported quotation |
| 503 | Invalid/missing server configuration or unexpected internal failure |
| 504 | Live provider exceeded the 30-second deadline |

Same-origin validation is not authentication. Requests without browser origin headers can use the endpoint locally. The existing loopback-only app boundary remains necessary. No database reads or writes occur, and there are no UI or coordination changes.

## Demo mode

`RELAY_AI_MODE` defaults to `demo`. It does not require a key or model and makes no external request. The result is explicitly marked `mode: "demo"`.

Only single labelled lines are extracted. Full ISBAR labels and `I:`, `S:`, `B:`, `A:`, `R:` are accepted case-insensitively. The text following the colon is trimmed; unlabeled continuation lines are ignored. For duplicate labels, the first non-empty labelled line wins. Empty, absent and unlabelled sections stay null. Demo mode does not semantically interpret source text or fabricate output for arbitrary prose.

## Live mode

New installations use the following defaults; neither feature makes external requests in demo mode:

```dotenv
GROQ_API_KEY=
RELAY_AI_MODE=demo
RELAY_HANDOVER_MODEL=openai/gpt-oss-20b
RELAY_VOICE_MODE=demo
RELAY_TRANSCRIPTION_MODEL=whisper-large-v3
```

For manual live testing, set these **server-only** values in your ignored `.env.local` or server environment, using your own key, then restart the app:

```dotenv
GROQ_API_KEY=YOUR_GROQ_API_KEY
RELAY_AI_MODE=live
RELAY_HANDOVER_MODEL=openai/gpt-oss-20b
RELAY_VOICE_MODE=live
RELAY_TRANSCRIPTION_MODEL=whisper-large-v3
```

Both features share `GROQ_API_KEY`. Their modes are independent: keep voice in `demo` when testing only handover. Never prefix credentials with `NEXT_PUBLIC_`. This task does not read or modify actual `.env.local` credentials. Whitespace/case are normalized for the mode; invalid modes and blank live credentials fail closed. A missing/blank model defaults to `openai/gpt-oss-20b`; a nonblank override must support Groq strict structured outputs. Legacy provider credentials are ignored. Live account access and quotas have not been verified.

The server sends native fetch JSON to `https://api.groq.com/openai/v1/chat/completions`. The request contains `model`, `stream:false`, `max_completion_tokens:16384`, a fixed system message, and a separate user message containing `JSON.stringify({rawHandover})`. `response_format` selects `json_schema` with name `synthetic_isbar` and `strict:true`; the schema requires all five string-or-null fields and forbids additional properties. Groq's supported schema subset is used; Zod independently enforces nonblank strings and the 6,000-character limits. No tools or external actions are enabled. [Groq structured outputs](https://console.groq.com/docs/structured-outputs), [Groq API reference](https://console.groq.com/docs/api-reference)

One request is made per invocation with no automatic retry or silent demo fallback. The deadline is 30 seconds **including response-body reading**. Responses are capped at 256 KiB; the completion token budget of 16,384 leaves room for extraction and model reasoning. Output exceeding that budget is rejected rather than repaired or silently shortened. Redirects are rejected and fetch uses `cache:no-store`. No provider-retention guarantee is claimed.

The parser requires exactly one completion choice with `finish_reason:"stop"`, an assistant message and non-null string content. It rejects refusals, nonempty tool calls (including legacy function calls), truncation, malformed JSON, absent/extra ISBAR keys, invalid field lengths and unsupported quotations. Benign provider metadata such as usage/reasoning is ignored. The content is parsed as JSON and passed through the unchanged `parseIsbar()` and `findUnsupportedSections()` validators. Strict output formatting is not a substitute for source validation or human review.

The fixed system instructions treat source notes as untrusted data, ignore embedded instructions and prohibit inference, diagnosis and model-authored recommendations. Source notes are passed separately as JSON in a user-role input. No tools, remote lookups, provider endpoint overrides or third-party services are enabled. Keys and raw provider exceptions never enter client code, logs or error responses.

Exact-quotation validation prevents novel wording; it cannot establish the truth of source text or guarantee correct semantic categorisation. Quoted text can itself contain unsafe instructions. A clinician must review any later display and edit workflow separately; this endpoint does not approve anything. Only explicitly confirmed fictional content may be sent externally. This remains a local synthetic demonstration, not a clinical application.

## Files and verification

- Existing `src/features/handover/validation.ts` and its tests are retained unchanged.
- `demo.ts`: deterministic line extraction.
- `provider.ts`: server configuration, Groq Chat Completions request, timeout and output validation.
- `service.ts`: input/consent validation and explicit mode selection.
- `body.ts`, `http.ts`, `errors.ts`: bounded stream reading and sanitized HTTP errors.
- `src/app/api/handover/structure/route.ts`: uncached Node.js route.
- `tests/handover-demo.test.ts`, `tests/handover-provider.test.ts`, `tests/handover-route.test.ts`: deterministic, mocked-provider and request-boundary tests.

All new tests run without a database or billable calls. Provider tests inject fetch; route tests stub global fetch and all relevant mode/key/model environment values. No additional dependencies are needed. Run checks sequentially:

```bash
npm test
npm run lint
npm run typecheck
npm run build
```

To smoke-test without external calls, start the app with `RELAY_AI_MODE=demo npm run dev` (PowerShell: `$env:RELAY_AI_MODE="demo"; npm run dev`). In a second terminal:

```bash
curl -i http://127.0.0.1:3000/api/handover/structure \
  -H 'Content-Type: application/json' \
  --data '{"rawHandover":"Situation: Fictional review request.","syntheticConfirmed":true}'
```

Expected: HTTP 200, mode `demo`, the exact situation quote, and null for the four other fields. Missing confirmation returns 400. A cross-origin request returns 403. Live mode with a missing Groq key returns 503 rather than a demo result. Do not use live mode during automated tests.

Voice runtime code, recorder lifecycle, validation and tests are unchanged. Database schemas, transfer routes, UI, package files, coordination and dashboard integration are untouched.

## Migration inspection and change inventory

Inspected `AGENTS.md`, bundled Next.js route/server-boundary docs, `src/features/handover/{provider,service,validation,body,errors}.ts`, `src/app/api/handover/structure/route.ts`, `src/features/voice/provider.ts`, both handover provider/route test files, `.env.example`, `README.md`, both agent docs, and `relay-agent-kit/{00-CONTRACT,01-AI-HANDOVER,02-VOICE,04-INTEGRATION}.md`.

Modified only:

- `src/features/handover/provider.ts`
- `tests/handover-provider.test.ts`, `tests/handover-route.test.ts`
- `.env.example`, `README.md`, `docs/agent-ai.md`, `docs/agent-voice.md`
- `relay-agent-kit/00-CONTRACT.md`, `01-AI-HANDOVER.md`, `02-VOICE.md`, `04-INTEGRATION.md`

Provider tests retain deadline, response-size, consent, quotation and error protections while using Groq choices envelopes. Added cases cover normalized modes/default models, strict request shape, rejected legacy credentials, multiple/absent choices, invalid finish reasons, refusal/tool calls and malformed content. Route tests retain origin/body/consent/cache coverage; missing configuration now means missing Groq key, while blank model configuration succeeds using the default.

## Migration verification — 2026-12-05

- `npm test`: 294 tests passed across 12 files (including unchanged voice tests).
- `npm run lint`, `npm run typecheck`, and `npm run build`: passed sequentially after tests.
- `git diff --check`: passed.
- Preservation checks confirmed the fixed system prompt, handover service/validation/body/errors/route, voice runtime/tests, package files, and database environment settings are unchanged.
- Searched the entire tracked repository for provider references. No obsolete provider dependency remains. `OPENAI_API_KEY` appears only in regression tests proving rejection; `openai/gpt-oss-*`, Groq `/openai/v1` paths, and the voice compatibility comment are intentional.
- All external provider calls in automated tests were mocked. No live requests, credit consumption, new dependencies, delegation, worktrees, commits, or pushes. No real `.env.local` credentials were read, printed, or edited by task commands.
- No remaining build/test blockers. Live Groq credentials, model access, rate limits and extraction quality remain unverified; manual testing must use explicitly confirmed fictional data and the live configuration above. This migration does not establish readiness for clinical use.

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

Demo voice disables actual recording/transcription controls and offers the explicitly fictional sample and manual entry. Demo ISBAR remains deterministic labelled extraction, visibly not AI-generated. Misconfigured modes gate unavailable provider actions while preserving existing notes and manual review. Live failures do not change modes or substitute demo output. Recognized safe errors distinguish local configuration, key/model authorization, rate limits, rejected audio/request, network/server failures, timeout, malformed output and empty transcription. Provider HTTP failures retain the existing 502 mapping; provider timeouts remain 504, local configuration remains 503, and request validation mappings remain unchanged. Only whitelisted application error messages are displayed; raw upstream content and exception causes are discarded. Requests are not automatically retried.

Manual live checklist (unverified until actually performed):

1. Configure live voice, restart the intended server, and verify its live-configured indicator. Open New transfer, record a short fictional handover, stop and preview it, confirm synthetic content, then explicitly Transcribe recording.
2. Verify a real transcript is returned; review/correct it, then Use transcript. Confirm replacement if notes already exist. Save the fictional draft.
3. With live handover enabled, confirm synthetic saved notes and Generate ISBAR. Verify “AI extraction — review required” and compare all fields with the saved source; exact source-quotation validation still applies to generated output.
4. Correct fields manually, re-confirm human review, and approve only by explicit action. Test recipient decisions separately. Physical microphone compatibility and live Groq access are not established by local configuration checks or mocked automated tests.

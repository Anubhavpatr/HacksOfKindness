# Voice capture and Groq transcription (contract B)

The partial implementation already supplied audio/transcript schemas, sanitized error messages, a multipart endpoint, provider tests, and demo refusal. These are retained. The completed implementation adds `VoiceCapture`, a recording lifecycle controller, strict multipart field checks, runtime service validation, bounded upload/provider response reads, and Groq transcription. It does not integrate the transfer form, coordination, or dashboard.

## Configuration

Use local, ignored `.env.local` or your server's secret configuration:

```dotenv
GROQ_API_KEY=
RELAY_AI_MODE=demo
RELAY_HANDOVER_MODEL=openai/gpt-oss-20b
RELAY_VOICE_MODE=demo
RELAY_TRANSCRIPTION_MODEL=whisper-large-v3
```

To enable live transcription, supply your Groq API key and explicitly set `RELAY_VOICE_MODE=live`. Restart the server after configuration changes. Never use a `NEXT_PUBLIC_` prefix for this key. Handover and voice share this single `GROQ_API_KEY`. Handover uses `openai/gpt-oss-20b` through Groq Chat Completions (`https://api.groq.com/openai/v1/chat/completions`); enable it independently with `RELAY_AI_MODE=live`. Set both modes to `live` only when explicitly enabling both external features. See [handover configuration](agent-ai.md). No dependencies were added.

The server uses native `fetch` and multipart `FormData` with fields `file`, `model`, and `response_format=json`, posting to `https://api.groq.com/openai/v1/audio/transcriptions`. The default model is `whisper-large-v3`. The browser receives neither credentials nor provider configuration. The submitted filename is replaced with a generic recording filename before forwarding. Redirects are rejected; requests are not automatically retried. See [Groq speech-to-text documentation](https://console.groq.com/docs/speech-to-text). Free-tier availability and quotas depend on the Groq account; rate limits return a sanitized failure, never a fictional substitute.

## API and limits

`POST /api/handover/transcribe` accepts exactly one `audio` file and one `syntheticConfirmed` field equal to the string `"true"`. It requires multipart/form-data, rejects mismatched Origin and cross-site fetches, and enforces the actual streamed request size before multipart parsing.

- Audio: nonempty, maximum 8 MiB; total request: maximum 9 MiB.
- Accepted MIME/extension pairs: WebM, Ogg, MP4/M4A, MP3/MPEG, WAV. Codec parameters are normalized. Invalid extensions, path separators, control characters, and filenames over 255 characters are rejected. Metadata validation is not a media decoder; malformed audio is rejected by the provider.
- Recording: maximum 90 seconds in the browser. The endpoint enforces byte limits, not media duration, and does not add a media decoding dependency.
- Upload read deadline: 30 seconds. Provider deadline: 30 seconds including response reading. Provider JSON body: maximum 64 KiB.
- Successful response: `{ "transcript": "reviewable text", "mode": "ai" }`. Transcript is trimmed, nonblank, at most 6,000 characters; it is never truncated.
- Every response uses `Cache-Control: no-store`. Errors contain only `{ "error": "sanitized message" }`: 400 invalid input/consent, 403 cross-origin, 408 upload timeout, 413 size, 415 media/content type, 502 invalid or failed provider output, 503 missing configuration/demo, 504 provider timeout.

Default/demo mode makes no external call and returns 503 for recording uploads. It does not pretend to transcribe audio. The separately labelled fictional sample is loaded entirely in the browser. Live failures preserve existing review text and manual entry. Audio is held in memory only; Relay does not write it to files, a database, browser storage, or logs. In live mode audio is sent to Groq; this does not imply a provider retention guarantee.

## Component and lifecycle

```tsx
import { VoiceCapture } from "@/components/voice/voice-capture";

<VoiceCapture onTranscript={(reviewedText) => {
  // Integration must obtain confirmation before replacing existing notes.
}} disabled={false} />
```

`onTranscript` is called only by the explicit **Use transcript** action. It is not called on recording, transcription completion, sample loading, or editing. The component is exported independently; integration into the transfer workflow remains deferred under contract D.

Microphone permission is requested only after **Start recording**. Browser support requires a secure context (HTTPS or loopback), `getUserMedia`, `MediaRecorder`, and one supported WebM/Opus, Ogg/Opus, or MP4 recording type. Unsupported browsers and denied permissions retain manual entry. Actual codec support varies by browser/device; no browser-name assumptions are used.

Stop creates an in-memory preview. Upload requires a separate synthetic-data checkbox and **Transcribe recording** action. Starting another recording resets consent. Cancel discards audio, aborts an upload, and preserves review text. Disabling/unmounting releases microphone tracks, cancels outstanding capture/upload work, and ignores late permission results. Object URLs are revoked when their audio is replaced or the component unmounts. A client deadline prevents indefinite upload UI waits. All controls use native keyboard-accessible elements and labelled status/error messages.

## Verification

Automated tests mock all external API calls. Provider tests verify endpoint, model, authorization, multipart fields, timeout (including stalled bodies), bounded responses, output validation, status handling, and sanitized errors. Endpoint tests cover strict fields/consent, request and audio limits, MIME/filename rejection, origin checks, demo/missing configuration, stalled uploads, and the unchanged JSON contract. Recorder tests cover permission timing, supported formats, 90-second stop, 8 MiB discard, cancellation, late permission results, errors/retry, and track cleanup.

Browser smoke checks use a temporary local page mounting the standalone component, mocked `MediaRecorder`/permission APIs, and intercepted transcription responses. The page is removed after verification; it is not a product route. Physical microphone/device compatibility and live Groq quota/credentials require an explicit manual check; automated verification never sends audio to Groq.

Manual browser checklist:

1. On loopback, mount the component; verify the microphone is off until Start recording.
2. Deny permission; enter text manually and use it. Retry after allowing permission.
3. Record, stop, preview, confirm synthetic content, and transcribe with a configured account using only fictional audio. Correct text, then explicitly Use transcript.
4. Record for 90 seconds; verify automatic stop and microphone release. Cancel during recording and during transcription. Disable/unmount during a permission prompt; granting permission later must immediately release the tracks.
5. In demo mode, uploading returns the configuration message. Load the explicitly labelled fictional sample and verify it causes no provider request and no callback until Use transcript.
6. Simulate a provider error/offline connection; verify review text survives, retry works, and manual entry is available. Check keyboard operation and narrow screens.

Verified on 2026-12-05: `npm test` (12 suites, 258 tests), `npm run lint`, `npm run typecheck`, and `npm run build` passed sequentially. Mocked Chromium smoke checks passed for sample/callback gating, recording/consent, correction, 503 fallback, cancelled uploads, invalid demo responses, permission denial, disabled/unmount cleanup, object URL revocation, and a 390px viewport. The production endpoint returned no-store JSON errors with 503 in forced demo mode and 400 for false consent. No live Groq requests were made. No remaining automated-check blockers; physical microphone behavior and live account configuration were not verified.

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

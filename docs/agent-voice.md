# Voice capture and Groq transcription

Relay supports microphone capture, audio file selection, local preview and human transcript review inside TransferForm. Only **Use transcript** offers reviewed text to the handover editor. Existing handover notes require a second replacement confirmation. No action automatically saves a draft, generates ISBAR or approves coordination.

## Local input and external transcription

Microphone capture and file preview work independently of Groq configuration:

- **demo**: record or select audio locally; external transcription is disabled. The explicitly fictional sample and manual entry remain available.
- **misconfigured**: local input remains available; external transcription is disabled with server configuration guidance.
- **live_configured**: transcription requires a separate fictional-data confirmation and **Transcribe audio** action. This status does not verify the credential, model access, connectivity or quota.

Audio selection never uploads automatically. Consent resets when a different file or completed recording replaces the selection. Replacement asks for confirmation; invalid files, failed recordings and cancellation preserve the previous selection and reviewed text. Remove audio releases its preview without removing transcript text. Obsolete object URLs are revoked on replacement, removal and unmount.

Audio stays in memory: Relay does not persist it in the database, filesystem or browser storage. Live transcription sends audio to Groq; this is not a promise about provider retention. Use fictional synthetic content only.

## Recording state machine

`VoiceRecorder` owns the microphone and uses `idle → requesting → recording → stopping → idle`. It requests permission only after Start recording. Stop immediately enters **Finalizing recording**, disables repeated stops and waits for the browser's final `dataavailable` followed by `stop` before building a File. A five-second finalization deadline prevents indefinite waiting. Permission requests have a 30-second UI deadline; browsers cannot abort the permission prompt, so any late stream is immediately stopped.

Recording stops automatically at 90 seconds. The accumulated file must be nonempty and no larger than 8 MiB. Permission denial/dismissal, missing/busy/disconnected microphones, unsupported APIs/formats, construction/start/recording failures and missing final events produce actionable upload/manual alternatives. Generation identifiers discard obsolete events after cancellation, retry, disabled/capability transitions and unmount. Every completion/error/cancellation removes handlers and track listeners, clears timers and releases every microphone track.

The recorder probes WebM/Opus, Ogg/Opus and MP4 with `MediaRecorder.isTypeSupported` when available, then tries the browser default if explicit construction is unavailable. The actual recorder MIME and nonempty chunk MIME types must establish one supported container. Conflicting, unknown or unsupported output is rejected rather than relabelled. Filename extensions follow that actual container. No conversion or FFmpeg service is used. See [MediaRecorder event ordering](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/stop_event), [format negotiation](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static) and [Groq supported audio formats](https://console.groq.com/docs/speech-to-text).

## File selection and review

The accessible **Upload audio file** input accepts the existing WebM, Ogg, MP4/M4A, MP3/MPEG and WAV MIME/extension pairs through the shared audioFileSchema. Nonempty files, the 8 MiB cap and safe matching filenames are required. Selected file duration is **not** validated; the 90-second limit applies to microphone capture only.

For empty or generic browser MIME metadata, the client reads at most 4 KiB to identify an allowed container header, then requires a matching allowed extension and revalidates the normalized File. A filename alone is insufficient. Unsupported explicit MIME metadata, unidentifiable bytes, arbitrary EBML/Matroska and mismatched extensions are rejected. Header inspection establishes a container, not full decodability; the browser preview/provider can still reject malformed media. The endpoint independently validates the submitted File and consent.

The editable transcript labels manual entry, actual AI transcription, a fictional sample or human-edited text. Loading a sample over nonblank text requires confirmation. Transcribing over nonblank text requires confirmation before the request; failure/cancellation preserves it. Text is never silently concatenated or truncated. The canonical fictional sample is LABELLED_DEMO_NOTES, shared with FICTIONAL_SAMPLE_TRANSCRIPT and containing all five labelled ISBAR sections. It is explicitly unrelated to any recording.

## Preserved API and provider contract

`POST /api/handover/transcribe` accepts multipart fields `audio: File` and `syntheticConfirmed: "true"`, exactly once each, with no extra fields. Success remains `{ "transcript": "reviewable text", "mode": "ai" }`.

The server uses native server-only fetch with the shared GROQ_API_KEY, posting to `https://api.groq.com/openai/v1/audio/transcriptions`. Multipart fields are `file`, `model` (default whisper-large-v3) and `response_format=json`; fetch supplies the Content-Type boundary. User filenames are replaced with recording plus a validated extension before forwarding.

Preserved protections: consent and configuration enforcement, origin checks, 9 MiB streamed request cap, 8 MiB audio cap, 30-second upload deadline, 30-second provider deadline including body reading, 64 KiB provider response cap, nonblank transcript up to 6,000 characters, no-store responses, sanitized classified errors, rejected redirects, no automatic retries and no fictional fallback. Demo/misconfigured backend requests fail closed even if the UI is bypassed.

## Live demonstration setup

Keep .env.example in demo mode. Privately provide these values in ignored server configuration; do not overwrite an existing .env.local:

```dotenv
GROQ_API_KEY=YOUR_PRIVATE_GROQ_KEY
RELAY_AI_MODE=live
RELAY_HANDOVER_MODEL=openai/gpt-oss-20b
RELAY_VOICE_MODE=live
RELAY_TRANSCRIPTION_MODEL=whisper-large-v3
```

Never expose keys in browser controls, tracked files, logs or NEXT_PUBLIC_ variables. Run `node scripts/check-ai-config.mjs` for development loading or add `--production` for next start. This secret-safe diagnostic describes a **new process**, not an already running server. Its shellOverrides list contains names only. Shell exports, including an empty key or an old demo mode, override Next environment files.

If the intended configuration is already in .env.local, launch from a shell with those stale overrides removed:

```bash
unset GROQ_API_KEY RELAY_AI_MODE RELAY_VOICE_MODE
unset RELAY_HANDOVER_MODEL RELAY_TRANSCRIPTION_MODEL
node scripts/check-ai-config.mjs
# Stop the intended old server with Ctrl-C in its own terminal, then:
npm run dev -- --port 3000
```

Preserve intentional deployment-provided variables instead of unsetting them. Do not terminate unrelated servers. When retaining the existing dev server in the same checkout, use a dedicated production instance after building:

```bash
NEXT_TELEMETRY_DISABLED=1 npm run build
node scripts/check-ai-config.mjs --production
npm start -- --port 3004
```

Open the exact port you launched and reload New transfer. Verify the **rendered live-configured indicator** there before expecting transcription. If audio is already selected, **Refresh server status** requests fresh server capability props while preserving local audio, reviewed text and unsaved handover notes. The message next to Transcribe audio explains whether configuration, consent or an active operation is blocking it. A diagnostic run cannot change an existing server's environment. If live configuration cannot be made ready, local preview plus the explicitly fictional sample provides a transparent demo path.

## Verification and remaining manual checks

Automated provider/endpoint tests mock all Groq traffic. Recorder regressions cover asynchronous final chunks, repeated actions, finalization/permission deadlines, cancellation in every phase, late permission grants, disconnects, cleanup, default-format fallback, Chrome/Edge WebM, Ogg and Safari-compatible MP4 cases. File tests cover every accepted container, ambiguous MIME recovery, invalid metadata/headers/names, empty/oversized files and exact size boundaries. Canonical sample tests prove all five demo-extracted sections remain supported by the source.

Before a live demonstration, manually verify microphone permission, actual recording/playback and a real consented transcription on the intended device/browser. Then review/correct the result, Use transcript, confirm replacement if necessary, save explicitly and separately test ISBAR generation. Test a denied permission and an unavailable provider so the upload/manual/sample alternatives are familiar. Physical microphone behavior and real Groq access are not established by mocked tests or configuration status.

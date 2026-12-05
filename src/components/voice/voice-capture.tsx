"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ZodError } from "zod";
import { safeErrorMessage } from "@/features/ai/error-message";
import { VOICE_ERROR_MESSAGES } from "@/features/voice/errors";
import type { AiCapability } from "@/features/ai/contracts";
import { CapabilityNotice } from "@/components/ai/capability-notice";
import { VoiceRecorder, type RecordingState } from "@/features/voice/recorder";
import { prepareAudioFile } from "@/features/voice/audio-input";
import {
  AUDIO_FILE_ACCEPT, FICTIONAL_SAMPLE_TRANSCRIPT, MAX_RECORDING_SECONDS, MAX_TRANSCRIPT_CHARS,
  transcribeResponseSchema, transcriptSchema,
} from "@/features/voice/validation";

type VoiceCaptureProps = {
  onTranscript: (text: string) => void;
  onRefreshSetup?: () => void;
  disabled?: boolean;
  capability?: AiCapability;
};
const buttonBase = "rounded-lg border px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2";
const buttonClass = `${buttonBase} border-[#a8bdae] bg-white`;
const primaryClass = `${buttonBase} border-[#183f33] bg-[#183f33] text-white`;
const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export function VoiceCapture({ onTranscript, onRefreshSetup, disabled = false, capability = "misconfigured" }: VoiceCaptureProps) {
  const id = useId();
  const recorder = useRef<VoiceRecorder | null>(null);
  const upload = useRef<AbortController | null>(null);
  const uploadTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const selection = useRef({ generation: 0 });
  const [state, setState] = useState<RecordingState>("idle");
  const [audio, setAudio] = useState<{ file: File; origin: "Recorded" | "Uploaded" } | null>(null);
  const preview = useRef<HTMLAudioElement | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [text, setText] = useState("");
  const [source, setSource] = useState("Manual entry");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const locked = disabled || busy || selecting || state !== "idle";

  useEffect(() => {
    let elapsedTimer: ReturnType<typeof setInterval> | undefined;
    const selectionState = selection.current;
    // Recreate on disabled/capability transitions. Cancelled permission results,
    // file reads and fetch responses cannot deliver obsolete work to this panel.
    const capture = new VoiceRecorder({
      onState: (next) => {
        setState(next);
        clearInterval(elapsedTimer);
        if (next === "recording") {
          const started = Date.now();
          setElapsed(0);
          elapsedTimer = setInterval(() => setElapsed(Math.min(MAX_RECORDING_SECONDS, Math.floor((Date.now() - started) / 1000))), 250);
        }
        if (next === "idle") { setBusy(false); setSelecting(false); }
      },
      onRecording: (file) => {
        setAudio({ file, origin: "Recorded" });
        setConfirmed(false);
        setMessage("Recording ready. Preview locally before choosing whether to transcribe.");
      },
      onError: setError,
    });
    recorder.current = capture;
    capture.cancel();
    return () => {
      capture.dispose();
      clearInterval(elapsedTimer);
      recorder.current = null;
      ++selectionState.generation;
      upload.current?.abort();
      upload.current = null;
      clearTimeout(uploadTimer.current);
      uploadTimer.current = undefined;
    };
  }, [disabled, capability]);

  useEffect(() => {
    const element = preview.current;
    if (!audio || !element) return;
    const url = URL.createObjectURL(audio.file);
    element.src = url;
    return () => {
      element.pause();
      element.removeAttribute("src");
      element.load();
      URL.revokeObjectURL(url);
    };
  }, [audio]);

  function cancel() {
    upload.current?.abort();
    upload.current = null;
    clearTimeout(uploadTimer.current);
    uploadTimer.current = undefined;
    ++selection.current.generation;
    recorder.current?.cancel();
    setBusy(false);
    setSelecting(false);
    setError("");
    setMessage("Cancelled. Previously selected audio and reviewed text are unchanged.");
  }

  function start() {
    if (locked) return;
    if (audio && !window.confirm("Replace the selected audio with a new recording? The previous audio will remain available if recording is cancelled or fails.")) return;
    preview.current?.pause();
    setError("");
    setMessage("");
    void recorder.current?.start();
  }

  async function chooseAudio(file: File) {
    if (locked) return;
    const generation = ++selection.current.generation;
    setSelecting(true);
    setError("");
    setMessage("");
    try {
      const validated = await prepareAudioFile(file);
      if (selection.current.generation !== generation) return;
      if (audio && !window.confirm("Replace the selected audio file? Reviewed transcript text will be preserved.")) return;
      setAudio({ file: validated, origin: "Uploaded" });
      setConfirmed(false);
      setMessage("Audio selected for local preview. Nothing has been uploaded. File duration has not been checked.");
    } catch (error) {
      if (selection.current.generation !== generation) return;
      setError(error instanceof ZodError ? error.issues[0]?.message ?? "Choose a supported audio file."
        : "The audio file could not be validated. Choose a nonempty WebM, Ogg, MP4/M4A, MP3 or WAV file of 8 MiB or smaller, with a matching filename and identifiable format.");
    } finally {
      if (selection.current.generation === generation) setSelecting(false);
    }
  }

  async function transcribe() {
    if (capability !== "live_configured" || !audio || !confirmed || locked || upload.current) return;
    if (text.trim() && !window.confirm("Transcribe this audio and replace the current reviewed transcript on success? Your existing text will be preserved if transcription fails or is cancelled.")) return;
    const controller = new AbortController();
    upload.current = controller;
    setBusy(true);
    setError("");
    setMessage("");
    // Includes upload and provider deadlines, with a small transport allowance.
    const timer = setTimeout(() => controller.abort(), 65_000);
    uploadTimer.current = timer;
    try {
      const form = new FormData();
      form.append("audio", audio.file);
      form.append("syntheticConfirmed", "true");
      const response = await fetch("/api/handover/transcribe", {
        method: "POST", body: form, signal: controller.signal, cache: "no-store",
      });
      if (upload.current !== controller || controller.signal.aborted) return;
      if (!response.ok) {
        const messages: Record<number, string> = {
          400: "Check the audio and synthetic-data confirmation, then retry or use manual entry.",
          408: "The upload took too long. Retry or use manual entry.",
          413: "The audio is too large. Choose a file of 8 MiB or smaller, record a shorter note, or use manual entry.",
          415: "This audio format is unsupported. Upload a supported file or use manual entry.",
          503: "Live transcription is not configured. Use manual entry or load the fictional sample.",
          504: "Transcription took too long. Retry or use manual entry.",
        };
        const message = await safeErrorMessage(response, VOICE_ERROR_MESSAGES, messages[response.status] ?? "Transcription failed. Your text is unchanged. Retry or use manual entry.");
        if (upload.current === controller && !controller.signal.aborted) setError(message);
        return;
      }
      const result = transcribeResponseSchema.safeParse(await response.json());
      if (upload.current !== controller || controller.signal.aborted) return;
      if (!result.success || result.data.mode !== "ai") throw new Error("Invalid transcription response");
      setText(result.data.transcript);
      setSource("AI transcription — review and correct before use");
      setMessage("Transcript received. Nothing has been applied to the handover.");
    } catch {
      if (upload.current === controller) setError("Transcription could not finish. Your text is unchanged. Retry or use manual entry.");
    } finally {
      clearTimeout(timer);
      if (upload.current === controller) { upload.current = null; uploadTimer.current = undefined; setBusy(false); }
    }
  }

  return (
    <section aria-labelledby={`${id}-title`} className="space-y-5 rounded-xl border border-[#a8bdae] bg-[#f6f8f2] p-4 text-[#183f33] sm:p-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-[#476655]">Optional / Audio to reviewed notes</p>
        <h2 id={`${id}-title`} className="mt-2 text-xl font-semibold">Voice capture — synthetic demo only</h2>
        <p className="mt-2 text-sm leading-6">Record or select fictional audio, preview it, then review the transcript. Nothing is saved automatically.</p>
      </div>
      <CapabilityNotice capability={capability} feature="voice" />
      {capability !== "live_configured" && (
        <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
          <p className="font-semibold">Transcription needs server setup</p>
          <p>{capability === "demo"
            ? "This server is in demo mode, so it cannot transcribe your audio. Confirming fictional content alone does not enable transcription."
            : "This server's live transcription configuration is incomplete. Your audio can still be previewed locally."}</p>
          <p>Privately configure <code>GROQ_API_KEY</code>, <code>RELAY_VOICE_MODE=live</code> and <code>RELAY_TRANSCRIPTION_MODEL=whisper-large-v3</code> in the server environment or <code>.env.local</code>. Restart the intended server, then refresh its status here. Never enter the key in this page.</p>
          {onRefreshSetup && <button type="button" className={buttonClass} disabled={locked} onClick={onRefreshSetup}>Refresh server status</button>}
        </div>
      )}
      <fieldset disabled={disabled || busy || selecting} className="space-y-4 rounded-xl border border-[#d8e1d9] bg-white p-4">
        <legend className="px-2 text-sm font-semibold">1. Record audio or upload audio</legend>
        <p className="text-sm">Microphone limit: 90 seconds. All audio: 8 MiB maximum. Recording and preview stay local until you explicitly transcribe.</p>
        <p role="status" aria-live="polite" className="text-sm font-semibold">
          {state === "requesting" ? "Waiting for microphone permission…" : state === "recording" ? "Recording…" : state === "stopping" ? "Finalizing recording… Keep this panel open." : selecting ? "Checking audio file…" : audio ? "Audio ready for local preview. Microphone off." : "Microphone off."}
        </p>
        <p className="font-mono text-sm tabular-nums" aria-label={`Recording elapsed ${elapsed} seconds; maximum 90 seconds`}>{formatTime(elapsed)} / 1:30 maximum recording time</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" className={primaryClass} disabled={locked} onClick={start}>{audio ? "Record replacement" : "Start recording"}</button>
          <button type="button" className={buttonClass} disabled={disabled || state !== "recording"} onClick={() => recorder.current?.stop()}>Stop recording</button>
          <button type="button" className={buttonClass} disabled={disabled || state === "idle"} onClick={cancel}>Cancel recording</button>
        </div>
        <div className="space-y-2 border-t border-[#d8e1d9] pt-4">
          <label htmlFor={`${id}-file`} className="block text-sm font-semibold">Upload audio file</label>
          <input id={`${id}-file`} type="file" accept={AUDIO_FILE_ACCEPT} disabled={locked}
            aria-describedby={`${id}-formats`} className="block w-full min-w-0 text-sm file:mr-3 file:rounded-lg file:border file:border-[#a8bdae] file:bg-[#edf2e8] file:px-3 file:py-2 file:font-semibold disabled:opacity-50"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void chooseAudio(file);
            }} />
          <p id={`${id}-formats`} className="text-xs leading-5 text-[#4b6256]">WebM, Ogg, MP4/M4A, MP3 or WAV. Selected file duration is not validated. Selecting a file does not upload it.</p>
        </div>
      </fieldset>
      {audio && (
        <div className="space-y-3 rounded-xl border border-[#d8e1d9] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-semibold">{audio.origin} audio · {(audio.file.size / (1024 * 1024)).toFixed(2)} MiB · {audio.file.type}</p>
            <button type="button" className={buttonClass} disabled={locked} onClick={() => {
              setAudio(null); setConfirmed(false); setError(""); setMessage("Audio removed. Reviewed transcript text is unchanged.");
            }}>Remove audio</button>
          </div>
          <audio ref={preview} controls preload="metadata" aria-label="Preview selected audio" className="w-full" />
          <p className="text-xs text-[#4b6256]">To replace this audio, record again or choose another file above.</p>
          <label className="flex items-start gap-2 text-sm leading-6">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={locked}
              onChange={(event) => setConfirmed(event.target.checked)}
              className="mt-1.5"
            />
            I confirm this audio contains only fictional synthetic content, with no real patient information.
          </label>
          <p className="text-xs leading-5">Transcribe audio sends the selected audio to Groq. Local recording, file selection and playback do not send audio externally.</p>
          <p id={`${id}-transcribe-help`} role="status" className="text-sm font-medium">
            {capability !== "live_configured"
              ? capability === "demo" ? "Transcription unavailable: this server is in demo mode. Complete the server setup above."
                : "Transcription unavailable: complete the server setup above."
              : disabled ? "Finish the current transfer action before transcribing."
                : selecting ? "Wait for audio file validation to finish."
                  : state !== "idle" ? "Finish or cancel recording before transcribing."
                : !confirmed ? "Check the fictional-content confirmation above to enable Transcribe audio."
                  : busy ? "Transcription is in progress."
                    : "Ready to transcribe. This action sends the selected audio to Groq."}
          </p>
          <button type="button" className={primaryClass} aria-describedby={`${id}-transcribe-help`} disabled={locked || capability !== "live_configured" || !confirmed} onClick={() => void transcribe()}>{busy ? "Transcribing…" : "Transcribe audio"}</button>
        </div>
      )}
      {(busy || selecting) && <div className="flex flex-wrap items-center gap-3" role="status">
        <span className="text-sm font-semibold">{busy ? "Transcribing audio…" : "Checking the selected file…"}</span>
        <button type="button" className={buttonClass} disabled={disabled} onClick={cancel}>{busy ? "Cancel transcription" : "Cancel file selection"}</button>
      </div>}
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="space-y-3">
        <label htmlFor={`${id}-text`} className="block text-sm font-semibold">2. Review or enter transcript</label>
        <p id={`${id}-source`} className="text-sm">{source}</p>
        <textarea id={`${id}-text`} rows={7} value={text} maxLength={MAX_TRANSCRIPT_CHARS} disabled={disabled || busy}
          autoComplete="off" spellCheck={false} aria-describedby={`${id}-source ${id}-count`}
          onChange={(event) => {
            setText(event.target.value);
            setSource((previous) => previous === "Manual entry" ? previous : "Human-edited transcript — review before use");
            setMessage("");
          }}
          className="w-full resize-y rounded-lg border border-[#a8bdae] bg-white p-3 text-base leading-7 disabled:opacity-60" />
        <p id={`${id}-count`} className="text-xs">{text.length} / 6,000 characters. Review accuracy before use.</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" className={primaryClass} disabled={locked || !transcriptSchema.safeParse(text).success} onClick={() => {
            const parsed = transcriptSchema.safeParse(text);
            if (parsed.success) { onTranscript(parsed.data); setMessage("Reviewed transcript offered to the handover editor. Confirm replacement there if notes already exist; nothing is saved automatically."); }
          }}>Use transcript</button>
          <button type="button" className={buttonClass} disabled={locked} onClick={() => {
            if (text.trim() && !window.confirm("Replace the current reviewed transcript with the fictional sample? This sample is not generated from your audio.")) return;
            setText(FICTIONAL_SAMPLE_TRANSCRIPT);
            setSource("Fictional sample — not generated from any audio recording");
            setError("");
            setMessage("Fictional sample loaded locally. Nothing has been applied to the handover.");
          }}>Load fictional sample transcript</button>
        </div>
      </div>
      {message && <p role="status" className="text-sm leading-6">{message}</p>}
    </section>
  );
}

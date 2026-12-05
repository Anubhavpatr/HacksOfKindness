"use client";

import { useEffect, useId, useRef, useState } from "react";
import { safeErrorMessage } from "@/features/ai/error-message";
import { VOICE_ERROR_MESSAGES } from "@/features/voice/errors";
import type { AiCapability } from "@/features/ai/contracts";
import { CapabilityNotice } from "@/components/ai/capability-notice";
import { VoiceRecorder, type RecordingState } from "@/features/voice/recorder";
import {
  FICTIONAL_SAMPLE_TRANSCRIPT, MAX_TRANSCRIPT_CHARS, transcribeResponseSchema, transcriptSchema,
} from "@/features/voice/validation";

type VoiceCaptureProps = { onTranscript: (text: string) => void; disabled?: boolean; capability?: AiCapability };
const buttonClass = "rounded-lg border border-[#a8bdae] bg-white px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2";

export function VoiceCapture({ onTranscript, disabled = false, capability = "misconfigured" }: VoiceCaptureProps) {
  const id = useId();
  const recorder = useRef<VoiceRecorder | null>(null);
  const upload = useRef<AbortController | null>(null);
  const [state, setState] = useState<RecordingState>("idle");
  const [recording, setRecording] = useState<File | null>(null);
  const preview = useRef<HTMLAudioElement | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [source, setSource] = useState("Manual entry");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    // Recreate when enabled so a pending permission prompt cannot deliver audio
    // after the parent disables or unmounts this component.
    const capture = new VoiceRecorder({
      onState: (next) => { setState(next); setBusy(false); },
      onRecording: (file) => { setRecording(file); setConfirmed(false); },
      onError: setError,
    });
    recorder.current = capture;
    // Initial state notification also clears state after a disabled transition.
    capture.cancel();
    return () => {
      capture.dispose();
      recorder.current = null;
      upload.current?.abort();
      upload.current = null;
    };
  }, [disabled, capability]);

  useEffect(() => {
    const audio = preview.current;
    if (!recording || !audio) return;
    const url = URL.createObjectURL(recording);
    audio.src = url;
    return () => { audio.removeAttribute("src"); audio.load(); URL.revokeObjectURL(url); };
  }, [recording]);

  function cancel() {
    upload.current?.abort();
    upload.current = null;
    recorder.current?.cancel();
    setRecording(null);
    setConfirmed(false);
    setBusy(false);
    setError("");
    setMessage("Recording cancelled. Any reviewed text remains available for manual editing.");
  }

  function start() {
    if (capability !== "live_configured" || disabled || busy || state !== "idle") return;
    setRecording(null);
    setConfirmed(false);
    setError("");
    setMessage("");
    void recorder.current?.start();
  }

  async function transcribe() {
    if (capability !== "live_configured" || !recording || !confirmed || disabled || upload.current || state !== "idle") return;
    const controller = new AbortController();
    upload.current = controller;
    setBusy(true);
    setError("");
    setMessage("");
    const timer = setTimeout(() => controller.abort(), 65_000);
    try {
      const form = new FormData();
      form.append("audio", recording);
      form.append("syntheticConfirmed", "true");
      const response = await fetch("/api/handover/transcribe", {
        method: "POST", body: form, signal: controller.signal, cache: "no-store",
      });
      if (upload.current !== controller) return;
      if (!response.ok) {
        const messages: Record<number, string> = {
          400: "Check the recording and synthetic-data confirmation, then retry or use manual entry.",
          408: "The upload took too long. Retry or use manual entry.",
          413: "The recording is too large. Record a shorter note or use manual entry.",
          415: "This recording format is unsupported. Try another browser or use manual entry.",
          503: "Live transcription is not configured. Use manual entry or load the fictional sample.",
          504: "Transcription took too long. Retry or use manual entry.",
        };
        const message = await safeErrorMessage(response, VOICE_ERROR_MESSAGES, messages[response.status] ?? "Transcription failed. Your text is unchanged. Retry or use manual entry.");
        if (upload.current === controller) setError(message);
        return;
      }
      const result = transcribeResponseSchema.safeParse(await response.json());
      if (upload.current !== controller) return;
      if (!result.success || result.data.mode !== "ai") throw new Error("Invalid transcription response");
      setText(result.data.transcript);
      setSource("AI transcript — review and correct before use");
      setMessage("Transcript received. Nothing has been applied to the handover.");
    } catch {
      if (upload.current === controller) setError("Transcription could not finish. Your text is unchanged. Retry or use manual entry.");
    } finally {
      clearTimeout(timer);
      if (upload.current === controller) { upload.current = null; setBusy(false); }
    }
  }

  return (
    <section aria-labelledby={`${id}-title`} className="space-y-4 rounded-xl border border-[#a8bdae] p-5">
      <h2 id={`${id}-title`} className="text-lg font-semibold">Voice capture — synthetic demo only</h2>
      <CapabilityNotice capability={capability} feature="voice" />
      <p className="text-sm">Use fictional content only. Record up to 90 seconds (8 MiB maximum). You can also type manually below.</p>
      <p role="status" aria-live="polite" className="text-sm font-medium">
        {busy ? "Transcribing…" : state === "requesting" ? "Waiting for microphone permission…" : state === "recording" ? "Recording… Stops automatically at 90 seconds." : recording ? "Recording ready for preview." : "Microphone off."}
      </p>
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" className={buttonClass} disabled={disabled || capability !== "live_configured" || busy || state !== "idle"} onClick={start}>Start recording</button>
        <button type="button" className={buttonClass} disabled={disabled || state !== "recording"} onClick={() => recorder.current?.stop()}>Stop recording</button>
        <button type="button" className={buttonClass} disabled={disabled || (!recording && state === "idle" && !busy)} onClick={cancel}>Cancel recording</button>
      </div>
      {recording && (
        <div className="space-y-3">
          <audio ref={preview} controls aria-label="Preview recording" className="w-full" />
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={confirmed} disabled={disabled || busy} onChange={(event) => setConfirmed(event.target.checked)} className="mt-1" />
            I confirm this recording contains only fictional synthetic content, with no real patient information.
          </label>
          <p className="text-xs">Transcribe recording sends this audio to Groq when live mode is configured. Recording alone does not upload audio.</p>
          <button type="button" className={buttonClass} disabled={disabled || capability !== "live_configured" || busy || !confirmed} onClick={() => void transcribe()}>Transcribe recording</button>
        </div>
      )}
      <button type="button" className={buttonClass} disabled={disabled || busy || state !== "idle"} onClick={() => {
        setText(FICTIONAL_SAMPLE_TRANSCRIPT);
        setSource("Fictional sample — not a transcription of your recording");
        setError("");
        setMessage("Fictional sample loaded locally. Nothing has been applied to the handover.");
      }}>Load fictional sample transcript</button>
      <div className="space-y-2">
        <label htmlFor={`${id}-text`} className="block text-sm font-semibold">Review or enter transcript</label>
        <p id={`${id}-source`} className="text-sm">{source}</p>
        <textarea id={`${id}-text`} rows={6} value={text} maxLength={MAX_TRANSCRIPT_CHARS} disabled={disabled || busy}
          autoComplete="off" spellCheck={false} aria-describedby={`${id}-source ${id}-count`}
          onChange={(event) => { setText(event.target.value); setMessage(""); }}
          className="w-full resize-y rounded-lg border border-[#a8bdae] bg-white p-3 text-base disabled:opacity-60" />
        <p id={`${id}-count`} className="text-xs">{text.length} / 6,000 characters. Review accuracy before use.</p>
      </div>
      <button type="button" className={buttonClass} disabled={disabled || busy || state !== "idle" || !transcriptSchema.safeParse(text).success} onClick={() => {
        const parsed = transcriptSchema.safeParse(text);
        if (parsed.success) { onTranscript(parsed.data); setMessage("Reviewed transcript passed to the handover editor."); }
      }}>Use transcript</button>
      {message && <p role="status" className="text-sm">{message}</p>}
    </section>
  );
}

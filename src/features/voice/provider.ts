import "server-only";
import { readGroqConfig } from "@/features/ai/config.mjs";
import { VoiceError } from "./errors";
import { transcriptSchema } from "./validation";
import { readVoiceBody } from "./body";

// Groq's OpenAI-compatible endpoint; credentials never leave this server module.
const TRANSCRIPTIONS_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const REQUEST_TIMEOUT_MS = 30_000;

export type VoiceMode = "demo" | "live";

export type VoiceConfig =
  | { mode: "demo" }
  | { mode: "live"; apiKey: string; model: string };

type Environment = Record<string, string | undefined>;

// RELAY_VOICE_MODE defaults to demo. Live mode needs a Groq key;
// a half-configured live mode fails closed instead of silently degrading.
export function getVoiceConfig(env: Environment): VoiceConfig {
  try { return readGroqConfig(env, "voice"); }
  catch { throw new VoiceError("not_configured"); }
}

export type TranscribeAudio = (audio: File, config: Extract<VoiceConfig, { mode: "live" }>) => Promise<string>;

// The provider is injectable so tests can mock the network call without ever
// making a billable request.
export async function transcribeAudio(
  audio: File,
  config: Extract<VoiceConfig, { mode: "live" }>,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const form = new FormData();
  // Avoid forwarding a user-supplied filename that could contain identifiers.
  form.append("file", audio, `recording.${audio.name.trim().split(".").pop()?.toLowerCase()}`);
  form.append("model", config.model);
  form.append("response_format", "json");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetchImpl(TRANSCRIPTIONS_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.apiKey}` },
      body: form,
      signal: controller.signal,
      cache: "no-store",
      redirect: "error",
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      const code = [401, 403, 404].includes(response.status) ? "provider_credentials"
        : response.status === 429 ? "provider_rate_limit"
        : [400, 415, 422].includes(response.status) ? "provider_audio" : "provider_failed";
      throw new VoiceError(code);
    }
    const bytes = await readVoiceBody(response.body, 64 * 1024, controller.signal);
    let payload: unknown;
    try { payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
    catch { throw new VoiceError("invalid_output"); }
    const text = payload && typeof payload === "object" && "text" in payload ? payload.text : undefined;
    if (typeof text !== "string") throw new VoiceError("invalid_output");
    const parsed = transcriptSchema.safeParse(text);
    if (!parsed.success) {
      const tooLong = parsed.error.issues.some((issue) => issue.code === "too_big");
      throw new VoiceError(tooLong ? "transcript_too_long" : "empty_transcript");
    }
    return parsed.data;
  } catch (error) {
    if (controller.signal.aborted) throw new VoiceError("provider_timeout");
    if (error instanceof VoiceError) throw error;
    throw new VoiceError("provider_failed");
  } finally {
    // Includes response-body reading, not just waiting for HTTP headers.
    clearTimeout(timer);
  }
}

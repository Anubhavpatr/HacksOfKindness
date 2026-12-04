import "server-only";
import { VoiceError } from "./errors";
import { transcriptSchema } from "./validation";

// Official OpenAI audio transcription endpoint. Only this module may call it.
const TRANSCRIPTIONS_URL = "https://api.openai.com/v1/audio/transcriptions";
const DEFAULT_MODEL = "gpt-4o-mini-transcribe";
const REQUEST_TIMEOUT_MS = 30_000;

export type VoiceMode = "demo" | "live";

export type VoiceConfig =
  | { mode: "demo" }
  | { mode: "live"; apiKey: string; model: string };

type Environment = Record<string, string | undefined>;

// RELAY_VOICE_MODE defaults to demo. Live mode needs both a key and a model;
// a half-configured live mode fails closed instead of silently degrading.
export function getVoiceConfig(env: Environment): VoiceConfig {
  const mode = (env.RELAY_VOICE_MODE ?? "demo").trim().toLowerCase();
  if (mode === "demo") return { mode: "demo" };
  if (mode !== "live") throw new VoiceError("not_configured");
  const apiKey = env.OPENAI_API_KEY?.trim();
  if (!apiKey) throw new VoiceError("not_configured");
  const model = (env.RELAY_TRANSCRIPTION_MODEL ?? DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  return { mode: "live", apiKey, model };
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
  form.append("file", audio, audio.name);
  form.append("model", config.model);
  form.append("response_format", "json");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetchImpl(TRANSCRIPTIONS_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.apiKey}` },
      body: form,
      signal: controller.signal,
      cache: "no-store",
    });
  } catch (error) {
    // AbortError means the timeout fired; anything else is a transport failure.
    if (error instanceof Error && error.name === "AbortError") throw new VoiceError("provider_timeout");
    throw new VoiceError("provider_failed");
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    // Drain the body so the connection can be reused, but never log or return it.
    await response.body?.cancel().catch(() => {});
    throw new VoiceError(response.status === 429 || response.status >= 500 ? "provider_failed" : "provider_rejected");
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new VoiceError("provider_failed");
  }

  const text = payload && typeof payload === "object" && "text" in payload ? (payload as { text: unknown }).text : undefined;
  const parsed = transcriptSchema.safeParse(text);
  if (!parsed.success) {
    const tooLong = parsed.error.issues.some((issue) => issue.code === "too_big");
    throw new VoiceError(tooLong ? "transcript_too_long" : "empty_transcript");
  }
  return parsed.data;
}

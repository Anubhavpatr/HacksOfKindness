import "server-only";
import { VoiceError } from "./errors";
import { getVoiceConfig, transcribeAudio, type TranscribeAudio } from "./provider";
import type { TranscribeForm, TranscribeResponse } from "./validation";

type Environment = Record<string, string | undefined>;

// Demo mode never fabricates a transcript for a real recording: it refuses with
// a configuration message so the UI can offer manual entry or the labelled
// fictional sample instead.
export async function transcribeRecording(
  input: TranscribeForm,
  env: Environment = process.env,
  provider: TranscribeAudio = transcribeAudio,
): Promise<TranscribeResponse> {
  const config = getVoiceConfig(env);
  if (config.mode === "demo") throw new VoiceError("not_configured");
  const transcript = await provider(input.audio, config);
  return { transcript, mode: "ai" };
}

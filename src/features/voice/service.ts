import "server-only";
import { VoiceError } from "./errors";
import { getVoiceConfig, transcribeAudio, type TranscribeAudio } from "./provider";
import { transcribeFormSchema, transcriptSchema, type TranscribeResponse } from "./validation";

type Environment = Record<string, string | undefined>;

// Demo mode never fabricates a transcript for a real recording: it refuses with
// a configuration message so the UI can offer manual entry or the labelled
// fictional sample instead.
export async function transcribeRecording(
  input: unknown,
  env: Environment = process.env,
  provider: TranscribeAudio = transcribeAudio,
): Promise<TranscribeResponse> {
  const parsed = transcribeFormSchema.safeParse(input);
  if (!parsed.success) {
    throw new VoiceError(parsed.error.issues.some((issue) => issue.path[0] === "syntheticConfirmed") ? "not_confirmed" : "invalid");
  }
  const config = getVoiceConfig(env);
  if (config.mode === "demo") throw new VoiceError("not_configured");
  try {
    const transcript = transcriptSchema.safeParse(await provider(parsed.data.audio, config));
    if (!transcript.success) throw new VoiceError("empty_transcript");
    return { transcript: transcript.data, mode: "ai" };
  } catch (error) {
    if (error instanceof VoiceError) throw error;
    throw new VoiceError("provider_failed");
  }
}

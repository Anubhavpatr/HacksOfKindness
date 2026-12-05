import { z } from "zod";
import { LABELLED_DEMO_NOTES } from "../workspace/demo";

// Contract B limits. The audio cap is the file itself; the request cap leaves
// room for multipart boundaries and the small text fields.
export const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
export const MAX_REQUEST_BYTES = 9 * 1024 * 1024;
export const MAX_RECORDING_SECONDS = 90;
export const MAX_TRANSCRIPT_CHARS = 6000;

// MediaRecorder emits one of these container types depending on the browser.
// The provider accepts WebM, Ogg and MP4 audio, so the allowlist mirrors that.
export const ACCEPTED_AUDIO_TYPES = [
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
] as const;

export type AcceptedAudioType = (typeof ACCEPTED_AUDIO_TYPES)[number];

export const ACCEPTED_EXTENSIONS: Record<AcceptedAudioType, readonly string[]> = {
  "audio/webm": [".webm"],
  "audio/ogg": [".ogg", ".oga", ".opus"],
  "audio/mp4": [".mp4", ".m4a"],
  "audio/mpeg": [".mp3", ".mpeg"],
  "audio/wav": [".wav"],
  "audio/x-wav": [".wav"],
};

export const AUDIO_FILE_ACCEPT = [...ACCEPTED_AUDIO_TYPES, ...new Set(Object.values(ACCEPTED_EXTENSIONS).flat())].join(",");

// Browsers may append codec parameters, e.g. "audio/webm;codecs=opus".
export function normalizeAudioType(value: string): string {
  return value.split(";")[0].trim().toLowerCase();
}

export function isAcceptedAudioType(value: string): value is AcceptedAudioType {
  return (ACCEPTED_AUDIO_TYPES as readonly string[]).includes(normalizeAudioType(value));
}

export function hasAcceptedExtension(name: string, type: string): boolean {
  if (!isAcceptedAudioType(type)) return false;
  if (name.length > 255 || name.includes("/") || name.includes("\\") ||
      [...name].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) return false;
  const lower = name.trim().toLowerCase();
  return ACCEPTED_EXTENSIONS[normalizeAudioType(type) as AcceptedAudioType].some((extension) =>
    lower.endsWith(extension) && lower.slice(0, -extension.length).trim().length > 0,
  );
}

export const syntheticConfirmationSchema = z.literal("true", {
  error: "Confirm the recording contains only fictional synthetic content.",
});

export const audioFileSchema = z
  .instanceof(File, { error: "Attach an audio file." })
  .refine((file) => file.size > 0, "The audio file is empty. Record again or choose another file.")
  .refine((file) => file.size <= MAX_AUDIO_BYTES, "The recording must be 8 MiB or smaller.")
  .refine(
    (file) => isAcceptedAudioType(file.type),
    "Use a WebM, Ogg, MP4, MP3 or WAV recording.",
  )
  .refine(
    (file) => hasAcceptedExtension(file.name, file.type),
    "The recording file name must match its audio format.",
  );

export const transcribeFormSchema = z.strictObject({
  audio: audioFileSchema,
  syntheticConfirmed: syntheticConfirmationSchema,
});

export type TranscribeForm = z.infer<typeof transcribeFormSchema>;

// The provider returns free text. Reject blank or overlong output instead of
// truncating it, so the clinician never receives a silently shortened note.
export const transcriptSchema = z
  .string({ error: "The transcription service returned no text." })
  .trim()
  .min(1, "The transcription service returned no text.")
  .max(MAX_TRANSCRIPT_CHARS, "The transcript is longer than 6,000 characters.");

export const transcribeResponseSchema = z.strictObject({
  transcript: transcriptSchema,
  mode: z.enum(["ai", "demo"]),
});

export type TranscribeResponse = z.infer<typeof transcribeResponseSchema>;

// Explicitly fictional text for the demo button. It is never presented as the
// result of transcribing a real recording.
export const FICTIONAL_SAMPLE_TRANSCRIPT = LABELLED_DEMO_NOTES;

const messages = {
  invalid: "Check the recording and try again.",
  not_confirmed: "Confirm the recording contains only fictional synthetic content.",
  unsupported_type: "Use a WebM, Ogg, MP4, MP3 or WAV recording.",
  too_large: "The recording must be 8 MiB or smaller.",
  not_configured: "Live transcription is not configured. Use manual entry or the fictional sample.",
  provider_failed: "The transcription service could not be reached. Use manual entry or try again.",
  provider_timeout: "The transcription service took too long. Use manual entry or try again.",
  provider_rejected: "The transcription service rejected this recording. Use manual entry or record again.",
  empty_transcript: "The transcription service returned no text. Use manual entry or record again.",
  transcript_too_long: "The transcript is longer than 6,000 characters. Use manual entry instead.",
} as const;

export type VoiceErrorCode = keyof typeof messages;

export class VoiceError extends Error {
  constructor(public readonly code: VoiceErrorCode) {
    super(messages[code]);
    this.name = "VoiceError";
  }
}

export const VOICE_ERROR_STATUS: Record<VoiceErrorCode, number> = {
  invalid: 400,
  not_confirmed: 400,
  unsupported_type: 415,
  too_large: 413,
  not_configured: 503,
  provider_failed: 502,
  provider_timeout: 504,
  provider_rejected: 502,
  empty_transcript: 502,
  transcript_too_long: 502,
};

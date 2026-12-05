export const VOICE_ERROR_MESSAGES = {
  invalid: "Check the recording and try again.",
  not_confirmed: "Confirm the recording contains only fictional synthetic content.",
  unsupported_type: "Use a WebM, Ogg, MP4, MP3 or WAV recording.",
  too_large: "The recording must be 8 MiB or smaller.",
  not_configured: "Live transcription is not configured. Use manual entry or the fictional sample.",
  provider_credentials: "Groq could not authorize transcription or access the selected model. Check the server-side key and transcription model, then restart. Use manual entry meanwhile.",
  provider_rate_limit: "Groq transcription is rate limited or its quota is unavailable. Wait before trying again, or use manual entry.",
  provider_audio: "Groq could not process this audio. Record a short supported recording or use manual entry.",
  invalid_output: "The transcription service returned an invalid response. Your text is unchanged; use manual entry or try again later.",
  provider_failed: "The transcription service could not be reached. Use manual entry or try again.",
  provider_timeout: "The transcription service took too long. Use manual entry or try again.",
  provider_rejected: "The transcription service rejected this recording. Use manual entry or record again.",
  empty_transcript: "The transcription service returned no text. Use manual entry or record again.",
  transcript_too_long: "The transcript is longer than 6,000 characters. Use manual entry instead.",
} as const;

export type VoiceErrorCode = keyof typeof VOICE_ERROR_MESSAGES;

export class VoiceError extends Error {
  constructor(public readonly code: VoiceErrorCode) {
    super(VOICE_ERROR_MESSAGES[code]);
    this.name = "VoiceError";
  }
}

export const VOICE_ERROR_STATUS: Record<VoiceErrorCode, number> = {
  invalid: 400,
  not_confirmed: 400,
  unsupported_type: 415,
  too_large: 413,
  not_configured: 503,
  provider_credentials: 502,
  provider_rate_limit: 502,
  provider_audio: 502,
  invalid_output: 502,
  provider_failed: 502,
  provider_timeout: 504,
  provider_rejected: 502,
  empty_transcript: 502,
  transcript_too_long: 502,
};

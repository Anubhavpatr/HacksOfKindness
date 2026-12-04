import { describe, expect, it } from "vitest";
import {
  ACCEPTED_AUDIO_TYPES,
  MAX_AUDIO_BYTES,
  MAX_TRANSCRIPT_CHARS,
  audioFileSchema,
  hasAcceptedExtension,
  isAcceptedAudioType,
  normalizeAudioType,
  transcribeFormSchema,
  transcribeResponseSchema,
  transcriptSchema,
} from "../src/features/voice/validation";

function audio(size = 16, type = "audio/webm", name = "recording.webm") {
  return new File([new Uint8Array(size)], name, { type });
}

describe("voice audio validation", () => {
  it("accepts a WebM recording with explicit synthetic confirmation", () => {
    const parsed = transcribeFormSchema.parse({ audio: audio(), syntheticConfirmed: "true" });
    expect(parsed.audio.size).toBe(16);
    expect(parsed.syntheticConfirmed).toBe("true");
  });

  it("normalizes codec parameters before checking the MIME type", () => {
    expect(normalizeAudioType(" Audio/WebM ;codecs=opus ")).toBe("audio/webm");
    expect(isAcceptedAudioType("audio/webm;codecs=opus")).toBe(true);
    expect(isAcceptedAudioType("audio/ogg;codecs=opus")).toBe(true);
    expect(isAcceptedAudioType("audio/mp4")).toBe(true);
  });

  it.each(ACCEPTED_AUDIO_TYPES)("accepts the %s container", (type) => {
    const extensions: Record<string, string> = {
      "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a",
      "audio/mpeg": "mp3", "audio/wav": "wav", "audio/x-wav": "wav",
    };
    expect(audioFileSchema.safeParse(audio(16, type, `recording.${extensions[type]}`)).success).toBe(true);
  });

  it.each(["audio/flac", "audio/aac", "text/plain", "application/octet-stream", ""])(
    "rejects unsupported MIME type %s",
    (type) => {
      expect(audioFileSchema.safeParse(audio(16, type, "recording.webm")).success).toBe(false);
    },
  );

  it("rejects a file name that does not match the declared format", () => {
    expect(audioFileSchema.safeParse(audio(16, "audio/webm", "recording.mp3")).success).toBe(false);
    expect(hasAcceptedExtension("RECORDING.WEBM", "audio/webm")).toBe(true);
  });

  it.each(["../recording.webm", "folder\\recording.webm", "bad\u0000name.webm", "x".repeat(256) + ".webm"])("rejects unsafe file name %j", (name) => {
    expect(audioFileSchema.safeParse(audio(16, "audio/webm", name)).success).toBe(false);
  });

  it("rejects empty and oversized recordings at the exact boundary", () => {
    expect(audioFileSchema.safeParse(audio(0)).success).toBe(false);
    expect(audioFileSchema.safeParse(audio(MAX_AUDIO_BYTES)).success).toBe(true);
    expect(audioFileSchema.safeParse(audio(MAX_AUDIO_BYTES + 1)).success).toBe(false);
  });

  it("rejects a non-file audio field", () => {
    expect(audioFileSchema.safeParse("not-a-file").success).toBe(false);
    expect(audioFileSchema.safeParse(undefined).success).toBe(false);
  });

  it.each([undefined, null, "", "false", "TRUE", "1", true])(
    "requires the literal synthetic confirmation (%s)",
    (value) => {
      expect(transcribeFormSchema.safeParse({ audio: audio(), syntheticConfirmed: value }).success).toBe(false);
    },
  );

  it("rejects a missing audio field and unknown multipart fields", () => {
    expect(transcribeFormSchema.safeParse({ syntheticConfirmed: "true" }).success).toBe(false);
    expect(transcribeFormSchema.safeParse({ audio: audio(), syntheticConfirmed: "true", extra: "x" }).success).toBe(false);
  });
});

describe("voice transcript validation", () => {
  it("trims provider output and enforces the 6,000 character limit", () => {
    expect(transcriptSchema.parse("  DEMO transcript.  ")).toBe("DEMO transcript.");
    expect(transcriptSchema.safeParse("x".repeat(MAX_TRANSCRIPT_CHARS)).success).toBe(true);
    expect(transcriptSchema.safeParse("x".repeat(MAX_TRANSCRIPT_CHARS + 1)).success).toBe(false);
  });

  it.each(["", "   ", "\n\t "])("rejects blank transcripts (%j)", (value) => {
    expect(transcriptSchema.safeParse(value).success).toBe(false);
  });

  it("accepts only the documented response shape", () => {
    expect(transcribeResponseSchema.safeParse({ transcript: "DEMO text.", mode: "ai" }).success).toBe(true);
    expect(transcribeResponseSchema.safeParse({ transcript: "DEMO text.", mode: "demo" }).success).toBe(true);
    expect(transcribeResponseSchema.safeParse({ transcript: "DEMO text.", mode: "live" }).success).toBe(false);
    expect(transcribeResponseSchema.safeParse({ transcript: "DEMO text.", mode: "ai", extra: 1 }).success).toBe(false);
  });
});

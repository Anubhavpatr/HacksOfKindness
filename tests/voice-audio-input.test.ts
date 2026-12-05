import { describe, expect, it } from "vitest";
import { prepareAudioFile } from "@/features/voice/audio-input";
import { MAX_AUDIO_BYTES } from "@/features/voice/validation";

const fixtures = [
  ["webm", "audio/webm", new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x42, 0x82, 0x84, 119, 101, 98, 109])],
  ["ogg", "audio/ogg", new Uint8Array([79, 103, 103, 83, 0, 0, 0, 0])],
  ["m4a", "audio/mp4", new Uint8Array([0, 0, 0, 16, 102, 116, 121, 112, 77, 52, 65, 32, 0, 0, 0, 0])],
  ["mp3", "audio/mpeg", new Uint8Array([73, 68, 51, 4, 0, 0, 0, 0, 0, 0])],
  ["wav", "audio/wav", new Uint8Array([82, 73, 70, 70, 0, 0, 0, 0, 87, 65, 86, 69])],
] as const;

describe("audio file selection", () => {
  for (const generic of ["", "application/octet-stream", "binary/octet-stream"]) {
    it.each(fixtures)(`establishes %s from container bytes with MIME ${JSON.stringify(generic)}`, async (ext, type, bytes) => {
      const file = new File([bytes], `fictional.${ext}`, { type: generic, lastModified: 123 });
      const result = await prepareAudioFile(file);
      expect(result.type).toBe(type); expect(result.name).toBe(file.name);
      expect(result.lastModified).toBe(123); expect(await result.arrayBuffer()).toEqual(await file.arrayBuffer());
    });
  }
  it.each(fixtures)("keeps validated explicit %s metadata", async (ext, type, bytes) => {
    const file = new File([bytes], `fictional.${ext}`, { type });
    expect(await prepareAudioFile(file)).toBe(file);
  });
  it("recognizes MPEG frames without ID3 metadata", async () => {
    const result = await prepareAudioFile(new File([new Uint8Array([0xff, 0xfb, 0x90, 0])], "fictional.mp3"));
    expect(result.type).toBe("audio/mpeg");
  });
  it.each(["fake.webm", "fake.mp3", "fake.wav", "fake.m4a", "fake.ogg"])("rejects arbitrary binary with only a supported filename %s", async (name) => {
    await expect(prepareAudioFile(new File(["arbitrary binary"], name))).rejects.toThrow("could not be established");
  });
  it("rejects a mismatched detected container and extension", async () => {
    await expect(prepareAudioFile(new File([fixtures[4][2]], "fake.mp3"))).rejects.toThrow();
  });
  it.each(["../fictional.wav", "folder\\fictional.wav", ".wav", "bad\u0000name.wav", "x".repeat(256) + ".wav", "file.exe"])("rejects invalid filename %j", async (name) => {
    await expect(prepareAudioFile(new File([fixtures[4][2]], name))).rejects.toThrow();
  });
  it("rejects empty and oversized files before reading bytes", async () => {
    for (const size of [0, MAX_AUDIO_BYTES + 1]) {
      const file = new File([new Uint8Array(size)], "fictional.wav");
      await expect(prepareAudioFile(file)).rejects.toThrow();
    }
    const file = new File([new Uint8Array(MAX_AUDIO_BYTES)], "fictional.wav", { type: "audio/wav" });
    expect(await prepareAudioFile(file)).toBe(file);
  });
  it("does not override unsupported explicit MIME metadata from a filename", async () => {
    await expect(prepareAudioFile(new File([fixtures[4][2]], "fictional.wav", { type: "text/plain" }))).rejects.toThrow();
  });
  it("does not mistake arbitrary EBML or RIFF files for WebM or WAV", async () => {
    await expect(prepareAudioFile(new File([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]), "matroska"], "fake.webm"))).rejects.toThrow();
    await expect(prepareAudioFile(new File(["RIFF1234AVI "], "fake.wav"))).rejects.toThrow();
  });
});

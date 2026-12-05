import { ACCEPTED_AUDIO_TYPES, MAX_AUDIO_BYTES, audioFileSchema, hasAcceptedExtension, normalizeAudioType } from "./validation";

// Only ambiguous browser metadata is recovered from bytes. A filename alone is
// insufficient evidence. This identifies containers, not duration or decodability.
function identifyContainer(bytes: Uint8Array): string | undefined {
  const at = (offset: number, text: string) => [...text].every((char, index) => bytes[offset + index] === char.charCodeAt(0));
  if (at(0, "RIFF") && at(8, "WAVE")) return "audio/wav";
  if (at(0, "OggS") && bytes[4] === 0) return "audio/ogg";
  if (at(4, "ftyp") && bytes.length >= 16) return "audio/mp4";
  if (at(0, "ID3") && bytes.length >= 10 && bytes[3] >= 2 && bytes[3] <= 4) return "audio/mpeg";
  // MPEG audio frame sync, valid layer/version, bitrate and sample-rate bits.
  if (bytes.length >= 4 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 &&
      (bytes[1] & 0x18) !== 0x08 && (bytes[1] & 0x06) !== 0 &&
      (bytes[2] & 0xf0) !== 0 && (bytes[2] & 0xf0) !== 0xf0 && (bytes[2] & 0x0c) !== 0x0c) return "audio/mpeg";
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    // EBML is also used by Matroska. Require a WebM DocType element.
    for (let index = 4; index + 6 < bytes.length; index++) {
      if (bytes[index] === 0x42 && bytes[index + 1] === 0x82 && bytes[index + 2] === 0x84 && at(index + 3, "webm")) return "audio/webm";
    }
  }
  return undefined;
}

export async function prepareAudioFile(file: File): Promise<File> {
  const type = normalizeAudioType(file.type);
  if (type && type !== "application/octet-stream" && type !== "binary/octet-stream") {
    return audioFileSchema.parse(file);
  }
  // Validate size and the shared filename policy before reading even a header.
  if (!file.size) throw new Error("The audio file is empty. Choose another file.");
  if (file.size > MAX_AUDIO_BYTES) throw new Error("The recording must be 8 MiB or smaller.");
  if (!ACCEPTED_AUDIO_TYPES.some((candidate) => hasAcceptedExtension(file.name, candidate))) {
    throw new Error("Choose a WebM, Ogg, MP4/M4A, MP3 or WAV file with a matching file name.");
  }
  const detected = identifyContainer(new Uint8Array(await file.slice(0, 4096).arrayBuffer()));
  if (!detected || !hasAcceptedExtension(file.name, detected)) {
    throw new Error("The audio format could not be established. Export a supported audio file and try again, or use manual entry.");
  }
  return audioFileSchema.parse(new File([file], file.name, { type: detected, lastModified: file.lastModified }));
}

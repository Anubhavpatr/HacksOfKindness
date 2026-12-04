import "server-only";

export class VoiceBodyError extends Error {
  constructor(public readonly code: "too_large" | "aborted" | "invalid") { super("Unable to read voice body"); }
}

export async function readVoiceBody(
  body: ReadableStream<Uint8Array> | null, limit: number, signal: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
  if (!body) throw new VoiceBodyError("invalid");
  const reader = body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    if (signal.aborted) throw new VoiceBodyError("aborted");
    while (true) {
      const { value, done } = await reader.read();
      if (signal.aborted) throw new VoiceBodyError("aborted");
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new VoiceBodyError("too_large");
      chunks.push(value);
    }
    const result = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.byteLength; }
    return result;
  } catch (error) {
    cancel();
    if (error instanceof VoiceBodyError) throw error;
    throw new VoiceBodyError("invalid");
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

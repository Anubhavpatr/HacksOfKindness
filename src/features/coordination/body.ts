import "server-only";

export class BodyReadError extends Error {
  constructor(public readonly code: "too_large" | "invalid" | "aborted") {
    super("Unable to read bounded body");
  }
}

// Shared only inside coordination. Bounded streaming avoids trusting Content-Length
// and keeps the provider deadline active even after response headers arrive.
export async function readBoundedText(
  body: ReadableStream<Uint8Array> | null,
  limit: number,
  signal: AbortSignal,
): Promise<string> {
  if (!body) throw new BodyReadError("invalid");
  const reader = body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    if (signal.aborted) { cancel(); throw new BodyReadError("aborted"); }
    while (true) {
      const { done, value } = await reader.read();
      if (signal.aborted) throw new BodyReadError("aborted");
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) { cancel(); throw new BodyReadError("too_large"); }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } catch (error) {
    cancel();
    if (error instanceof BodyReadError) throw error;
    throw new BodyReadError(signal.aborted ? "aborted" : "invalid");
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

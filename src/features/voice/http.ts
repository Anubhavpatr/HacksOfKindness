import "server-only";
import { readVoiceBody, VoiceBodyError } from "./body";
import { VOICE_ERROR_STATUS, VoiceError } from "./errors";
import {
  MAX_REQUEST_BYTES,
  audioFileSchema,
  syntheticConfirmationSchema,
  type TranscribeForm,
} from "./validation";

class RequestError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

function isMultipart(request: Request): boolean {
  const contentType = request.headers.get("content-type") ?? "";
  return contentType.split(";")[0].trim().toLowerCase() === "multipart/form-data";
}

// Read the whole body into a bounded buffer before multipart parsing. Parsing
// request.formData() directly would buffer an unbounded upload, so the streamed
// byte count (not Content-Length) is the authority here.
async function readBoundedBody(request: Request): Promise<Uint8Array<ArrayBuffer>> {
  const declared = request.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > MAX_REQUEST_BYTES)) {
    throw new RequestError(413, "The request body is too large.");
  }
  if (!request.body) throw new RequestError(400, "Attach a recorded audio file.");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    return await readVoiceBody(request.body, MAX_REQUEST_BYTES, AbortSignal.any([controller.signal, request.signal]));
  } catch (error) {
    if (error instanceof VoiceBodyError && error.code === "too_large") throw new RequestError(413, "The request body is too large.");
    if (error instanceof VoiceBodyError && error.code === "aborted") throw new RequestError(408, "The upload took too long. Please try again.");
    throw new RequestError(400, "The upload could not be read. Record again and retry.");
  } finally { clearTimeout(timer); }
}

export async function readTranscribeInput(request: Request): Promise<TranscribeForm> {
  const origin = request.headers.get("origin");
  if ((origin !== null && origin !== new URL(request.url).origin) || request.headers.get("sec-fetch-site") === "cross-site") {
    throw new RequestError(403, "Cross-origin writes are not allowed.");
  }
  if (!isMultipart(request)) {
    throw new RequestError(415, "Use multipart/form-data with an audio file.");
  }

  const body = await readBoundedBody(request);
  let form: FormData;
  try {
    form = await new Response(body, {
      headers: { "content-type": request.headers.get("content-type") ?? "" },
    }).formData();
  } catch {
    throw new RequestError(400, "The upload could not be read. Record again and retry.");
  }

  if ([...form.keys()].some((key) => key !== "audio" && key !== "syntheticConfirmed") ||
      form.getAll("audio").length !== 1 || form.getAll("syntheticConfirmed").length !== 1) {
    throw new RequestError(400, "Provide exactly one audio file and synthetic confirmation.");
  }
  const audio = form.get("audio");
  if (!(audio instanceof File)) throw new RequestError(400, "Attach a recorded audio file.");

  const confirmation = syntheticConfirmationSchema.safeParse(form.get("syntheticConfirmed"));
  if (!confirmation.success) throw new VoiceError("not_confirmed");

  const parsed = audioFileSchema.safeParse(audio);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Check the recording and try again.";
    const status = message.includes("8 MiB") ? 413 : message.includes("WebM") || message.includes("file name") ? 415 : 400;
    throw new RequestError(status, message);
  }

  return { audio: parsed.data, syntheticConfirmed: "true" };
}

export function voiceResponse<T>(operation: () => Promise<T>, status = 200): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  return operation().then(
    (result) => Response.json(result, { status, headers }),
    (error: unknown) => {
      if (error instanceof RequestError) {
        return Response.json({ error: error.message }, { status: error.status, headers });
      }
      if (error instanceof VoiceError) {
        return Response.json({ error: error.message }, { status: VOICE_ERROR_STATUS[error.code], headers });
      }
      // Never surface provider, network or configuration details to the client.
      return Response.json(
        { error: "Transcription is temporarily unavailable. Use manual entry or try again." },
        { status: 503, headers },
      );
    },
  );
}

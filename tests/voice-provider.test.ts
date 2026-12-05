import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { VoiceError } from "../src/features/voice/errors";
import { getVoiceConfig, transcribeAudio } from "../src/features/voice/provider";

const live = { mode: "live" as const, apiKey: "sk-test-secret-value", model: "whisper-large-v3" };
const audio = () => new File([new Uint8Array(32)], "recording.webm", { type: "audio/webm" });

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

async function expectVoiceError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toBeInstanceOf(VoiceError);
  await promise.catch((error: VoiceError) => expect(error.code).toBe(code));
}

beforeEach(() => { vi.useRealTimers(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("voice configuration", () => {
  it("never falls back to an OpenAI credential", () => {
    expect(() => getVoiceConfig({ RELAY_VOICE_MODE: "live", OPENAI_API_KEY: "wrong-provider-key" })).toThrow(VoiceError);
  });
  it("defaults to demo mode when unset", () => {
    expect(getVoiceConfig({})).toEqual({ mode: "demo" });
    expect(getVoiceConfig({ RELAY_VOICE_MODE: " DEMO " })).toEqual({ mode: "demo" });
  });

  it("requires a key for live mode and defaults the model", () => {
    expect(getVoiceConfig({ RELAY_VOICE_MODE: "live", GROQ_API_KEY: "sk-test" })).toEqual({
      mode: "live", apiKey: "sk-test", model: "whisper-large-v3",
    });
    expect(getVoiceConfig({ RELAY_VOICE_MODE: "live", GROQ_API_KEY: "sk-test", RELAY_TRANSCRIPTION_MODEL: "whisper-large-v3-turbo" }))
      .toEqual({ mode: "live", apiKey: "sk-test", model: "whisper-large-v3-turbo" });
  });

  it.each([
    { RELAY_VOICE_MODE: "live" },
    { RELAY_VOICE_MODE: "live", GROQ_API_KEY: "   " },
    { RELAY_VOICE_MODE: "production" },
  ])("fails closed for an unusable configuration (%j)", (env) => {
    expect(() => getVoiceConfig(env)).toThrow(VoiceError);
    try { getVoiceConfig(env); } catch (error) { expect((error as VoiceError).code).toBe("not_configured"); }
  });
});

describe("transcribeAudio provider call", () => {
  it("keeps the deadline active while reading the provider body", async () => {
    vi.useFakeTimers();
    const cancelled = vi.fn();
    const fetchImpl = vi.fn().mockResolvedValue(new Response(new ReadableStream({ cancel: cancelled })));
    const result = transcribeAudio(audio(), live, fetchImpl);
    const assertion = expectVoiceError(result, "provider_timeout");
    await vi.advanceTimersByTimeAsync(30_000);
    await assertion;
    expect(cancelled).toHaveBeenCalled();
  });

  it("rejects oversized provider responses", async () => {
    await expectVoiceError(transcribeAudio(audio(), live, vi.fn().mockResolvedValue(new Response("x".repeat(70_000)))), "provider_failed");
  });
  it("posts multipart audio to the official endpoint and returns trimmed text", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ text: "  DEMO transcript.  " }));
    await expect(transcribeAudio(audio(), live, fetchImpl)).resolves.toBe("DEMO transcript.");

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.groq.com/openai/v1/audio/transcriptions");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer sk-test-secret-value");
    expect(Object.keys(init.headers)).toEqual(["Authorization"]);
    expect(init.cache).toBe("no-store");
    expect(init.redirect).toBe("error");
    const form = init.body as FormData;
    expect(form.get("model")).toBe("whisper-large-v3");
    expect(form.get("response_format")).toBe("json");
    expect((form.get("file") as File).name).toBe("recording.webm");
  });

  it("does not forward identifying upload filenames", async () => {
    const file = new File(["synthetic audio"], "fictional-identifier-DEMO-001.M4A", { type: "audio/mp4" });
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ text: "Fictional transcript." }));
    await transcribeAudio(file, live, fetchImpl);
    const form = fetchImpl.mock.calls[0][1].body as FormData;
    expect((form.get("file") as File).name).toBe("recording.m4a");
    expect((form.get("file") as File).type).toBe("audio/mp4");
  });

  it("maps a timeout abort to a sanitized timeout error", async () => {
    const fetchImpl = vi.fn().mockImplementation((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => {
          const error = new Error("aborted"); error.name = "AbortError"; reject(error);
        });
      }));
    vi.useFakeTimers();
    const pending = transcribeAudio(audio(), live, fetchImpl);
    const assertion = expectVoiceError(pending, "provider_timeout");
    await vi.advanceTimersByTimeAsync(30_000);
    await assertion;
  });

  it("maps transport failures to a sanitized provider error", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error("ECONNREFUSED 10.0.0.1 sk-test-secret-value"));
    await expectVoiceError(transcribeAudio(audio(), live, fetchImpl), "provider_failed");
  });

  it.each([400, 401, 403, 404, 422])("classifies provider status %i rejection safely", async (status) => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ error: { message: "bad key sk-test-secret-value" } }, status));
    await expectVoiceError(transcribeAudio(audio(), live, fetchImpl), [401, 403, 404].includes(status) ? "provider_credentials" : "provider_audio");
  });

  it.each([429, 500, 503])("classifies provider status %i without automatic retry", async (status) => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ error: "upstream" }, status));
    await expectVoiceError(transcribeAudio(audio(), live, fetchImpl), status === 429 ? "provider_rate_limit" : "provider_failed");
  });

  it("rejects a non-JSON provider response", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("<html>gateway</html>", { status: 200 }));
    await expectVoiceError(transcribeAudio(audio(), live, fetchImpl), "invalid_output");
  });

  it.each([{}, { text: "" }, { text: "   " }, { text: 42 }, { text: null }])(
    "rejects an empty or malformed transcript (%j)",
    async (body) => {
      const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(body));
      await expectVoiceError(transcribeAudio(audio(), live, fetchImpl), typeof (body as {text?:unknown}).text === "string" ? "empty_transcript" : "invalid_output");
    },
  );

  it("rejects an overlong transcript instead of truncating it", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ text: "x".repeat(6001) }));
    await expectVoiceError(transcribeAudio(audio(), live, fetchImpl), "transcript_too_long");
  });

  it("never includes the API key or provider text in thrown messages", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ error: { message: "sk-test-secret-value" } }, 401));
    const error = await transcribeAudio(audio(), live, fetchImpl).catch((value: unknown) => value);
    expect(error).toBeInstanceOf(VoiceError);
    expect((error as Error).message).not.toContain("sk-test-secret-value");
    expect((error as Error).message).not.toContain("401");
  });
});

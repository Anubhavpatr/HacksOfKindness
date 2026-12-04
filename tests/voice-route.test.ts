import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { POST } from "../src/app/api/handover/transcribe/route";
import { transcribeRecording } from "../src/features/voice/service";
import { MAX_AUDIO_BYTES, MAX_REQUEST_BYTES } from "../src/features/voice/validation";

const fetchMock = vi.fn();
const audio = () => new File([new Uint8Array(32)], "recording.webm", { type: "audio/webm" });
function form() { const data = new FormData(); data.set("audio", audio()); data.set("syntheticConfirmed", "true"); return data; }
function request(data = form(), headers: Record<string, string> = {}) {
  return new Request("http://127.0.0.1/api/handover/transcribe", { method: "POST", body: data, headers });
}
async function error(response: Response, status: number) {
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body = await response.json();
  expect(Object.keys(body)).toEqual(["error"]);
  expect(typeof body.error).toBe("string");
  expect(body.error).not.toContain("private-secret");
}
beforeEach(() => {
  vi.stubEnv("RELAY_VOICE_MODE", "live"); vi.stubEnv("GROQ_API_KEY", "private-secret");
  vi.stubEnv("RELAY_TRANSCRIPTION_MODEL", "whisper-large-v3");
  fetchMock.mockReset().mockResolvedValue(new Response(JSON.stringify({ text: "DEMO transcript." })));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("voice endpoint", () => {
  it("returns the unchanged contract using Groq", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ transcript: "DEMO transcript.", mode: "ai" });
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.groq.com/openai/v1/audio/transcriptions");
  });
  it("requires a file and literal consent", async () => {
    for (const key of ["audio", "syntheticConfirmed"]) {
      const data = form(); data.delete(key); await error(await POST(request(data)), 400);
    }
    const data = form(); data.set("syntheticConfirmed", "false"); await error(await POST(request(data)), 400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("revalidates direct service calls before using a provider", async () => {
    await expect(transcribeRecording({ audio: audio(), syntheticConfirmed: "false" })).rejects.toMatchObject({ code: "not_confirmed" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each(["audio", "syntheticConfirmed", "extra"])("rejects duplicate or unknown %s multipart fields", async (field) => {
    const data = form(); data.append(field, field === "audio" ? audio() : "true");
    await error(await POST(request(data)), 400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("enforces MIME, filename and audio size", async () => {
    for (const [file, status] of [
      [new File(["x"], "recording.txt", { type: "text/plain" }), 415],
      [new File(["x"], "recording.mp3", { type: "audio/webm" }), 415],
      [new File([new Uint8Array(MAX_AUDIO_BYTES + 1)], "recording.webm", { type: "audio/webm" }), 413],
    ] as const) { const data = form(); data.set("audio", file); await error(await POST(request(data)), status); }
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("checks origin, content type and declared size", async () => {
    await error(await POST(request(form(), { Origin: "https://external.example" })), 403);
    await error(await POST(request(form(), { "Sec-Fetch-Site": "cross-site" })), 403);
    await error(await POST(request(form(), { "Content-Type": "text/plain" })), 415);
    await error(await POST(request(form(), { "Content-Length": String(MAX_REQUEST_BYTES + 1) })), 413);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("counts actual streamed bytes rather than trusting Content-Length", async () => {
    const body = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array(MAX_REQUEST_BYTES)); c.enqueue(new Uint8Array(1)); } });
    const init = { method: "POST", body, duplex: "half", headers: { "Content-Type": "multipart/form-data; boundary=test", "Content-Length": "1" } };
    await error(await POST(new Request("http://127.0.0.1/api/handover/transcribe", init)), 413);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("bounds stalled upload reads", async () => {
    vi.useFakeTimers();
    const init = { method: "POST", body: new ReadableStream<Uint8Array>({}), duplex: "half", headers: { "Content-Type": "multipart/form-data; boundary=test" } };
    const result = POST(new Request("http://127.0.0.1/api/handover/transcribe", init));
    await vi.advanceTimersByTimeAsync(30000); await error(await result, 408);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("demo and missing configuration never fabricate a transcript", async () => {
    vi.stubEnv("RELAY_VOICE_MODE", "demo"); await error(await POST(request()), 503);
    vi.stubEnv("RELAY_VOICE_MODE", "live"); vi.stubEnv("GROQ_API_KEY", ""); await error(await POST(request()), 503);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("sanitizes failures without falling back to a sample", async () => {
    fetchMock.mockResolvedValue(new Response("private-secret provider detail", { status: 429 }));
    await error(await POST(request()), 502);
  });
});

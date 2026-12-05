import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FINALIZATION_TIMEOUT_MS, PERMISSION_TIMEOUT_MS, VoiceRecorder } from "@/features/voice/recorder";
import { MAX_AUDIO_BYTES } from "@/features/voice/validation";

class FakeRecorder {
  static isTypeSupported: ((type: string) => boolean) | undefined = vi.fn(() => true);
  static construct = vi.fn();
  static current: FakeRecorder;
  static defaultType = "audio/mp4";
  static asynchronous = false;
  state = "inactive";
  mimeType: string;
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  stopCalls = 0;
  constructor(stream: unknown, options?: MediaRecorderOptions) {
    FakeRecorder.construct(stream, options);
    this.mimeType = options?.mimeType ?? FakeRecorder.defaultType;
    FakeRecorder.current = this;
  }
  start() { this.state = "recording"; }
  data(value = "audio", type = this.mimeType) { this.ondataavailable?.({ data: new Blob([value], { type }) }); }
  finish() { this.data(); this.onstop?.(); }
  stop() {
    this.stopCalls++;
    this.state = "inactive";
    if (!FakeRecorder.asynchronous) this.finish();
  }
}
const track = Object.assign(new EventTarget(), { stop: vi.fn(), readyState: "live" });
const stream = { getTracks: () => [track] };
const getUserMedia = vi.fn();
const captures: VoiceRecorder[] = [];
function setup() {
  const callbacks = { onState: vi.fn(), onRecording: vi.fn(), onError: vi.fn() };
  const recorder = new VoiceRecorder(callbacks);
  captures.push(recorder);
  return { recorder, ...callbacks };
}
beforeEach(() => {
  vi.useFakeTimers();
  getUserMedia.mockReset().mockResolvedValue(stream);
  FakeRecorder.construct.mockReset();
  FakeRecorder.isTypeSupported = vi.fn(() => true);
  FakeRecorder.defaultType = "audio/mp4";
  FakeRecorder.asynchronous = false;
  track.readyState = "live";
  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  vi.stubGlobal("MediaRecorder", FakeRecorder);
});
afterEach(() => {
  captures.splice(0).forEach((recorder) => recorder.dispose());
  expect(vi.getTimerCount()).toBe(0);
  vi.clearAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers();
});

describe("voice recording lifecycle", () => {
  it("requests permission only on start and creates a compatible file on stop", async () => {
    const { recorder, onRecording, onState } = setup();
    expect(getUserMedia).not.toHaveBeenCalled();
    await recorder.start();
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
    expect(onState).toHaveBeenLastCalledWith("recording");
    recorder.stop();
    const file = onRecording.mock.calls[0][0] as File;
    expect(file.name).toBe("recording.webm");
    expect(file.type).toBe("audio/webm");
    expect(file.size).toBeGreaterThan(0);
    expect(track.stop).toHaveBeenCalledOnce();
  });
  it("waits for asynchronous final data and stop; repeated start/stop cannot discard chunks", async () => {
    FakeRecorder.asynchronous = true;
    const { recorder, onRecording, onState } = setup();
    await recorder.start();
    const media = FakeRecorder.current;
    media.data("first");
    recorder.stop(); recorder.stop(); await recorder.start();
    expect(onState).toHaveBeenLastCalledWith("stopping");
    expect(media.stopCalls).toBe(1);
    expect(getUserMedia).toHaveBeenCalledOnce();
    expect(onRecording).not.toHaveBeenCalled();
    expect(track.stop).not.toHaveBeenCalled();
    media.data("last");
    expect(onRecording).not.toHaveBeenCalled();
    media.onstop?.();
    expect(await (onRecording.mock.calls[0][0] as File).text()).toBe("firstlast");
    expect(onState).toHaveBeenLastCalledWith("idle");
    expect(track.stop).toHaveBeenCalledOnce();
    expect(media.ondataavailable).toBeNull();
    expect(media.onstop).toBeNull();
    expect(media.onerror).toBeNull();
  });
  it("bounds missing stop events and permits retry", async () => {
    FakeRecorder.asynchronous = true;
    const { recorder, onError, onRecording, onState } = setup();
    await recorder.start(); recorder.stop();
    await vi.advanceTimersByTimeAsync(FINALIZATION_TIMEOUT_MS);
    expect(onState).toHaveBeenLastCalledWith("idle");
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("could not finish"));
    expect(onRecording).not.toHaveBeenCalled();
    expect(track.stop).toHaveBeenCalledOnce();
    await recorder.start();
    expect(onState).toHaveBeenLastCalledWith("recording");
  });
  it("stops at 90 seconds", async () => {
    const { recorder, onRecording } = setup();
    await recorder.start();
    await vi.advanceTimersByTimeAsync(90_000);
    expect(onRecording).toHaveBeenCalledOnce();
    expect(track.stop).toHaveBeenCalledOnce();
  });
  it("discards oversized audio and releases the microphone", async () => {
    const { recorder, onRecording, onError } = setup();
    await recorder.start();
    FakeRecorder.current.ondataavailable?.({ data: new Blob([new Uint8Array(MAX_AUDIO_BYTES + 1)]) });
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("8 MiB"));
    expect(onRecording).not.toHaveBeenCalled();
    expect(track.stop).toHaveBeenCalledOnce();
  });
  it.each(["recording", "stopping"])("cancels during %s and ignores obsolete queued events", async (state) => {
    FakeRecorder.asynchronous = true;
    const { recorder, onRecording, onError } = setup();
    await recorder.start();
    const old = FakeRecorder.current;
    const data = old.ondataavailable;
    const stop = old.onstop;
    const error = old.onerror;
    if (state === "stopping") recorder.stop();
    recorder.cancel();
    await recorder.start();
    data?.({ data: new Blob(["late"], { type: "audio/webm" }) }); stop?.(); error?.();
    expect(onRecording).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    expect(track.stop).toHaveBeenCalledOnce();
    FakeRecorder.current.finish();
    expect(onRecording).toHaveBeenCalledOnce();
  });
  it.each(["cancel", "dispose"] as const)("releases a late permission result after %s", async (action) => {
    let resolve!: (value: unknown) => void;
    getUserMedia.mockReturnValue(new Promise((done) => { resolve = done; }));
    const { recorder, onRecording, onState } = setup();
    const pending = recorder.start();
    recorder[action]();
    onState.mockClear();
    resolve(stream); await pending;
    expect(track.stop).toHaveBeenCalledOnce();
    expect(onState).not.toHaveBeenCalled();
    expect(onRecording).not.toHaveBeenCalled();
  });
  it("bounds dismissed permission and releases a result granted after timeout", async () => {
    let resolve!: (value: unknown) => void;
    getUserMedia.mockReturnValue(new Promise((done) => { resolve = done; }));
    const { recorder, onState, onError } = setup();
    const pending = recorder.start();
    await vi.advanceTimersByTimeAsync(PERMISSION_TIMEOUT_MS);
    expect(onState).toHaveBeenLastCalledWith("idle");
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("permission was not received"));
    resolve(stream); await pending;
    expect(track.stop).toHaveBeenCalledOnce();
    expect(FakeRecorder.construct).not.toHaveBeenCalled();
  });
  it("ignores repeated starts and stops during a pending permission request", async () => {
    let resolve!: (value: unknown) => void;
    getUserMedia.mockReturnValue(new Promise((done) => { resolve = done; }));
    const { recorder, onState } = setup();
    const pending = recorder.start();
    await recorder.start(); recorder.stop();
    expect(getUserMedia).toHaveBeenCalledOnce();
    expect(onState).toHaveBeenLastCalledWith("requesting");
    resolve(stream); await pending;
    expect(onState).toHaveBeenLastCalledWith("recording");
  });
  it("preserves cancellation when a new request starts before old permission resolves", async () => {
    let resolve!: (value: unknown) => void;
    getUserMedia.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    const { recorder, onState } = setup();
    const pending = recorder.start();
    recorder.cancel(); await recorder.start(); resolve(stream); await pending;
    expect(onState).toHaveBeenLastCalledWith("recording");
    recorder.dispose();
    expect(track.stop).toHaveBeenCalledTimes(2);
  });
  it.each(["NotAllowedError", "SecurityError", "NotFoundError", "NotReadableError", "AbortError", "Error"])("handles %s permission failures safely", async (name) => {
    getUserMedia.mockRejectedValue(Object.assign(new Error("private device details"), { name }));
    const { recorder, onError } = setup();
    await recorder.start();
    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/microphone/i));
    expect(JSON.stringify(onError.mock.calls)).not.toContain("private");
  });
  it.each(["insecure", "no recorder", "no devices"])("offers upload without requesting permission when %s", async (condition) => {
    if (condition === "insecure") vi.stubGlobal("isSecureContext", false);
    if (condition === "no recorder") vi.stubGlobal("MediaRecorder", undefined);
    if (condition === "no devices") vi.stubGlobal("navigator", {});
    const { recorder, onError } = setup(); await recorder.start();
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("Upload audio"));
  });
  it("cleans up recorder errors and supports retry", async () => {
    const { recorder, onError, onRecording } = setup();
    await recorder.start(); FakeRecorder.current.onerror?.();
    expect(track.stop).toHaveBeenCalledOnce(); expect(onError).toHaveBeenCalledOnce();
    await recorder.start(); recorder.stop(); expect(onRecording).toHaveBeenCalledOnce();
  });
  it("handles construction failure and removes every track listener", async () => {
    FakeRecorder.construct.mockImplementation(() => { throw new Error("private"); });
    const remove = vi.spyOn(track, "removeEventListener");
    const { recorder, onError } = setup(); await recorder.start();
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("format"));
    expect(track.stop).toHaveBeenCalledOnce();
    expect(remove).not.toHaveBeenCalled(); remove.mockRestore();
  });
  it.each(["start", "stop"] as const)("releases the microphone when recorder.%s throws", async (operation) => {
    const failure = vi.spyOn(FakeRecorder.prototype, operation).mockImplementation(() => { throw new Error("private recorder details"); });
    try {
      const { recorder, onError, onRecording } = setup();
      await recorder.start();
      if (operation === "stop") recorder.stop();
      expect(onError).toHaveBeenCalledOnce();
      expect(JSON.stringify(onError.mock.calls)).not.toContain("private");
      expect(onRecording).not.toHaveBeenCalled();
      expect(track.stop).toHaveBeenCalledOnce();
    } finally { failure.mockRestore(); }
  });
  it("waits for already queued final events when the recorder is inactive", async () => {
    FakeRecorder.asynchronous = true;
    const { recorder, onRecording, onState } = setup();
    await recorder.start(); FakeRecorder.current.state = "inactive";
    recorder.stop();
    expect(onState).toHaveBeenLastCalledWith("stopping");
    expect(FakeRecorder.current.stopCalls).toBe(0);
    FakeRecorder.current.finish();
    expect(onRecording).toHaveBeenCalledOnce();
  });
  it("fails on disconnected microphones and removes handlers", async () => {
    const remove = vi.spyOn(track, "removeEventListener");
    const { recorder, onError, onRecording } = setup(); await recorder.start();
    track.dispatchEvent(new Event("ended"));
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("disconnected"));
    expect(track.stop).toHaveBeenCalledOnce();
    expect(onRecording).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledWith("ended", expect.any(Function)); remove.mockRestore();
  });
  it("rejects empty audio", async () => {
    FakeRecorder.asynchronous = true;
    const { recorder, onError, onRecording } = setup(); await recorder.start(); recorder.stop();
    FakeRecorder.current.onstop?.();
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("empty"));
    expect(onRecording).not.toHaveBeenCalled();
  });
});

describe("browser container negotiation", () => {
  it.each(["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"])("uses actual %s output (Chrome/Edge, Ogg and Safari cases)", async (type) => {
    FakeRecorder.isTypeSupported = vi.fn((candidate) => candidate === type);
    const { recorder, onRecording } = setup(); await recorder.start(); recorder.stop();
    const file = onRecording.mock.calls[0][0] as File;
    expect(file.type).toBe(type.split(";")[0]);
    expect(file.name).toBe(`recording.${type.includes("webm") ? "webm" : type.includes("ogg") ? "ogg" : "mp4"}`);
  });
  it.each(["missing probe", "no explicit format", "construction fallback"])("supports the default format with %s", async (condition) => {
    if (condition === "missing probe") FakeRecorder.isTypeSupported = undefined;
    if (condition === "no explicit format") FakeRecorder.isTypeSupported = () => false;
    if (condition === "construction fallback") FakeRecorder.construct.mockImplementation((_stream, options) => { if (options) throw new Error("unsupported options"); });
    const { recorder, onRecording } = setup(); await recorder.start(); recorder.stop();
    expect((onRecording.mock.calls[0][0] as File).name).toBe("recording.mp4");
  });
  it("derives type from chunks when the browser omits recorder MIME", async () => {
    FakeRecorder.asynchronous = true;
    const { recorder, onRecording } = setup(); await recorder.start();
    FakeRecorder.current.mimeType = "";
    recorder.stop(); FakeRecorder.current.data("audio", "audio/mp4"); FakeRecorder.current.onstop?.();
    expect((onRecording.mock.calls[0][0] as File).name).toBe("recording.mp4");
  });
  it.each(["audio/aac", "audio/ogg", ""])("rejects conflicting, unsupported or unknown actual output %j without relabelling", async (type) => {
    FakeRecorder.asynchronous = true;
    const { recorder, onError, onRecording } = setup(); await recorder.start(); recorder.stop();
    if (!type) FakeRecorder.current.mimeType = "";
    FakeRecorder.current.data("audio", type); FakeRecorder.current.onstop?.();
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("format"));
    expect(onRecording).not.toHaveBeenCalled();
  });
});

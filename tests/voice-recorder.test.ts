import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VoiceRecorder } from "@/features/voice/recorder";
import { MAX_AUDIO_BYTES } from "@/features/voice/validation";

class FakeRecorder {
  static isTypeSupported = vi.fn(() => true);
  static current: FakeRecorder;
  state = "inactive";
  mimeType: string;
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(_stream: unknown, options: MediaRecorderOptions) {
    this.mimeType = options.mimeType!;
    FakeRecorder.current = this;
  }
  start() { this.state = "recording"; }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["audio"], { type: this.mimeType }) });
    this.onstop?.();
  }
}
const stopTrack = vi.fn();
const stream = { getTracks: () => [{ stop: stopTrack }] };
const getUserMedia = vi.fn();
function setup() {
  const callbacks = { onState: vi.fn(), onRecording: vi.fn(), onError: vi.fn() };
  return { recorder: new VoiceRecorder(callbacks), ...callbacks };
}
beforeEach(() => {
  vi.useFakeTimers();
  getUserMedia.mockResolvedValue(stream);
  FakeRecorder.isTypeSupported.mockReturnValue(true);
  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  vi.stubGlobal("MediaRecorder", FakeRecorder);
});
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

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
    expect(file.size).toBeGreaterThan(0);
    expect(stopTrack).toHaveBeenCalledOnce();
  });
  it("stops at 90 seconds", async () => {
    const { recorder, onRecording } = setup();
    await recorder.start();
    await vi.advanceTimersByTimeAsync(90_000);
    expect(onRecording).toHaveBeenCalledOnce();
    expect(stopTrack).toHaveBeenCalledOnce();
  });
  it("discards oversized audio and releases the microphone", async () => {
    const { recorder, onRecording, onError } = setup();
    await recorder.start();
    FakeRecorder.current.ondataavailable?.({ data: new Blob([new Uint8Array(MAX_AUDIO_BYTES + 1)]) });
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("8 MiB"));
    expect(onRecording).not.toHaveBeenCalled();
    expect(stopTrack).toHaveBeenCalledOnce();
  });
  it("cancels recordings without delivering audio", async () => {
    const { recorder, onRecording } = setup();
    await recorder.start();
    recorder.cancel();
    await vi.advanceTimersByTimeAsync(90_000);
    expect(onRecording).not.toHaveBeenCalled();
    expect(stopTrack).toHaveBeenCalledOnce();
  });
  it("releases a late permission result after disposal", async () => {
    let resolve!: (value: unknown) => void;
    getUserMedia.mockReturnValue(new Promise((done) => { resolve = done; }));
    const { recorder, onRecording, onState } = setup();
    const pending = recorder.start();
    recorder.dispose();
    onState.mockClear();
    resolve(stream);
    await pending;
    expect(stopTrack).toHaveBeenCalledOnce();
    expect(onState).not.toHaveBeenCalled();
    expect(onRecording).not.toHaveBeenCalled();
  });
  it("preserves cancellation when a new request starts before old permission resolves", async () => {
    let resolve!: (value: unknown) => void;
    getUserMedia.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    const { recorder, onState } = setup();
    const pending = recorder.start();
    recorder.cancel();
    await recorder.start();
    resolve(stream);
    await pending;
    expect(onState).toHaveBeenLastCalledWith("recording");
    recorder.dispose();
    expect(stopTrack).toHaveBeenCalledTimes(2);
  });
  it("handles denied permission without exposing browser errors", async () => {
    getUserMedia.mockRejectedValue(new Error("private device details"));
    const { recorder, onError } = setup();
    await recorder.start();
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("microphone"));
    expect(JSON.stringify(onError.mock.calls)).not.toContain("private");
  });
  it("does not request permission without a supported recording format", async () => {
    FakeRecorder.isTypeSupported.mockReturnValue(false);
    const { recorder, onError } = setup();
    await recorder.start();
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalled();
  });
  it("cleans up recorder errors and supports retry", async () => {
    const { recorder, onError, onRecording } = setup();
    await recorder.start();
    FakeRecorder.current.onerror?.();
    expect(stopTrack).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledOnce();
    await recorder.start();
    recorder.stop();
    expect(onRecording).toHaveBeenCalledOnce();
  });
});

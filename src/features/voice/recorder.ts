import { MAX_AUDIO_BYTES, MAX_RECORDING_SECONDS, audioFileSchema, normalizeAudioType } from "./validation";

export type RecordingState = "idle" | "requesting" | "recording" | "stopping";
type Callbacks = {
  onState: (state: RecordingState) => void;
  onRecording: (file: File) => void;
  onError: (message: string) => void;
};
const FORMATS = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/ogg", "audio/mp4"];
const EXTENSIONS: Record<string, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "mp4" };
export const FINALIZATION_TIMEOUT_MS = 5_000;
export const PERMISSION_TIMEOUT_MS = 30_000;
const FORMAT_ERROR = "This browser could not record a supported audio format. Upload a WebM, Ogg, MP4, MP3 or WAV file, or use manual entry.";

function microphoneError(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "Microphone permission was denied or dismissed. Allow access in your browser, upload audio, or use manual entry.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No microphone is available. Connect a microphone, upload audio, or use manual entry.";
  if (name === "NotReadableError" || name === "AbortError") return "The microphone is unavailable or in use. Check the device, upload audio, or use manual entry.";
  return "Unable to access the microphone. Check permissions and browser support, upload audio, or use manual entry.";
}

// Owns one recording and all its resources. Permission prompts cannot be aborted;
// generation checks release late streams without reviving cancelled work.
export class VoiceRecorder {
  private generation = 0;
  private disposed = false;
  private state: RecordingState = "idle";
  private stream?: MediaStream;
  private recorder?: MediaRecorder;
  private timer?: ReturnType<typeof setTimeout>;
  private finalizationTimer?: ReturnType<typeof setTimeout>;
  private permissionTimer?: ReturnType<typeof setTimeout>;
  private chunks: Blob[] = [];
  private size = 0;
  private trackListeners: Array<{ track: MediaStreamTrack; listener: () => void }> = [];

  constructor(private readonly callbacks: Callbacks) {}

  async start(): Promise<void> {
    if (this.disposed || this.state !== "idle") return;
    const generation = ++this.generation;
    const current = () => generation === this.generation && !this.disposed;
    try {
      if (!globalThis.isSecureContext || !globalThis.navigator?.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        this.fail("Microphone recording needs a supported browser on HTTPS or localhost. Upload audio or use manual entry.");
        return;
      }
      this.setState("requesting");
      this.permissionTimer = setTimeout(() => {
        if (current()) this.fail("Microphone permission was not received. Retry and allow access, upload audio, or use manual entry.");
      }, PERMISSION_TIMEOUT_MS);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!current()) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      clearTimeout(this.permissionTimer);
      this.permissionTimer = undefined;
      this.stream = stream;
      // Some browsers only work with their default MIME type. Never assume that
      // the requested type is the format actually produced by the recorder.
      let recorder: MediaRecorder | undefined;
      if (typeof MediaRecorder.isTypeSupported === "function") {
        for (const mimeType of FORMATS) {
          if (!MediaRecorder.isTypeSupported(mimeType)) continue;
          try { recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 128_000 }); break; }
          catch { /* Try another supported container, then the browser default. */ }
        }
      }
      try { recorder ??= new MediaRecorder(stream); }
      catch { this.fail(FORMAT_ERROR); return; }
      this.recorder = recorder;
      const activeRecorder = recorder;
      const declaredType = normalizeAudioType(activeRecorder.mimeType || "");
      if (declaredType && !EXTENSIONS[declaredType]) { this.fail(FORMAT_ERROR); return; }
      for (const track of stream.getTracks()) {
        const listener = () => { if (current()) this.fail("The microphone disconnected. Reconnect it and record again, upload audio, or use manual entry."); };
        track.addEventListener("ended", listener);
        this.trackListeners.push({ track, listener });
        if (track.readyState === "ended") { listener(); return; }
      }
      activeRecorder.ondataavailable = (event) => {
        if (!current() || !event.data.size) return;
        this.size += event.data.size;
        if (this.size > MAX_AUDIO_BYTES) {
          this.fail("The recording exceeded 8 MiB. Record a shorter note, upload audio, or use manual entry.");
          return;
        }
        this.chunks.push(event.data);
      };
      activeRecorder.onerror = () => {
        if (current()) this.fail("Recording failed. Retry, upload audio, or use manual entry.");
      };
      activeRecorder.onstop = () => {
        if (!current()) return;
        // The browser dispatches final dataavailable before stop. Keep chunks
        // through both events, including the asynchronous stopping interval.
        const types = new Set(this.chunks.map((chunk) => normalizeAudioType(chunk.type)).filter(Boolean));
        const actualType = normalizeAudioType(activeRecorder.mimeType || "");
        if (actualType) types.add(actualType);
        const type = [...types][0];
        if (types.size !== 1 || !EXTENSIONS[type]) { this.fail(FORMAT_ERROR); return; }
        const file = new File(this.chunks, `recording.${EXTENSIONS[type]}`, { type });
        const parsed = audioFileSchema.safeParse(file);
        ++this.generation;
        this.release();
        this.setState("idle");
        if (parsed.success) this.callbacks.onRecording(parsed.data);
        else this.callbacks.onError("The recording is empty or invalid. Record again, upload audio, or use manual entry.");
      };
      activeRecorder.start(1000);
      this.setState("recording");
      this.timer = setTimeout(() => this.stop(), MAX_RECORDING_SECONDS * 1000);
    } catch (error) {
      if (current()) this.fail(microphoneError(error));
    }
  }

  stop(): void {
    if (this.state !== "recording" || !this.recorder) return;
    this.setState("stopping");
    clearTimeout(this.timer);
    this.timer = undefined;
    this.finalizationTimer = setTimeout(() => {
      this.fail("Recording could not finish. Retry, upload audio, or use manual entry.");
    }, FINALIZATION_TIMEOUT_MS);
    // state may already be inactive while the browser queues its final events.
    if (this.recorder.state !== "inactive") {
      try { this.recorder.stop(); }
      catch { this.fail("Recording could not finish. Retry, upload audio, or use manual entry."); }
    }
  }

  cancel(): void {
    ++this.generation;
    this.release();
    this.setState("idle");
  }

  dispose(): void {
    this.disposed = true;
    this.cancel();
  }

  private setState(state: RecordingState): void {
    this.state = state;
    if (!this.disposed) this.callbacks.onState(state);
  }

  private fail(message: string): void {
    this.cancel();
    if (!this.disposed) this.callbacks.onError(message);
  }

  private release(): void {
    clearTimeout(this.timer);
    clearTimeout(this.finalizationTimer);
    clearTimeout(this.permissionTimer);
    this.timer = this.finalizationTimer = this.permissionTimer = undefined;
    for (const { track, listener } of this.trackListeners) track.removeEventListener("ended", listener);
    this.trackListeners = [];
    const recorder = this.recorder;
    this.recorder = undefined;
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
      if (recorder.state !== "inactive") {
        try { recorder.stop(); } catch { /* Still release every microphone track. */ }
      }
    }
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = undefined;
    this.chunks = [];
    this.size = 0;
  }
}

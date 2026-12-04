import { MAX_AUDIO_BYTES, MAX_RECORDING_SECONDS, audioFileSchema, normalizeAudioType } from "./validation";

export type RecordingState = "idle" | "requesting" | "recording";
type Callbacks = {
  onState: (state: RecordingState) => void;
  onRecording: (file: File) => void;
  onError: (message: string) => void;
};
const FORMATS = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/ogg", "audio/mp4"];
const EXTENSIONS: Record<string, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "mp4" };

// Owns one recording and its resources. Generation checks also cover permission
// prompts, which browsers do not expose an API to abort.
export class VoiceRecorder {
  private generation = 0;
  private disposed = false;
  private state: RecordingState = "idle";
  private stream?: MediaStream;
  private recorder?: MediaRecorder;
  private timer?: ReturnType<typeof setTimeout>;
  private chunks: Blob[] = [];
  private size = 0;

  constructor(private readonly callbacks: Callbacks) {}

  async start(): Promise<void> {
    if (this.disposed || this.state !== "idle") return;
    const generation = ++this.generation;
    try {
      if (!globalThis.isSecureContext || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        throw new Error("unsupported");
      }
      const mimeType = FORMATS.find((format) => MediaRecorder.isTypeSupported(format));
      if (!mimeType) throw new Error("unsupported");
      this.setState("requesting");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (generation !== this.generation || this.disposed) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.stream = stream;
      const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 128_000 });
      this.recorder = recorder;
      recorder.ondataavailable = (event) => {
        if (generation !== this.generation || !event.data.size) return;
        this.size += event.data.size;
        if (this.size > MAX_AUDIO_BYTES) {
          this.fail("The recording exceeded 8 MiB. Record a shorter note or use manual entry.");
          return;
        }
        this.chunks.push(event.data);
      };
      recorder.onerror = () => {
        if (generation === this.generation) this.fail("Recording failed. Retry or use manual entry.");
      };
      recorder.onstop = () => {
        if (generation !== this.generation) return;
        const type = normalizeAudioType(recorder.mimeType || mimeType);
        const file = new File(this.chunks, `recording.${EXTENSIONS[type] ?? "unsupported"}`, { type });
        this.release();
        this.setState("idle");
        const parsed = audioFileSchema.safeParse(file);
        if (parsed.success) this.callbacks.onRecording(parsed.data);
        else this.callbacks.onError("The recording could not be captured. Retry or use manual entry.");
      };
      recorder.start(1000);
      this.setState("recording");
      this.timer = setTimeout(() => this.stop(), MAX_RECORDING_SECONDS * 1000);
    } catch {
      if (generation === this.generation && !this.disposed) {
        this.fail("Unable to access the microphone. Check permissions and browser support, or use manual entry.");
      }
    }
  }

  stop(): void {
    if (this.recorder?.state === "recording") {
      try { this.recorder.stop(); }
      catch { this.fail("Recording failed. Retry or use manual entry."); }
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
    this.timer = undefined;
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

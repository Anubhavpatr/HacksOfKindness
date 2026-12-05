export type PollState<T> = { data: T | null; stale: boolean; loading: boolean; lastSuccess: string | null; status: number | null };
export class PollingController<T> {
  private state: PollState<T> = { data: null, stale: false, loading: true, lastSuccess: null, status: null };
  private controller: AbortController | null = null;
  private timer?: ReturnType<typeof setInterval>;
  private generation = 0;
  private paused = false;
  private disposed = false;
  constructor(private readonly fetcher: (signal: AbortSignal) => Promise<T>, private readonly update: (state: PollState<T>) => void, private readonly visible: () => boolean) {}
  start() { void this.refresh(); this.timer = setInterval(() => void this.refresh(), 2000); }
  async refresh(): Promise<boolean> {
    if (this.disposed || this.paused || !this.visible() || this.controller) return false;
    const generation = this.generation;
    const controller = new AbortController();
    this.controller = controller;
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const data = await this.fetcher(controller.signal);
      if (generation !== this.generation || this.disposed) return false;
      this.publish(data);
      return true;
    } catch (error) {
      if (generation === this.generation && !this.disposed) {
        const status = error && typeof error === "object" && "status" in error && typeof error.status === "number" ? error.status : null;
        this.state = { ...this.state, loading: false, stale: true, status };
        this.update(this.state);
      }
      return false;
    } finally {
      clearTimeout(timer);
      if (this.controller === controller) this.controller = null;
    }
  }
  publish(data: T) {
    this.state = { data, stale: false, loading: false, lastSuccess: new Date().toISOString(), status: null };
    if (!this.disposed) this.update(this.state);
  }
  pause() { this.paused = true; this.cancel(); }
  resume() { this.paused = false; }
  cancel() { ++this.generation; this.controller?.abort(); this.controller = null; }
  dispose() { this.disposed = true; this.cancel(); clearInterval(this.timer); }
}

const MIN_INTERVAL_MS = 3 * 60 * 1000;
const MAX_INTERVAL_MS = 5 * 60 * 1000;

export interface SchedulerOptions {
  onTick: () => void;
  canTick: () => boolean;
}

export class DialogueScheduler {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private readonly opts: SchedulerOptions;

  constructor(opts: SchedulerOptions) {
    this.opts = opts;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.arm();
  }

  stop(): void {
    this.running = false;
    this.clearTimer();
  }

  reset(): void {
    if (!this.running) return;
    this.clearTimer();
    this.arm();
  }

  private arm(): void {
    this.clearTimer();
    const span = MAX_INTERVAL_MS - MIN_INTERVAL_MS;
    const delay = MIN_INTERVAL_MS + Math.floor(Math.random() * span);
    this.timer = setTimeout(() => {
      this.timer = null;
      if (!this.running) return;
      if (this.opts.canTick()) {
        this.opts.onTick();
      }
      if (this.running) this.arm();
    }, delay);
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}

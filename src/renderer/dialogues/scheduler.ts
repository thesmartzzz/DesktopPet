const BASE_MIN_INTERVAL_MS = 3 * 60 * 1000;
const BASE_MAX_INTERVAL_MS = 5 * 60 * 1000;

export interface SchedulerOptions {
  onTick: () => void;
  canTick: () => boolean;
  /** 空闲互动频率 1–10（默认 5，对应 3–5 分钟） */
  getFrequency?: () => number;
}

function computeIntervalRange(freq: number): [number, number] {
  const clamped = Math.max(1, Math.min(10, Math.round(freq || 5)));
  const factor = clamped <= 5 ? 2 - (clamped - 1) * 0.25 : 1 - (clamped - 5) * 0.133;
  return [
    Math.round(BASE_MIN_INTERVAL_MS * factor),
    Math.round(BASE_MAX_INTERVAL_MS * factor),
  ];
}

export class DialogueScheduler {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private frequency = 5;
  private readonly opts: SchedulerOptions;

  constructor(opts: SchedulerOptions) {
    this.opts = opts;
    if (opts.getFrequency) {
      this.frequency = opts.getFrequency();
    }
  }

  setFrequency(freq: number): void {
    const next = Math.max(1, Math.min(10, Math.round(freq || 5)));
    if (next === this.frequency) return;
    this.frequency = next;
    if (this.running) {
      this.clearTimer();
      this.arm();
    }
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
    const freq = this.opts.getFrequency ? this.opts.getFrequency() : this.frequency;
    const [minMs, maxMs] = computeIntervalRange(freq);
    const span = Math.max(0, maxMs - minMs);
    const delay = minMs + Math.floor(Math.random() * span);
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

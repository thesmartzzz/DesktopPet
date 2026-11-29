import type {
  ModelAdapter,
  ExpressionName,
  MotionGroup,
  AccessoryName,
} from '@shared/types/live2d';

export type PetState =
  | 'idle'
  | 'observing'
  | 'peeking'
  | 'listeningMusic'
  | 'yawning'
  | 'dragging'
  | 'typing';

export type StateReason =
  | 'init'
  | 'user'
  | 'random'
  | 'system'
  | 'timeout'
  | 'drag-start'
  | 'drag-end'
  | 'debug';

export interface StateChange {
  from: PetState;
  to: PetState;
  reason: StateReason;
  at: number;
}

const PRIORITY: Record<PetState, number> = {
  idle: 0,
  peeking: 1,
  observing: 2,
  yawning: 2,
  listeningMusic: 3,
  typing: 3,
  dragging: 10,
};

interface StateSpec {
  motion?: MotionGroup;
  expression?: ExpressionName;
  accessoriesOn?: AccessoryName[];
  accessoriesOff?: AccessoryName[];
  timeoutMs?: number;
  nextAfterTimeout?: PetState;
  loop?: boolean;
}

const SPECS: Record<PetState, StateSpec> = {
  idle: {
    motion: 'idle',
    expression: 'default',
    accessoriesOff: ['headphone', 'laptop'],
    loop: true,
  },
  observing: {
    motion: 'observe',
    expression: 'happy',
    timeoutMs: 1600,
    nextAfterTimeout: 'idle',
  },
  peeking: {
    motion: 'peekRight',
    expression: 'default',
    timeoutMs: 2200,
    nextAfterTimeout: 'idle',
  },
  listeningMusic: {
    motion: 'music',
    expression: 'happy',
    accessoriesOn: ['headphone'],
    accessoriesOff: ['laptop'],
    timeoutMs: 6000,
    nextAfterTimeout: 'idle',
  },
  yawning: {
    motion: 'yawn',
    expression: 'sleepy',
    timeoutMs: 2400,
    nextAfterTimeout: 'idle',
  },
  dragging: {
    motion: 'dragLoop',
    expression: 'dragging',
    loop: true,
  },
  typing: {
    motion: 'typingLoop',
    expression: 'typing',
    accessoriesOn: ['laptop'],
    accessoriesOff: ['headphone'],
    timeoutMs: 8000,
    nextAfterTimeout: 'idle',
  },
};

const HISTORY_LIMIT = 20;

const RANDOM_INTERVAL_MS = 120_000;
const RANDOM_CANDIDATES: PetState[] = [
  'observing',
  'listeningMusic',
  'yawning',
  'typing',
];

export interface StateMachineOptions {
  getAdapter: () => ModelAdapter | null;
  onChange?: (change: StateChange, current: PetState) => void;
}

export class PetStateMachine {
  private current: PetState = 'idle';
  private history: StateChange[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private randomTimer: ReturnType<typeof setTimeout> | null = null;
  private lastRandom: PetState | null = null;
  private paused = false;
  private readonly opts: StateMachineOptions;

  constructor(opts: StateMachineOptions) {
    this.opts = opts;
  }

  start(): void {
    this.enterState('idle', 'init');
  }

  stop(): void {
    this.clearTimer();
    this.clearRandomTimer();
  }

  getState(): PetState {
    return this.current;
  }

  getHistory(): StateChange[] {
    return [...this.history];
  }

  isPaused(): boolean {
    return this.paused;
  }

  pause(): void {
    this.paused = true;
    this.clearRandomTimer();
    const adapter = this.opts.getAdapter();
    adapter?.pause();
  }

  resume(): void {
    this.paused = false;
    const adapter = this.opts.getAdapter();
    adapter?.resume();
    if (this.current === 'idle') this.armRandomTimer();
  }

  requestState(target: PetState, reason: StateReason): boolean {
    if (this.paused && reason !== 'system' && reason !== 'debug') return false;
    if (target === this.current) return false;

    const currentPri = PRIORITY[this.current];
    const targetPri = PRIORITY[target];

    if (targetPri < currentPri) return false;

    return this.enterState(target, reason);
  }

  forceState(target: PetState, reason: StateReason): boolean {
    if (target === this.current) return false;
    return this.enterState(target, reason);
  }

  setDragging(active: boolean): void {
    if (active) {
      this.forceState('dragging', 'drag-start');
    } else if (this.current === 'dragging') {
      this.forceState('idle', 'drag-end');
    }
  }

  setPeekEdge(edge: 'left' | 'right' | 'top' | 'bottom' | null): void {
    const adapter = this.opts.getAdapter();
    if (!adapter) return;
    if (edge === 'left') {
      adapter.setBodyDirection('right');
    } else if (edge === 'right') {
      adapter.setBodyDirection('left');
    } else {
      adapter.setBodyDirection('front');
    }
  }

  private enterState(target: PetState, reason: StateReason): boolean {
    const prev = this.current;
    this.clearTimer();
    this.clearRandomTimer();

    const adapter = this.opts.getAdapter();
    if (adapter) {
      const spec = SPECS[target];
      if (spec.expression) adapter.setExpression(spec.expression);
      if (spec.accessoriesOn) {
        for (const acc of spec.accessoriesOn) adapter.setAccessoryVisible(acc, true);
      }
      if (spec.accessoriesOff) {
        for (const acc of spec.accessoriesOff) adapter.setAccessoryVisible(acc, false);
      }
      if (spec.motion) void adapter.playMotion(spec.motion);
    }

    this.current = target;

    const change: StateChange = { from: prev, to: target, reason, at: Date.now() };
    this.history.push(change);
    if (this.history.length > HISTORY_LIMIT) this.history.shift();
    this.opts.onChange?.(change, target);

    const spec = SPECS[target];
    if (spec.timeoutMs && spec.nextAfterTimeout) {
      const next = spec.nextAfterTimeout;
      this.timer = setTimeout(() => {
        if (this.current === target) {
          this.enterState(next, 'timeout');
        }
      }, spec.timeoutMs);
    }

    if (target === 'idle' && !this.paused) {
      this.armRandomTimer();
    }

    return true;
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private clearRandomTimer(): void {
    if (this.randomTimer) {
      clearTimeout(this.randomTimer);
      this.randomTimer = null;
    }
  }

  private armRandomTimer(): void {
    this.clearRandomTimer();
    this.randomTimer = setTimeout(() => {
      this.randomTimer = null;
      if (this.paused) return;
      if (this.current !== 'idle') return;
      const pick = this.pickRandomState();
      if (!pick) return;
      this.lastRandom = pick;
      this.enterState(pick, 'random');
    }, RANDOM_INTERVAL_MS);
  }

  private pickRandomState(): PetState | null {
    const pool = RANDOM_CANDIDATES.filter((s) => s !== this.lastRandom);
    const candidates = pool.length > 0 ? pool : RANDOM_CANDIDATES;
    const idx = Math.floor(Math.random() * candidates.length);
    return candidates[idx] ?? null;
  }
}

export const ALL_STATES: PetState[] = [
  'idle',
  'observing',
  'peeking',
  'listeningMusic',
  'yawning',
  'dragging',
  'typing',
];

import type {
  ModelAdapter,
  ExpressionName,
  MotionGroup,
  AccessoryName,
} from '@shared/types/live2d';
import { PET_STATES, type PetState, type SideHideSide } from '@shared/types/index.js';

export { PET_STATES, type PetState };

export type StateReason =
  | 'init'
  | 'user'
  | 'random'
  | 'chain'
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
  walking: 2,
  thinking: 2,
  stretching: 2,
  yawning: 2,
  listeningMusic: 3,
  typing: 3,
  sleeping: 3,
  sideHiding: 4,
  observing: 5,
  happy: 6,
  dragging: 10,
};

interface StateSpec {
  motion?: MotionGroup;
  expression?: ExpressionName;
  accessoriesOn?: AccessoryName[];
  accessoriesOff?: AccessoryName[];
  /** 持续时间 [minMs, maxMs]，不设表示持久态（loop） */
  durationRangeMs?: [number, number];
  /** 独立冷却时间（ms），随机/自主触发时检查 */
  cooldownMs: number;
  nextAfterTimeout?: PetState;
  /** 超时后可选行为链判定，返回下一状态则走 'chain' 流转 */
  resolveChainNext?: (now: Date) => PetState | null;
  loop?: boolean;
}

const SPECS: Record<PetState, StateSpec> = {
  idle: {
    motion: 'idle',
    expression: 'default',
    accessoriesOff: ['headphone', 'laptop'],
    cooldownMs: 0,
    loop: true,
  },
  observing: {
    motion: 'observe',
    expression: 'happy',
    accessoriesOff: ['headphone', 'laptop'],
    durationRangeMs: [1800, 2200],
    cooldownMs: 1200,
    nextAfterTimeout: 'idle',
  },
  happy: {
    motion: 'observe',
    expression: 'happy',
    accessoriesOff: ['headphone', 'laptop'],
    durationRangeMs: [2100, 2500],
    cooldownMs: 8_000,
    nextAfterTimeout: 'idle',
  },
  peeking: {
    motion: 'peekRight',
    expression: 'default',
    accessoriesOff: ['headphone', 'laptop'],
    durationRangeMs: [2200, 2800],
    cooldownMs: 30_000,
    nextAfterTimeout: 'idle',
  },
  sideHiding: {
    motion: 'peekRight',
    expression: 'default',
    accessoriesOff: ['headphone', 'laptop'],
    cooldownMs: 60_000,
    loop: true,
  },
  walking: {
    motion: 'idle',
    expression: 'default',
    accessoriesOff: ['headphone', 'laptop'],
    // 行走时长主要由 WalkController 控制，这里保留兜底超时避免悬挂
    durationRangeMs: [9500, 11000],
    cooldownMs: 35_000,
    nextAfterTimeout: 'idle',
  },
  listeningMusic: {
    motion: 'music',
    expression: 'happy',
    accessoriesOn: ['headphone'],
    accessoriesOff: ['laptop'],
    durationRangeMs: [7000, 11000],
    cooldownMs: 60_000,
    nextAfterTimeout: 'idle',
  },
  typing: {
    motion: 'typingLoop',
    expression: 'typing',
    accessoriesOn: ['laptop'],
    accessoriesOff: ['headphone'],
    // 实时键盘联动驱动：停止敲击 2.0s 后平滑回 idle，连续敲键时由 keepAlive 持续续期不断开
    durationRangeMs: [2000, 2000],
    cooldownMs: 0,
    nextAfterTimeout: 'idle',
  },
  thinking: {
    motion: 'idle',
    expression: 'default',
    accessoriesOff: ['headphone', 'laptop'],
    durationRangeMs: [4500, 6500],
    cooldownMs: 40_000,
    nextAfterTimeout: 'idle',
  },
  stretching: {
    motion: 'yawn',
    expression: 'happy',
    accessoriesOff: ['headphone', 'laptop'],
    durationRangeMs: [3000, 3500],
    cooldownMs: 50_000,
    nextAfterTimeout: 'idle',
  },
  yawning: {
    motion: 'yawn',
    expression: 'sleepy',
    accessoriesOff: ['headphone', 'laptop'],
    durationRangeMs: [2500, 2900],
    cooldownMs: 55_000,
    nextAfterTimeout: 'idle',
    resolveChainNext: (now) => {
      const hour = now.getHours();
      const isNight = hour >= 22 || hour < 6;
      const prob = isNight ? 0.5 : 0.22;
      return Math.random() < prob ? 'sleeping' : null;
    },
  },
  sleeping: {
    motion: 'yawn',
    expression: 'sleepy',
    accessoriesOff: ['headphone', 'laptop'],
    durationRangeMs: [15000, 26000],
    cooldownMs: 120_000,
    nextAfterTimeout: 'idle',
  },
  dragging: {
    motion: 'dragLoop',
    expression: 'dragging',
    accessoriesOff: ['headphone', 'laptop'],
    cooldownMs: 0,
    loop: true,
  },
};

const HISTORY_LIMIT = 24;

export interface StateMachineOptions {
  getAdapter: () => ModelAdapter | null;
  onChange?: (change: StateChange, current: PetState) => void;
  /** 允许在进入某个状态前拦截（如锁定状态下阻止 walking） */
  canEnter?: (target: PetState, reason: StateReason) => boolean;
}

export class PetStateMachine {
  private current: PetState = 'idle';
  private enteredAt = Date.now();
  private history: StateChange[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private cooldownUntil = new Map<PetState, number>();
  private paused = false;
  private peekSide: SideHideSide = null;
  private debugInfoProvider: (() => { nextRandomInMs?: number; recentRandom?: PetState[] }) | null =
    null;
  private readonly opts: StateMachineOptions;

  constructor(opts: StateMachineOptions) {
    this.opts = opts;
  }

  start(): void {
    this.enterState('idle', 'init');
  }

  stop(): void {
    this.clearTimer();
  }

  getState(): PetState {
    return this.current;
  }

  getStateEnteredAt(): number {
    return this.enteredAt;
  }

  getPriority(state: PetState = this.current): number {
    return PRIORITY[state];
  }

  getHistory(): StateChange[] {
    return [...this.history];
  }

  isPaused(): boolean {
    return this.paused;
  }

  pause(): void {
    this.paused = true;
    this.clearTimer();
    const adapter = this.opts.getAdapter();
    adapter?.pause();
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    const adapter = this.opts.getAdapter();
    adapter?.resume();
    // 恢复后若仍停留在定时状态，重挂超时返回，避免卡死
    if (this.current !== 'idle' && this.current !== 'dragging' && this.current !== 'sideHiding') {
      this.armTimeout(this.current);
    }
  }

  isOnCooldown(state: PetState, now = Date.now()): boolean {
    const until = this.cooldownUntil.get(state) ?? 0;
    return now < until;
  }

  getCooldownRemainingMs(state: PetState, now = Date.now()): number {
    const until = this.cooldownUntil.get(state) ?? 0;
    return Math.max(0, until - now);
  }

  getCooldowns(now = Date.now()): Partial<Record<PetState, number>> {
    const out: Partial<Record<PetState, number>> = {};
    for (const [state, until] of this.cooldownUntil.entries()) {
      const rem = until - now;
      if (rem > 0) out[state] = rem;
    }
    return out;
  }

  setDebugInfoProvider(
    provider: (() => { nextRandomInMs?: number; recentRandom?: PetState[] }) | null,
  ): void {
    this.debugInfoProvider = provider;
  }

  getDebugInfo(): {
    paused: boolean;
    nextRandomInMs?: number;
    recentRandom?: PetState[];
  } {
    const extra = this.debugInfoProvider?.() ?? {};
    return {
      paused: this.paused,
      ...extra,
    };
  }

  requestState(target: PetState, reason: StateReason): boolean {
    if (this.paused && reason !== 'system' && reason !== 'debug') return false;
    if (target === this.current) return false;
    if (this.opts.canEnter && !this.opts.canEnter(target, reason)) return false;

    const currentPri = PRIORITY[this.current];
    const targetPri = PRIORITY[target];
    if (targetPri < currentPri) return false;

    if (reason === 'random' && this.isOnCooldown(target)) {
      return false;
    }

    return this.enterState(target, reason);
  }

  forceState(target: PetState, reason: StateReason): boolean {
    if (this.paused && reason !== 'system' && reason !== 'debug' && reason !== 'drag-start' && reason !== 'drag-end') {
      return false;
    }
    if (target === this.current) return false;
    if (reason !== 'debug' && this.opts.canEnter && !this.opts.canEnter(target, reason)) {
      return false;
    }
    return this.enterState(target, reason);
  }

  /** 若当前已处于目标定时状态（如实时 typing），重置其超时回收定时器，确保连续输入绝不中途断开 */
  keepAlive(state: PetState): boolean {
    if (this.paused || this.current !== state) return false;
    this.clearTimer();
    this.armTimeout(state);
    return true;
  }

  setDragging(active: boolean): void {
    if (active) {
      this.forceState('dragging', 'drag-start');
    } else if (this.current === 'dragging') {
      this.forceState('idle', 'drag-end');
    }
  }

  setPeekEdge(edge: 'left' | 'right' | 'top' | 'bottom' | null): void {
    this.peekSide = edge === 'left' || edge === 'right' ? edge : null;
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
    const now = Date.now();
    const prev = this.current;
    this.clearTimer();

    // 离开非 idle 状态时记录其冷却（按进入/离开综合确保不会紧接着复发）
    const prevSpec = SPECS[prev];
    if (prev !== 'idle' && prevSpec.cooldownMs > 0) {
      this.cooldownUntil.set(prev, Math.max(this.cooldownUntil.get(prev) ?? 0, now + prevSpec.cooldownMs));
    }

    const spec = SPECS[target];
    if (target !== 'idle' && spec.cooldownMs > 0 && reason !== 'debug') {
      this.cooldownUntil.set(target, now + spec.cooldownMs);
    }

    const adapter = this.opts.getAdapter();
    if (adapter) {
      if (spec.expression) adapter.setExpression(spec.expression);
      if (spec.accessoriesOn) {
        for (const acc of spec.accessoriesOn) adapter.setAccessoryVisible(acc, true);
      }
      if (spec.accessoriesOff) {
        for (const acc of spec.accessoriesOff) adapter.setAccessoryVisible(acc, false);
      }
      let motion = spec.motion;
      if ((target === 'peeking' || target === 'sideHiding') && this.peekSide) {
        motion = this.peekSide === 'left' ? 'peekLeft' : 'peekRight';
      }
      if (motion) void adapter.playMotion(motion);
    }

    this.current = target;
    this.enteredAt = now;

    const change: StateChange = { from: prev, to: target, reason, at: now };
    this.history.push(change);
    if (this.history.length > HISTORY_LIMIT) this.history.shift();
    this.opts.onChange?.(change, target);

    if (!this.paused) {
      this.armTimeout(target);
    }

    return true;
  }

  private armTimeout(target: PetState): void {
    const spec = SPECS[target];
    if (!spec.durationRangeMs || !spec.nextAfterTimeout) return;
    const [minMs, maxMs] = spec.durationRangeMs;
    const duration =
      maxMs > minMs ? minMs + Math.floor(Math.random() * (maxMs - minMs)) : minMs;
    const fallbackNext = spec.nextAfterTimeout;
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.current !== target || this.paused) return;
      const chained = spec.resolveChainNext?.(new Date()) ?? null;
      if (
        chained &&
        !this.isOnCooldown(chained) &&
        (!this.opts.canEnter || this.opts.canEnter(chained, 'chain'))
      ) {
        this.enterState(chained, 'chain');
        return;
      }
      this.enterState(fallbackNext, 'timeout');
    }, duration);
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}

export const ALL_STATES: PetState[] = [...PET_STATES];

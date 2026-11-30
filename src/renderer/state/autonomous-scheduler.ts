import type { AppConfig, PetState } from '@shared/types/index.js';
import type { PetStateMachine } from './pet-state-machine';

export interface AutonomousSchedulerOptions {
  getConfig: () => AppConfig | null;
  getMachine: () => PetStateMachine | null;
  canAct: () => boolean;
  isSideHidden: () => boolean;
  /** 选中并执行自主状态（可触发 walking / sideHiding 等特殊流程） */
  onTriggerAutonomousState: (state: PetState) => void;
  /** 空闲纯闲聊冒泡 */
  onTriggerIdleDialogue: () => void;
  /** 自主进入侧边隐藏较长时间后自动滑回桌面 */
  onAutoRevealSideHide: () => void;
}

export interface AutonomousStatus {
  running: boolean;
  frequency: number;
  nextActionAt: number | null;
  nextDialogueAt: number | null;
  recentRandom: PetState[];
}

const RECENT_LIMIT = 2;
const SIDE_HIDE_AUTO_RETURN_MIN_MS = 90_000;
const SIDE_HIDE_AUTO_RETURN_MAX_MS = 160_000;
const SLEEP_INACTIVITY_MS = 8 * 60 * 1000;

interface WeightedCandidate {
  state: PetState;
  weight: number;
}

function clampFrequency(freq: number | undefined): number {
  if (typeof freq !== 'number' || Number.isNaN(freq)) return 5;
  return Math.max(1, Math.min(10, Math.round(freq)));
}

/**
 * 将 settings.interactionFrequency (1..10, 默认 5) 映射为动作触发随机区间：
 *   freq=1 -> 90–150s（静谧陪伴）
 *   freq=5 -> ~28–55s（标准活泼）
 *   freq=10 -> 10–22s（高活跃）
 */
function actionIntervalRangeMs(freq: number): [number, number] {
  const t = (clampFrequency(freq) - 1) / 9;
  const minSec = 88 * Math.pow(10 / 88, t);
  const maxSec = 148 * Math.pow(22 / 148, t);
  return [Math.round(minSec * 1000), Math.round(maxSec * 1000)];
}

/**
 * 映射为纯闲聊冒泡区间（默认 freq=5 严格对应 PRODUCT_SPEC.md §10.1 的 3–5 分钟）：
 *   freq=1 -> 6–10min
 *   freq=5 -> 3–5min
 *   freq=10 -> 1–1.7min
 */
function dialogueIntervalRangeMs(freq: number): [number, number] {
  const f = clampFrequency(freq);
  const factor = f <= 5 ? 2 - (f - 1) * 0.25 : 1 - (f - 5) * 0.133;
  const minMs = Math.round(3 * 60 * 1000 * factor);
  const maxMs = Math.round(5 * 60 * 1000 * factor);
  return [minMs, maxMs];
}

function randomInRange(minMs: number, maxMs: number): number {
  if (maxMs <= minMs) return minMs;
  return minMs + Math.floor(Math.random() * (maxMs - minMs));
}

function timeOfDayWeights(now: Date): WeightedCandidate[] {
  const hour = now.getHours();
  if (hour >= 22 || hour < 6) {
    // 深夜：更爱打哈欠、打盹与轻听歌
    return [
      { state: 'yawning', weight: 28 },
      { state: 'sleeping', weight: 22 },
      { state: 'listeningMusic', weight: 14 },
      { state: 'thinking', weight: 10 },
      { state: 'typing', weight: 10 },
      { state: 'stretching', weight: 8 },
      { state: 'walking', weight: 6 },
      { state: 'sideHiding', weight: 5 },
      { state: 'peeking', weight: 4 },
    ];
  }
  if (hour >= 6 && hour < 9) {
    // 清晨：伸懒腰、走走、打哈欠、开始敲代码
    return [
      { state: 'stretching', weight: 22 },
      { state: 'walking', weight: 18 },
      { state: 'yawning', weight: 16 },
      { state: 'typing', weight: 16 },
      { state: 'listeningMusic', weight: 14 },
      { state: 'thinking', weight: 10 },
      { state: 'peeking', weight: 7 },
      { state: 'sideHiding', weight: 5 },
    ];
  }
  if (hour >= 18) {
    // 傍晚：听歌、散步、伸懒腰、敲代码
    return [
      { state: 'listeningMusic', weight: 24 },
      { state: 'walking', weight: 20 },
      { state: 'typing', weight: 16 },
      { state: 'stretching', weight: 14 },
      { state: 'thinking', weight: 12 },
      { state: 'yawning', weight: 10 },
      { state: 'sideHiding', weight: 6 },
      { state: 'peeking', weight: 6 },
    ];
  }
  // 工作日间（09:00–18:00）：敲键盘、散步、思考、听歌
  return [
    { state: 'typing', weight: 26 },
    { state: 'walking', weight: 20 },
    { state: 'thinking', weight: 18 },
    { state: 'listeningMusic', weight: 15 },
    { state: 'stretching', weight: 12 },
    { state: 'yawning', weight: 7 },
    { state: 'peeking', weight: 6 },
    { state: 'sideHiding', weight: 5 },
  ];
}

/**
 * 统一自主行为与空闲台词调度器。
 * - 响应 interactionFrequency / autoRandomActions / autoWalk / sideHideOnEdge
 * - 时段加权 + 每状态独立冷却 + 最近 2 次防连复
 * - 用户交互后重置空闲计时（PRODUCT_SPEC.md §10.1）
 */
export class AutonomousBehaviorScheduler {
  private readonly opts: AutonomousSchedulerOptions;
  private running = false;
  private actionTimer: ReturnType<typeof setTimeout> | null = null;
  private dialogueTimer: ReturnType<typeof setTimeout> | null = null;
  private sideHideReturnTimer: ReturnType<typeof setTimeout> | null = null;
  private nextActionAt: number | null = null;
  private nextDialogueAt: number | null = null;
  private recentRandom: PetState[] = [];
  private lastUserInteractionAt = Date.now();
  private lastFrequency = 5;

  constructor(opts: AutonomousSchedulerOptions) {
    this.opts = opts;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastFrequency = clampFrequency(this.opts.getConfig()?.settings.interactionFrequency);
    this.armActionTimer();
    this.armDialogueTimer();
  }

  stop(): void {
    this.running = false;
    this.clearActionTimer();
    this.clearDialogueTimer();
    this.clearSideHideReturnTimer();
  }

  /** 用户发生点击/拖拽等交互时重置空闲计时 */
  notifyUserInteraction(): void {
    this.lastUserInteractionAt = Date.now();
    this.clearSideHideReturnTimer();
    if (!this.running) return;
    this.armActionTimer();
    this.armDialogueTimer();
  }

  /** 配置中的频率变更时重新计算计时器 */
  onConfigUpdated(cfg: AppConfig): void {
    const nextFreq = clampFrequency(cfg.settings.interactionFrequency);
    if (nextFreq !== this.lastFrequency) {
      this.lastFrequency = nextFreq;
      if (this.running) {
        this.armActionTimer();
        this.armDialogueTimer();
      }
    }
  }

  /** 自主进入侧边隐藏后预约自动滑回桌面；用户手动隐藏可选择不调用 */
  scheduleAutoRevealFromSideHide(): void {
    this.clearSideHideReturnTimer();
    if (!this.running) return;
    const delay = randomInRange(SIDE_HIDE_AUTO_RETURN_MIN_MS, SIDE_HIDE_AUTO_RETURN_MAX_MS);
    this.sideHideReturnTimer = setTimeout(() => {
      this.sideHideReturnTimer = null;
      if (!this.running) return;
      if (!this.opts.canAct()) return;
      if (!this.opts.isSideHidden()) return;
      this.opts.onAutoRevealSideHide();
    }, delay);
  }

  cancelAutoRevealFromSideHide(): void {
    this.clearSideHideReturnTimer();
  }

  getStatus(): AutonomousStatus {
    return {
      running: this.running,
      frequency: this.lastFrequency,
      nextActionAt: this.nextActionAt,
      nextDialogueAt: this.nextDialogueAt,
      recentRandom: [...this.recentRandom],
    };
  }

  private armActionTimer(): void {
    this.clearActionTimer();
    const freq = clampFrequency(this.opts.getConfig()?.settings.interactionFrequency);
    const [minMs, maxMs] = actionIntervalRangeMs(freq);
    const delay = randomInRange(minMs, maxMs);
    this.nextActionAt = Date.now() + delay;
    this.actionTimer = setTimeout(() => {
      this.actionTimer = null;
      this.nextActionAt = null;
      if (!this.running) return;
      this.tryRunAutonomousAction();
      if (this.running) this.armActionTimer();
    }, delay);
  }

  private armDialogueTimer(): void {
    this.clearDialogueTimer();
    const freq = clampFrequency(this.opts.getConfig()?.settings.interactionFrequency);
    const [minMs, maxMs] = dialogueIntervalRangeMs(freq);
    const delay = randomInRange(minMs, maxMs);
    this.nextDialogueAt = Date.now() + delay;
    this.dialogueTimer = setTimeout(() => {
      this.dialogueTimer = null;
      this.nextDialogueAt = null;
      if (!this.running) return;
      const machine = this.opts.getMachine();
      if (this.opts.canAct() && machine?.getState() === 'idle' && !this.opts.isSideHidden()) {
        this.opts.onTriggerIdleDialogue();
      }
      if (this.running) this.armDialogueTimer();
    }, delay);
  }

  private tryRunAutonomousAction(): void {
    const cfg = this.opts.getConfig();
    const machine = this.opts.getMachine();
    if (!cfg || !machine) return;
    if (!cfg.settings.autoRandomActions) return;
    if (!this.opts.canAct()) return;
    if (this.opts.isSideHidden()) return;
    if (machine.getState() !== 'idle') return;

    const picked = this.pickCandidate(cfg, machine);
    if (!picked) return;

    this.recordRecent(picked);
    this.opts.onTriggerAutonomousState(picked);
  }

  private pickCandidate(cfg: AppConfig, machine: PetStateMachine): PetState | null {
    const now = new Date();
    const nowMs = now.getTime();
    const hour = now.getHours();
    const isNight = hour >= 22 || hour < 6;
    const inactiveLongEnough = nowMs - this.lastUserInteractionAt >= SLEEP_INACTIVITY_MS;

    const basePool = timeOfDayWeights(now).filter((item) => {
      if (machine.isOnCooldown(item.state, nowMs)) return false;
      if (item.state === 'walking' && (!cfg.settings.autoWalk || cfg.window.locked)) return false;
      if (item.state === 'sideHiding' && (!cfg.settings.sideHideOnEdge || cfg.window.locked)) {
        return false;
      }
      if (item.state === 'sleeping' && !isNight && !inactiveLongEnough) return false;
      return true;
    });

    if (basePool.length === 0) return null;

    // 优先过滤最近 2 次随机动作，若全部被过滤则退化为过滤最近 1 次，最后全量保底
    let filtered = basePool.filter((c) => !this.recentRandom.includes(c.state));
    if (filtered.length === 0 && this.recentRandom.length > 0) {
      const last = this.recentRandom[this.recentRandom.length - 1];
      filtered = basePool.filter((c) => c.state !== last);
    }
    const pool = filtered.length > 0 ? filtered : basePool;

    const total = pool.reduce((sum, c) => sum + c.weight, 0);
    if (total <= 0) return null;
    let roll = Math.random() * total;
    for (const c of pool) {
      roll -= c.weight;
      if (roll <= 0) return c.state;
    }
    return pool[pool.length - 1]?.state ?? null;
  }

  private recordRecent(state: PetState): void {
    this.recentRandom.push(state);
    if (this.recentRandom.length > RECENT_LIMIT) {
      this.recentRandom.shift();
    }
  }

  private clearActionTimer(): void {
    if (this.actionTimer) {
      clearTimeout(this.actionTimer);
      this.actionTimer = null;
    }
    this.nextActionAt = null;
  }

  private clearDialogueTimer(): void {
    if (this.dialogueTimer) {
      clearTimeout(this.dialogueTimer);
      this.dialogueTimer = null;
    }
    this.nextDialogueAt = null;
  }

  private clearSideHideReturnTimer(): void {
    if (this.sideHideReturnTimer) {
      clearTimeout(this.sideHideReturnTimer);
      this.sideHideReturnTimer = null;
    }
  }
}

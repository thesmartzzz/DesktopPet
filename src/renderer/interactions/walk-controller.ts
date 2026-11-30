import type { AppConfig, WindowMoveStepResult } from '@shared/types/index.js';
import type { WalkDirection } from '../render/pet-props-svg';
import { petRenderConfig } from '../render/config';

export interface WalkControllerOptions {
  getConfig: () => AppConfig | null;
  canContinue: () => boolean;
  onDirectionChange?: (dir: WalkDirection) => void;
  /** 走到屏幕左/右外边缘并触发顺势侧边隐藏时回调 */
  onRequestSideHide?: (side: 'left' | 'right') => void;
  /** 行走自然结束或被系统拒绝中断时回调 */
  onFinish?: (reason: 'completed' | 'aborted' | 'side-hide') => void;
}

export interface WalkStartOptions {
  direction?: WalkDirection;
  durationMs?: number;
}

const MIN_STEP_INTERVAL_MS = 20;
const DEFAULT_MIN_DURATION_MS = 4500;
const DEFAULT_MAX_DURATION_MS = 9000;
const BASE_SPEED_PX_PER_SEC = 84;
const SIDE_HIDE_PROB_ON_OUTER_EDGE = 0.35;

/**
 * 屏幕行走控制器：
 * - 通过 rAF（节流 ≥20ms）调用 window.xxl.moveStep 平滑沿屏幕工作区底部漫步
 * - 采用与 4 帧步行精灵同频（1.75Hz）的步态脉动速度曲线：迈步推蹬轻加速、落地支撑微减速，告别机械匀速滑行
 * - 严格世代守卫（generation + inFlightGen），防止 stop→start 间旧在途 IPC 串扰
 * - 抵外边缘时若开启 sideHideOnEdge，35% 概率顺势进入 sideHiding，否则掉头继续或停下
 */
export class WalkController {
  private readonly opts: WalkControllerOptions;
  private active = false;
  private rafId: number | null = null;
  private generation = 0;
  private inFlightGen: number | null = null;
  private direction: WalkDirection = 'right';
  private startedAt = 0;
  private endAt = 0;
  private lastTickAt = 0;
  private lastSendAt = 0;
  private fracX = 0;
  private speedPxPerSec = BASE_SPEED_PX_PER_SEC;
  private edgeTurnCount = 0;

  constructor(opts: WalkControllerOptions) {
    this.opts = opts;
  }

  isWalking(): boolean {
    return this.active;
  }

  getDirection(): WalkDirection {
    return this.direction;
  }

  start(startOpts: WalkStartOptions = {}): boolean {
    if (this.active) return true;
    const cfg = this.opts.getConfig();
    if (!cfg || cfg.window.locked || cfg.window.sideHidden) return false;
    if (!this.opts.canContinue()) return false;

    const now = performance.now();
    const duration =
      startOpts.durationMs ??
      DEFAULT_MIN_DURATION_MS +
        Math.floor(Math.random() * (DEFAULT_MAX_DURATION_MS - DEFAULT_MIN_DURATION_MS));

    let initialDir: WalkDirection;
    if (startOpts.direction) {
      initialDir = startOpts.direction;
    } else if (cfg.window.edge === 'left') {
      initialDir = 'right';
    } else if (cfg.window.edge === 'right') {
      initialDir = 'left';
    } else {
      initialDir = Math.random() < 0.5 ? 'left' : 'right';
    }

    this.generation += 1;
    this.inFlightGen = null;
    this.active = true;
    this.direction = initialDir;
    this.startedAt = now;
    this.endAt = now + duration;
    this.lastTickAt = now;
    this.lastSendAt = 0;
    this.fracX = 0;
    this.edgeTurnCount = 0;
    const scale = cfg.window.scale || 1;
    this.speedPxPerSec = BASE_SPEED_PX_PER_SEC * (0.9 + Math.random() * 0.2) * Math.sqrt(scale);

    this.opts.onDirectionChange?.(this.direction);
    this.scheduleFrame();
    return true;
  }

  /** 立即中断行走（拖拽/单击/锁定/暂停/全屏/休眠） */
  stop(commit = true): void {
    if (!this.active) return;
    this.generation += 1;
    this.inFlightGen = null;
    this.active = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.fracX = 0;
    if (commit) {
      void window.xxl.commitPosition().catch(() => void 0);
    }
  }

  private scheduleFrame(): void {
    if (!this.active || this.rafId !== null) return;
    this.rafId = requestAnimationFrame((now) => {
      this.rafId = null;
      this.tick(now);
    });
  }

  private tick(now: number): void {
    if (!this.active) return;

    if (!this.opts.canContinue()) {
      this.finish('aborted', true);
      return;
    }

    if (now >= this.endAt) {
      this.finish('completed', true);
      return;
    }

    const dt = Math.min(0.08, Math.max(0, (now - this.lastTickAt) / 1000));
    this.lastTickAt = now;

    // 步态脉动速度曲线：与 walk_0~walk_3 (1.75Hz 两步周期) 严格同步
    // 每步包含一次推蹬加速（walk_0/walk_2 → 1.24x）与落地支撑缓冲（walk_1/walk_3 → 0.76x）
    const elapsedSec = (now - this.startedAt) / 1000;
    const stepPulseRad = elapsedSec * petRenderConfig.timing.walkCycleHz * Math.PI * 4;
    const strideMod = 1.0 + 0.24 * Math.cos(stepPulseRad);
    const dirSign = this.direction === 'right' ? 1 : -1;
    this.fracX += dirSign * this.speedPxPerSec * strideMod * dt;

    if (this.inFlightGen !== this.generation && now - this.lastSendAt >= MIN_STEP_INTERVAL_MS) {
      const stepX = Math.trunc(this.fracX);
      if (stepX !== 0) {
        this.fracX -= stepX;
        this.lastSendAt = now;
        this.dispatchStep(stepX);
      }
    }

    if (this.active) {
      this.scheduleFrame();
    }
  }

  private dispatchStep(dx: number): void {
    const cfg = this.opts.getConfig();
    if (!cfg) return;

    const gen = this.generation;
    this.inFlightGen = gen;
    void window.xxl
      .moveStep({
        dx,
        dy: 0,
        mode: 'workAreaBottom',
        allowCrossDisplay: cfg.settings.walkCrossDisplay,
      })
      .then((res) => {
        if (this.inFlightGen === gen) this.inFlightGen = null;
        if (gen !== this.generation || !this.active) return;
        this.handleStepResult(res);
      })
      .catch((err) => {
        if (this.inFlightGen === gen) this.inFlightGen = null;
        if (gen !== this.generation || !this.active) return;
        console.warn('[walk-controller] moveStep failed:', err);
        this.finish('aborted', false);
      });
  }

  private handleStepResult(res: WindowMoveStepResult): void {
    if (!res.ok) {
      if (res.reason === 'throttled') return;
      this.finish('aborted', false);
      return;
    }

    const hitHorizontal = res.hitEdge === 'left' || res.hitEdge === 'right';
    if (!hitHorizontal) return;

    const edge = res.hitEdge as 'left' | 'right';
    if (
      (edge === 'left' && this.direction !== 'left') ||
      (edge === 'right' && this.direction !== 'right')
    ) {
      return;
    }

    const cfg = this.opts.getConfig();
    const canSideHide = Boolean(cfg?.settings.sideHideOnEdge && !cfg?.window.locked);
    if (canSideHide && res.isOuterEdge && Math.random() < SIDE_HIDE_PROB_ON_OUTER_EDGE) {
      this.generation += 1;
      this.inFlightGen = null;
      this.active = false;
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.fracX = 0;
      void window.xxl
        .commitPosition()
        .catch(() => void 0)
        .finally(() => {
          this.opts.onFinish?.('side-hide');
          this.opts.onRequestSideHide?.(edge);
        });
      return;
    }

    const now = performance.now();
    const progress = (now - this.startedAt) / Math.max(1, this.endAt - this.startedAt);
    if (progress < 0.72 && this.edgeTurnCount < 2) {
      this.edgeTurnCount += 1;
      this.direction = edge === 'left' ? 'right' : 'left';
      this.fracX = 0;
      this.opts.onDirectionChange?.(this.direction);
    } else {
      this.finish('completed', true);
    }
  }

  private finish(reason: 'completed' | 'aborted', commit: boolean): void {
    if (!this.active) return;
    this.generation += 1;
    this.inFlightGen = null;
    this.active = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.fracX = 0;
    if (commit) {
      void window.xxl.commitPosition().catch(() => void 0);
    }
    this.opts.onFinish?.(reason);
  }
}

import type { PetState } from '../state/pet-state-machine';
import { petRenderConfig } from '../render/config';

/**
 * 连续姿态：叠加在基础精灵图上的位移 / 旋转 / 缩放。
 * 位移以"参考高度 480px"为单位，渲染器按实际显示尺寸换算。
 */
export interface SpritePose {
  offsetX: number;
  offsetY: number;
  rotationDeg: number;
  scaleX: number;
  scaleY: number;
}

export const NEUTRAL_POSE: Readonly<SpritePose> = Object.freeze({
  offsetX: 0,
  offsetY: 0,
  rotationDeg: 0,
  scaleX: 1,
  scaleY: 1,
});

type Channels = {
  x: number;
  y: number;
  rot: number;
  sx: number;
  sy: number;
};

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** 指数缓动：与帧率无关地逼近目标，rate 越大越快 */
const ease = (current: number, target: number, rate: number, dt: number): number =>
  current + (target - current) * (1 - Math.exp(-rate * dt));

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * 连续姿态层。
 *
 * 状态机只决定"基础状态"（idle / observing / …），这一层每帧把三类东西合成目标姿态，
 * 再用指数缓动和弹簧逼近，输出连续值：
 *   1. 基础状态自带的节奏（听歌摇摆、打字抖动、哈欠伸展……）
 *   2. 输入叠加：朝光标倾身、拖动惯性
 *   3. 持续叠加：呼吸、单击弹簧
 * 各通道独立缓动，所以多个效果可以同时成立、自然混合。
 */
export class PoseController {
  private state: PetState = 'idle';
  private stateAt = 0;
  private dragging = false;

  private cursor = { nx: 0, ny: 0 };
  private cursorMovedAt = Number.NEGATIVE_INFINITY;

  private dragVel = { x: 0, y: 0 };
  private dragSampleAt = Number.NEGATIVE_INFINITY;

  private clickSpring = { y: 0, v: 0 };

  private cur: Channels = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 };

  reset(now: number): void {
    this.state = 'idle';
    this.stateAt = now;
    this.dragging = false;
    this.cursor.nx = 0;
    this.cursor.ny = 0;
    this.cursorMovedAt = Number.NEGATIVE_INFINITY;
    this.dragVel.x = 0;
    this.dragVel.y = 0;
    this.dragSampleAt = Number.NEGATIVE_INFINITY;
    this.clickSpring.y = 0;
    this.clickSpring.v = 0;
    this.cur = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 };
  }

  setState(state: PetState, now: number): void {
    if (state === this.state) return;
    this.state = state;
    this.stateAt = now;
  }

  setCursor(nx: number, ny: number, now: number): void {
    this.cursor.nx = clamp(nx, -1, 1);
    this.cursor.ny = clamp(ny, -1, 1);
    this.cursorMovedAt = now;
  }

  setDragging(active: boolean): void {
    this.dragging = active;
    if (!active) {
      this.dragVel.x = 0;
      this.dragVel.y = 0;
      this.dragSampleAt = Number.NEGATIVE_INFINITY;
    }
  }

  /** 拖动速度（px/s），来自窗口位置的变化 */
  setDragVelocity(vx: number, vy: number, now: number): void {
    const k = petRenderConfig.pose.dragVelocitySmooth;
    this.dragVel.x += (vx - this.dragVel.x) * k;
    this.dragVel.y += (vy - this.dragVel.y) * k;
    this.dragSampleAt = now;
  }

  /** 单击：给弹簧一个向上的初速度 */
  click(now: number): void {
    this.clickSpring.v = petRenderConfig.pose.clickKick;
    this.cursorMovedAt = now;
  }

  /** 是否需要逐帧渲染；否则按空闲帧率节流 */
  isActive(now: number): boolean {
    const cfg = petRenderConfig.pose;
    if (this.dragging || this.state !== 'idle') return true;
    if (now - this.cursorMovedAt < cfg.activeWindowMs) return true;
    return Math.abs(this.clickSpring.y) > 0.05 || Math.abs(this.clickSpring.v) > 5;
  }

  update(dt: number, now: number): SpritePose {
    const cfg = petRenderConfig.pose;
    const t = Math.max(0, (now - this.stateAt) / 1000);
    const target: Channels = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 };

    // 鼠标停下后不再有新的拖动采样，速度按指数衰减回零
    if (this.dragging && now - this.dragSampleAt > cfg.dragStaleMs) {
      const decay = Math.exp(-12 * dt);
      this.dragVel.x *= decay;
      this.dragVel.y *= decay;
    }

    this.applyBaseState(target, t);
    this.applyLean(target);
    this.applyBreath(target, now);

    // 单击弹簧：子步长积分，保证高刚度下也稳定
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.clickSpring.v +=
        (-this.clickSpring.y * cfg.clickStiffness - this.clickSpring.v * cfg.clickDamping) * h;
      this.clickSpring.y += this.clickSpring.v * h;
    }
    // 上弹时拉长变窄，下压时压扁变宽
    const stretch = clamp(
      -this.clickSpring.y * cfg.clickStretchPerPx,
      -cfg.clickStretchMax,
      cfg.clickStretchMax,
    );
    target.y += this.clickSpring.y;
    target.sy += stretch;
    target.sx -= stretch * 0.6;

    const rate = this.dragging ? cfg.easeDrag : cfg.easeOffset;
    this.cur.x = ease(this.cur.x, target.x, rate, dt);
    this.cur.y = ease(this.cur.y, target.y, rate, dt);
    this.cur.rot = ease(this.cur.rot, target.rot, this.dragging ? cfg.easeDrag : cfg.easeRotate, dt);
    this.cur.sx = ease(this.cur.sx, target.sx, cfg.easeScale, dt);
    this.cur.sy = ease(this.cur.sy, target.sy, cfg.easeScale, dt);

    return {
      offsetX: this.cur.x,
      offsetY: this.cur.y,
      rotationDeg: this.cur.rot,
      scaleX: this.cur.sx,
      scaleY: this.cur.sy,
    };
  }

  /** 基础状态自带的节奏，t 为进入该状态后的秒数 */
  private applyBaseState(target: Channels, t: number): void {
    const cfg = petRenderConfig.pose;
    switch (this.state) {
      case 'idle':
        break;
      case 'observing':
        // 定格注视：略微上抬
        target.y -= 2;
        break;
      case 'peeking': {
        // 从边缘探出头：小幅左右摆动
        const sway = Math.sin(t * 2.2);
        target.x = sway * 4;
        target.rot = sway * 4;
        break;
      }
      case 'listeningMusic':
        target.x = Math.sin(t * 1.5) * 7;
        target.rot = Math.sin(t * 3.0) * 4;
        target.y = -Math.abs(Math.sin(t * 3.0)) * 3;
        break;
      case 'yawning': {
        // 先向上伸展，再放松
        const stretch = smoothstep(0, 0.45, t) * (1 - smoothstep(1.2, 2.4, t));
        target.sy += 0.07 * stretch;
        target.sx -= 0.035 * stretch;
        target.y -= 3 * stretch;
        break;
      }
      case 'typing':
        target.y = -Math.abs(Math.sin(t * 12)) * 2.5;
        target.x = Math.sin(t * 6) * 1.2;
        target.rot = Math.sin(t * 12) * 0.8;
        break;
      case 'dragging': {
        // 挣扎摆动 + 身体向运动反方向滞后
        const wobble = Math.sin(t * cfg.dragWobbleRadPerSec);
        target.rot =
          wobble * cfg.dragWobbleDeg +
          clamp(-this.dragVel.x * cfg.dragTiltPerPxSec, -cfg.dragTiltMax, cfg.dragTiltMax);
        target.x = clamp(-this.dragVel.x * cfg.dragShiftPerPxSec, -cfg.dragShiftMax, cfg.dragShiftMax);
        target.y =
          clamp(-this.dragVel.y * cfg.dragShiftPerPxSec, -cfg.dragShiftMax, cfg.dragShiftMax) +
          Math.abs(wobble) * 1.5;
        target.sx = cfg.dragScale;
        target.sy = cfg.dragScale;
        break;
      }
    }
  }

  /** 朝光标倾身。打字时专注键盘只轻微跟随，被点后注视光标幅度更大 */
  private applyLean(target: Channels): void {
    if (this.dragging) return;
    const cfg = petRenderConfig.pose;
    const lean = this.state === 'observing' ? 1.8 : this.state === 'typing' ? 0.35 : 1;
    target.x += this.cursor.nx * cfg.leanXpx * lean;
    target.y += this.cursor.ny * cfg.leanYpx * lean;
    target.rot += this.cursor.nx * cfg.leanDeg * lean;
  }

  private applyBreath(target: Channels, now: number): void {
    if (this.dragging) return;
    const cfg = petRenderConfig.pose;
    if (this.state === 'idle') {
      const phase = (now % cfg.breathPeriodMs) / cfg.breathPeriodMs;
      const lift = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2);
      target.y -= lift * cfg.breathPx;
      target.sx += lift * cfg.breathScale;
      target.sy += lift * cfg.breathScale;
    } else if (this.state === 'yawning') {
      const phase = (now % cfg.sleepBreathPeriodMs) / cfg.sleepBreathPeriodMs;
      const lift = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2);
      target.y -= lift * cfg.sleepBreathPx;
      target.sx += lift * cfg.sleepBreathScale;
      target.sy += lift * cfg.sleepBreathScale;
    }
  }
}

import type { SideHideSide } from '@shared/types/index.js';
import type { PetState } from '../state/pet-state-machine';
import { petRenderConfig } from '../render/config';

/**
 * 连续姿态：叠加在基础精灵图上的位移 / 旋转 / 缩放。
 * 位移以"参考正方形边长 400px"为单位，渲染器按实际绘制尺寸换算。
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
 * 连续姿态层（覆盖 13 种状态 + 顶部 180° 倒挂 + 多帧步行次级动效）。
 */
export class PoseController {
  private state: PetState = 'idle';
  private stateAt = 0;
  private dragging = false;

  private sideHideSide: SideHideSide = null;
  private sideHidePeeking = false;
  private walkDirection: 'left' | 'right' = 'right';

  private cursor = { nx: 0, ny: 0 };
  private cursorMovedAt = Number.NEGATIVE_INFINITY;

  private dragVel = { x: 0, y: 0 };
  private dragSampleAt = Number.NEGATIVE_INFINITY;
  /** 拎起后脖颈时的二阶阻尼钟摆状态（deg 与 deg/s） */
  private dragPendulum = { angle: 0, v: 0 };

  private clickSpring = { y: 0, v: 0 };
  /** 实时敲键盘触发的轻快微点头与微倾冲量（无固定循环假打字节奏） */
  private keyTap = { y: 0, rot: 0, at: Number.NEGATIVE_INFINITY };

  private cur: Channels = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 };

  reset(now: number): void {
    this.state = 'idle';
    this.stateAt = now;
    this.dragging = false;
    this.sideHideSide = null;
    this.sideHidePeeking = false;
    this.walkDirection = 'right';
    this.cursor.nx = 0;
    this.cursor.ny = 0;
    this.cursorMovedAt = Number.NEGATIVE_INFINITY;
    this.dragVel.x = 0;
    this.dragVel.y = 0;
    this.dragSampleAt = Number.NEGATIVE_INFINITY;
    this.dragPendulum.angle = 0;
    this.dragPendulum.v = 0;
    this.clickSpring.y = 0;
    this.clickSpring.v = 0;
    this.keyTap.y = 0;
    this.keyTap.rot = 0;
    this.keyTap.at = Number.NEGATIVE_INFINITY;
    this.cur = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 };
  }

  setState(state: PetState, now: number): void {
    if (state === this.state) return;
    this.state = state;
    this.stateAt = now;
  }

  /** 启动恢复顶部倒挂等场景下直接对齐角度，避免冷启动翻跟头 */
  setSideHideContext(side: SideHideSide, peeking: boolean, immediate = false): void {
    this.sideHideSide = side;
    this.sideHidePeeking = peeking;
    if (immediate) {
      const cfg = petRenderConfig.pose;
      if (side === 'top') {
        this.cur.rot = cfg.topHideBaseDeg;
      } else if (side === 'left') {
        this.cur.rot = cfg.sideHideTiltDeg;
      } else if (side === 'right') {
        this.cur.rot = -cfg.sideHideTiltDeg;
      } else {
        this.cur.rot = 0;
      }
    }
  }

  setWalkDirection(dir: 'left' | 'right'): void {
    this.walkDirection = dir;
  }

  /** 返回行走状态当前的归一化步态相位 [0, 1)，与 4 帧精灵与步速脉动保持同频 */
  getWalkPhase(now: number): number {
    const elapsedSec = Math.max(0, (now - this.stateAt) / 1000);
    return (elapsedSec * petRenderConfig.timing.walkCycleHz) % 1;
  }

  setCursor(nx: number, ny: number, now: number): void {
    this.cursor.nx = clamp(nx, -1, 1);
    this.cursor.ny = clamp(ny, -1, 1);
    this.cursorMovedAt = now;
  }

  setDragging(active: boolean): void {
    const wasDragging = this.dragging;
    this.dragging = active;
    if (active && !wasDragging) {
      // 刚被拎起：清零钟摆初值，给一个轻快的微抬冲击感
      this.dragPendulum.angle = 0;
      this.dragPendulum.v = 0;
      this.clickSpring.y = 0;
      this.clickSpring.v = -160;
    } else if (!active) {
      this.dragVel.x = 0;
      this.dragVel.y = 0;
      this.dragSampleAt = Number.NEGATIVE_INFINITY;
      this.dragPendulum.angle = 0;
      this.dragPendulum.v = 0;
      if (wasDragging) {
        // 松手落地：收束倾角防支点切换跳变，并触发清脆的落地微压扁回弹
        this.cur.rot = clamp(this.cur.rot * 0.35, -7, 7);
        this.cur.y = Math.max(0, this.cur.y * 0.25);
        this.clickSpring.y = 0;
        this.clickSpring.v = petRenderConfig.pose.dragLandDropKick;
      }
    }
  }

  setDragVelocity(vx: number, vy: number, now: number): void {
    const k = petRenderConfig.pose.dragVelocitySmooth;
    this.dragVel.x += (vx - this.dragVel.x) * k;
    this.dragVel.y += (vy - this.dragVel.y) * k;
    this.dragSampleAt = now;
  }

  click(now: number): void {
    this.clickSpring.v = petRenderConfig.pose.clickKick;
    this.cursorMovedAt = now;
  }

  /** 实时按键节奏：每次真实敲键触发干脆轻快的微点头与微倾冲量 */
  triggerKeyTap(hand: 'left' | 'right', now: number): void {
    this.keyTap.y = 2.1;
    this.keyTap.rot = hand === 'left' ? -1.45 : 1.45;
    this.keyTap.at = now;
    this.cursorMovedAt = now;
  }

  isActive(now: number): boolean {
    const cfg = petRenderConfig.pose;
    if (this.dragging) return true;
    if (Math.abs(this.cur.rot) > 45 && this.state !== 'sideHiding') return true;
    if (this.state !== 'idle' && this.state !== 'sleeping' && this.state !== 'sideHiding') {
      return true;
    }
    if (this.state === 'sideHiding' && (this.sideHidePeeking || now - this.stateAt < 750)) {
      return true;
    }
    if (now - this.cursorMovedAt < cfg.activeWindowMs) return true;
    if (Math.abs(this.keyTap.y) > 0.04 || Math.abs(this.keyTap.rot) > 0.04) return true;
    return Math.abs(this.clickSpring.y) > 0.05 || Math.abs(this.clickSpring.v) > 5;
  }

  update(dt: number, now: number): SpritePose {
    const cfg = petRenderConfig.pose;
    const t = Math.max(0, (now - this.stateAt) / 1000);
    const target: Channels = { x: 0, y: 0, rot: 0, sx: 1, sy: 1 };

    if (this.dragging && now - this.dragSampleAt > cfg.dragStaleMs) {
      const decay = Math.exp(-14 * dt);
      this.dragVel.x *= decay;
      this.dragVel.y *= decay;
    }

    // 实时按键冲量快速平滑衰减（~85ms 干脆回弹，支持高频盲打连续触发）
    if (this.keyTap.y !== 0 || this.keyTap.rot !== 0) {
      const tapDecay = Math.exp(-15 * dt);
      this.keyTap.y *= tapDecay;
      this.keyTap.rot *= tapDecay;
      if (Math.abs(this.keyTap.y) < 0.02) this.keyTap.y = 0;
      if (Math.abs(this.keyTap.rot) < 0.02) this.keyTap.rot = 0;
    }

    // 拎起状态的二阶阻尼钟摆积分：向右拖(+vx)→下半身向左后方甩出(+θ)，骤停时惯性回摆几下再归中
    if (this.state === 'dragging' || this.dragging) {
      const targetPendulum = clamp(
        this.dragVel.x * cfg.dragPendulumPerPxSec,
        -cfg.dragPendulumMaxDeg,
        cfg.dragPendulumMaxDeg,
      );
      const pSteps = Math.max(1, Math.ceil(dt / (1 / 120)));
      const ph = dt / pSteps;
      for (let i = 0; i < pSteps; i++) {
        const acc =
          (targetPendulum - this.dragPendulum.angle) * cfg.dragPendulumStiffness -
          this.dragPendulum.v * cfg.dragPendulumDamping;
        this.dragPendulum.v += acc * ph;
        this.dragPendulum.angle += this.dragPendulum.v * ph;
      }
      this.dragPendulum.angle = clamp(
        this.dragPendulum.angle,
        -cfg.dragPendulumMaxDeg * 1.25,
        cfg.dragPendulumMaxDeg * 1.25,
      );
    }

    this.applyBaseState(target, t);
    this.applyLean(target);
    this.applyBreath(target, now);

    // 单击弹簧：子步长积分
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.clickSpring.v +=
        (-this.clickSpring.y * cfg.clickStiffness - this.clickSpring.v * cfg.clickDamping) * h;
      this.clickSpring.y += this.clickSpring.v * h;
    }
    const stretch = clamp(
      -this.clickSpring.y * cfg.clickStretchPerPx,
      -cfg.clickStretchMax,
      cfg.clickStretchMax,
    );
    // 顶部倒挂时弹簧方向反转（向下轻弹）
    const springSign = this.state === 'sideHiding' && this.sideHideSide === 'top' ? -0.5 : 1;
    target.y += this.clickSpring.y * springSign;
    target.sy += stretch;
    target.sx -= stretch * 0.6;

    const rate = this.dragging ? cfg.easeDrag : cfg.easeOffset;
    const rotRate =
      this.dragging
        ? cfg.easeDrag
        : Math.abs(target.rot - this.cur.rot) > 60
          ? 16
          : cfg.easeRotate;
    this.cur.x = ease(this.cur.x, target.x, rate, dt);
    this.cur.y = ease(this.cur.y, target.y, rate, dt);
    this.cur.rot = ease(this.cur.rot, target.rot, rotRate, dt);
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

  private applyBaseState(target: Channels, t: number): void {
    const cfg = petRenderConfig.pose;
    switch (this.state) {
      case 'idle':
        break;

      case 'observing':
        target.y -= 2.5;
        target.sy += 0.012;
        break;

      case 'peeking': {
        const sway = Math.sin(t * 2.4);
        target.x = sway * 5;
        target.rot = sway * 5.5;
        target.y = -Math.abs(sway) * 2;
        break;
      }

      case 'sideHiding': {
        if (this.sideHideSide === 'top') {
          // 顶部倒挂探头：绕底框精灵中心 (0.5W, H - 0.5W) 旋转 180° + ±2.2° 轻柔钟摆微晃，悬停不回退大角度
          const pendulum = Math.sin(t * 1.15);
          target.rot = cfg.topHideBaseDeg + pendulum * cfg.topHideSwayDeg;
          target.x = pendulum * 2.0;
          target.y = Math.sin(t * 0.9) * cfg.topHideBreathYpx;
        } else {
          // 左右侧边探头：严格绕底部中心向屏内倾斜 ±19°（悬停不回退倾角），不叠加大幅 offsetX
          const sign = this.sideHideSide === 'right' ? -1 : 1;
          const baseTilt = this.sideHidePeeking ? cfg.sideHidePeekTiltDeg : cfg.sideHideTiltDeg;
          const microSway = Math.sin(t * 1.15);
          target.rot = sign * baseTilt + microSway * 1.1;
          target.x = microSway * cfg.sideHideBreathXpx;
          target.y = Math.sin(t * 0.85) * 1.2;
        }
        break;
      }

      case 'walking': {
        // 与 4 帧步行精灵 (walk_0~walk_3, 1.75Hz) 同频的细腻次级弹性动效：
        // 步态相位 0 & 0.5 为落地迈步帧，0.25 & 0.75 为过中位轻抬帧
        const cycleRad = t * petRenderConfig.timing.walkCycleHz * Math.PI * 2;
        const stepWave = Math.sin(cycleRad);
        const passingLift = 0.5 - 0.5 * Math.cos(cycleRad * 2); // 0 at contact, 1 at passing
        const dirSign = this.walkDirection === 'right' ? 1 : -1;
        target.y = -passingLift * cfg.walkMicroBobPx;
        target.rot = dirSign * cfg.walkLeanForwardDeg + stepWave * cfg.walkSwayDeg;
        // 落地微压扁，过中位轻舒展，头身自然弹性跟随
        const squash = (0.5 - passingLift) * 2 * cfg.walkSquashAmount;
        target.sx += squash;
        target.sy -= squash;
        break;
      }

      case 'listeningMusic':
        target.x = Math.sin(t * 1.8) * 7.5;
        target.rot = Math.sin(t * 3.6) * 4.5;
        target.y = -Math.abs(Math.sin(t * 3.6)) * 3.5;
        break;

      case 'yawning': {
        const stretch = smoothstep(0, 0.5, t) * (1 - smoothstep(1.4, 2.5, t));
        target.sy += 0.065 * stretch;
        target.sx -= 0.03 * stretch;
        target.y -= 3 * stretch;
        target.rot -= 2.2 * stretch;
        break;
      }

      case 'sleeping': {
        const nod = Math.sin(t * 1.2);
        target.rot = 2.8 + nod * 1.8;
        target.y = 2.5 + Math.max(0, nod) * 2.2;
        target.sy = 0.985;
        target.sx = 1.015;
        break;
      }

      case 'thinking': {
        const ponder = Math.sin(t * 1.15);
        target.rot = ponder * 6.5;
        target.x = ponder * 3.5;
        target.y = -Math.abs(ponder) * 1.5;
        break;
      }

      case 'stretching': {
        const rise = smoothstep(0.05, 0.85, t);
        const settle = 1 - smoothstep(2.05, 3.05, t);
        const env = rise * settle;
        target.sy += 0.095 * env;
        target.sx -= 0.045 * env;
        target.y -= 6 * env;
        target.rot = Math.sin(t * 2.6) * 3.2 * env;
        break;
      }

      case 'happy': {
        const hop1 = Math.sin(clamp(t / 0.45, 0, 1) * Math.PI);
        const hop2 = Math.sin(clamp((t - 0.5) / 0.42, 0, 1) * Math.PI);
        const jump = Math.max(hop1 * 14, hop2 * 10);
        const cheer = Math.sin(t * 7.5) * Math.exp(-t * 0.55);
        target.y = -jump;
        target.rot = cheer * 6;
        const stretchAmt = (jump / 14) * 0.045;
        target.sy += stretchAmt;
        target.sx -= stretchAmt * 0.65;
        break;
      }

      case 'typing': {
        // 完全由真实敲键触发的轻快微点头与随手微倾节奏，停手时安静自然待机呼吸
        target.y = this.keyTap.y;
        target.rot = this.keyTap.rot;
        target.x = this.keyTap.rot * 0.45;
        break;
      }

      case 'dragging': {
        // 顶部衣领支点悬空拎起：重力微拉长 + 明显离地抬升 + 物理阻尼钟摆摆动 + 慌张蹬腿颤动
        const wobble = Math.sin(t * cfg.dragWobbleRadPerSec);
        const kickFlutter = Math.sin(t * 16.5);
        target.rot = this.dragPendulum.angle + wobble * cfg.dragWobbleDeg;
        target.x = clamp(
          -this.dragVel.x * cfg.dragShiftPerPxSec,
          -cfg.dragShiftMax,
          cfg.dragShiftMax,
        );
        target.y =
          cfg.dragLiftOffsetY +
          clamp(-this.dragVel.y * cfg.dragShiftPerPxSec, -cfg.dragShiftMax, cfg.dragShiftMax) +
          kickFlutter * 1.6;
        target.sx = cfg.dragStretchScaleX;
        target.sy = cfg.dragStretchScaleY;
        break;
      }
    }
  }

  private applyLean(target: Channels): void {
    if (this.dragging || this.state === 'sleeping' || this.state === 'walking') return;
    const cfg = petRenderConfig.pose;
    let lean = 1;
    if (this.state === 'observing') lean = 1.75;
    else if (this.state === 'typing') lean = 0.3;
    else if (this.state === 'sideHiding') lean = 0.25;
    else if (this.state === 'stretching' || this.state === 'yawning') lean = 0.3;

    // 顶部倒挂时水平倾头方向镜像以保持眼神朝向鼠标
    const rotSign = this.state === 'sideHiding' && this.sideHideSide === 'top' ? -1 : 1;
    target.x += this.cursor.nx * cfg.leanXpx * lean;
    target.y += this.cursor.ny * cfg.leanYpx * lean;
    target.rot += this.cursor.nx * cfg.leanDeg * lean * rotSign;
  }

  private applyBreath(target: Channels, now: number): void {
    if (this.dragging || this.state === 'walking') return;
    const cfg = petRenderConfig.pose;
    if (this.state === 'sleeping' || this.state === 'yawning') {
      const phase = (now % cfg.sleepBreathPeriodMs) / cfg.sleepBreathPeriodMs;
      const lift = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2);
      target.y -= lift * cfg.sleepBreathPx;
      target.sx += lift * cfg.sleepBreathScale;
      target.sy += lift * cfg.sleepBreathScale;
    } else if (
      this.state === 'idle' ||
      this.state === 'sideHiding' ||
      this.state === 'thinking' ||
      this.state === 'typing'
    ) {
      const phase = (now % cfg.breathPeriodMs) / cfg.breathPeriodMs;
      const lift = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2);
      const yDir = this.state === 'sideHiding' && this.sideHideSide === 'top' ? 1 : -1;
      target.y += yDir * lift * cfg.breathPx;
      target.sx += lift * cfg.breathScale;
      target.sy += lift * cfg.breathScale;
    }
  }
}

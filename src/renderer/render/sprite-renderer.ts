import type { PetRenderer, RendererSideHideOptions } from './pet-renderer';
import type { SpritePose } from '../anim/pose-controller';
import { NEUTRAL_POSE } from '../anim/pose-controller';
import type { PetState } from '../state/pet-state-machine';
import type { SideHideSide, SpriteMask } from '@shared/types/index.js';
import { petRenderConfig } from './config';
import {
  buildFxLayerMarkup,
  buildRigPropsMarkup,
  ensurePetFxStyles,
  type WalkDirection,
} from './pet-props-svg';

type SpriteName =
  | 'idle'
  | 'smile'
  | 'click'
  | 'sleep'
  | 'drag'
  | 'blink'
  | 'walk_0'
  | 'walk_1'
  | 'walk_2'
  | 'walk_3';

const WALK_SPRITES: readonly SpriteName[] = ['walk_0', 'walk_1', 'walk_2', 'walk_3'];
const OPTIONAL_SPRITES: ReadonlySet<SpriteName> = new Set(WALK_SPRITES);

const SPRITE_FILES: Record<SpriteName, string> = {
  idle: 'idle.png',
  smile: 'smile.png',
  click: 'click.png',
  sleep: 'sleep.png',
  drag: 'drag.png',
  blink: 'blink.png',
  walk_0: 'walk_0.png',
  walk_1: 'walk_1.png',
  walk_2: 'walk_2.png',
  walk_3: 'walk_3.png',
};

/** 闭眼或不宜切半睁眼眨眼的精灵图集合，彻底避免闭眼态误触 blink 穿帮 */
const CLOSED_EYE_SPRITES: ReadonlySet<SpriteName> = new Set(['smile', 'sleep', 'drag']);

const STATE_TO_SPRITE: Record<PetState, SpriteName> = {
  idle: 'idle',
  observing: 'smile',
  peeking: 'idle',
  sideHiding: 'idle',
  walking: 'walk_0',
  listeningMusic: 'smile',
  yawning: 'sleep',
  sleeping: 'sleep',
  thinking: 'idle',
  stretching: 'smile',
  happy: 'click',
  dragging: 'drag',
  typing: 'idle',
};

// 姿态位移的参考基准：图片按 contain 绘制的正方形边长 400px
const REFERENCE_SIZE = 400;

// 掩码尚未加载时的兜底命中范围（图片归一化坐标），按角色在 512px 图中的实际位置估算
const FALLBACK_BOUNDS = { left: 0.28, right: 0.72, top: 0.02, bottom: 0.94 };

export interface SpriteRendererOptions {
  root: HTMLElement;
  onLoadError?: (err: Error) => void;
}

interface Transform {
  scale: number;
  flipX: boolean;
}

export class SpriteRenderer implements PetRenderer {
  private root: HTMLElement;
  private clipStageEl: HTMLDivElement | null = null;
  private clipShiftEl: HTMLDivElement | null = null;
  private rigEl: HTMLDivElement | null = null;
  private img: HTMLImageElement | null = null;
  private propsEl: HTMLDivElement | null = null;
  private fxEl: HTMLDivElement | null = null;

  private cache = new Map<SpriteName, HTMLImageElement>();
  private masks = new Map<SpriteName, SpriteMask>();

  private currentState: PetState = 'idle';
  private currentSprite: SpriteName = 'idle';
  private baseSprite: SpriteName = 'idle';
  private idleFallbackApplied = false;
  private ready = false;
  private destroyed = false;
  private onLoadError?: (err: Error) => void;

  private transform: Transform = {
    scale: 1,
    flipX: false,
  };
  private pose: SpritePose = { ...NEUTRAL_POSE };
  private sideHide: RendererSideHideOptions = {
    side: null,
    peeking: false,
    clipMode: 'window',
    clipOffsetPx: 0,
    clipOffsetYPx: 0,
  };
  private walkDirection: WalkDirection = 'right';
  private walkFrameIndex: 0 | 1 | 2 | 3 = 0;
  private thinkingIdea = false;
  private accessoryOverride: { headphone?: boolean; laptop?: boolean } = {};

  private lastRigOriginCss = '';
  private lastRigTransformCss = '';
  private lastFxTransformCss = '';
  private lastClipTransformCss = '';
  private lastRigPropsMarkup = '';
  private lastFxMarkup = '';

  private blinkTimer: ReturnType<typeof setTimeout> | null = null;
  private thinkingSquintTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(opts: SpriteRendererOptions) {
    this.root = opts.root;
    this.onLoadError = opts.onLoadError;
  }

  async init(): Promise<void> {
    if (this.destroyed) return;
    ensurePetFxStyles();
    this.buildDom();
    if (petRenderConfig.preloadSprites) {
      await this.preloadAll();
    } else {
      await this.loadSprite('idle');
    }
    this.applyTransform();
    this.setSpriteImmediate('idle');
    this.syncOverlays();
    this.ready = true;
    void this.loadMasks();
  }

  setState(state: PetState): void {
    if (this.destroyed) return;
    if (state === this.currentState) return;
    this.currentState = state;
    if (state !== 'thinking') {
      this.thinkingIdea = false;
      this.clearThinkingSquint();
    }
    if (state === 'walking') {
      this.walkFrameIndex = 0;
    }
    this.clearBlinkTimer();
    this.updateBaseSprite();
    this.syncOverlays();
    this.applyTransform();
  }

  setSideHide(opts: RendererSideHideOptions): void {
    if (this.destroyed) return;
    this.sideHide = { ...opts };
    this.applyClipShift();
    this.updateBaseSprite();
    this.syncOverlays();
    this.applyTransform();
  }

  setWalkDirection(dir: WalkDirection): void {
    if (this.destroyed || dir === this.walkDirection) return;
    this.walkDirection = dir;
    if (this.currentState === 'walking') {
      this.syncOverlays();
    }
  }

  setWalkFrame(frameIndex: 0 | 1 | 2 | 3): void {
    if (this.destroyed) return;
    if (frameIndex === this.walkFrameIndex && this.currentState === 'walking') return;
    this.walkFrameIndex = frameIndex;
    if (this.currentState !== 'walking') return;
    this.updateBaseSprite();
    this.updateWalkShadow();
  }

  setThinkingIdea(lit: boolean): void {
    if (this.destroyed || lit === this.thinkingIdea) return;
    this.thinkingIdea = lit;
    if (this.currentState === 'thinking') {
      this.updateBaseSprite();
      this.syncOverlays();
    }
  }

  setAccessoryOverride(name: 'headphone' | 'laptop', visible: boolean | undefined): void {
    if (this.destroyed) return;
    this.accessoryOverride[name] = visible;
    this.syncOverlays();
  }

  setScale(scale: number): void {
    this.transform.scale = Math.max(0.1, Math.min(4, scale));
    this.applyTransform();
  }

  setFlipX(flip: boolean): void {
    if (this.transform.flipX === flip) return;
    this.transform.flipX = flip;
    this.applyTransform();
  }

  setPose(pose: SpritePose): void {
    if (this.destroyed) return;
    this.pose = pose;
    this.applyTransform();
    this.updateWalkShadow();
  }

  /**
   * 顶部倒挂（side === 'top'）或正在 180° 翻转过渡时，旋转中心为底框精灵视觉中心 (0.5W, H - 0.5W)；
   * 其余状态与左右 ±19° 歪头均以底部中心 (0.5W, H) 为旋转原点。
   */
  private usesSpriteCenterOrigin(): boolean {
    return this.sideHide.side === 'top' || Math.abs(this.pose.rotationDeg) > 45;
  }

  /**
   * 光标是否落在角色身上（窗口客户区坐标）。
   * - 支持 CSS 裁切模式下的水平 clipOffsetPx + 垂直 clipOffsetYPx 逆补偿与窗口边界裁切
   * - 支持顶部倒挂绕精灵中心 (0.5W, H - 0.5W) 旋转 180° 的完整逆变换
   * - 按 PNG 的 alpha 掩码判断，周围透明区域点击穿透
   */
  hitTest(clientX: number, clientY: number): boolean {
    if (this.destroyed || !this.img) return true;
    const box = this.root.getBoundingClientRect();
    const drawn = Math.min(box.width, box.height);
    if (drawn <= 0) return false;

    if (
      clientX < box.left ||
      clientX > box.right ||
      clientY < box.top ||
      clientY > box.bottom
    ) {
      return false;
    }

    // 补偿多屏内边缘 CSS 裁切偏移（水平左/右 & 垂直顶）
    const clipX = this.sideHide.clipMode === 'css' ? this.sideHide.clipOffsetPx : 0;
    const clipY = this.sideHide.clipMode === 'css' ? this.sideHide.clipOffsetYPx : 0;
    const unshiftedClientX = clientX - clipX;
    const unshiftedClientY = clientY - clipY;

    // 依次撤销姿态位移、旋转、缩放（与 applyTransform 使用完全一致的旋转原点）
    const unit = this.unitScale();
    const useCenterOrigin = this.usesSpriteCenterOrigin();
    const originX = box.left + box.width / 2;
    const originY = useCenterOrigin
      ? box.top + box.height - drawn / 2
      : box.top + box.height;

    const movedX = unshiftedClientX - this.pose.offsetX * unit - originX;
    const movedY = unshiftedClientY - this.pose.offsetY * unit - originY;
    const a = (-this.pose.rotationDeg * Math.PI) / 180;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const s = this.transform.scale;
    const x = originX + (movedX * cos - movedY * sin) / (this.pose.scaleX * s);
    const y = originY + (movedX * sin + movedY * cos) / (this.pose.scaleY * s);

    // object-fit: contain + 底部居中：图片实际绘制在底部对齐的中央正方形里
    let u = (x - (box.left + (box.width - drawn) / 2)) / drawn;
    const v = (y - (box.top + box.height - drawn)) / drawn;
    if (this.transform.flipX) u = 1 - u;
    if (u < 0 || u >= 1 || v < 0 || v >= 1) return false;

    const mask = this.masks.get(this.currentSprite) ?? this.masks.get('idle');
    if (!mask) {
      return (
        u >= FALLBACK_BOUNDS.left &&
        u <= FALLBACK_BOUNDS.right &&
        v >= FALLBACK_BOUNDS.top &&
        v <= FALLBACK_BOUNDS.bottom
      );
    }
    const cx = Math.min(mask.width - 1, Math.floor(u * mask.width));
    const cy = Math.min(mask.height - 1, Math.floor(v * mask.height));
    return mask.alpha[cy * mask.width + cx] === 1;
  }

  triggerBlink(): void {
    if (this.destroyed || !this.ready) return;
    if (this.blinkTimer) return;
    if (CLOSED_EYE_SPRITES.has(this.baseSprite)) return;
    // 行走切帧时避免 blink.png 站姿腿部闪现，专注平滑步态循环
    if (this.currentState === 'walking') return;

    const { blinkFrameMs } = petRenderConfig.timing;
    this.setSpriteImmediate('blink');
    this.blinkTimer = setTimeout(() => {
      this.blinkTimer = null;
      if (this.destroyed) return;
      this.setSpriteImmediate(this.baseSprite);
    }, blinkFrameMs);
  }

  destroy(): void {
    this.destroyed = true;
    this.clearBlinkTimer();
    this.clearThinkingSquint();
    if (this.clipStageEl && this.clipStageEl.parentElement === this.root) {
      this.root.removeChild(this.clipStageEl);
    }
    this.clipStageEl = null;
    this.clipShiftEl = null;
    this.rigEl = null;
    this.img = null;
    this.propsEl = null;
    this.fxEl = null;
    this.cache.clear();
    this.masks.clear();
  }

  private resolveWalkSprite(): SpriteName {
    const candidate = WALK_SPRITES[this.walkFrameIndex] ?? 'walk_0';
    const cached = this.cache.get(candidate);
    if (cached && cached.complete && cached.naturalWidth > 0) {
      return candidate;
    }
    return 'idle';
  }

  private updateBaseSprite(): void {
    let target: SpriteName = STATE_TO_SPRITE[this.currentState] ?? 'idle';

    if (this.currentState === 'walking') {
      target = this.resolveWalkSprite();
    } else if (this.currentState === 'sideHiding' && this.sideHide.peeking) {
      target = 'smile';
    } else if (this.currentState === 'thinking' && this.thinkingIdea) {
      target = 'click';
    }

    this.baseSprite = target;
    if (!this.blinkTimer) {
      this.setSpriteImmediate(target);
    } else if (CLOSED_EYE_SPRITES.has(target)) {
      this.clearBlinkTimer();
      this.setSpriteImmediate(target);
    }

    if (this.currentState === 'thinking' && !this.thinkingIdea) {
      this.scheduleThinkingSquint();
    } else {
      this.clearThinkingSquint();
    }
  }

  private scheduleThinkingSquint(): void {
    this.clearThinkingSquint();
    this.thinkingSquintTimer = setTimeout(() => {
      this.thinkingSquintTimer = null;
      if (this.destroyed || this.currentState !== 'thinking' || this.thinkingIdea) return;
      if (!this.blinkTimer) {
        this.setSpriteImmediate('blink');
        this.thinkingSquintTimer = setTimeout(() => {
          this.thinkingSquintTimer = null;
          if (!this.destroyed && this.currentState === 'thinking' && !this.thinkingIdea) {
            this.setSpriteImmediate(this.baseSprite);
          }
        }, 700);
      }
    }, 1400);
  }

  private clearThinkingSquint(): void {
    if (this.thinkingSquintTimer) {
      clearTimeout(this.thinkingSquintTimer);
      this.thinkingSquintTimer = null;
    }
  }

  private clearBlinkTimer(): void {
    if (this.blinkTimer) {
      clearTimeout(this.blinkTimer);
      this.blinkTimer = null;
    }
  }

  private buildDom(): void {
    this.root.innerHTML = '';

    const stage = document.createElement('div');
    stage.setAttribute('data-pet-clip-stage', '1');
    stage.style.position = 'relative';
    stage.style.width = '100%';
    stage.style.height = '100%';
    stage.style.overflow = 'hidden';
    stage.style.pointerEvents = 'none';

    const shift = document.createElement('div');
    shift.setAttribute('data-pet-clip-shift', '1');
    shift.style.position = 'relative';
    shift.style.width = '100%';
    shift.style.height = '100%';
    shift.style.willChange = 'transform';
    shift.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
    shift.style.pointerEvents = 'none';

    // Layer 1: .pet-rig（同步承载底图 + 512x512 赛璐璐道具 SVG，共享 flipX + SpritePose）
    const rig = document.createElement('div');
    rig.setAttribute('data-pet-rig', '1');
    rig.style.position = 'absolute';
    rig.style.inset = '0';
    rig.style.width = '100%';
    rig.style.height = '100%';
    rig.style.transformOrigin = 'center bottom';
    rig.style.willChange = 'transform';
    rig.style.backfaceVisibility = 'hidden';
    rig.style.pointerEvents = 'auto';

    const el = document.createElement('img');
    el.setAttribute('data-pet-sprite', '1');
    el.draggable = false;
    el.decoding = 'sync';
    el.style.width = '100%';
    el.style.height = '100%';
    el.style.objectFit = 'contain';
    el.style.objectPosition = 'center bottom';
    el.style.userSelect = 'none';
    (el.style as CSSStyleDeclaration & { webkitUserDrag?: string }).webkitUserDrag = 'none';
    el.style.pointerEvents = 'none';
    el.style.imageRendering = 'auto';
    el.style.display = 'block';

    const propsLayer = document.createElement('div');
    propsLayer.setAttribute('data-pet-props', '1');
    propsLayer.style.position = 'absolute';
    propsLayer.style.inset = '0';
    propsLayer.style.width = '100%';
    propsLayer.style.height = '100%';
    propsLayer.style.pointerEvents = 'none';

    rig.appendChild(el);
    rig.appendChild(propsLayer);

    // Layer 2: .pet-fx-layer（不随 flipX 镜像，避免代码/音符/Zzz 文字反向）
    const fxLayer = document.createElement('div');
    fxLayer.setAttribute('data-pet-fx', '1');
    fxLayer.style.position = 'absolute';
    fxLayer.style.inset = '0';
    fxLayer.style.width = '100%';
    fxLayer.style.height = '100%';
    fxLayer.style.transformOrigin = 'center bottom';
    fxLayer.style.willChange = 'transform';
    fxLayer.style.pointerEvents = 'none';

    shift.appendChild(rig);
    shift.appendChild(fxLayer);
    stage.appendChild(shift);
    this.root.appendChild(stage);

    this.clipStageEl = stage;
    this.clipShiftEl = shift;
    this.rigEl = rig;
    this.img = el;
    this.propsEl = propsLayer;
    this.fxEl = fxLayer;
  }

  private syncOverlays(): void {
    if (!this.propsEl || !this.fxEl) return;
    const ctx = {
      state: this.currentState,
      sideHideSide: this.sideHide.side as SideHideSide,
      sideHidePeeking: this.sideHide.peeking,
      walkDirection: this.walkDirection,
      thinkingIdea: this.thinkingIdea,
      accessoryOverride: this.accessoryOverride,
    };

    const rigMarkup = buildRigPropsMarkup(ctx);
    if (rigMarkup !== this.lastRigPropsMarkup) {
      this.lastRigPropsMarkup = rigMarkup;
      this.propsEl.innerHTML = rigMarkup;
    }

    const fxMarkup = buildFxLayerMarkup(ctx);
    if (fxMarkup !== this.lastFxMarkup) {
      this.lastFxMarkup = fxMarkup;
      this.fxEl.innerHTML = fxMarkup;
    }
  }

  private applyClipShift(): void {
    if (!this.clipShiftEl) return;
    const ox = this.sideHide.clipMode === 'css' ? this.sideHide.clipOffsetPx : 0;
    const oy = this.sideHide.clipMode === 'css' ? this.sideHide.clipOffsetYPx : 0;
    const css = ox !== 0 || oy !== 0 ? `translate3d(${ox.toFixed(1)}px, ${oy.toFixed(1)}px, 0)` : 'none';
    if (css === this.lastClipTransformCss) return;
    this.lastClipTransformCss = css;
    this.clipShiftEl.style.transform = css;
  }

  private async preloadAll(): Promise<void> {
    const names = Object.keys(SPRITE_FILES) as SpriteName[];
    const results = await Promise.allSettled(names.map((n) => this.loadSprite(n)));
    const failed = results
      .map((r, i) => (r.status === 'rejected' ? names[i] : null))
      .filter((n): n is SpriteName => n !== null && !OPTIONAL_SPRITES.has(n));
    if (failed.length > 0) {
      console.warn('[sprite-renderer] failed to preload:', failed);
    }
  }

  private async loadMasks(): Promise<void> {
    const names = Object.keys(SPRITE_FILES) as SpriteName[];
    for (const name of names) {
      try {
        const mask = await window.xxl.getSpriteMask(SPRITE_FILES[name]);
        if (!this.destroyed) this.masks.set(name, mask);
      } catch (err) {
        if (!OPTIONAL_SPRITES.has(name)) {
          console.warn('[sprite-renderer] mask unavailable, using fallback bounds:', name, err);
        }
      }
    }
  }

  private async loadSprite(name: SpriteName): Promise<HTMLImageElement> {
    const cached = this.cache.get(name);
    if (cached && cached.complete && cached.naturalWidth > 0) {
      return Promise.resolve(cached);
    }
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        const finish = (): void => {
          this.cache.set(name, img);
          resolve(img);
        };
        if (typeof img.decode === 'function') {
          img.decode().then(finish).catch(finish);
        } else {
          finish();
        }
      };
      img.onerror = () => {
        const err = new Error(`sprite load failed: ${name}`);
        if (!OPTIONAL_SPRITES.has(name)) {
          console.error('[sprite-renderer]', err.message);
          this.onLoadError?.(err);
        }
        reject(err);
      };
      img.src = `${petRenderConfig.spriteBasePath}/${SPRITE_FILES[name]}`;
    });
  }

  private setSpriteImmediate(name: SpriteName): void {
    if (!this.img) return;
    if (this.currentSprite === name && this.img.getAttribute('src')) return;

    const cached = this.cache.get(name);
    if (cached && cached.complete && cached.naturalWidth > 0) {
      this.img.src = cached.src;
      this.currentSprite = name;
      return;
    }
    void this.loadSprite(name)
      .then((loaded) => {
        if (this.destroyed || !this.img) return;
        this.img.src = loaded.src;
        this.currentSprite = name;
      })
      .catch((err) => {
        if (!OPTIONAL_SPRITES.has(name)) {
          console.error('[sprite-renderer] setSprite failed for', name, err);
        }
        this.fallbackToIdle();
      });
  }

  private fallbackToIdle(): void {
    if (this.idleFallbackApplied) return;
    if (!this.img) return;
    const idle = this.cache.get('idle');
    if (idle && idle.complete && idle.naturalWidth > 0) {
      this.idleFallbackApplied = true;
      this.img.src = idle.src;
      this.currentSprite = 'idle';
      return;
    }
    console.error('[sprite-renderer] idle sprite unavailable, hiding pet');
    this.img.style.visibility = 'hidden';
  }

  /** 参考尺寸 → 实际像素的换算系数：图片按 contain 绘制后的边长 / 400 */
  private unitScale(): number {
    if (!this.rigEl) return 1;
    const w = this.rigEl.offsetWidth;
    const h = this.rigEl.offsetHeight;
    if (w <= 0 || h <= 0) return 1;
    return Math.min(w, h) / REFERENCE_SIZE;
  }

  private applyTransform(): void {
    if (!this.rigEl) return;
    const w = this.rigEl.offsetWidth;
    const h = this.rigEl.offsetHeight;
    const drawn = Math.min(w, h);
    const originCss =
      this.usesSpriteCenterOrigin() && w > 0 && h > 0
        ? `${(w / 2).toFixed(2)}px ${(h - drawn / 2).toFixed(2)}px`
        : 'center bottom';
    if (originCss !== this.lastRigOriginCss) {
      this.lastRigOriginCss = originCss;
      this.rigEl.style.transformOrigin = originCss;
    }

    const unit = this.unitScale();
    const x = this.pose.offsetX * unit;
    const y = this.pose.offsetY * unit;
    const s = this.transform.scale;
    const sx = (this.transform.flipX ? -1 : 1) * s * this.pose.scaleX;
    const sy = s * this.pose.scaleY;
    const rigCss = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${this.pose.rotationDeg.toFixed(2)}deg) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
    if (rigCss !== this.lastRigTransformCss) {
      this.lastRigTransformCss = rigCss;
      this.rigEl.style.transform = rigCss;
    }

    if (this.fxEl) {
      const fxY = this.currentState === 'walking' ? 0 : y;
      const fxCss = `translate3d(${x.toFixed(2)}px, ${fxY.toFixed(2)}px, 0) scale(${s.toFixed(4)}, ${s.toFixed(4)})`;
      if (fxCss !== this.lastFxTransformCss) {
        this.lastFxTransformCss = fxCss;
        this.fxEl.style.transform = fxCss;
      }
    }
  }

  private updateWalkShadow(): void {
    if (this.currentState !== 'walking' || !this.fxEl) return;
    const shadow = this.fxEl.querySelector('[data-walk-shadow="1"]') as SVGEllipseElement | null;
    if (!shadow) return;
    // 接触帧（walk_0 / walk_2）阴影稳重，抬脚过中位帧（walk_1 / walk_3）阴影轻收淡化
    const passing = this.walkFrameIndex === 1 || this.walkFrameIndex === 3;
    const bobRatio = Math.min(1, Math.max(0, -this.pose.offsetY / 4));
    const liftFactor = (passing ? 0.55 : 0.0) + bobRatio * 0.45;
    const rx = 80 - liftFactor * 14;
    const ry = 10.5 - liftFactor * 2.2;
    const opacity = 0.23 - liftFactor * 0.07;
    shadow.setAttribute('rx', rx.toFixed(1));
    shadow.setAttribute('ry', ry.toFixed(1));
    shadow.setAttribute('fill', `rgba(15, 23, 42, ${opacity.toFixed(3)})`);
  }
}

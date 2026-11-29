import type { PetRenderer } from './pet-renderer';
import type { SpritePose } from '../anim/pose-controller';
import { NEUTRAL_POSE } from '../anim/pose-controller';
import type { PetState } from '../state/pet-state-machine';
import type { SpriteMask } from '@shared/types';
import { petRenderConfig } from './config';

type SpriteName = 'idle' | 'smile' | 'click' | 'sleep' | 'drag' | 'blink';

const SPRITE_FILES: Record<SpriteName, string> = {
  idle: 'idle.png',
  smile: 'smile.png',
  click: 'click.png',
  sleep: 'sleep.png',
  drag: 'drag.png',
  blink: 'blink.png',
};

const STATE_TO_SPRITE: Record<PetState, SpriteName> = {
  idle: 'idle',
  observing: 'smile',
  peeking: 'smile',
  listeningMusic: 'smile',
  yawning: 'sleep',
  dragging: 'drag',
  typing: 'idle',
};

// 姿态位移的参考尺寸：窗口基准宽度 400px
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
  private img: HTMLImageElement | null = null;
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
  private lastTransformCss = '';

  private blinkTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(opts: SpriteRendererOptions) {
    this.root = opts.root;
    this.onLoadError = opts.onLoadError;
  }

  async init(): Promise<void> {
    if (this.destroyed) return;
    this.buildDom();
    if (petRenderConfig.preloadSprites) {
      await this.preloadAll();
    } else {
      await this.loadSprite('idle');
    }
    this.applyTransform();
    this.setSpriteImmediate('idle');
    this.ready = true;
    // 命中测试用的透明度掩码异步加载，期间先用兜底范围
    void this.loadMasks();
  }

  setState(state: PetState): void {
    if (this.destroyed) return;
    if (state === this.currentState) return;
    this.currentState = state;

    const target = STATE_TO_SPRITE[state] ?? 'idle';
    this.baseSprite = target;

    if (this.blinkTimer) {
      clearTimeout(this.blinkTimer);
      this.blinkTimer = null;
    }

    this.setSpriteImmediate(target);
  }

  setScale(scale: number): void {
    this.transform.scale = Math.max(0.1, Math.min(4, scale));
    this.applyTransform();
  }

  setFlipX(flip: boolean): void {
    this.transform.flipX = flip;
    this.applyTransform();
  }

  setPose(pose: SpritePose): void {
    if (this.destroyed) return;
    this.pose = pose;
    this.applyTransform();
  }

  /**
   * 光标是否落在角色身上（窗口客户区坐标）。
   * 按 PNG 的 alpha 判断，所以图片四周的透明边不拦截点击。
   */
  hitTest(clientX: number, clientY: number): boolean {
    if (this.destroyed || !this.img) return true;
    // 父容器不做变换，它的盒子就是图片未变换时的布局位置
    const box = this.root.getBoundingClientRect();
    const drawn = Math.min(box.width, box.height);
    if (drawn <= 0) return false;

    // 依次撤销姿态的位移、旋转、缩放（都围绕底部中心），换算回未变换的坐标
    const unit = this.unitScale();
    const originX = box.left + box.width / 2;
    const originY = box.top + box.height;
    const movedX = clientX - this.pose.offsetX * unit - originX;
    const movedY = clientY - this.pose.offsetY * unit - originY;
    const a = (-this.pose.rotationDeg * Math.PI) / 180;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const x = originX + (movedX * cos - movedY * sin) / this.pose.scaleX;
    const y = originY + (movedX * sin + movedY * cos) / this.pose.scaleY;

    // object-fit: contain + 底部居中：图片实际绘制在中央的正方形里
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
    if (this.currentState === 'dragging' || this.currentState === 'yawning') return;

    const { blinkFrameMs } = petRenderConfig.timing;
    const sequence: SpriteName[] = ['blink', 'blink', 'blink'];
    let i = 0;
    const step = (): void => {
      if (this.destroyed) return;
      if (i < sequence.length) {
        this.setSpriteImmediate(sequence[i]!);
        i += 1;
        this.blinkTimer = setTimeout(step, blinkFrameMs);
      } else {
        this.blinkTimer = null;
        this.setSpriteImmediate(this.baseSprite);
      }
    };
    step();
  }

  destroy(): void {
    this.destroyed = true;
    if (this.blinkTimer) {
      clearTimeout(this.blinkTimer);
      this.blinkTimer = null;
    }
    if (this.img && this.img.parentElement === this.root) {
      this.root.removeChild(this.img);
    }
    this.img = null;
    this.cache.clear();
    this.masks.clear();
  }

  private buildDom(): void {
    const existing = this.root.querySelector('img[data-pet-sprite="1"]') as HTMLImageElement | null;
    if (existing) {
      this.img = existing;
    } else {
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
      el.style.pointerEvents = 'auto';
      el.style.transformOrigin = 'center bottom';
      el.style.willChange = 'transform';
      el.style.backfaceVisibility = 'hidden';
      el.style.imageRendering = 'auto';
      el.style.display = 'block';
      this.root.appendChild(el);
      this.img = el;
    }
  }

  private async preloadAll(): Promise<void> {
    const names = Object.keys(SPRITE_FILES) as SpriteName[];
    const results = await Promise.allSettled(names.map((n) => this.loadSprite(n)));
    const failed = results
      .map((r, i) => (r.status === 'rejected' ? names[i] : null))
      .filter((n): n is SpriteName => n !== null);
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
        console.warn('[sprite-renderer] mask unavailable, using fallback bounds:', name, err);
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
        console.error('[sprite-renderer]', err.message);
        this.onLoadError?.(err);
        reject(err);
      };
      img.src = `${petRenderConfig.spriteBasePath}/${SPRITE_FILES[name]}`;
    });
  }

  private setSpriteImmediate(name: SpriteName): void {
    if (!this.img) return;
    if (this.currentSprite === name) return;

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
        console.error('[sprite-renderer] setSprite failed for', name, err);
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
    if (!this.img) return 1;
    const w = this.img.offsetWidth;
    const h = this.img.offsetHeight;
    if (w <= 0 || h <= 0) return 1;
    return Math.min(w, h) / REFERENCE_SIZE;
  }

  private applyTransform(): void {
    if (!this.img) return;
    const unit = this.unitScale();
    const x = this.pose.offsetX * unit;
    const y = this.pose.offsetY * unit;
    const s = this.transform.scale;
    const sx = (this.transform.flipX ? -1 : 1) * s * this.pose.scaleX;
    const sy = s * this.pose.scaleY;
    const css = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${this.pose.rotationDeg.toFixed(2)}deg) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
    if (css === this.lastTransformCss) return;
    this.lastTransformCss = css;
    this.img.style.transform = css;
  }
}

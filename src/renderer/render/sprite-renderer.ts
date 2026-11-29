import type { PetRenderer } from './pet-renderer';
import type { PetState } from '../state/pet-state-machine';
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

export interface SpriteRendererOptions {
  root: HTMLElement;
  onLoadError?: (err: Error) => void;
}

interface Transform {
  offsetX: number;
  offsetY: number;
  scale: number;
  flipX: boolean;
  rotationDeg: number;
  bounceLift: number;
  bounceScale: number;
  bobLift: number;
  bobScale: number;
}

export class SpriteRenderer implements PetRenderer {
  private root: HTMLElement;
  private img: HTMLImageElement | null = null;
  private cache = new Map<SpriteName, HTMLImageElement>();
  private currentState: PetState = 'idle';
  private currentSprite: SpriteName = 'idle';
  private baseSprite: SpriteName = 'idle';
  private idleFallbackApplied = false;
  private ready = false;
  private destroyed = false;
  private onLoadError?: (err: Error) => void;

  private transform: Transform = {
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    flipX: false,
    rotationDeg: 0,
    bounceLift: 0,
    bounceScale: 1,
    bobLift: 0,
    bobScale: 1,
  };

  private blinkTimer: ReturnType<typeof setTimeout> | null = null;
  private clickTimer: ReturnType<typeof setTimeout> | null = null;
  private ambientRafId: number | null = null;
  private ambientStartMs = 0;
  private ambientMode: 'idle' | 'sleep' | 'none' = 'none';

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
    this.startAmbientForState('idle');
  }

  setState(state: PetState): void {
    if (this.destroyed) return;
    if (state === this.currentState) return;
    this.currentState = state;

    const target = STATE_TO_SPRITE[state] ?? 'idle';
    this.baseSprite = target;

    if (this.clickTimer) {
      clearTimeout(this.clickTimer);
      this.clickTimer = null;
      this.transform.bounceLift = 0;
      this.transform.bounceScale = 1;
    }
    if (this.blinkTimer) {
      clearTimeout(this.blinkTimer);
      this.blinkTimer = null;
    }

    this.setSpriteImmediate(target);
    if (state === 'yawning') {
      this.startAmbientForState('sleep');
    } else if (state === 'idle') {
      this.startAmbientForState('idle');
    } else {
      this.startAmbientForState('none');
    }
  }

  setScale(scale: number): void {
    this.transform.scale = Math.max(0.1, Math.min(4, scale));
    this.applyTransform();
  }

  setFlipX(flip: boolean): void {
    this.transform.flipX = flip;
    this.applyTransform();
  }

  setRotation(degree: number): void {
    const clamped = Math.max(-45, Math.min(45, degree));
    this.transform.rotationDeg = clamped;
    this.applyTransform();
  }

  setPositionOffset(x: number, y: number): void {
    this.transform.offsetX = x;
    this.transform.offsetY = y;
    this.applyTransform();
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

  triggerClickBounce(): void {
    if (this.destroyed) return;
    const { clickBounceMs } = petRenderConfig.timing;
    const { clickLiftPx, clickScale } = petRenderConfig.interaction;

    if (this.clickTimer) {
      clearTimeout(this.clickTimer);
      this.clickTimer = null;
    }

    this.transform.bounceLift = -clickLiftPx;
    this.transform.bounceScale = clickScale;
    this.applyTransform();

    this.clickTimer = setTimeout(() => {
      this.clickTimer = null;
      this.transform.bounceLift = 0;
      this.transform.bounceScale = 1;
      this.applyTransform();
    }, clickBounceMs);
  }

  destroy(): void {
    this.destroyed = true;
    if (this.blinkTimer) {
      clearTimeout(this.blinkTimer);
      this.blinkTimer = null;
    }
    if (this.clickTimer) {
      clearTimeout(this.clickTimer);
      this.clickTimer = null;
    }
    if (this.ambientRafId !== null) {
      cancelAnimationFrame(this.ambientRafId);
      this.ambientRafId = null;
    }
    if (this.img && this.img.parentElement === this.root) {
      this.root.removeChild(this.img);
    }
    this.img = null;
    this.cache.clear();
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

  private loadSprite(name: SpriteName): Promise<HTMLImageElement> {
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

  private applyTransform(): void {
    if (!this.img) return;
    const t = this.transform;
    const tx = t.offsetX;
    const ty = t.offsetY + t.bounceLift + t.bobLift;
    const s = t.scale * t.bounceScale * t.bobScale;
    const sx = t.flipX ? -s : s;
    this.img.style.transform = `translate3d(${tx}px, ${ty}px, 0) rotate(${t.rotationDeg}deg) scale(${sx}, ${s})`;
  }

  private startAmbientForState(mode: 'idle' | 'sleep' | 'none'): void {
    if (this.ambientMode === mode) return;
    this.ambientMode = mode;
    if (this.ambientRafId !== null) {
      cancelAnimationFrame(this.ambientRafId);
      this.ambientRafId = null;
    }
    if (mode === 'none') {
      this.transform.bobLift = 0;
      this.transform.bobScale = 1;
      this.applyTransform();
      return;
    }
    this.ambientStartMs = performance.now();
    const tick = (t: number): void => {
      if (this.destroyed || this.ambientMode !== mode) return;
      const elapsed = t - this.ambientStartMs;
      if (mode === 'idle') {
        const { idleBobPeriodMs, idleBobPx, idleBobScale } = petRenderConfig.timing;
        const phase = (elapsed % idleBobPeriodMs) / idleBobPeriodMs;
        const wave = Math.sin(phase * Math.PI * 2);
        this.transform.bobLift = -Math.abs(wave) * idleBobPx;
        this.transform.bobScale = 1 + wave * idleBobScale * 0.5 + idleBobScale * 0.5;
      } else if (mode === 'sleep') {
        const { sleepBreathPeriodMs, sleepBreathPx, sleepBreathScale } = petRenderConfig.timing;
        const phase = (elapsed % sleepBreathPeriodMs) / sleepBreathPeriodMs;
        const wave = Math.sin(phase * Math.PI * 2);
        this.transform.bobLift = -Math.abs(wave) * sleepBreathPx;
        this.transform.bobScale = 1 + wave * sleepBreathScale * 0.5 + sleepBreathScale * 0.5;
      }
      this.applyTransform();
      this.ambientRafId = requestAnimationFrame(tick);
    };
    this.ambientRafId = requestAnimationFrame(tick);
  }
}

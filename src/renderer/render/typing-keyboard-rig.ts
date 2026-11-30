import type { KeyboardInputEvent } from '@shared/types/index.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const easeOutCubic = (t: number): number => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

const easeOutBack = (t: number): number => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = clamp(t, 0, 1) - 1;
  return 1 + c3 * x * x * x + c1 * x * x;
};

function createSvgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
  }
  return el;
}

function formatKeyDisplay(ev: KeyboardInputEvent): string {
  const raw = (ev.key ?? '').trim();
  if (ev.code === 'Space' || raw.toLowerCase() === 'space' || raw === ' ') return 'Space';
  if (ev.code === 'Enter' || raw === 'Enter' || raw === '↵') return '↵';
  if (ev.code === 'Backspace' || raw === 'Backspace' || raw === '⌫') return '⌫';
  if (ev.code === 'Escape' || raw === 'Escape') return 'Esc';
  if (ev.code === 'Tab' || raw === 'Tab') return 'Tab';
  if (raw.length === 0) return '•';
  return raw.length > 5 ? raw.slice(0, 5) : raw;
}

interface FloatingBubbleSlot {
  groupEl: SVGGElement;
  glowRect: SVGRectElement;
  skirtRect: SVGRectElement;
  faceRect: SVGRectElement;
  textEl: SVGTextElement;
  active: boolean;
  startedAt: number;
  x: number;
  startY: number;
  risePx: number;
  driftX: number;
}

const BUBBLE_DURATION_MS = 760;
const BUBBLE_POOL_SIZE = 6;
const PILL_HOLD_MS = 900;
const PILL_FADE_MS = 300;
const PILL_TOTAL_MS = PILL_HOLD_MS + PILL_FADE_MS;

/**
 * 实时敲键盘 Layer 2 字母弹出装配器（仅挂载于 .pet-fx-layer，永不随 flipX 镜像，
 * 零 innerHTML 重写，配合原画打字精灵 typing_rest / typing_l / typing_r 使用）：
 *
 * 视觉布局严格避开脸部/眼镜（y<=188）与胸前蓝字 "XXL"（x=222..298, y=236..271）：
 *   1. 左右手上方两侧（左 x=166..214、右 x=300..348，y≈234..278）弹出精致白蓝圆角键帽气泡（最多 6 颗即时淡出，绝不留存历史）；
 *   2. 空格与胸口下方留白处（x=256, y=296，位于 "XXL" 之下、双手之间、键盘顶缘 y=311 之上）展示极简当前按键小胶囊（1.2s 自动淡隐）。
 */
export class TypingKeyboardRig {
  private fxWrapEl: HTMLDivElement;
  private fxSvg: SVGSVGElement;
  private pillGroupEl: SVGGElement;
  private pillBgRect: SVGRectElement;
  private pillDotEl: SVGCircleElement;
  private pillTextEl: SVGTextElement;

  private bubbles: FloatingBubbleSlot[] = [];
  private nextBubbleIdx = 0;
  private lastBubbleAt = 0;
  private lastBubbleX = 256;
  private bubbleSpreadSign = 1;
  private spaceSideToggle = 1;

  private active = false;
  private flipX = false;
  private pillUpdatedAt = Number.NEGATIVE_INFINITY;
  private pillActive = false;
  private destroyed = false;

  constructor(parentFx: HTMLElement) {
    this.fxWrapEl = document.createElement('div');
    this.fxWrapEl.setAttribute('data-pet-keyboard-fx', '1');
    this.fxWrapEl.style.position = 'absolute';
    this.fxWrapEl.style.inset = '0';
    this.fxWrapEl.style.width = '100%';
    this.fxWrapEl.style.height = '100%';
    this.fxWrapEl.style.pointerEvents = 'none';
    this.fxWrapEl.style.visibility = 'hidden';

    this.fxSvg = createSvgEl('svg', {
      viewBox: '0 0 512 512',
      preserveAspectRatio: 'xMidYMax meet',
      'aria-hidden': 'true',
    });
    this.fxSvg.style.position = 'absolute';
    this.fxSvg.style.inset = '0';
    this.fxSvg.style.width = '100%';
    this.fxSvg.style.height = '100%';
    this.fxSvg.style.overflow = 'visible';
    this.fxSvg.style.pointerEvents = 'none';

    const pill = this.buildCurrentKeyPill();
    this.pillGroupEl = pill.groupEl;
    this.pillBgRect = pill.bgRect;
    this.pillDotEl = pill.dotEl;
    this.pillTextEl = pill.textEl;
    this.fxSvg.appendChild(this.pillGroupEl);

    for (let i = 0; i < BUBBLE_POOL_SIZE; i++) {
      const slot = this.buildBubbleSlot(i);
      this.bubbles.push(slot);
      this.fxSvg.appendChild(slot.groupEl);
    }

    this.fxWrapEl.appendChild(this.fxSvg);
    parentFx.appendChild(this.fxWrapEl);
  }

  private buildCurrentKeyPill(): {
    groupEl: SVGGElement;
    bgRect: SVGRectElement;
    dotEl: SVGCircleElement;
    textEl: SVGTextElement;
  } {
    const groupEl = createSvgEl('g', {
      'data-kb-pill': '1',
      opacity: 0,
    });
    const bgRect = createSvgEl('rect', {
      x: -26,
      y: -10.5,
      width: 52,
      height: 21,
      rx: 10.5,
      fill: 'rgba(15, 23, 42, 0.86)',
      stroke: '#FFFFFF',
      'stroke-width': 2.3,
    });
    const dotEl = createSvgEl('circle', {
      cx: -15,
      cy: 0,
      r: 3.0,
      fill: '#7DD3FC',
    });
    const textEl = createSvgEl('text', {
      x: 4.5,
      y: 0.6,
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
      fill: '#F8FAFC',
      'font-size': 12,
      'font-weight': 800,
      'font-family': "'Segoe UI', 'Cascadia Code', Consolas, sans-serif",
      'letter-spacing': '0.3px',
    });
    groupEl.appendChild(bgRect);
    groupEl.appendChild(dotEl);
    groupEl.appendChild(textEl);
    return { groupEl, bgRect, dotEl, textEl };
  }

  private buildBubbleSlot(idx: number): FloatingBubbleSlot {
    const groupEl = createSvgEl('g', {
      'data-kb-bubble': String(idx),
      opacity: 0,
    });
    // 与原画白蓝迷你键盘统一的天蓝柔光 + 立体圆角键帽气泡
    const glowRect = createSvgEl('rect', {
      x: -17,
      y: -15.5,
      width: 34,
      height: 31,
      rx: 9,
      fill: '#7DD3FC',
      opacity: 0.34,
    });
    const skirtRect = createSvgEl('rect', {
      x: -14.5,
      y: -10.5,
      width: 29,
      height: 25,
      rx: 7,
      fill: '#7DD3FC',
      stroke: '#241E1C',
      'stroke-width': 2.2,
    });
    const faceRect = createSvgEl('rect', {
      x: -14.5,
      y: -13.5,
      width: 29,
      height: 24,
      rx: 6.5,
      fill: '#FFFFFF',
      stroke: '#241E1C',
      'stroke-width': 2.2,
    });
    const textEl = createSvgEl('text', {
      x: 0,
      y: -1.2,
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
      fill: '#0F172A',
      'font-size': 14.5,
      'font-weight': 800,
      'font-family': "'Segoe UI', 'Cascadia Code', Consolas, sans-serif",
    });

    groupEl.appendChild(glowRect);
    groupEl.appendChild(skirtRect);
    groupEl.appendChild(faceRect);
    groupEl.appendChild(textEl);

    return {
      groupEl,
      glowRect,
      skirtRect,
      faceRect,
      textEl,
      active: false,
      startedAt: 0,
      x: 256,
      startY: 274,
      risePx: 38,
      driftX: 0,
    };
  }

  /** 控制打字态显隐（immediate=true 用于切离/拖动/侧藏/暂停时瞬间清空） */
  setVisible(visible: boolean, immediate = false): void {
    if (this.destroyed) return;
    this.active = visible;
    if (!visible && immediate) {
      this.clearTransientFx();
      this.syncContainerVisibility(false);
    } else if (!visible) {
      // 柔和切离（如 2s 无按键自动回 idle）：立即淡隐胶囊，已有飞出气泡自然淡完
      this.pillActive = false;
      this.pillGroupEl.setAttribute('opacity', '0');
      this.syncContainerVisibility();
    }
  }

  setFlipX(flip: boolean): void {
    this.flipX = flip;
  }

  /** 收到真实/模拟敲键事件：在对应手上方弹出清晰可读的键帽字母气泡并刷新居中当前键胶囊 */
  triggerKeystroke(ev: KeyboardInputEvent, now = performance.now()): void {
    if (this.destroyed) return;
    this.active = true;
    const label = formatKeyDisplay(ev);
    const isSpace = ev.code === 'Space' || label === 'Space';
    this.spawnKeyBubble(label, ev.hand, ev.colNorm, isSpace, now);
    this.updateCurrentKeyPill(label, now);
    this.syncContainerVisibility(true);
  }

  isAnimating(): boolean {
    if (this.destroyed) return false;
    if (this.pillActive) return true;
    for (const b of this.bubbles) {
      if (b.active) return true;
    }
    return false;
  }

  tick(_dt: number, now = performance.now()): void {
    if (this.destroyed) return;

    let anyFxVisible = false;
    for (const b of this.bubbles) {
      if (!b.active) continue;
      const elapsed = now - b.startedAt;
      if (elapsed >= BUBBLE_DURATION_MS) {
        b.active = false;
        b.groupEl.setAttribute('opacity', '0');
        continue;
      }
      anyFxVisible = true;
      const t = elapsed / BUBBLE_DURATION_MS;
      const x = b.x + b.driftX * easeOutCubic(t);
      const y = b.startY - easeOutCubic(t) * b.risePx;
      let scale: number;
      if (elapsed < 120) {
        scale = lerp(0.58, 1.0, easeOutBack(elapsed / 120));
      } else {
        scale = lerp(1.0, 0.92, (elapsed - 120) / (BUBBLE_DURATION_MS - 120));
      }
      let opacity: number;
      if (elapsed < 55) {
        opacity = elapsed / 55;
      } else if (elapsed > BUBBLE_DURATION_MS - 220) {
        opacity = clamp((BUBBLE_DURATION_MS - elapsed) / 220, 0, 1);
      } else {
        opacity = 1;
      }
      b.groupEl.setAttribute(
        'transform',
        `translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(${scale.toFixed(3)})`,
      );
      b.groupEl.setAttribute('opacity', opacity.toFixed(3));
    }

    if (this.pillActive) {
      const elapsed = now - this.pillUpdatedAt;
      if (elapsed >= PILL_TOTAL_MS || !this.active) {
        this.pillActive = false;
        this.pillGroupEl.setAttribute('opacity', '0');
      } else {
        anyFxVisible = true;
        const popScale = elapsed < 95 ? lerp(0.86, 1.0, easeOutBack(elapsed / 95)) : 1.0;
        const opacity =
          elapsed <= PILL_HOLD_MS ? 1.0 : clamp(1 - (elapsed - PILL_HOLD_MS) / PILL_FADE_MS, 0, 1);
        this.pillGroupEl.setAttribute(
          'transform',
          `translate(256, 296) scale(${popScale.toFixed(3)})`,
        );
        this.pillGroupEl.setAttribute('opacity', opacity.toFixed(3));
      }
    }

    this.syncContainerVisibility(anyFxVisible);
  }

  destroy(): void {
    this.destroyed = true;
    this.clearTransientFx();
    if (this.fxWrapEl.parentElement) {
      this.fxWrapEl.parentElement.removeChild(this.fxWrapEl);
    }
    this.bubbles = [];
  }

  private spawnKeyBubble(
    label: string,
    hand: 'left' | 'right',
    colNorm: number,
    isSpace: boolean,
    now: number,
  ): void {
    const slot = this.bubbles[this.nextBubbleIdx % BUBBLE_POOL_SIZE];
    this.nextBubbleIdx = (this.nextBubbleIdx + 1) % BUBBLE_POOL_SIZE;

    // 严格避开胸前蓝字 "XXL"（x=222..298, y=236..271）与脸部/眼镜（y<=188）：
    // 左手键弹出在左肩/左手外侧上方 (x=166..210)，右手键弹出在右肩/右手外侧上方 (x=304..348)，
    // flipX=true 时左右列镜像对齐对应手，但文字本身永不镜像！
    const visualHand: 'left' | 'right' = this.flipX
      ? hand === 'left'
        ? 'right'
        : 'left'
      : hand;
    const visualCol = this.flipX ? 1 - clamp(colNorm, 0, 1) : clamp(colNorm, 0, 1);

    let x: number;
    let driftX: number;
    if (isSpace) {
      const side = this.spaceSideToggle;
      this.spaceSideToggle *= -1;
      x = side < 0 ? 190 : 324;
      driftX = side * 12;
    } else if (visualHand === 'left') {
      const localT = clamp(visualCol / 0.52, 0, 1);
      x = lerp(158, 206, localT);
      driftX = -14 + localT * 8;
    } else {
      const localT = clamp((visualCol - 0.48) / 0.52, 0, 1);
      x = lerp(308, 356, localT);
      driftX = 6 + localT * 10;
    }

    if (now - this.lastBubbleAt < 320 && Math.abs(x - this.lastBubbleX) < 30) {
      const minX = visualHand === 'left' && !isSpace ? 150 : isSpace ? 174 : 304;
      const maxX = visualHand === 'left' && !isSpace ? 210 : isSpace ? 340 : 366;
      x = clamp(x + this.bubbleSpreadSign * 22, minX, maxX);
      this.bubbleSpreadSign *= -1;
    }
    this.lastBubbleAt = now;
    this.lastBubbleX = x;

    const len = label.length;
    const w = len <= 1 ? 29 : len <= 2 ? 36 : len <= 3 ? 44 : len <= 4 ? 52 : 60;
    const halfW = w * 0.5;
    const fontSize = len <= 1 ? 15 : len <= 3 ? 13 : 11.5;

    slot.glowRect.setAttribute('x', (-halfW - 2.5).toFixed(1));
    slot.glowRect.setAttribute('width', (w + 5).toFixed(1));
    slot.skirtRect.setAttribute('x', (-halfW).toFixed(1));
    slot.skirtRect.setAttribute('width', w.toFixed(1));
    slot.faceRect.setAttribute('x', (-halfW).toFixed(1));
    slot.faceRect.setAttribute('width', w.toFixed(1));
    slot.textEl.setAttribute('font-size', String(fontSize));
    slot.textEl.textContent = label;

    slot.active = true;
    slot.startedAt = now;
    slot.x = x;
    slot.startY = 274;
    slot.risePx = 38;
    slot.driftX = driftX;
    slot.groupEl.setAttribute('transform', `translate(${x.toFixed(1)}, 274) scale(0.75)`);
    slot.groupEl.setAttribute('opacity', '1');
  }

  private updateCurrentKeyPill(label: string, now: number): void {
    const w = Math.max(44, Math.min(82, 26 + label.length * 9));
    const halfW = w * 0.5;
    this.pillBgRect.setAttribute('x', (-halfW).toFixed(1));
    this.pillBgRect.setAttribute('width', w.toFixed(1));
    this.pillDotEl.setAttribute('cx', (-halfW + 10.5).toFixed(1));
    this.pillTextEl.setAttribute('x', '4.5');
    this.pillTextEl.textContent = label;
    this.pillUpdatedAt = now;
    this.pillActive = true;
    this.pillGroupEl.setAttribute('transform', 'translate(256, 296) scale(0.92)');
    this.pillGroupEl.setAttribute('opacity', '1');
  }

  private syncContainerVisibility(hasActiveFx?: boolean): void {
    const showFx =
      hasActiveFx !== undefined
        ? hasActiveFx
        : this.pillActive || this.bubbles.some((b) => b.active);
    this.fxWrapEl.style.visibility = showFx ? 'visible' : 'hidden';
  }

  private clearTransientFx(): void {
    this.pillActive = false;
    this.pillGroupEl.setAttribute('opacity', '0');
    this.pillTextEl.textContent = '';
    for (const b of this.bubbles) {
      b.active = false;
      b.groupEl.setAttribute('opacity', '0');
      b.textEl.textContent = '';
    }
  }
}

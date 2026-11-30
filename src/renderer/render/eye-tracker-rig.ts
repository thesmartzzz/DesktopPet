import { petRenderConfig } from './config';

export type EyeProfile = 'idle' | 'click' | 'drag';

type EyeLayerKey = 'sclera' | 'iris_l' | 'iris_r' | 'cover';

const EYE_PROFILES: readonly EyeProfile[] = ['idle', 'click', 'drag'];
const EYE_LAYERS: readonly EyeLayerKey[] = ['sclera', 'iris_l', 'iris_r', 'cover'];

/** 与 scripts/generate-walk-sprites.py 一致的躯干旋转支点（512x512 归一化百分比） */
const WALK_HEAD_ORIGIN_CSS = `${((260 / 512) * 100).toFixed(5)}% ${((344 / 512) * 100).toFixed(5)}%`;

interface SpriteEyeBinding {
  profile: EyeProfile;
  headRotDeg: number;
  headShiftY512: number;
}

/**
 * 精灵图 → 眼部子层配置映射：
 * - idle / walk_0~3 / typing_rest / typing_l / typing_r 共用 idle 眼部资产
 *   （typing_rest/l/r 与 idle 头部像素 0.00 MAE 对齐，walk_0~3 叠加头部旋转与贴地偏移）
 * - click / drag 使用各自专属眼部资产
 * - smile / sleep / blink 不在表中（闭眼/眯眼态自动隐藏眼部子层，零穿帮）
 */
const SPRITE_EYE_BINDING: Readonly<Record<string, SpriteEyeBinding>> = {
  idle: { profile: 'idle', headRotDeg: 0, headShiftY512: 0 },
  typing_rest: { profile: 'idle', headRotDeg: 0, headShiftY512: 0 },
  typing_l: { profile: 'idle', headRotDeg: 0, headShiftY512: 0 },
  typing_r: { profile: 'idle', headRotDeg: 0, headShiftY512: 0 },
  walk_0: { profile: 'idle', headRotDeg: 2.2, headShiftY512: 10 },
  walk_1: { profile: 'idle', headRotDeg: 1.2, headShiftY512: -1 },
  walk_2: { profile: 'idle', headRotDeg: 2.2, headShiftY512: 4 },
  walk_3: { profile: 'idle', headRotDeg: 1.2, headShiftY512: 0 },
  click: { profile: 'click', headRotDeg: 0, headShiftY512: 0 },
  drag: { profile: 'drag', headRotDeg: 0, headShiftY512: 0 },
};

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

type ProfileImageBundle = Record<EyeLayerKey, HTMLImageElement>;

/**
 * Live2D 级原画像素分层眼球追踪装配器（挂载在 SpriteRenderer 的 .pet-rig 内，
 * 位于底图 <img> 之上、propsEl 之下）。
 *
 * 图层顺序（从底到顶，全部 512x512 RGBA 同坐标系）：
 *   1. {profile}_sclera.png  — 遮盖静态原虹膜，保留原画眼白与上睑投影
 *   2. {profile}_iris_l.png  — 左眼原画虹膜 + 琥珀月牙 + 高光（随视线平移）
 *   3. {profile}_iris_r.png  — 右眼原画虹膜 + 琥珀月牙 + 高光（随视线平移）
 *   4. {profile}_cover.png   — 原画上睫毛 + 眼角 + 眼镜框 + 下睑皮肤遮罩
 */
export class EyeTrackerRig {
  private containerEl: HTMLDivElement;
  private frameEl: HTMLDivElement;
  private scleraImg: HTMLImageElement;
  private irisLImg: HTMLImageElement;
  private irisRImg: HTMLImageElement;
  private coverImg: HTMLImageElement;

  private bundles = new Map<EyeProfile, ProfileImageBundle>();
  private enabled = true;
  private activeBinding: SpriteEyeBinding | null = SPRITE_EYE_BINDING.idle ?? null;
  private appliedProfile: EyeProfile | null = null;
  private destroyed = false;

  // 屏幕归一化视线目标与平滑阻尼状态（在屏幕空间阻尼，再用当前帧逆矩阵映射到眼眶局部，
  // 从而在拖动钟摆摆动、侧边 19°、顶部 180° 倒挂与行走转向时具备自然的前庭-眼动反射）
  private targetX = 0;
  private targetY = 0;
  private curX = 0;
  private curY = 0;

  // 缓存上次写入的 DOM 样式，避免无效重排与样式脏写
  private lastVisible = false;
  private lastBoxKey = '';
  private lastFrameTransform = '';
  private lastIrisTransform = '';

  // 记录最近一次同步的容器姿态，便于切换精灵/开关时立即刷新
  private lastRotationDeg = 0;
  private lastFlipX = false;
  private lastBoxW = 0;
  private lastBoxH = 0;

  constructor(parentRig: HTMLElement) {
    this.containerEl = document.createElement('div');
    this.containerEl.setAttribute('data-pet-eyes', '1');
    this.containerEl.style.position = 'absolute';
    this.containerEl.style.left = '0';
    this.containerEl.style.top = '0';
    this.containerEl.style.width = '100%';
    this.containerEl.style.height = '100%';
    this.containerEl.style.pointerEvents = 'none';
    this.containerEl.style.visibility = 'hidden';

    this.frameEl = document.createElement('div');
    this.frameEl.setAttribute('data-pet-eyes-frame', '1');
    this.frameEl.style.position = 'absolute';
    this.frameEl.style.inset = '0';
    this.frameEl.style.width = '100%';
    this.frameEl.style.height = '100%';
    this.frameEl.style.transformOrigin = WALK_HEAD_ORIGIN_CSS;
    this.frameEl.style.willChange = 'transform';
    this.frameEl.style.pointerEvents = 'none';

    this.scleraImg = this.createLayerImg('sclera', false);
    this.irisLImg = this.createLayerImg('iris-l', true);
    this.irisRImg = this.createLayerImg('iris-r', true);
    this.coverImg = this.createLayerImg('cover', false);

    this.frameEl.appendChild(this.scleraImg);
    this.frameEl.appendChild(this.irisLImg);
    this.frameEl.appendChild(this.irisRImg);
    this.frameEl.appendChild(this.coverImg);
    this.containerEl.appendChild(this.frameEl);
    parentRig.appendChild(this.containerEl);
  }

  private createLayerImg(layerName: string, animated: boolean): HTMLImageElement {
    const img = document.createElement('img');
    img.setAttribute('data-eye-layer', layerName);
    img.draggable = false;
    img.decoding = 'sync';
    img.style.position = 'absolute';
    img.style.inset = '0';
    img.style.width = '100%';
    img.style.height = '100%';
    img.style.display = 'block';
    img.style.objectFit = 'fill';
    img.style.userSelect = 'none';
    (img.style as CSSStyleDeclaration & { webkitUserDrag?: string }).webkitUserDrag = 'none';
    img.style.pointerEvents = 'none';
    if (animated) {
      img.style.willChange = 'transform';
    }
    return img;
  }

  async preloadAll(): Promise<void> {
    if (this.destroyed) return;
    await Promise.allSettled(EYE_PROFILES.map((profile) => this.loadProfile(profile)));
    if (!this.destroyed) {
      this.syncProfileAndVisibility();
      this.applyCurrentFrame();
    }
  }

  private async loadProfile(profile: EyeProfile): Promise<void> {
    if (this.bundles.has(profile)) return;
    const base = petRenderConfig.eye.basePath;
    const loaded = await Promise.all(
      EYE_LAYERS.map((layer) => this.loadImage(`${base}/${profile}_${layer}.png`)),
    );
    if (this.destroyed) return;
    this.bundles.set(profile, {
      sclera: loaded[0],
      iris_l: loaded[1],
      iris_r: loaded[2],
      cover: loaded[3],
    });
  }

  private loadImage(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        const done = (): void => resolve(img);
        if (typeof img.decode === 'function') {
          img.decode().then(done).catch(done);
        } else {
          done();
        }
      };
      img.onerror = () => reject(new Error(`eye asset load failed: ${url}`));
      img.src = url;
    });
  }

  /** 与 SpriteRenderer.setSpriteImmediate 同步，保证 blink/smile/sleep 瞬间隐藏零闪帧 */
  setSprite(spriteName: string): void {
    if (this.destroyed) return;
    this.activeBinding = SPRITE_EYE_BINDING[spriteName] ?? null;
    this.syncProfileAndVisibility();
    this.applyCurrentFrame();
  }

  setTarget(nx: number, ny: number): void {
    if (this.destroyed) return;
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) return;
    this.targetX = clamp(nx, -1, 1);
    this.targetY = clamp(ny, -1, 1);
  }

  setEnabled(enabled: boolean): void {
    if (this.destroyed || enabled === this.enabled) return;
    this.enabled = enabled;
    if (!enabled) {
      this.targetX = 0;
      this.targetY = 0;
      this.curX = 0;
      this.curY = 0;
    }
    this.syncProfileAndVisibility();
    this.applyCurrentFrame();
  }

  /** 是否仍处于视线阻尼收敛过程中（供 PetCanvas 维持 60fps 丝滑渲染） */
  isAnimating(): boolean {
    if (this.destroyed || !this.enabled || !this.lastVisible) return false;
    const eps = petRenderConfig.eye.settleEpsilon;
    return Math.abs(this.targetX - this.curX) > eps || Math.abs(this.targetY - this.curY) > eps;
  }

  /** 每帧阻尼推进并同步最新的 .pet-rig 姿态与容器尺寸 */
  update(dt: number, rotationDeg: number, flipX: boolean, rigWidth: number, rigHeight: number): void {
    if (this.destroyed) return;
    this.lastRotationDeg = rotationDeg;
    this.lastFlipX = flipX;
    if (rigWidth > 0 && rigHeight > 0) {
      this.lastBoxW = rigWidth;
      this.lastBoxH = rigHeight;
    }

    if (this.enabled && dt > 0) {
      const tau = Math.max(0.01, petRenderConfig.eye.tauSec);
      const alpha = 1 - Math.exp(-dt / tau);
      this.curX += (this.targetX - this.curX) * alpha;
      this.curY += (this.targetY - this.curY) * alpha;
      const snapEps = petRenderConfig.eye.settleEpsilon * 0.25;
      if (Math.abs(this.targetX - this.curX) < snapEps) this.curX = this.targetX;
      if (Math.abs(this.targetY - this.curY) < snapEps) this.curY = this.targetY;
    }

    this.applyCurrentFrame();
  }

  /** 仅同步姿态与尺寸（无时间步进，用于 setPose/setFlipX/setScale 即时响应） */
  syncTransform(rotationDeg: number, flipX: boolean, rigWidth: number, rigHeight: number): void {
    if (this.destroyed) return;
    this.lastRotationDeg = rotationDeg;
    this.lastFlipX = flipX;
    if (rigWidth > 0 && rigHeight > 0) {
      this.lastBoxW = rigWidth;
      this.lastBoxH = rigHeight;
    }
    this.applyCurrentFrame();
  }

  destroy(): void {
    this.destroyed = true;
    if (this.containerEl.parentElement) {
      this.containerEl.parentElement.removeChild(this.containerEl);
    }
    this.bundles.clear();
  }

  private syncProfileAndVisibility(): void {
    const binding = this.activeBinding;
    const bundle = binding ? this.bundles.get(binding.profile) : undefined;
    const shouldShow = Boolean(this.enabled && binding && bundle);

    if (shouldShow && binding && bundle && this.appliedProfile !== binding.profile) {
      this.scleraImg.src = bundle.sclera.src;
      this.irisLImg.src = bundle.iris_l.src;
      this.irisRImg.src = bundle.iris_r.src;
      this.coverImg.src = bundle.cover.src;
      this.appliedProfile = binding.profile;
    }

    if (shouldShow !== this.lastVisible) {
      this.lastVisible = shouldShow;
      this.containerEl.style.visibility = shouldShow ? 'visible' : 'hidden';
    }
  }

  private applyCurrentFrame(): void {
    if (!this.lastVisible || !this.activeBinding) return;

    // 1. 精确对齐底图 <img style="object-fit: contain; object-position: center bottom"> 的绘制正方形
    const w = this.lastBoxW;
    const h = this.lastBoxH;
    const drawn = w > 0 && h > 0 ? Math.min(w, h) : 0;
    if (drawn > 0) {
      const left = (w - drawn) / 2;
      const top = h - drawn;
      const boxKey = `${left.toFixed(2)},${top.toFixed(2)},${drawn.toFixed(2)}`;
      if (boxKey !== this.lastBoxKey) {
        this.lastBoxKey = boxKey;
        this.containerEl.style.left = `${left.toFixed(2)}px`;
        this.containerEl.style.top = `${top.toFixed(2)}px`;
        this.containerEl.style.width = `${drawn.toFixed(2)}px`;
        this.containerEl.style.height = `${drawn.toFixed(2)}px`;
      }
    }

    const scale512 = drawn > 0 ? drawn / 512 : 400 / 512;

    // 2. walk_0~3 共用 idle 眼部资产时的精确头部旋转 + 贴地垂直偏移
    const { headRotDeg, headShiftY512 } = this.activeBinding;
    const frameCss =
      Math.abs(headRotDeg) > 1e-3 || Math.abs(headShiftY512) > 1e-3
        ? `translate3d(0px, ${(headShiftY512 * scale512).toFixed(2)}px, 0px) rotate(${headRotDeg.toFixed(2)}deg)`
        : 'none';
    if (frameCss !== this.lastFrameTransform) {
      this.lastFrameTransform = frameCss;
      this.frameEl.style.transform = frameCss;
    }

    // 3. 屏幕归一化视线向量 → 完整逆变换到眼眶局部坐标系：
    //    正向渲染为 Rot(R) * ScaleX(flipX ? -1 : 1) * Rot(H) * local
    //    故严格逆变换为 Rot(-H) * ScaleX(flipX ? -1 : 1) * Rot(-R) * screen
    const radR = (-this.lastRotationDeg * Math.PI) / 180;
    const cosR = Math.cos(radR);
    const sinR = Math.sin(radR);
    const rx = this.curX * cosR - this.curY * sinR;
    const ry = this.curX * sinR + this.curY * cosR;

    const fx = this.lastFlipX ? -rx : rx;
    const fy = ry;

    let localX = fx;
    let localY = fy;
    if (Math.abs(headRotDeg) > 1e-3) {
      const radH = (-headRotDeg * Math.PI) / 180;
      const cosH = Math.cos(radH);
      const sinH = Math.sin(radH);
      localX = fx * cosH - fy * sinH;
      localY = fx * sinH + fy * cosH;
    }

    // 椭圆钳位，确保斜向（45°）看角落时虹膜行程贴合真实眼眶椭圆而非超界方形
    const mag = Math.hypot(localX, localY);
    if (mag > 1) {
      localX /= mag;
      localY /= mag;
    }

    const cfg = petRenderConfig.eye;
    const px = localX * cfg.maxOffsetX512 * scale512;
    const py = localY * cfg.maxOffsetY512 * scale512;
    const irisCss = `translate3d(${px.toFixed(2)}px, ${py.toFixed(2)}px, 0px)`;
    if (irisCss !== this.lastIrisTransform) {
      this.lastIrisTransform = irisCss;
      this.irisLImg.style.transform = irisCss;
      this.irisRImg.style.transform = irisCss;
    }
  }
}

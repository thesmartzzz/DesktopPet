import type { PetState, SideHideSide } from '@shared/types/index.js';

export type WalkDirection = 'left' | 'right';
export type { SideHideSide };

export interface PropsRenderContext {
  state: PetState;
  sideHideSide: SideHideSide;
  sideHidePeeking: boolean;
  walkDirection: WalkDirection;
  thinkingIdea: boolean;
  /** 调试/配件覆盖开关（可选，默认随状态自动决定） */
  accessoryOverride?: {
    headphone?: boolean;
    laptop?: boolean;
  };
}

const STYLE_ID = 'xxl-pet-fx-keyframes';

const FX_KEYFRAMES_CSS = `
@keyframes xxl-float-note {
  0% { opacity: 0; transform: translate(0px, 8px) rotate(-10deg) scale(0.65); }
  20% { opacity: 0.96; transform: translate(var(--dx, 10px), -14px) rotate(8deg) scale(1); }
  65% { opacity: 0.9; transform: translate(calc(var(--dx, 10px) * -0.3), -48px) rotate(-8deg) scale(1.04); }
  100% { opacity: 0; transform: translate(calc(var(--dx, 10px) * 0.9), -76px) rotate(10deg) scale(0.82); }
}
@keyframes xxl-float-zzz {
  0% { opacity: 0; transform: translate(0px, 10px) scale(0.6); }
  20% { opacity: 0.92; transform: translate(8px, -12px) scale(0.92); }
  65% { opacity: 0.8; transform: translate(-4px, -44px) scale(1.06); }
  100% { opacity: 0; transform: translate(12px, -74px) scale(1.18); }
}
@keyframes xxl-think-dot {
  0%, 80%, 100% { opacity: 0.35; transform: translateY(0px); }
  40% { opacity: 1; transform: translateY(-3px); }
}
@keyframes xxl-bulb-pop {
  0% { opacity: 0; transform: scale(0.4) translateY(8px); }
  55% { opacity: 1; transform: scale(1.12) translateY(-2px); }
  100% { opacity: 1; transform: scale(1) translateY(0px); }
}
@keyframes xxl-sparkle-rise {
  0% { opacity: 0; transform: translateY(10px) scale(0.4) rotate(0deg); }
  25% { opacity: 1; transform: translateY(-8px) scale(1.08) rotate(16deg); }
  75% { opacity: 0.85; transform: translateY(-36px) scale(0.95) rotate(-10deg); }
  100% { opacity: 0; transform: translateY(-54px) scale(0.5) rotate(18deg); }
}
@keyframes xxl-dust-puff {
  0% { opacity: 0; transform: translate(0px, 0px) scale(0.4); }
  25% { opacity: 0.78; transform: translate(var(--dust-x, -14px), -4px) scale(0.92); }
  100% { opacity: 0; transform: translate(calc(var(--dust-x, -14px) * 2.3), -13px) scale(1.3); }
}
@keyframes xxl-headphone-beat {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.018); }
}
@keyframes xxl-peek-pop {
  0% { opacity: 0; transform: scale(0.5); }
  50% { opacity: 1; transform: scale(1.1); }
  100% { opacity: 0.92; transform: scale(1); }
}
@keyframes xxl-sweat-drop {
  0% { opacity: 0; transform: translateY(-4px) scale(0.76); }
  20% { opacity: 0.96; transform: translateY(0px) scale(1); }
  76% { opacity: 0.9; transform: translateY(15px) scale(0.96); }
  100% { opacity: 0; transform: translateY(20px) scale(0.8); }
}
@keyframes xxl-kick-flutter {
  0%, 100% { opacity: 0.88; transform: translate(0px, 0px) rotate(-5deg); }
  50% { opacity: 0.35; transform: translate(2px, -3px) rotate(6deg); }
}
@keyframes xxl-lift-pulse {
  0%, 100% { opacity: 0.82; transform: translateY(0px); }
  50% { opacity: 0.42; transform: translateY(-3px); }
}
.xxl-rig-prop-svg,
.xxl-fx-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  overflow: visible;
}
.xxl-hp-group {
  transform-box: fill-box;
  transform-origin: center;
  animation: xxl-headphone-beat 0.65s ease-in-out infinite;
}
.xxl-note-p {
  transform-box: fill-box;
  transform-origin: center;
  animation: xxl-float-note 2.4s ease-in-out infinite;
}
.xxl-zzz-p {
  transform-box: fill-box;
  transform-origin: center;
  animation: xxl-float-zzz 2.8s ease-in-out infinite;
}
.xxl-think-d {
  animation: xxl-think-dot 1.2s ease-in-out infinite;
}
.xxl-bulb {
  transform-box: fill-box;
  transform-origin: center;
  animation: xxl-bulb-pop 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
}
.xxl-sparkle-p {
  transform-box: fill-box;
  transform-origin: center;
  animation: xxl-sparkle-rise 1.6s ease-out infinite;
}
.xxl-dust-p {
  transform-box: fill-box;
  transform-origin: center;
  animation: xxl-dust-puff 0.57s ease-out infinite;
}
.xxl-peek-mark {
  transform-box: fill-box;
  transform-origin: center;
  animation: xxl-peek-pop 0.32s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
}
.xxl-sweat-p {
  transform-box: fill-box;
  transform-origin: center;
  animation: xxl-sweat-drop 1.05s ease-in-out infinite;
}
.xxl-kick-p {
  transform-box: fill-box;
  transform-origin: center;
  animation: xxl-kick-flutter 0.24s ease-in-out infinite;
}
.xxl-lift-p {
  transform-box: fill-box;
  transform-origin: center;
  animation: xxl-lift-pulse 0.65s ease-in-out infinite;
}
`;

export function ensurePetFxStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = FX_KEYFRAMES_CSS;
  document.head.appendChild(style);
}

/**
 * Layer 1（随 .pet-rig 同步变换与 flipX）：
 * 严格按 512×512 精灵锚点对齐的赛璐璐道具 SVG（头戴耳机、拖动拎起动感特效）。
 * 实时打字键盘与动态敲击双手由独立零闪烁的 TypingKeyboardRig 负责渲染。
 */
export function buildRigPropsMarkup(ctx: PropsRenderContext): string {
  const showHeadphone =
    ctx.accessoryOverride?.headphone !== undefined
      ? ctx.accessoryOverride.headphone
      : ctx.state === 'listeningMusic';

  const parts: string[] = [];

  if (showHeadphone) {
    parts.push(`
      <g class="xxl-hp-group">
        <path
          d="M 164 150 C 160 56, 204 18, 258 18 C 312 18, 356 56, 352 150"
          fill="none"
          stroke="#241E1C"
          stroke-width="20"
          stroke-linecap="round"
        />
        <path
          d="M 164 150 C 160 56, 204 18, 258 18 C 312 18, 356 56, 352 150"
          fill="none"
          stroke="#1E3A8A"
          stroke-width="13"
          stroke-linecap="round"
        />
        <path
          d="M 176 92 C 194 42, 224 26, 258 26 C 292 26, 322 42, 340 92"
          fill="none"
          stroke="#4F83F1"
          stroke-width="3.6"
          stroke-linecap="round"
          opacity="0.85"
        />
        <g transform="translate(165, 152) rotate(-8)">
          <ellipse cx="4" cy="0" rx="11" ry="25" fill="#1E293B" stroke="#241E1C" stroke-width="3.5" />
          <ellipse cx="-4" cy="0" rx="16" ry="26" fill="#FFFFFF" stroke="#241E1C" stroke-width="3.8" />
          <path d="M -4 -22 A 14 22 0 0 0 -4 22 A 10 20 0 0 1 -4 -22 Z" fill="#DCE6F5" />
          <ellipse cx="-6" cy="0" rx="8" ry="15" fill="none" stroke="#3B82F6" stroke-width="3" />
          <ellipse cx="-10" cy="-9" rx="3" ry="5.5" fill="#FFFFFF" opacity="0.9" />
        </g>
        <g transform="translate(351, 152) rotate(8)">
          <ellipse cx="-4" cy="0" rx="11" ry="25" fill="#1E293B" stroke="#241E1C" stroke-width="3.5" />
          <ellipse cx="4" cy="0" rx="16" ry="26" fill="#FFFFFF" stroke="#241E1C" stroke-width="3.8" />
          <path d="M 4 -22 A 14 22 0 0 1 4 22 A 10 20 0 0 0 4 -22 Z" fill="#DCE6F5" />
          <ellipse cx="6" cy="0" rx="8" ry="15" fill="none" stroke="#3B82F6" stroke-width="3" />
          <ellipse cx="10" cy="-9" rx="3" ry="5.5" fill="#FFFFFF" opacity="0.9" />
        </g>
      </g>
    `);
  }

  if (ctx.state === 'dragging') {
    // Layer 1（随 .pet-rig 拎起上抬、拉伸和钟摆摆动同步移动）：
    // 1) 头顶上方拎起提拉弧线  2) 右额头发际滑落汗滴  3) 左上惊慌短线  4) 伸手/双脚空中蹬腿动感线
    parts.push(`
      <g>
        <!-- 头顶上方极简拎起悬浮提拉弧线 (x≈316, y≈4..22) -->
        <g class="xxl-lift-p">
          <path d="M 294 22 Q 316 4, 338 22" fill="none" stroke="#FFFFFF" stroke-width="6.5" stroke-linecap="round" opacity="0.88" />
          <path d="M 294 22 Q 316 4, 338 22" fill="none" stroke="#60A5FA" stroke-width="3.2" stroke-linecap="round" />
          <path d="M 304 12 L 316 3 L 328 12" fill="none" stroke="#3B82F6" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
        </g>
        <!-- 人物右额头（右眉外上方发际角 x=360, y=114）下滑赛璐璐小汗滴：外层静态定位 + 内层 CSS 动画 -->
        <g transform="translate(360, 114)">
          <g class="xxl-sweat-p">
            <path
              d="M 0 -10.5 C 4.5 -2, 7.2 3, 7.2 6.6 C 7.2 10.6, 4 13, 0 13 C -4 13, -7.2 10.6, -7.2 6.6 C -7.2 3, -4.5 -2, 0 -10.5 Z"
              fill="#60A5FA"
              stroke="#241E1C"
              stroke-width="2.6"
              stroke-linejoin="round"
            />
            <ellipse cx="-2.4" cy="5.2" rx="1.8" ry="3.8" fill="#FFFFFF" opacity="0.9" transform="rotate(-12, -2.4, 5.2)" />
          </g>
        </g>
        <!-- 头顶左侧惊慌小短线（外层静态定位 + 内层 CSS 动画） -->
        <g transform="translate(242, 62)">
          <g class="xxl-lift-p">
            <line x1="0" y1="0" x2="-12" y2="-10" stroke="#FFFFFF" stroke-width="6.5" stroke-linecap="round" />
            <line x1="0" y1="0" x2="-12" y2="-10" stroke="#FB923C" stroke-width="3.4" stroke-linecap="round" />
            <line x1="-6" y1="12" x2="-20" y2="10" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round" />
            <line x1="-6" y1="12" x2="-20" y2="10" stroke="#FDBA74" stroke-width="3.2" stroke-linecap="round" />
          </g>
        </g>
        <!-- 左伸手慌张小动感线 (x≈136, y≈226) -->
        <g class="xxl-kick-p">
          <path d="M 134 214 Q 124 226, 132 240" fill="none" stroke="#FFFFFF" stroke-width="5.5" stroke-linecap="round" opacity="0.85" />
          <path d="M 134 214 Q 124 226, 132 240" fill="none" stroke="#93C5FD" stroke-width="2.8" stroke-linecap="round" />
        </g>
        <!-- 双脚空中蹬腿挣扎弧线 (左脚 x≈112,y≈428；右脚 x≈294,y≈462) -->
        <g class="xxl-kick-p" style="animation-delay: 0s;">
          <path d="M 110 416 Q 100 434, 112 450" fill="none" stroke="#FFFFFF" stroke-width="5.5" stroke-linecap="round" opacity="0.85" />
          <path d="M 110 416 Q 100 434, 112 450" fill="none" stroke="#60A5FA" stroke-width="2.8" stroke-linecap="round" />
        </g>
        <g class="xxl-kick-p" style="animation-delay: 0.12s;">
          <path d="M 295 446 Q 305 462, 294 476" fill="none" stroke="#FFFFFF" stroke-width="5.5" stroke-linecap="round" opacity="0.85" />
          <path d="M 295 446 Q 305 462, 294 476" fill="none" stroke="#60A5FA" stroke-width="2.8" stroke-linecap="round" />
        </g>
      </g>
    `);
  }

  if (parts.length === 0) return '';
  return `<svg class="xxl-rig-prop-svg" viewBox="0 0 512 512" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${parts.join('')}</svg>`;
}

/**
 * Layer 2（独立于 flipX，绝不镜像文字与符号）：
 * 音符、Zzz、思考云与灯泡、开心星心、行走地面投影与尘埃、侧边/顶部悬停惊喜线。
 * （实时敲键弹出字母气泡由 TypingKeyboardRig 的 Layer 2 独立驱动，避免 innerHTML 闪烁）
 */
export function buildFxLayerMarkup(ctx: PropsRenderContext): string {
  const parts: string[] = [];

  switch (ctx.state) {
    case 'listeningMusic':
      parts.push(`
        <g font-family="'Segoe UI Symbol', 'Segoe UI', sans-serif" font-weight="700" text-anchor="middle" paint-order="stroke">
          <text class="xxl-note-p" x="132" y="138" font-size="30" fill="#3B82F6" stroke="#FFFFFF" stroke-width="5" style="--dx:-14px; animation-delay:0s;">♪</text>
          <text class="xxl-note-p" x="382" y="134" font-size="32" fill="#EC4899" stroke="#FFFFFF" stroke-width="5" style="--dx:14px; animation-delay:0.65s;">♫</text>
          <text class="xxl-note-p" x="148" y="92" font-size="26" fill="#6366F1" stroke="#FFFFFF" stroke-width="4.5" style="--dx:-10px; animation-delay:1.25s;">♬</text>
          <text class="xxl-note-p" x="368" y="88" font-size="26" fill="#0EA5E9" stroke="#FFFFFF" stroke-width="4.5" style="--dx:12px; animation-delay:1.85s;">♪</text>
        </g>
      `);
      break;

    case 'sleeping':
      parts.push(`
        <g font-family="'Segoe UI', 'Microsoft YaHei', sans-serif" font-weight="800" text-anchor="middle" paint-order="stroke">
          <text class="xxl-zzz-p" x="332" y="148" font-size="22" fill="#60A5FA" stroke="#FFFFFF" stroke-width="5" style="animation-delay:0s;">z</text>
          <text class="xxl-zzz-p" x="356" y="122" font-size="28" fill="#3B82F6" stroke="#FFFFFF" stroke-width="5.5" style="animation-delay:0.9s;">Z</text>
          <text class="xxl-zzz-p" x="382" y="94" font-size="34" fill="#1D4ED8" stroke="#FFFFFF" stroke-width="6" style="animation-delay:1.8s;">Z</text>
        </g>
      `);
      break;

    case 'yawning':
      parts.push(`
        <g font-family="'Segoe UI', sans-serif" font-weight="800" text-anchor="middle" paint-order="stroke">
          <text class="xxl-zzz-p" x="348" y="134" font-size="24" fill="#93C5FD" stroke="#FFFFFF" stroke-width="5" style="animation-delay:0.1s;">z</text>
          <text class="xxl-zzz-p" x="372" y="106" font-size="28" fill="#60A5FA" stroke="#FFFFFF" stroke-width="5" style="animation-delay:1.0s;">Z</text>
        </g>
      `);
      break;

    case 'thinking':
      parts.push(`
        <g>
          <circle cx="336" cy="126" r="6" fill="#FFFFFF" stroke="#241E1C" stroke-width="3" />
          <circle cx="354" cy="108" r="9.5" fill="#FFFFFF" stroke="#241E1C" stroke-width="3" />
          ${
            ctx.thinkingIdea
              ? `
                <g transform="translate(396, 66)">
                  <g class="xxl-bulb">
                    <line x1="0" y1="-34" x2="0" y2="-44" stroke="#F59E0B" stroke-width="4" stroke-linecap="round" />
                    <line x1="-26" y1="-22" x2="-34" y2="-29" stroke="#F59E0B" stroke-width="4" stroke-linecap="round" />
                    <line x1="26" y1="-22" x2="34" y2="-29" stroke="#F59E0B" stroke-width="4" stroke-linecap="round" />
                    <line x1="-32" y1="2" x2="-41" y2="2" stroke="#FBBF24" stroke-width="3.6" stroke-linecap="round" />
                    <line x1="32" y1="2" x2="41" y2="2" stroke="#FBBF24" stroke-width="3.6" stroke-linecap="round" />
                    <path
                      d="M -18 -2 C -18 -14, -10 -22, 0 -22 C 10 -22, 18 -14, 18 -2 C 18 6, 11 11, 9 18 L -9 18 C -11 11, -18 6, -18 -2 Z"
                      fill="#FDE047"
                      stroke="#241E1C"
                      stroke-width="3.6"
                      stroke-linejoin="round"
                    />
                    <rect x="-8" y="18" width="16" height="6" rx="2" fill="#94A3B8" stroke="#241E1C" stroke-width="3" />
                    <path d="M -4 4 C -3 -3, 3 -3, 4 4" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" />
                  </g>
                </g>
              `
              : `
                <g transform="translate(396, 68)">
                  <path
                    d="M -36 12 C -46 12, -50 -2, -40 -10 C -40 -24, -22 -30, -10 -22 C 0 -32, 22 -28, 26 -14 C 40 -14, 46 2, 34 12 C 32 22, 16 24, 6 20 C -4 26, -24 24, -36 12 Z"
                    fill="#FFFFFF"
                    stroke="#241E1C"
                    stroke-width="3.5"
                    stroke-linejoin="round"
                  />
                  <circle class="xxl-think-d" cx="-16" cy="-2" r="4.5" fill="#3B82F6" style="animation-delay:0s;" />
                  <circle class="xxl-think-d" cx="0" cy="-2" r="4.5" fill="#3B82F6" style="animation-delay:0.22s;" />
                  <circle class="xxl-think-d" cx="16" cy="-2" r="4.5" fill="#3B82F6" style="animation-delay:0.44s;" />
                </g>
              `
          }
        </g>
      `);
      break;

    case 'happy':
      parts.push(`
        <g font-family="'Segoe UI Symbol', sans-serif" font-weight="800" text-anchor="middle" paint-order="stroke">
          <text class="xxl-sparkle-p" x="148" y="128" font-size="30" fill="#FBBF24" stroke="#FFFFFF" stroke-width="4.5" style="animation-delay:0s;">✦</text>
          <text class="xxl-sparkle-p" x="372" y="112" font-size="28" fill="#FB7185" stroke="#FFFFFF" stroke-width="4.5" style="animation-delay:0.35s;">♥</text>
          <text class="xxl-sparkle-p" x="200" y="76" font-size="24" fill="#60A5FA" stroke="#FFFFFF" stroke-width="4" style="animation-delay:0.7s;">✦</text>
          <text class="xxl-sparkle-p" x="336" y="78" font-size="24" fill="#F59E0B" stroke="#FFFFFF" stroke-width="4" style="animation-delay:1.05s;">✦</text>
        </g>
      `);
      break;

    case 'stretching':
      parts.push(`
        <g font-family="'Segoe UI Symbol', sans-serif" font-weight="800" text-anchor="middle" paint-order="stroke">
          <text class="xxl-sparkle-p" x="146" y="164" font-size="26" fill="#FBBF24" stroke="#FFFFFF" stroke-width="4.5" style="animation-delay:0s;">✦</text>
          <text class="xxl-sparkle-p" x="370" y="156" font-size="28" fill="#38BDF8" stroke="#FFFFFF" stroke-width="4.5" style="animation-delay:0.5s;">✦</text>
          <text class="xxl-sparkle-p" x="258" y="64" font-size="22" fill="#F59E0B" stroke="#FFFFFF" stroke-width="4" style="animation-delay:0.9s;">✦</text>
        </g>
      `);
      break;

    case 'walking': {
      // 行走地面动态阴影 + 落地脚跟轻尘埃（朝行走反方向飘出，周期 0.57s 与 1.75Hz 步态对齐）
      const dustDir = ctx.walkDirection === 'right' ? -1 : 1;
      const dustBaseX = ctx.walkDirection === 'right' ? 196 : 322;
      parts.push(`
        <g>
          <ellipse data-walk-shadow="1" cx="258" cy="480" rx="78" ry="10.5" fill="rgba(15, 23, 42, 0.22)" />
          <circle class="xxl-dust-p" cx="${dustBaseX}" cy="468" r="7.5" fill="rgba(241, 245, 249, 0.86)" stroke="rgba(148, 163, 184, 0.42)" stroke-width="1.8" style="--dust-x:${dustDir * 18}px; animation-delay:0s;" />
          <circle class="xxl-dust-p" cx="${dustBaseX + dustDir * 9}" cy="474" r="5.5" fill="rgba(226, 232, 240, 0.8)" stroke="rgba(148, 163, 184, 0.36)" stroke-width="1.6" style="--dust-x:${dustDir * 14}px; animation-delay:0.285s;" />
          <circle class="xxl-dust-p" cx="${dustBaseX - dustDir * 5}" cy="462" r="4.8" fill="rgba(248, 250, 252, 0.84)" stroke="rgba(148, 163, 184, 0.32)" stroke-width="1.4" style="--dust-x:${dustDir * 21}px; animation-delay:0.14s;" />
        </g>
      `);
      break;
    }

    case 'sideHiding':
      if (ctx.sideHidePeeking && ctx.sideHideSide) {
        if (ctx.sideHideSide === 'top') {
          // 顶部倒挂悬停被发现：外层静态定位 + 内层 CSS 弹出动画
          parts.push(`
            <g transform="translate(382, 416) rotate(24)">
              <g class="xxl-peek-mark">
                <line x1="0" y1="-14" x2="14" y2="-24" stroke="#FB923C" stroke-width="5" stroke-linecap="round" />
                <line x1="4" y1="0" x2="21" y2="-2" stroke="#FDBA74" stroke-width="5" stroke-linecap="round" />
                <line x1="2" y1="14" x2="17" y2="18" stroke="#FB923C" stroke-width="4.5" stroke-linecap="round" />
              </g>
            </g>
          `);
        } else {
          const isLeft = ctx.sideHideSide === 'left';
          const gx = isLeft ? 452 : 60;
          const scaleX = isLeft ? 1 : -1;
          parts.push(`
            <g transform="translate(${gx}, 136) scale(${scaleX}, 1)">
              <g class="xxl-peek-mark">
                <line x1="0" y1="-16" x2="14" y2="-28" stroke="#FB923C" stroke-width="5" stroke-linecap="round" />
                <line x1="4" y1="0" x2="22" y2="-4" stroke="#FDBA74" stroke-width="5" stroke-linecap="round" />
                <line x1="2" y1="16" x2="18" y2="20" stroke="#FB923C" stroke-width="4.5" stroke-linecap="round" />
              </g>
            </g>
          `);
        }
      }
      break;

    case 'dragging':
      // Layer 2 仅保留远离双脚的淡小地面投影，强化离地悬空感（汗滴与惊慌短线均在 Layer 1 随头部一起摆动）
      parts.push(`
        <g>
          <ellipse cx="256" cy="498" rx="44" ry="6.5" fill="rgba(15, 23, 42, 0.15)" />
        </g>
      `);
      break;

    default:
      break;
  }

  if (parts.length === 0) return '';
  return `<svg class="xxl-fx-svg" viewBox="0 0 512 512" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${parts.join('')}</svg>`;
}

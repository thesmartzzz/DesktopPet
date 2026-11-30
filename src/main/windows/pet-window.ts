import { BrowserWindow, screen } from 'electron';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  AppConfig,
  CommitPositionResult,
  EdgeSide,
  FacingDirection,
  SetSideHidePayload,
  SideHideEdge,
  SideHideState,
  WindowMoveRejectReason,
  WindowMoveStepPayload,
  WindowMoveStepResult,
  WorkAreaInfo,
} from '@shared/types/index.js';
import {
  buildDefaultConfig,
  getConfig,
  onConfigChangeMain,
  updateConfig,
} from '../persistence/config-store.js';
import { logInfo, logWarn } from '../persistence/logger.js';
import {
  clampVisibleContentToWorkArea,
  computeEdgeSnap,
  computeSideHideGeometry,
  computeSideRevealRect,
  findAdjacentDisplay,
  findDisplayById,
  getContentMargins,
  getWorkAreaGroundY,
  isOuterDisplayEdge,
  nearestDisplayForRect,
  onDisplaysChanged,
  primaryDisplay,
  resolveStartupPlacement,
  type DisplayInfo,
} from '../system/display-manager.js';
import { broadcastPosition, broadcastSideHide } from '../ipc/broadcast.js';
import { startCursorTracker, stopCursorTracker } from '../system/cursor-tracker.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

const BASE_WIDTH = 400;
const BASE_HEIGHT = 480;
const MIN_SCALE = 0.5;
const MAX_SCALE = 2.0;

const SLIDE_ENTER_MS = 240;
const SLIDE_PEEK_MS = 180;
const SLIDE_REVEAL_MS = 240;
const ANIM_STEP_MS = 16;
const MOVE_STEP_MIN_INTERVAL_MS = 14;
const WALK_BROADCAST_INTERVAL_MS = 66;

const INITIAL_SIDE_HIDE: SideHideState = {
  side: null,
  mode: 'none',
  clipMode: 'window',
  clipOffsetPx: 0,
  clipOffsetYPx: 0,
  animating: false,
};

let petWindow: BrowserWindow | null = null;
let dragging = false;
let dragAnchor: { winX: number; winY: number; ptrX: number; ptrY: number } | null = null;
let lastBroadcastTime = 0;
let lastMoveStepTime = 0;
let lastWalkBroadcastTime = 0;

// true = 窗口对鼠标透明（点击落到下层窗口）。由渲染进程按命中测试结果驱动
let clickThrough = false;
// 非持久化运行态：仅表示因前台全屏而临时隐藏，不覆盖用户的 state.hidden
let fullscreenHidden = false;

let sideHideState: SideHideState = { ...INITIAL_SIDE_HIDE };
let sideHideDisplayId: number | null = null;

// 平滑位移动画状态
let animTimer: ReturnType<typeof setInterval> | null = null;
let animGeneration = 0;

let removeDisplaysListener: (() => void) | null = null;
let removeConfigListener: (() => void) | null = null;

export function getPetWindow(): BrowserWindow | null {
  return petWindow;
}

export function getSideHideState(): SideHideState {
  return { ...sideHideState };
}

// 眼睛在 512×512 精灵底部正方形内的归一化中心（与实测 idle.png 双眼中点对齐）
const EYE_ANCHOR_U = 0.5;
const EYE_ANCHOR_V = 0.295;
const SIDE_HIDE_TILT_DEG = 19;

/**
 * 精准计算当前屏幕坐标系下 XXL 双眼中点的锚点位置：
 * - 常规站立/行走：底部 W×W 精灵内 (0.5W, H - W + 0.295W) ≈ (0.5W, 0.4125H)
 * - 左右侧藏（±19° 绕底中 (W/2, H) 倾斜）：同步应用旋转及 CSS 裁切偏移 clipOffsetPx
 * - 顶部倒挂（180° 绕精灵中心 (W/2, H - W/2) 旋转）：同步应用 180° 旋转及 clipOffsetYPx
 */
export function getEyeScreenAnchor(): { x: number; y: number } | null {
  if (!petWindow || petWindow.isDestroyed()) return null;

  const bounds = petWindow.getBounds();
  const scale = getConfig().window.scale;
  const fallbackSize = computeWindowSize(scale);
  const w = bounds.width > 0 ? bounds.width : fallbackSize.width;
  const h = bounds.height > 0 ? bounds.height : fallbackSize.height;
  const drawn = Math.min(w, h);
  const imgOffsetX = (w - drawn) / 2;
  const imgOffsetY = h - drawn;

  let localX = imgOffsetX + EYE_ANCHOR_U * drawn;
  let localY = imgOffsetY + EYE_ANCHOR_V * drawn;

  if (sideHideState.mode !== 'none' && sideHideState.side) {
    const clipX = sideHideState.clipMode === 'css' ? sideHideState.clipOffsetPx : 0;
    const clipY = sideHideState.clipMode === 'css' ? sideHideState.clipOffsetYPx : 0;

    if (sideHideState.side === 'top') {
      // 绕底框精灵视觉中心 (w / 2, h - drawn / 2) 旋转 180°
      const pivotX = w / 2;
      const pivotY = h - drawn / 2;
      localX = 2 * pivotX - localX + clipX;
      localY = 2 * pivotY - localY + clipY;
    } else {
      // 绕窗口底部中心 (w / 2, h) 向屏内倾斜 ±19°（left: +19°, right: -19°）
      const pivotX = w / 2;
      const pivotY = h;
      const deg = sideHideState.side === 'left' ? SIDE_HIDE_TILT_DEG : -SIDE_HIDE_TILT_DEG;
      const rad = (deg * Math.PI) / 180;
      const vx = localX - pivotX;
      const vy = localY - pivotY;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      localX = pivotX + (vx * cos - vy * sin) + clipX;
      localY = pivotY + (vx * sin + vy * cos) + clipY;
    }
  }

  return {
    x: bounds.x + localX,
    y: bounds.y + localY,
  };
}

export function computeWindowSize(scale: number): { width: number; height: number } {
  const clamped = Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale));
  return {
    width: Math.round(BASE_WIDTH * clamped),
    height: Math.round(BASE_HEIGHT * clamped),
  };
}

function easeOutCubic(t: number): number {
  const inv = 1 - Math.max(0, Math.min(1, t));
  return 1 - inv * inv * inv;
}

function clearAnimTimerOnly(): void {
  animGeneration += 1;
  if (animTimer) {
    clearInterval(animTimer);
    animTimer = null;
  }
}

export function cancelWindowAnimation(): void {
  clearAnimTimerOnly();
  if (sideHideState.animating) {
    sideHideState = { ...sideHideState, animating: false };
    broadcastSideHide(sideHideState);
  }
}

function animateWindowBounds(
  targetRect: Electron.Rectangle,
  durationMs: number,
): Promise<boolean> {
  if (!petWindow || petWindow.isDestroyed()) return Promise.resolve(false);
  // 只清理旧定时器，不篡改调用方刚设置的新 sideHideState.animating 标志
  clearAnimTimerOnly();

  const gen = ++animGeneration;
  const win = petWindow;
  const start = win.getBounds();

  if (
    durationMs <= 0 ||
    (start.x === targetRect.x &&
      start.y === targetRect.y &&
      start.width === targetRect.width &&
      start.height === targetRect.height)
  ) {
    win.setBounds(targetRect, false);
    return Promise.resolve(true);
  }

  return new Promise<boolean>((resolve) => {
    const startAt = Date.now();
    const dx = targetRect.x - start.x;
    const dy = targetRect.y - start.y;

    animTimer = setInterval(() => {
      if (gen !== animGeneration || !petWindow || petWindow.isDestroyed()) {
        if (animTimer) {
          clearInterval(animTimer);
          animTimer = null;
        }
        resolve(false);
        return;
      }

      const elapsed = Date.now() - startAt;
      const t = Math.min(1, elapsed / durationMs);
      const eased = easeOutCubic(t);
      const curX = Math.round(start.x + dx * eased);
      const curY = Math.round(start.y + dy * eased);

      // 始终用 setBounds 固定宽高，防止 Windows 高 DPI 下尺寸漂移
      petWindow.setBounds(
        {
          x: curX,
          y: curY,
          width: targetRect.width,
          height: targetRect.height,
        },
        false,
      );

      if (t >= 1) {
        if (animTimer) {
          clearInterval(animTimer);
          animTimer = null;
        }
        resolve(true);
      }
    }, ANIM_STEP_MS);
  });
}

function shouldBeVisible(): boolean {
  const cfg = getConfig();
  return !cfg.state.hidden && !fullscreenHidden;
}

function showWindowImmediate(): void {
  if (!petWindow || petWindow.isDestroyed()) return;
  // 隐藏期间光标可能已移动，先恢复可交互，由渲染进程的下一次命中判定修正
  clickThrough = false;
  petWindow.setIgnoreMouseEvents(false);
  if (!petWindow.isVisible()) {
    petWindow.show();
  }
}

function hideWindowImmediate(): void {
  cancelWindowAnimation();
  if (petWindow && !petWindow.isDestroyed() && petWindow.isVisible()) {
    petWindow.hide();
  }
}

export function applyAlwaysOnTop(enabled: boolean): void {
  if (!petWindow || petWindow.isDestroyed()) return;
  if (enabled) {
    petWindow.setAlwaysOnTop(true, 'screen-saver');
  } else {
    petWindow.setAlwaysOnTop(false);
  }
}

export function setFullscreenHidden(active: boolean): void {
  if (fullscreenHidden === active) return;
  fullscreenHidden = active;
  if (active) {
    hideWindowImmediate();
  } else if (shouldBeVisible()) {
    showWindowImmediate();
  }
}

function resolveDisplayForPet(bounds: Electron.Rectangle): DisplayInfo {
  const cfg = getConfig();
  const preferredId = sideHideDisplayId ?? cfg.window.displayId;
  if (sideHideState.mode !== 'none') {
    return findDisplayById(preferredId) ?? nearestDisplayForRect(bounds);
  }
  return nearestDisplayForRect(bounds);
}

function nearestSideHideEdge(bounds: Electron.Rectangle, workArea: Electron.Rectangle): SideHideEdge {
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;
  const distLeft = centerX - workArea.x;
  const distRight = workArea.x + workArea.width - centerX;
  const distTop = centerY - workArea.y;
  if (distTop < Math.min(distLeft, distRight)) return 'top';
  return distLeft <= distRight ? 'left' : 'right';
}

function getMoveRejectionReason(allowWhenSideHidden: boolean): WindowMoveRejectReason | null {
  if (!petWindow || petWindow.isDestroyed()) return 'destroyed';
  if (dragging) return 'dragging';
  if (fullscreenHidden) return 'fullscreen';
  const cfg = getConfig();
  if (cfg.window.locked) return 'locked';
  if (cfg.state.paused) return 'paused';
  if (cfg.state.suspended) return 'suspended';
  if (cfg.state.hidden || !petWindow.isVisible()) return 'hidden';
  if (!allowWhenSideHidden && sideHideState.mode !== 'none') return 'side-hidden';
  return null;
}

export async function createPetWindow(): Promise<BrowserWindow> {
  const config = getConfig();
  const size = computeWindowSize(config.window.scale);

  const placement = resolveStartupPlacement(
    {
      x: config.window.x,
      y: config.window.y,
      displayId: config.window.displayId,
    },
    size,
  );

  let initialRect = placement.rect;
  const effectiveDisplayId = placement.displayId;
  sideHideState = { ...INITIAL_SIDE_HIDE };
  sideHideDisplayId = null;

  // 若上次停留在侧边/顶部隐藏态，启动时直接计算无缩窗的精准探头几何
  if (
    config.window.sideHidden === 'left' ||
    config.window.sideHidden === 'right' ||
    config.window.sideHidden === 'top'
  ) {
    const disp = findDisplayById(effectiveDisplayId) ?? primaryDisplay();
    const geom = computeSideHideGeometry(
      config.window.sideHidden,
      'hidden',
      { x: placement.rect.x, y: placement.rect.y },
      size,
      disp,
    );
    initialRect = geom.windowRect;
    sideHideDisplayId = geom.displayId;
    sideHideState = {
      side: config.window.sideHidden,
      mode: 'hidden',
      clipMode: geom.clipMode,
      clipOffsetPx: geom.clipOffsetPx,
      clipOffsetYPx: geom.clipOffsetYPx,
      animating: false,
    };
  }

  petWindow = new BrowserWindow({
    x: initialRect.x,
    y: initialRect.y,
    width: initialRect.width,
    height: initialRect.height,
    transparent: true,
    frame: false,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: config.settings.alwaysOnTop,
    hasShadow: false,
    backgroundColor: '#00000000',
    // 不可聚焦：点击桌宠不会抢走当前应用的键盘焦点
    focusable: false,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false,
    },
  });

  applyAlwaysOnTop(config.settings.alwaysOnTop);

  // 修复竞态：ready-to-show 根据当前 hidden/fullscreen 状态决定是否显示
  petWindow.once('ready-to-show', () => {
    if (!petWindow || petWindow.isDestroyed()) return;
    if (shouldBeVisible()) {
      showWindowImmediate();
    }
    startCursorTracker(petWindow);
  });

  petWindow.webContents.on('did-finish-load', () => {
    broadcastSideHide(sideHideState);
  });

  petWindow.on('closed', () => {
    cancelWindowAnimation();
    stopCursorTracker();
    petWindow = null;
    clickThrough = false;
    dragging = false;
    dragAnchor = null;
    sideHideState = { ...INITIAL_SIDE_HIDE };
    sideHideDisplayId = null;
    if (removeDisplaysListener) {
      removeDisplaysListener();
      removeDisplaysListener = null;
    }
    if (removeConfigListener) {
      removeConfigListener();
      removeConfigListener = null;
    }
  });

  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (devUrl) {
    await petWindow.loadURL(devUrl);
  } else {
    await petWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }

  if (config.window.displayId !== effectiveDisplayId) {
    await updateConfig({
      window: {
        ...config.window,
        x: initialRect.x,
        y: initialRect.y,
        displayId: effectiveDisplayId,
      },
    });
  }

  // 订阅配置变更以实时应用置顶和打断正在进行的动画
  removeConfigListener = onConfigChangeMain((nextCfg) => {
    applyAlwaysOnTop(nextCfg.settings.alwaysOnTop);
    if (
      nextCfg.window.locked ||
      nextCfg.state.paused ||
      nextCfg.state.suspended ||
      nextCfg.state.hidden
    ) {
      cancelWindowAnimation();
    }
  });

  removeDisplaysListener = onDisplaysChanged(() => handleDisplaysChanged());

  return petWindow;
}

export function beginDrag(): void {
  if (!petWindow || petWindow.isDestroyed()) return;
  const config = getConfig();
  if (config.window.locked) return;

  cancelWindowAnimation();
  const pt = screen.getCursorScreenPoint();
  const size = computeWindowSize(config.window.scale);

  if (sideHideState.mode !== 'none') {
    const prevSide = sideHideState.side;
    sideHideState = { ...INITIAL_SIDE_HIDE };
    sideHideDisplayId = null;
    broadcastSideHide(sideHideState);

    // 侧边/顶部隐藏直接拎出：将角色主体平滑对齐到光标下方，消除从倾斜/倒挂态复原造成的视觉跳变
    const [, curY] = petWindow.getPosition();
    let newX: number;
    let newY: number;
    if (prevSide === 'top') {
      newX = Math.round(pt.x - size.width * 0.5);
      newY = Math.round(pt.y - size.height * 0.34);
    } else {
      const anchorRatioX = prevSide === 'left' ? 0.52 : 0.48;
      newX = Math.round(pt.x - size.width * anchorRatioX);
      newY = curY;
    }
    petWindow.setBounds({ x: newX, y: newY, width: size.width, height: size.height }, false);
    dragAnchor = { winX: newX, winY: newY, ptrX: pt.x, ptrY: pt.y };

    void updateConfig({
      window: {
        ...config.window,
        x: newX,
        y: newY,
        edge: null,
        sideHidden: null,
        facing: 'front',
      },
    });
  } else {
    const [winX, winY] = petWindow.getPosition();
    dragAnchor = { winX, winY, ptrX: pt.x, ptrY: pt.y };
  }

  dragging = true;
  // 拖动期间必须保持可交互，否则光标一旦离开角色就收不到松开事件
  setClickThrough(false);
}

/**
 * 切换鼠标穿透。forward 让窗口在穿透状态下仍能收到鼠标移动事件，
 * 渲染进程据此判断光标何时回到角色身上。
 */
export function setClickThrough(ignore: boolean): void {
  if (!petWindow || petWindow.isDestroyed()) return;
  const next = dragging ? false : ignore;
  if (next === clickThrough) return;
  clickThrough = next;
  petWindow.setIgnoreMouseEvents(next, { forward: true });
}

export function updateDrag(): void {
  if (!dragging || !dragAnchor || !petWindow || petWindow.isDestroyed()) return;
  const cfg = getConfig();
  if (cfg.window.locked) return;

  const pt = screen.getCursorScreenPoint();
  const size = computeWindowSize(cfg.window.scale);
  const targetX = Math.round(dragAnchor.winX + (pt.x - dragAnchor.ptrX));
  const targetY = Math.round(dragAnchor.winY + (pt.y - dragAnchor.ptrY));
  petWindow.setBounds({ x: targetX, y: targetY, width: size.width, height: size.height }, false);

  const now = Date.now();
  if (now - lastBroadcastTime > 33) {
    const bounds = petWindow.getBounds();
    const disp = nearestDisplayForRect(bounds);
    broadcastPosition({
      x: bounds.x,
      y: bounds.y,
      displayId: disp.id,
      dragging: true,
      edge: null,
    });
    lastBroadcastTime = now;
  }
}

export async function endDrag(): Promise<void> {
  if (!dragging || !petWindow || petWindow.isDestroyed()) {
    dragging = false;
    dragAnchor = null;
    return;
  }
  dragging = false;
  dragAnchor = null;

  const config = getConfig();
  const size = computeWindowSize(config.window.scale);
  const rawBounds = petWindow.getBounds();
  const bounds: Electron.Rectangle = {
    x: rawBounds.x,
    y: rawBounds.y,
    width: size.width,
    height: size.height,
  };

  if (config.settings.edgeSnap) {
    const snap = computeEdgeSnap(bounds, 48);
    // 拖至左/右/顶边缘且开启边缘探头隐藏：平滑滑入探出约 2/3 个脑袋（下边缘保持完整站姿）
    if (
      (snap.edge === 'left' || snap.edge === 'right' || snap.edge === 'top') &&
      config.settings.sideHideOnEdge &&
      !config.state.paused &&
      !config.state.suspended
    ) {
      sideHideDisplayId = snap.displayId;
      await setSideHide({ action: 'enter', side: snap.edge, animate: true });
      return;
    }

    // 拖至下边缘或未触发侧边隐藏：完整尺寸吸附（不压扁！）
    petWindow.setBounds(snap.rect, false);
    const facing: FacingDirection =
      snap.edge === 'left' ? 'right' : snap.edge === 'right' ? 'left' : 'front';

    await updateConfig({
      window: {
        ...config.window,
        x: snap.rect.x,
        y: snap.rect.y,
        displayId: snap.displayId,
        edge: snap.edge,
        sideHidden: null,
        facing,
      },
    });

    broadcastPosition({
      x: snap.rect.x,
      y: snap.rect.y,
      displayId: snap.displayId,
      dragging: false,
      edge: snap.edge,
    });
    return;
  }

  const disp = nearestDisplayForRect(bounds);
  const finalRect = clampVisibleContentToWorkArea(bounds, disp.workArea);
  petWindow.setBounds(finalRect, false);

  await updateConfig({
    window: {
      ...config.window,
      x: finalRect.x,
      y: finalRect.y,
      displayId: disp.id,
      edge: null,
      sideHidden: null,
      facing: 'front',
    },
  });

  broadcastPosition({
    x: finalRect.x,
    y: finalRect.y,
    displayId: disp.id,
    dragging: false,
    edge: null,
  });
}

/**
 * 屏幕行走单步移动（高频低开销，不逐帧写盘；走完由 commitWindowPosition 一次落盘）
 */
export function moveWindowStep(payload: WindowMoveStepPayload): WindowMoveStepResult {
  const rejectReason = getMoveRejectionReason(false);
  if (rejectReason) {
    const b = petWindow && !petWindow.isDestroyed() ? petWindow.getBounds() : { x: 0, y: 0, width: 0, height: 0 };
    const cfg = getConfig();
    return {
      ok: false,
      reason: rejectReason,
      x: b.x,
      y: b.y,
      displayId: cfg.window.displayId,
      hitEdge: null,
      isOuterEdge: false,
    };
  }

  const now = Date.now();
  const win = petWindow!;
  const cur = win.getBounds();
  const cfg = getConfig();

  if (now - lastMoveStepTime < MOVE_STEP_MIN_INTERVAL_MS) {
    return {
      ok: false,
      reason: 'throttled',
      x: cur.x,
      y: cur.y,
      displayId: cfg.window.displayId,
      hitEdge: null,
      isOuterEdge: false,
    };
  }
  lastMoveStepTime = now;

  const scale = cfg.window.scale;
  const size = computeWindowSize(scale);
  const maxStepX = 24 * scale;
  const maxStepY = 16 * scale;
  const dx = Math.max(-maxStepX, Math.min(maxStepX, payload.dx));
  const dy = Math.max(-maxStepY, Math.min(maxStepY, payload.dy ?? 0));
  const mode = payload.mode ?? 'workAreaBottom';
  const allowCrossDisplay = payload.allowCrossDisplay ?? cfg.settings.walkCrossDisplay;

  let activeDisp = nearestDisplayForRect({ x: cur.x, y: cur.y, ...size });
  const margins = getContentMargins(size);

  let nextX = cur.x + dx;
  let nextY = cur.y + dy;

  if (mode === 'workAreaBottom') {
    const groundY = getWorkAreaGroundY(size, activeDisp.workArea);
    const diffY = groundY - nextY;
    if (Math.abs(diffY) <= 6) {
      nextY = groundY;
    } else {
      nextY += Math.sign(diffY) * Math.min(6, Math.abs(diffY));
    }
  }

  let minX = activeDisp.workArea.x - margins.left;
  let maxX = activeDisp.workArea.x + activeDisp.workArea.width - margins.right;
  let crossed = false;

  if (allowCrossDisplay) {
    if (nextX < minX) {
      const adj = findAdjacentDisplay(activeDisp, 'left', nextY + size.height / 2);
      if (adj) {
        activeDisp = adj;
        crossed = true;
      }
    } else if (nextX > maxX) {
      const adj = findAdjacentDisplay(activeDisp, 'right', nextY + size.height / 2);
      if (adj) {
        activeDisp = adj;
        crossed = true;
      }
    }
  }

  minX = activeDisp.workArea.x - margins.left;
  maxX = activeDisp.workArea.x + activeDisp.workArea.width - margins.right;
  const minY = activeDisp.workArea.y - margins.top;
  const maxY = activeDisp.workArea.y + activeDisp.workArea.height - margins.bottom;

  let hitEdge: EdgeSide = null;
  let clampedX = nextX;
  let clampedY = nextY;

  if (!crossed) {
    if (clampedX <= minX && dx < 0) {
      clampedX = minX;
      hitEdge = 'left';
    } else if (clampedX >= maxX && dx > 0) {
      clampedX = maxX;
      hitEdge = 'right';
    } else {
      clampedX = Math.max(minX, Math.min(maxX, clampedX));
    }
  } else {
    // 跨屏过渡帧：限制在两屏合集内，待中心进入新屏后自然受新屏约束
    if (mode === 'workAreaBottom') {
      const adjGroundY = getWorkAreaGroundY(size, activeDisp.workArea);
      clampedY = Math.round(nextY + (adjGroundY - nextY) * 0.25);
    }
  }

  if (clampedY < minY) {
    clampedY = minY;
    if (!hitEdge && dy < 0) hitEdge = 'top';
  } else if (clampedY > maxY) {
    clampedY = maxY;
    if (!hitEdge && dy > 0) hitEdge = 'bottom';
  }

  const finalX = Math.round(clampedX);
  const finalY = Math.round(clampedY);
  win.setBounds({ x: finalX, y: finalY, width: size.width, height: size.height }, false);

  const isOuterEdge =
    hitEdge === 'left' || hitEdge === 'right' ? isOuterDisplayEdge(activeDisp, hitEdge) : false;

  if (now - lastWalkBroadcastTime >= WALK_BROADCAST_INTERVAL_MS) {
    lastWalkBroadcastTime = now;
    broadcastPosition({
      x: finalX,
      y: finalY,
      displayId: activeDisp.id,
      dragging: false,
      edge: null,
    });
  }

  return {
    ok: true,
    x: finalX,
    y: finalY,
    displayId: activeDisp.id,
    hitEdge,
    isOuterEdge,
  };
}

/** 行走或自由定位结束后一次性提交落盘 */
export async function commitWindowPosition(): Promise<CommitPositionResult> {
  const cfg = getConfig();
  if (!petWindow || petWindow.isDestroyed()) {
    return {
      x: cfg.window.x,
      y: cfg.window.y,
      displayId: cfg.window.displayId,
      edge: cfg.window.edge,
    };
  }
  const bounds = petWindow.getBounds();
  const disp = resolveDisplayForPet(bounds);
  const margins = getContentMargins({ width: bounds.width, height: bounds.height });

  let edge: EdgeSide = sideHideState.side;
  if (!edge) {
    const wa = disp.workArea;
    if (Math.abs(bounds.y + margins.bottom - (wa.y + wa.height)) <= 6) {
      edge = 'bottom';
    } else if (Math.abs(bounds.y + margins.top - wa.y) <= 6) {
      edge = 'top';
    }
  }

  await updateConfig({
    window: {
      ...cfg.window,
      x: bounds.x,
      y: bounds.y,
      displayId: disp.id,
      edge,
    },
  });

  broadcastPosition({
    x: bounds.x,
    y: bounds.y,
    displayId: disp.id,
    dragging: false,
    edge,
  });

  return { x: bounds.x, y: bounds.y, displayId: disp.id, edge };
}

/** 查询当前所在显示器工作区与左右内边缘信息 */
export function getWorkAreaInfo(): WorkAreaInfo {
  const cfg = getConfig();
  const size = computeWindowSize(cfg.window.scale);
  const windowBounds =
    petWindow && !petWindow.isDestroyed()
      ? petWindow.getBounds()
      : { x: cfg.window.x, y: cfg.window.y, width: size.width, height: size.height };
  const disp = resolveDisplayForPet(windowBounds);

  return {
    displayId: disp.id,
    workArea: disp.workArea,
    bounds: disp.bounds,
    scaleFactor: disp.scaleFactor,
    windowBounds,
    innerEdges: {
      left: !isOuterDisplayEdge(disp, 'left'),
      right: !isOuterDisplayEdge(disp, 'right'),
      top: !isOuterDisplayEdge(disp, 'top'),
    },
  };
}

/**
 * 侧面隐藏探头主控：
 * - enter:  平滑滑出屏幕左/右边缘，仅露出 ~1/3 个头
 * - peek:   鼠标悬停时平滑多探出至 ~55% 头部
 * - reveal: 平滑滑回桌面安全位置并恢复正常姿态
 * - toggle: 隐藏/召回切换
 */
export async function setSideHide(payload: SetSideHidePayload): Promise<SideHideState> {
  if (!petWindow || petWindow.isDestroyed()) return getSideHideState();
  const cfg = getConfig();

  // 锁定、拖动中、全屏隐藏、用户隐藏时禁止移动
  if (dragging || cfg.window.locked || fullscreenHidden || cfg.state.hidden) {
    return getSideHideState();
  }

  const action =
    payload.action === 'toggle'
      ? sideHideState.mode === 'none'
        ? 'enter'
        : 'reveal'
      : payload.action;

  // 暂停或系统挂起时禁止进入隐藏/探头，但允许显式召回
  if ((action === 'enter' || action === 'peek') && (cfg.state.paused || cfg.state.suspended)) {
    return getSideHideState();
  }

  const animate = payload.animate !== false;
  // 先停止旧动画定时器，再读取当前窗口位置并更新 sideHideState（避免后续清空 animating 标志）
  clearAnimTimerOnly();
  const size = computeWindowSize(cfg.window.scale);
  const bounds = petWindow.getBounds();
  const disp = resolveDisplayForPet(bounds);

  if (action === 'reveal') {
    if (sideHideState.mode === 'none') return getSideHideState();
    const prevSide = sideHideState.side ?? 'right';
    const revealRect = computeSideRevealRect(prevSide, { x: bounds.x, y: bounds.y }, size, disp);

    sideHideState = {
      side: null,
      mode: 'none',
      clipMode: 'window',
      clipOffsetPx: 0,
      clipOffsetYPx: 0,
      animating: animate,
    };
    sideHideDisplayId = null;
    broadcastSideHide(sideHideState);

    const completed = await animateWindowBounds(revealRect, animate ? SLIDE_REVEAL_MS : 0);
    if (!completed) return getSideHideState();

    sideHideState = { ...INITIAL_SIDE_HIDE };
    broadcastSideHide(sideHideState);

    await updateConfig({
      window: {
        ...getConfig().window,
        x: revealRect.x,
        y: revealRect.y,
        displayId: disp.id,
        edge: null,
        sideHidden: null,
        facing: 'front',
      },
    });
    broadcastPosition({
      x: revealRect.x,
      y: revealRect.y,
      displayId: disp.id,
      dragging: false,
      edge: null,
    });
    return getSideHideState();
  }

  const targetSide =
    payload.side ?? sideHideState.side ?? nearestSideHideEdge(bounds, disp.workArea);
  const targetMode: 'hidden' | 'peeking' = action === 'peek' ? 'peeking' : 'hidden';
  const geom = computeSideHideGeometry(
    targetSide,
    targetMode,
    { x: bounds.x, y: bounds.y },
    size,
    disp,
  );
  const duration =
    !animate ? 0 : targetMode === 'peeking' ? SLIDE_PEEK_MS : SLIDE_ENTER_MS;

  sideHideDisplayId = geom.displayId;
  sideHideState = {
    side: targetSide,
    mode: targetMode,
    clipMode: geom.clipMode,
    clipOffsetPx: geom.clipOffsetPx,
    clipOffsetYPx: geom.clipOffsetYPx,
    animating: duration > 0,
  };
  broadcastSideHide(sideHideState);

  const completed = await animateWindowBounds(geom.windowRect, duration);
  if (!completed) return getSideHideState();

  sideHideState = {
    ...sideHideState,
    animating: false,
  };
  broadcastSideHide(sideHideState);

  // peek 是瞬时悬停探出，不覆盖持久化坐标；enter 写入持久化配置
  if (targetMode === 'hidden') {
    const facing: FacingDirection =
      targetSide === 'left' ? 'right' : targetSide === 'right' ? 'left' : 'front';
    await updateConfig({
      window: {
        ...getConfig().window,
        x: geom.windowRect.x,
        y: geom.windowRect.y,
        displayId: geom.displayId,
        edge: targetSide,
        sideHidden: targetSide,
        facing,
      },
    });
    broadcastPosition({
      x: geom.windowRect.x,
      y: geom.windowRect.y,
      displayId: geom.displayId,
      dragging: false,
      edge: targetSide,
    });
  }

  return getSideHideState();
}

export async function setLocked(locked: boolean): Promise<void> {
  if (locked) cancelWindowAnimation();
  const config = getConfig();
  await updateConfig({ window: { ...config.window, locked } });
}

/** 仅按当前 scale 调整窗口尺寸与约束，不触发重复写盘（供 config:reset / DPI 变化复用） */
export function applyScaleToWindow(scale: number): { rect: Electron.Rectangle; displayId: number } | null {
  if (!petWindow || petWindow.isDestroyed()) return null;
  cancelWindowAnimation();

  const clamped = Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale));
  const size = computeWindowSize(clamped);
  const bounds = petWindow.getBounds();
  const disp = resolveDisplayForPet(bounds);

  if (sideHideState.mode !== 'none' && sideHideState.side) {
    const geom = computeSideHideGeometry(
      sideHideState.side,
      sideHideState.mode,
      { x: bounds.x, y: bounds.y },
      size,
      disp,
    );
    petWindow.setBounds(geom.windowRect, false);
    sideHideDisplayId = geom.displayId;
    sideHideState = {
      ...sideHideState,
      clipMode: geom.clipMode,
      clipOffsetPx: geom.clipOffsetPx,
      clipOffsetYPx: geom.clipOffsetYPx,
      animating: false,
    };
    broadcastSideHide(sideHideState);
    return { rect: geom.windowRect, displayId: geom.displayId };
  }

  const clampedRect = clampVisibleContentToWorkArea(
    { x: bounds.x, y: bounds.y, width: size.width, height: size.height },
    disp.workArea,
  );
  petWindow.setBounds(clampedRect, false);
  return { rect: clampedRect, displayId: disp.id };
}

export async function setScale(scale: number): Promise<void> {
  const clamped = Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale));
  const applied = applyScaleToWindow(clamped);
  const config = getConfig();
  if (!applied) {
    await updateConfig({
      window: { ...config.window, scale: clamped },
      settings: { ...config.settings, petSize: clamped },
    });
    return;
  }

  await updateConfig({
    window: {
      ...config.window,
      scale: clamped,
      x: applied.rect.x,
      y: applied.rect.y,
      displayId: applied.displayId,
    },
    settings: {
      ...config.settings,
      petSize: clamped,
    },
  });
}

/** 重置桌宠回主屏默认可见位置（解除侧边隐藏并取消隐藏状态） */
export async function resetPetPosition(): Promise<AppConfig> {
  cancelWindowAnimation();
  const cfg = getConfig();
  const defaults = buildDefaultConfig();
  const size = computeWindowSize(cfg.window.scale);
  const primary = primaryDisplay();
  const targetRect = clampVisibleContentToWorkArea(
    {
      x: defaults.window.x,
      y: getWorkAreaGroundY(size, primary.workArea),
      width: size.width,
      height: size.height,
    },
    primary.workArea,
  );

  sideHideState = { ...INITIAL_SIDE_HIDE };
  sideHideDisplayId = null;
  broadcastSideHide(sideHideState);

  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.setBounds(targetRect, false);
  }

  const next = await updateConfig({
    window: {
      ...cfg.window,
      x: targetRect.x,
      y: targetRect.y,
      displayId: primary.id,
      edge: 'bottom',
      sideHidden: null,
      facing: 'front',
    },
    state: {
      ...cfg.state,
      hidden: false,
    },
  });

  if (!fullscreenHidden) {
    showWindowImmediate();
  }

  broadcastPosition({
    x: targetRect.x,
    y: targetRect.y,
    displayId: primary.id,
    dragging: false,
    edge: 'bottom',
  });
  logInfo('pet-window', 'Reset pet position to primary display default');
  return next;
}

export function showPet(): void {
  if (!fullscreenHidden) {
    showWindowImmediate();
  }
}

export function hidePet(): void {
  hideWindowImmediate();
}

/**
 * 显示器拓扑或 DPI 变化、以及锁屏/休眠唤醒时重新校准窗口位置、尺寸与侧边隐藏裁切模式
 */
export function handleDisplaysChanged(): void {
  if (!petWindow || petWindow.isDestroyed()) return;
  cancelWindowAnimation();

  const cfg = getConfig();
  const size = computeWindowSize(cfg.window.scale);
  const bounds = petWindow.getBounds();

  const targetDisp =
    findDisplayById(sideHideDisplayId ?? cfg.window.displayId) ??
    nearestDisplayForRect(bounds) ??
    primaryDisplay();

  if (sideHideState.mode !== 'none' && sideHideState.side) {
    const geom = computeSideHideGeometry(
      sideHideState.side,
      sideHideState.mode,
      { x: bounds.x, y: bounds.y },
      size,
      targetDisp,
    );
    sideHideDisplayId = geom.displayId;
    const clipChanged =
      geom.clipMode !== sideHideState.clipMode ||
      geom.clipOffsetPx !== sideHideState.clipOffsetPx ||
      geom.clipOffsetYPx !== sideHideState.clipOffsetYPx;
    sideHideState = {
      ...sideHideState,
      clipMode: geom.clipMode,
      clipOffsetPx: geom.clipOffsetPx,
      clipOffsetYPx: geom.clipOffsetYPx,
      animating: false,
    };
    petWindow.setBounds(geom.windowRect, false);
    if (clipChanged) broadcastSideHide(sideHideState);

    if (
      geom.windowRect.x !== bounds.x ||
      geom.windowRect.y !== bounds.y ||
      geom.displayId !== cfg.window.displayId
    ) {
      void updateConfig({
        window: {
          ...cfg.window,
          x: geom.windowRect.x,
          y: geom.windowRect.y,
          displayId: geom.displayId,
        },
      });
    }
    return;
  }

  const clamped = clampVisibleContentToWorkArea(
    { x: bounds.x, y: bounds.y, width: size.width, height: size.height },
    targetDisp.workArea,
  );

  const changed =
    clamped.x !== bounds.x ||
    clamped.y !== bounds.y ||
    clamped.width !== bounds.width ||
    clamped.height !== bounds.height ||
    targetDisp.id !== cfg.window.displayId;

  if (changed) {
    petWindow.setBounds(clamped, false);
    logWarn('pet-window', 'Re-aligned pet window after display/DPI change', {
      displayId: targetDisp.id,
      rect: clamped,
    });
    void updateConfig({
      window: {
        ...cfg.window,
        x: clamped.x,
        y: clamped.y,
        displayId: targetDisp.id,
      },
    });
    broadcastPosition({
      x: clamped.x,
      y: clamped.y,
      displayId: targetDisp.id,
      dragging: false,
      edge: cfg.window.edge,
    });
  }
}

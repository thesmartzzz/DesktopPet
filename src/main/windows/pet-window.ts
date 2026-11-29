import { BrowserWindow, screen } from 'electron';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getConfig, updateConfig } from '../persistence/config-store.js';
import {
  resolveStartupPlacement,
  computeEdgeSnap,
  nearestDisplayForRect,
  clampRectToWorkArea,
  onDisplaysChanged,
  findDisplayById,
} from '../system/display-manager.js';
import { broadcastPosition } from '../ipc/broadcast.js';
import { startCursorTracker, stopCursorTracker } from '../system/cursor-tracker.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

const BASE_WIDTH = 400;
const BASE_HEIGHT = 480;
const MIN_SCALE = 0.5;
const MAX_SCALE = 2.0;
const PEEK_RATIO = 0.3;

type EdgeSide = 'left' | 'right' | 'top' | 'bottom' | null;

let petWindow: BrowserWindow | null = null;

let dragging = false;
let dragAnchor: { winX: number; winY: number; ptrX: number; ptrY: number } | null = null;
let lastBroadcastTime = 0;
// true = 窗口对鼠标透明（点击落到下层窗口）。由渲染进程按命中测试结果驱动
let clickThrough = false;

let removeDisplaysListener: (() => void) | null = null;

export function getPetWindow(): BrowserWindow | null {
  return petWindow;
}

function computeWindowSize(scale: number): { width: number; height: number } {
  const clamped = Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale));
  return {
    width: Math.round(BASE_WIDTH * clamped),
    height: Math.round(BASE_HEIGHT * clamped),
  };
}

function computePeekBounds(
  edge: Exclude<EdgeSide, null>,
  scale: number,
  workArea: Electron.Rectangle,
): Electron.Rectangle {
  const full = computeWindowSize(scale);
  switch (edge) {
    case 'left': {
      const width = Math.round(full.width * PEEK_RATIO);
      return { x: workArea.x, y: workArea.y + Math.round((workArea.height - full.height) / 2), width, height: full.height };
    }
    case 'right': {
      const width = Math.round(full.width * PEEK_RATIO);
      return { x: workArea.x + workArea.width - width, y: workArea.y + Math.round((workArea.height - full.height) / 2), width, height: full.height };
    }
    case 'top': {
      const height = Math.round(full.height * PEEK_RATIO);
      return { x: workArea.x + Math.round((workArea.width - full.width) / 2), y: workArea.y, width: full.width, height };
    }
    case 'bottom': {
      const height = Math.round(full.height * PEEK_RATIO);
      return { x: workArea.x + Math.round((workArea.width - full.width) / 2), y: workArea.y + workArea.height - height, width: full.width, height };
    }
  }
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

  petWindow = new BrowserWindow({
    x: placement.rect.x,
    y: placement.rect.y,
    width: placement.rect.width,
    height: placement.rect.height,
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

  if (config.settings.alwaysOnTop) {
    petWindow.setAlwaysOnTop(true, 'screen-saver');
  }

  petWindow.once('ready-to-show', () => {
    petWindow?.show();
    if (petWindow) startCursorTracker(petWindow);
  });

  petWindow.on('closed', () => {
    stopCursorTracker();
    petWindow = null;
    clickThrough = false;
    if (removeDisplaysListener) {
      removeDisplaysListener();
      removeDisplaysListener = null;
    }
  });

  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (devUrl) {
    await petWindow.loadURL(devUrl);
  } else {
    await petWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }

  if (config.window.displayId !== placement.displayId) {
    await updateConfig({
      window: { ...config.window, displayId: placement.displayId },
    });
  }

  if (config.window.edge) {
    const disp = findDisplayById(config.window.displayId) ?? screen.getPrimaryDisplay();
    const peekBounds = computePeekBounds(config.window.edge, config.window.scale, disp.workArea);
    petWindow.setBounds(peekBounds, false);
  }

  removeDisplaysListener = onDisplaysChanged(() => handleDisplaysChanged());

  return petWindow;
}

export function beginDrag(): void {
  if (!petWindow || petWindow.isDestroyed()) return;
  const config = getConfig();
  if (config.window.locked) return;

  const pt = screen.getCursorScreenPoint();

  if (config.window.edge) {
    const full = computeWindowSize(config.window.scale);
    const bounds = petWindow.getBounds();
    const ratioX = bounds.width > 0 ? (pt.x - bounds.x) / bounds.width : 0.5;
    const ratioY = bounds.height > 0 ? (pt.y - bounds.y) / bounds.height : 0.5;
    const newX = Math.round(pt.x - full.width * ratioX);
    const newY = Math.round(pt.y - full.height * ratioY);
    petWindow.setBounds({ x: newX, y: newY, width: full.width, height: full.height }, false);
    void updateConfig({
      window: { ...config.window, x: newX, y: newY, edge: null },
    });
    dragAnchor = { winX: newX, winY: newY, ptrX: pt.x, ptrY: pt.y };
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
  if (getConfig().window.locked) return;

  const pt = screen.getCursorScreenPoint();
  const targetX = dragAnchor.winX + (pt.x - dragAnchor.ptrX);
  const targetY = dragAnchor.winY + (pt.y - dragAnchor.ptrY);
  petWindow.setPosition(Math.round(targetX), Math.round(targetY), false);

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

  const bounds = petWindow.getBounds();
  const config = getConfig();

  let finalRect: Electron.Rectangle;
  let targetDisplayId: number;
  let edge: EdgeSide = null;
  if (config.settings.edgeSnap) {
    const snap = computeEdgeSnap(bounds);
    targetDisplayId = snap.displayId;
    edge = snap.edge;
    if (edge) {
      const disp = findDisplayById(snap.displayId);
      const wa = disp?.workArea ?? snap.rect;
      finalRect = computePeekBounds(edge, config.window.scale, wa);
    } else {
      finalRect = snap.rect;
    }
  } else {
    const disp = nearestDisplayForRect(bounds);
    finalRect = clampRectToWorkArea(bounds, disp.workArea);
    targetDisplayId = disp.id;
  }

  petWindow.setBounds(finalRect, false);

  await updateConfig({
    window: {
      ...config.window,
      x: finalRect.x,
      y: finalRect.y,
      displayId: targetDisplayId,
      edge,
    },
  });

  broadcastPosition({
    x: finalRect.x,
    y: finalRect.y,
    displayId: targetDisplayId,
    dragging: false,
    edge,
  });
}

export async function setLocked(locked: boolean): Promise<void> {
  const config = getConfig();
  await updateConfig({ window: { ...config.window, locked } });
}

export async function setScale(scale: number): Promise<void> {
  if (!petWindow || petWindow.isDestroyed()) return;
  const clamped = Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale));
  const size = computeWindowSize(clamped);
  const [x, y] = petWindow.getPosition();

  const disp = nearestDisplayForRect({ x, y, ...size });
  const clampedRect = clampRectToWorkArea({ x, y, ...size }, disp.workArea);

  petWindow.setBounds(
    {
      x: clampedRect.x,
      y: clampedRect.y,
      width: size.width,
      height: size.height,
    },
    false,
  );

  const config = getConfig();
  await updateConfig({
    window: {
      ...config.window,
      scale: clamped,
      x: clampedRect.x,
      y: clampedRect.y,
      displayId: disp.id,
    },
  });
}

export function showPet(): void {
  if (petWindow && !petWindow.isDestroyed()) {
    // 隐藏期间光标可能已移动，先恢复可交互，由渲染进程的下一次命中判定修正
    clickThrough = false;
    petWindow.setIgnoreMouseEvents(false);
    petWindow.show();
  }
}

export function hidePet(): void {
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.hide();
  }
}

function handleDisplaysChanged(): void {
  if (!petWindow || petWindow.isDestroyed()) return;
  const bounds = petWindow.getBounds();
  const disp = nearestDisplayForRect(bounds);
  const clamped = clampRectToWorkArea(bounds, disp.workArea);
  if (clamped.x !== bounds.x || clamped.y !== bounds.y) {
    petWindow.setBounds(
      { x: clamped.x, y: clamped.y, width: bounds.width, height: bounds.height },
      false,
    );
    void updateConfig({
      window: { ...getConfig().window, x: clamped.x, y: clamped.y, displayId: disp.id },
    });
  }
}

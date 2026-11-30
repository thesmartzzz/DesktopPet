import { screen, BrowserWindow } from 'electron';
import { broadcastCursor } from '../ipc/broadcast.js';
import { getConfig } from '../persistence/config-store.js';
import { getEyeScreenAnchor } from '../windows/pet-window.js';
import { isFullscreenActive } from './fullscreen-watcher.js';

const TICK_MS = 25; // 40Hz 平滑采样
const RADIAL_SCALE = 280; // 径向 tanh 渐近特征半径（DIP px），近处灵动、远处平滑逼近 ±1
const CHANGE_EPS = 0.003;

let timer: NodeJS.Timeout | null = null;
let targetWindow: BrowserWindow | null = null;
let lastNx = 0;
let lastNy = 0;

function resetToCenter(): void {
  if (lastNx !== 0 || lastNy !== 0) {
    lastNx = 0;
    lastNy = 0;
    broadcastCursor({ nx: 0, ny: 0 });
  }
}

function tick(): void {
  if (!targetWindow || targetWindow.isDestroyed()) return;

  const cfg = getConfig();
  if (
    !targetWindow.isVisible() ||
    isFullscreenActive() ||
    cfg.state.paused ||
    cfg.state.suspended ||
    cfg.state.hidden ||
    !cfg.settings.eyeTracking
  ) {
    resetToCenter();
    return;
  }

  const anchor = getEyeScreenAnchor();
  if (!anchor) return;

  const pt = screen.getCursorScreenPoint();
  const dx = pt.x - anchor.x;
  const dy = pt.y - anchor.y;
  const r = Math.hypot(dx, dy);

  // 平滑径向渐近曲线：输出严格落在单位圆内，消除方形硬截断死角
  const factor = r > 0.5 ? Math.tanh(r / RADIAL_SCALE) / r : 0;
  const nx = dx * factor;
  const ny = dy * factor;

  if (Math.abs(nx - lastNx) < CHANGE_EPS && Math.abs(ny - lastNy) < CHANGE_EPS) return;
  lastNx = nx;
  lastNy = ny;

  broadcastCursor({ nx, ny });
}

export function startCursorTracker(win: BrowserWindow): void {
  stopCursorTracker();
  targetWindow = win;
  timer = setInterval(tick, TICK_MS);
}

export function stopCursorTracker(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  targetWindow = null;
  lastNx = 0;
  lastNy = 0;
}

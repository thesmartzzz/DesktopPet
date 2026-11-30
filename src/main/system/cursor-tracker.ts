import { screen, BrowserWindow } from 'electron';
import { broadcastCursor } from '../ipc/broadcast.js';
import { getConfig } from '../persistence/config-store.js';
import { isFullscreenActive } from './fullscreen-watcher.js';

const TICK_MS = 33;
const TRACK_RADIUS = 500;

let timer: NodeJS.Timeout | null = null;
let targetWindow: BrowserWindow | null = null;
let lastNx = 0;
let lastNy = 0;

function tick(): void {
  if (!targetWindow || targetWindow.isDestroyed() || !targetWindow.isVisible()) return;
  if (isFullscreenActive()) return;

  const cfg = getConfig();
  if (cfg.state.paused || cfg.state.suspended || cfg.state.hidden) return;
  if (!cfg.settings.eyeTracking) return;

  const pt = screen.getCursorScreenPoint();
  const bounds = targetWindow.getBounds();
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;

  const dx = pt.x - centerX;
  const dy = pt.y - centerY;

  const nx = Math.max(-1, Math.min(1, dx / TRACK_RADIUS));
  const ny = Math.max(-1, Math.min(1, dy / TRACK_RADIUS));

  if (Math.abs(nx - lastNx) < 0.005 && Math.abs(ny - lastNy) < 0.005) return;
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

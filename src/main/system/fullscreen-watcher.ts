import { broadcastFullscreen } from '../ipc/broadcast.js';

let enabled = false;
let timer: ReturnType<typeof setInterval> | null = null;
let lastActive = false;

function detectForegroundFullscreen(): boolean {
  return false;
}

function tick(): void {
  if (!enabled) return;
  const active = detectForegroundFullscreen();
  if (active !== lastActive) {
    lastActive = active;
    broadcastFullscreen(active);
  }
}

export function startFullscreenWatcher(): void {
  if (timer) return;
  timer = setInterval(tick, 500);
}

export function stopFullscreenWatcher(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

export function setFullscreenWatchEnabled(v: boolean): void {
  enabled = v;
  if (!v && lastActive) {
    lastActive = false;
    broadcastFullscreen(false);
  }
}

export function isFullscreenActive(): boolean {
  return lastActive;
}

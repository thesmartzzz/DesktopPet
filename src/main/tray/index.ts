import { Tray, Menu, app, nativeImage } from 'electron';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getConfig, updateConfig, onConfigChangeMain } from '../persistence/config-store.js';
import { getPetWindow, showPet, hidePet, setLocked } from '../windows/pet-window.js';
import { openSettingsWindow } from '../windows/settings-window.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

let tray: Tray | null = null;
let removeConfigWatcher: (() => void) | null = null;

function iconPath(): string {
  const isDev = Boolean(process.env['ELECTRON_RENDERER_URL']);
  if (isDev) {
    return join(process.cwd(), 'src', 'assets', 'icons', 'tray-16.png');
  }
  return join(__dirname, '../renderer/icons/tray-16.png');
}

function buildMenu(): Menu {
  const cfg = getConfig();
  const hidden = cfg.state.hidden;
  const paused = cfg.state.paused;
  const muted = cfg.state.muted;
  const locked = cfg.window.locked;

  return Menu.buildFromTemplate([
    {
      label: hidden ? '显示 XXL' : '隐藏 XXL',
      click: () => void toggleHidden(),
    },
    {
      label: paused ? '恢复互动' : '暂停互动',
      click: () => void togglePause(),
    },
    {
      label: muted ? '取消静音' : '静音',
      click: () => void toggleMute(),
    },
    {
      label: locked ? '解锁位置' : '锁定位置',
      click: () => void toggleLock(),
    },
    { type: 'separator' },
    {
      label: '打开设置',
      click: () => void openSettingsWindow(),
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        app.quit();
      },
    },
  ]);
}

async function toggleHidden(): Promise<void> {
  const cfg = getConfig();
  const next = !cfg.state.hidden;
  if (next) hidePet();
  else showPet();
  await updateConfig({ state: { ...cfg.state, hidden: next } });
}

async function togglePause(): Promise<void> {
  const cfg = getConfig();
  const next = !cfg.state.paused;
  await updateConfig({ state: { ...cfg.state, paused: next } });
}

async function toggleMute(): Promise<void> {
  const cfg = getConfig();
  const next = !cfg.state.muted;
  await updateConfig({ state: { ...cfg.state, muted: next } });
}

async function toggleLock(): Promise<void> {
  const cfg = getConfig();
  await setLocked(!cfg.window.locked);
}

export function installTray(): void {
  if (tray) return;

  const p = iconPath();
  const image = nativeImage.createFromPath(p);
  if (image.isEmpty()) {
    console.warn('[tray] icon not found at', p, '- using empty icon');
  }

  tray = new Tray(image);
  tray.setToolTip(`XXL Desktop Pet v${app.getVersion()}`);
  tray.setContextMenu(buildMenu());

  tray.on('click', () => {
    void (async () => {
      const win = getPetWindow();
      const cfg = getConfig();
      if (win && win.isVisible()) {
        hidePet();
        await updateConfig({ state: { ...cfg.state, hidden: true } });
      } else {
        showPet();
        await updateConfig({ state: { ...cfg.state, hidden: false } });
      }
    })();
  });

  removeConfigWatcher = onConfigChangeMain(() => {
    if (!tray || tray.isDestroyed()) return;
    tray.setContextMenu(buildMenu());
  });
}

export function destroyTray(): void {
  if (removeConfigWatcher) {
    removeConfigWatcher();
    removeConfigWatcher = null;
  }
  if (tray && !tray.isDestroyed()) {
    tray.destroy();
  }
  tray = null;
}

import { Tray, Menu, app, nativeImage } from 'electron';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PetState, SideHideEdge } from '@shared/types/index.js';
import { getConfig, updateConfig, onConfigChangeMain } from '../persistence/config-store.js';
import { logWarn } from '../persistence/logger.js';
import { broadcastTrayAction } from '../ipc/broadcast.js';
import { dispatchTriggerState } from '../ipc/router.js';
import {
  getPetWindow,
  getSideHideState,
  hidePet,
  resetPetPosition,
  setLocked,
  setSideHide,
  showPet,
} from '../windows/pet-window.js';
import { openSettingsWindow } from '../windows/settings-window.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

let tray: Tray | null = null;
let removeConfigWatcher: (() => void) | null = null;

function iconPath(): string {
  const isDev = Boolean(process.env['ELECTRON_RENDERER_URL']);
  if (isDev) {
    return join(process.cwd(), 'src', 'assets', 'icons', 'tray-16.png');
  }
  // asarUnpack 会将 icons 解包到 app.asar.unpacked，若存在则优先使用
  return join(__dirname, '../renderer/icons/tray-16.png').replace('app.asar', 'app.asar.unpacked');
}

function loadTrayImage(): Electron.NativeImage {
  const p = iconPath();
  let image = nativeImage.createFromPath(p);
  if (image.isEmpty()) {
    const fallback = join(__dirname, '../renderer/icons/tray-16.png');
    image = nativeImage.createFromPath(fallback);
  }
  if (image.isEmpty()) {
    logWarn('tray', `icon not found at ${p} - using empty icon`);
  }
  return image;
}

function actionItem(label: string, state: PetState, disabled: boolean): Electron.MenuItemConstructorOptions {
  return {
    label,
    enabled: !disabled,
    click: () => void dispatchTriggerState(state),
  };
}

function buildMenu(): Menu {
  const cfg = getConfig();
  const hidden = cfg.state.hidden;
  const paused = cfg.state.paused;
  const muted = cfg.state.muted;
  const locked = cfg.window.locked;
  const isSideHidden = cfg.window.sideHidden !== null || getSideHideState().mode !== 'none';
  const actionsDisabled = hidden || paused || cfg.state.suspended;

  return Menu.buildFromTemplate([
    {
      label: hidden ? '显示 XXL' : '隐藏 XXL',
      click: () => void toggleHidden(),
    },
    {
      label: '边缘探头隐藏',
      enabled: !hidden && !locked,
      submenu: [
        {
          label: '左侧边缘探头',
          enabled: !actionsDisabled && !locked,
          click: () => void enterSideHideEdge('left'),
        },
        {
          label: '右侧边缘探头',
          enabled: !actionsDisabled && !locked,
          click: () => void enterSideHideEdge('right'),
        },
        {
          label: '顶部倒挂探头',
          enabled: !actionsDisabled && !locked,
          click: () => void enterSideHideEdge('top'),
        },
        { type: 'separator' },
        {
          label: '从边缘召回',
          enabled: isSideHidden && !locked,
          click: () => void revealFromSideHide(),
        },
      ],
    },
    ...(isSideHidden
      ? [
          {
            label: '从边缘召回',
            enabled: !hidden && !locked,
            click: () => void revealFromSideHide(),
          },
        ]
      : []),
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
    {
      label: '键盘实时联动',
      type: 'checkbox',
      checked: cfg.settings.keyboardFollow,
      click: () => void toggleKeyboardFollow(),
    },
    { type: 'separator' },
    {
      label: '让 XXL 动一动',
      enabled: !actionsDisabled,
      submenu: [
        actionItem('屏幕上散散步', 'walking', actionsDisabled || locked),
        actionItem('戴耳机听歌', 'listeningMusic', actionsDisabled),
        actionItem('侧边探头偷看', 'sideHiding', actionsDisabled || locked),
        {
          label: '顶部倒挂探头',
          enabled: !actionsDisabled && !locked,
          click: () => void enterSideHideEdge('top'),
        },
        actionItem('探头看看', 'peeking', actionsDisabled),
        actionItem('思考人生', 'thinking', actionsDisabled),
        actionItem('伸个懒腰', 'stretching', actionsDisabled),
        actionItem('打个哈欠', 'yawning', actionsDisabled),
        actionItem('打个小盹', 'sleeping', actionsDisabled),
        actionItem('开心互动', 'happy', actionsDisabled),
      ],
    },
    {
      label: '回到默认位置',
      click: () => {
        void resetPetPosition().then(() => {
          broadcastTrayAction('reset-position');
        });
      },
    },
    { type: 'separator' },
    {
      label: '打开设置',
      click: () => {
        broadcastTrayAction('open-settings');
        void openSettingsWindow();
      },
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
  broadcastTrayAction('toggle-visibility');
}

async function enterSideHideEdge(side: SideHideEdge): Promise<void> {
  await setSideHide({ action: 'enter', side, animate: true });
  broadcastTrayAction('toggle-side-hide');
  if (tray && !tray.isDestroyed()) {
    tray.setContextMenu(buildMenu());
  }
}

async function revealFromSideHide(): Promise<void> {
  await setSideHide({ action: 'reveal', animate: true });
  broadcastTrayAction('toggle-side-hide');
  if (tray && !tray.isDestroyed()) {
    tray.setContextMenu(buildMenu());
  }
}

async function togglePause(): Promise<void> {
  const cfg = getConfig();
  const next = !cfg.state.paused;
  await updateConfig({ state: { ...cfg.state, paused: next } });
  broadcastTrayAction('toggle-pause');
}

async function toggleMute(): Promise<void> {
  const cfg = getConfig();
  const next = !cfg.state.muted;
  await updateConfig({ state: { ...cfg.state, muted: next } });
  broadcastTrayAction('toggle-mute');
}

async function toggleLock(): Promise<void> {
  const cfg = getConfig();
  await setLocked(!cfg.window.locked);
  broadcastTrayAction('toggle-lock');
}

async function toggleKeyboardFollow(): Promise<void> {
  const cfg = getConfig();
  await updateConfig({
    settings: { ...cfg.settings, keyboardFollow: !cfg.settings.keyboardFollow },
  });
  broadcastTrayAction('toggle-keyboard-follow');
}

export function installTray(): void {
  if (tray) return;

  const image = loadTrayImage();
  tray = new Tray(image);
  tray.setToolTip(`XXL Desktop Pet v${app.getVersion()}`);
  tray.setContextMenu(buildMenu());

  tray.on('click', () => {
    void (async () => {
      const win = getPetWindow();
      const cfg = getConfig();
      if (win && win.isVisible() && !cfg.state.hidden) {
        hidePet();
        await updateConfig({ state: { ...cfg.state, hidden: true } });
      } else {
        showPet();
        await updateConfig({ state: { ...cfg.state, hidden: false } });
      }
      broadcastTrayAction('toggle-visibility');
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

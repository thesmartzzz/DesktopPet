import { app, BrowserWindow, session } from 'electron';

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

import { createPetWindow, getPetWindow, showPet, hidePet } from './windows/pet-window.js';
import { registerAllHandlers } from './ipc/router.js';
import { loadConfig, getConfig, updateConfig } from './persistence/config-store.js';
import { installTray, destroyTray } from './tray/index.js';
import { installPowerMonitor, uninstallPowerMonitor } from './system/power-monitor.js';
import {
  startFullscreenWatcher,
  stopFullscreenWatcher,
  setFullscreenWatchEnabled,
} from './system/fullscreen-watcher.js';

// 单实例锁：必须在 ready 之前调用
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const win = getPetWindow();
    if (win) {
      if (win.isMinimized()) win.restore();
      if (!win.isVisible()) win.show();
      win.focus();
    }
  });
}

// 安全：拦截导航与新窗口
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-navigate', (event, url) => {
    const devUrl = process.env['ELECTRON_RENDERER_URL'];
    if (devUrl && url.startsWith(devUrl)) return;
    event.preventDefault();
  });

  contents.setWindowOpenHandler(() => {
    return { action: 'deny' };
  });
});

function setupSecurity(): void {
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  const isDev = Boolean(devUrl);

  // CSP：dev 放宽（HMR 需要 ws + unsafe-inline + unsafe-eval），prod 严格
  const csp = isDev
    ? [
        "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:",
        "connect-src 'self' ws: wss: http://localhost:* http://127.0.0.1:*",
        "img-src 'self' data: blob:",
        "media-src 'self' blob:",
      ].join('; ')
    : [
        "default-src 'self'",
        "img-src 'self' data: blob:",
        "media-src 'self' blob:",
        "connect-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "script-src 'self'",
      ].join('; ');

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });

  // 请求白名单
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const url = details.url;
    if (
      url.startsWith('file://') ||
      url.startsWith('devtools://') ||
      url.startsWith('chrome-devtools://') ||
      url.startsWith('chrome-extension://')
    ) {
      callback({});
      return;
    }
    if (devUrl && url.startsWith(devUrl)) {
      callback({});
      return;
    }
    if (
      isDev &&
      (url.startsWith('ws://localhost') ||
        url.startsWith('ws://127.0.0.1') ||
        url.startsWith('http://localhost') ||
        url.startsWith('http://127.0.0.1'))
    ) {
      callback({});
      return;
    }
    console.warn('[SECURITY] Blocked external request:', url);
    callback({ cancel: true });
  });
}

app
  .whenReady()
  .then(async () => {
    setupSecurity();
    await loadConfig();
    registerAllHandlers();
    await createPetWindow();

    const cfg = getConfig();
    if (cfg.state.hidden) {
      hidePet();
    } else {
      showPet();
    }

    installTray();
    installPowerMonitor();

    startFullscreenWatcher();
    setFullscreenWatchEnabled(cfg.settings.autoHideFullscreen);
  })
  .catch((err) => {
    console.error('[FATAL] app.whenReady failed:', err);
    app.quit();
  });

app.on('window-all-closed', () => {
  // 保持 tray 常驻；不自动退出。用户从托盘 → 退出程序 触发 app.quit()
});

app.on('before-quit', () => {
  const cfg = getConfig();
  void updateConfig({
    state: { ...cfg.state, lastExitNormal: true },
  }).catch((err) => console.error('[shutdown] updateConfig failed:', err));
});

app.on('will-quit', () => {
  stopFullscreenWatcher();
  uninstallPowerMonitor();
  destroyTray();
});

app.on('activate', async () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    await createPetWindow();
  }
});

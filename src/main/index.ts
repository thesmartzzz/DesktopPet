import { app, BrowserWindow, session } from 'electron';

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

import {
  createPetWindow,
  getPetWindow,
  getSideHideState,
  setFullscreenHidden,
  setSideHide,
  showPet,
} from './windows/pet-window.js';
import { registerAllHandlers } from './ipc/router.js';
import {
  getConfig,
  loadConfig,
  markStartupRunning,
  onConfigChangeMain,
  saveConfigSync,
  updateConfig,
} from './persistence/config-store.js';
import { logError, logInfo, logSync, logWarn } from './persistence/logger.js';
import { installTray, destroyTray } from './tray/index.js';
import { installPowerMonitor, uninstallPowerMonitor } from './system/power-monitor.js';
import {
  startFullscreenWatcher,
  stopFullscreenWatcher,
  setFullscreenWatchEnabled,
} from './system/fullscreen-watcher.js';
import {
  startKeyboardWatcher,
  stopKeyboardWatcher,
  setKeyboardWatchEnabled,
} from './system/keyboard-watcher.js';

let removeFullscreenConfigWatcher: (() => void) | null = null;

// 单实例锁：必须在 ready 之前调用
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    void (async () => {
      const win = getPetWindow();
      if (!win || win.isDestroyed()) return;
      if (win.isMinimized()) win.restore();

      const cfg = getConfig();
      if (cfg.state.hidden) {
        showPet();
        await updateConfig({ state: { ...cfg.state, hidden: false } });
      } else if (!win.isVisible()) {
        showPet();
      }
      if (getSideHideState().mode !== 'none' && !cfg.window.locked) {
        await setSideHide({ action: 'reveal', animate: true });
      }
      logInfo('single-instance', 'Second instance blocked; brought existing pet to front');
    })();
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
    logWarn('SECURITY', `Blocked external request: ${url}`);
    callback({ cancel: true });
  });
}

app
  .whenReady()
  .then(async () => {
    logInfo('app', `Starting XXL Desktop Pet v${app.getVersion()}`);
    setupSecurity();
    await loadConfig();
    await markStartupRunning();
    registerAllHandlers();
    await createPetWindow();

    installTray();
    installPowerMonitor();

    const cfg = getConfig();
    startFullscreenWatcher((active) => {
      setFullscreenHidden(active);
    });
    setFullscreenWatchEnabled(cfg.settings.autoHideFullscreen);

    startKeyboardWatcher();
    setKeyboardWatchEnabled(cfg.settings.keyboardFollow);

    removeFullscreenConfigWatcher = onConfigChangeMain((nextCfg) => {
      setFullscreenWatchEnabled(nextCfg.settings.autoHideFullscreen);
      setKeyboardWatchEnabled(nextCfg.settings.keyboardFollow);
    });
  })
  .catch((err) => {
    logError('FATAL', 'app.whenReady failed', err);
    app.quit();
  });

app.on('window-all-closed', () => {
  // 保持 tray 常驻；不自动退出。用户从托盘 → 退出程序 触发 app.quit()
});

app.on('before-quit', () => {
  try {
    const cfg = getConfig();
    // 同步原子落盘，确保正常退出标记与最新状态不因进程结束丢失
    saveConfigSync({
      ...cfg,
      state: { ...cfg.state, suspended: false, lastExitNormal: true },
    });
    logSync('INFO', 'shutdown', 'Clean exit recorded (lastExitNormal=true)');
  } catch (err) {
    logSync('ERROR', 'shutdown', 'saveConfigSync failed', err);
  }
});

app.on('will-quit', () => {
  if (removeFullscreenConfigWatcher) {
    removeFullscreenConfigWatcher();
    removeFullscreenConfigWatcher = null;
  }
  stopKeyboardWatcher(true);
  stopFullscreenWatcher();
  uninstallPowerMonitor();
  destroyTray();
});

app.on('activate', async () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    await createPetWindow();
  }
});

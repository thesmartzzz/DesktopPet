import { powerMonitor } from 'electron';
import { getConfig, updateConfig } from '../persistence/config-store.js';
import { logInfo } from '../persistence/logger.js';
import { broadcastPowerEvent } from '../ipc/broadcast.js';
import { cancelWindowAnimation, handleDisplaysChanged } from '../windows/pet-window.js';

let installed = false;
let revalidateTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleDisplayRevalidation(): void {
  handleDisplaysChanged();
  if (revalidateTimer) clearTimeout(revalidateTimer);
  // Windows 解锁/唤醒后显示器和 DPI 拓扑可能延迟 100~350ms 稳定，二次校准确保不丢窗
  revalidateTimer = setTimeout(() => {
    revalidateTimer = null;
    handleDisplaysChanged();
  }, 350);
}

function onLock(): void {
  logInfo('power-monitor', 'System locked');
  cancelWindowAnimation();
  broadcastPowerEvent('lock');
  const cfg = getConfig();
  void updateConfig({
    state: { ...cfg.state, suspended: true, lastNormalState: cfg.state.lastNormalState },
  });
}

function onUnlock(): void {
  logInfo('power-monitor', 'System unlocked');
  const cfg = getConfig();
  void updateConfig({
    state: { ...cfg.state, suspended: false },
  });
  scheduleDisplayRevalidation();
  broadcastPowerEvent('unlock');
}

function onSuspend(): void {
  logInfo('power-monitor', 'System suspending');
  cancelWindowAnimation();
  broadcastPowerEvent('suspend');
  const cfg = getConfig();
  void updateConfig({
    state: { ...cfg.state, suspended: true },
  });
}

function onResume(): void {
  logInfo('power-monitor', 'System resumed');
  const cfg = getConfig();
  void updateConfig({
    state: { ...cfg.state, suspended: false },
  });
  scheduleDisplayRevalidation();
  broadcastPowerEvent('resume');
}

export function installPowerMonitor(): void {
  if (installed) return;
  installed = true;
  powerMonitor.on('lock-screen', onLock);
  powerMonitor.on('unlock-screen', onUnlock);
  powerMonitor.on('suspend', onSuspend);
  powerMonitor.on('resume', onResume);
}

export function uninstallPowerMonitor(): void {
  if (!installed) return;
  installed = false;
  if (revalidateTimer) {
    clearTimeout(revalidateTimer);
    revalidateTimer = null;
  }
  powerMonitor.off('lock-screen', onLock);
  powerMonitor.off('unlock-screen', onUnlock);
  powerMonitor.off('suspend', onSuspend);
  powerMonitor.off('resume', onResume);
}

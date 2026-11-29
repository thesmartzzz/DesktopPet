import { powerMonitor } from 'electron';
import { getConfig, updateConfig } from '../persistence/config-store.js';
import { broadcastPowerEvent } from '../ipc/broadcast.js';

let installed = false;

function onLock(): void {
  broadcastPowerEvent('lock');
  const cfg = getConfig();
  void updateConfig({
    state: { ...cfg.state, suspended: true, lastNormalState: cfg.state.lastNormalState },
  });
}

function onUnlock(): void {
  const cfg = getConfig();
  void updateConfig({
    state: { ...cfg.state, suspended: false },
  });
  broadcastPowerEvent('unlock');
}

function onSuspend(): void {
  broadcastPowerEvent('suspend');
  const cfg = getConfig();
  void updateConfig({
    state: { ...cfg.state, suspended: true },
  });
}

function onResume(): void {
  const cfg = getConfig();
  void updateConfig({
    state: { ...cfg.state, suspended: false },
  });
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
  powerMonitor.off('lock-screen', onLock);
  powerMonitor.off('unlock-screen', onUnlock);
  powerMonitor.off('suspend', onSuspend);
  powerMonitor.off('resume', onResume);
}

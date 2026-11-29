import { BrowserWindow } from 'electron';
import { IPC_CHANNELS } from '@shared/constants/channels.js';
import type { AppConfig } from '@shared/types/index.js';

export function broadcastConfig(config: AppConfig): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed() || win.webContents.isDestroyed()) continue;
    win.webContents.send(IPC_CHANNELS.CONFIG_CHANGED, config);
  }
}

export type EdgeSide = 'left' | 'right' | 'top' | 'bottom' | null;

export function broadcastPosition(payload: {
  x: number;
  y: number;
  displayId: number;
  dragging: boolean;
  edge: EdgeSide;
}): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed() || win.webContents.isDestroyed()) continue;
    win.webContents.send(IPC_CHANNELS.WINDOW_POSITION, payload);
  }
}

export function broadcastCursor(payload: { nx: number; ny: number }): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed() || win.webContents.isDestroyed()) continue;
    win.webContents.send(IPC_CHANNELS.CURSOR_TRACK, payload);
  }
}

export type PowerEventType = 'lock' | 'unlock' | 'suspend' | 'resume';

export function broadcastPowerEvent(type: PowerEventType): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed() || win.webContents.isDestroyed()) continue;
    win.webContents.send(IPC_CHANNELS.SYSTEM_POWER_EVENT, { type });
  }
}

export type TrayActionType =
  | 'toggle-visibility'
  | 'toggle-pause'
  | 'toggle-mute'
  | 'toggle-lock'
  | 'open-settings';

export function broadcastTrayAction(action: TrayActionType): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed() || win.webContents.isDestroyed()) continue;
    win.webContents.send(IPC_CHANNELS.TRAY_ACTION, { action });
  }
}

export function broadcastFullscreen(active: boolean): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed() || win.webContents.isDestroyed()) continue;
    win.webContents.send(IPC_CHANNELS.SYSTEM_FULLSCREEN_CHANGED, { active });
  }
}

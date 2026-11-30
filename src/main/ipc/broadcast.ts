import { BrowserWindow } from 'electron';
import { IPC_CHANNELS } from '@shared/constants/channels.js';
import type {
  AppConfig,
  EdgeSide,
  KeyboardInputEvent,
  PetState,
  PositionPayload,
  SideHideState,
  TrayAction,
  TrayActionPayload,
} from '@shared/types/index.js';

export type { EdgeSide };

function sendToAllWindows(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed() || win.webContents.isDestroyed()) continue;
    win.webContents.send(channel, payload);
  }
}

export function broadcastConfig(config: AppConfig): void {
  sendToAllWindows(IPC_CHANNELS.CONFIG_CHANGED, config);
}

export function broadcastPosition(payload: PositionPayload): void {
  sendToAllWindows(IPC_CHANNELS.WINDOW_POSITION, payload);
}

export function broadcastSideHide(state: SideHideState): void {
  sendToAllWindows(IPC_CHANNELS.WINDOW_SIDE_HIDE_CHANGED, state);
}

export function broadcastCursor(payload: { nx: number; ny: number }): void {
  sendToAllWindows(IPC_CHANNELS.CURSOR_TRACK, payload);
}

export type PowerEventType = 'lock' | 'unlock' | 'suspend' | 'resume';

export function broadcastPowerEvent(type: PowerEventType): void {
  sendToAllWindows(IPC_CHANNELS.SYSTEM_POWER_EVENT, { type });
}

export function broadcastTrayAction(action: TrayAction, state?: PetState): void {
  const payload: TrayActionPayload = state ? { action, state } : { action };
  sendToAllWindows(IPC_CHANNELS.TRAY_ACTION, payload);
}

export function broadcastFullscreen(active: boolean): void {
  sendToAllWindows(IPC_CHANNELS.SYSTEM_FULLSCREEN_CHANGED, { active });
}

export function broadcastKeyboardInput(ev: KeyboardInputEvent): void {
  sendToAllWindows(IPC_CHANNELS.SYSTEM_KEYBOARD_INPUT, ev);
}

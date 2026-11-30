import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS } from '@shared/constants/channels.js';
import type {
  AppConfig,
  CommitPositionResult,
  ConfigResetPayload,
  KeyboardInputEvent,
  PetState,
  PositionPayload,
  SetSideHidePayload,
  SideHideState,
  SpriteMask,
  TrayAction,
  TrayActionPayload,
  WindowMoveStepPayload,
  WindowMoveStepResult,
  WorkAreaInfo,
} from '@shared/types/index.js';
import type { AppConfigPartial } from '@shared/schemas/index.js';

type PowerType = 'lock' | 'unlock' | 'suspend' | 'resume';

const api = {
  ping: (): Promise<{ pong: true }> => ipcRenderer.invoke(IPC_CHANNELS.APP_PING),
  getVersion: (): Promise<string> => ipcRenderer.invoke(IPC_CHANNELS.APP_GET_VERSION),

  getConfig: (): Promise<AppConfig> => ipcRenderer.invoke(IPC_CHANNELS.CONFIG_GET),
  setConfig: (partial: AppConfigPartial): Promise<AppConfig> =>
    ipcRenderer.invoke(IPC_CHANNELS.CONFIG_SET, partial),
  resetConfig: (opts?: ConfigResetPayload): Promise<AppConfig> =>
    ipcRenderer.invoke(IPC_CHANNELS.CONFIG_RESET, opts),

  dragStart: (x: number, y: number): void =>
    ipcRenderer.send(IPC_CHANNELS.WINDOW_DRAG_START, { x, y }),
  dragMove: (dx: number, dy: number): void =>
    ipcRenderer.send(IPC_CHANNELS.WINDOW_DRAG_MOVE, { dx, dy }),
  dragEnd: (): void => ipcRenderer.send(IPC_CHANNELS.WINDOW_DRAG_END),

  setLocked: (locked: boolean): Promise<AppConfig> =>
    ipcRenderer.invoke(IPC_CHANNELS.WINDOW_SET_LOCKED, { locked }),
  setScale: (scale: number): Promise<AppConfig> =>
    ipcRenderer.invoke(IPC_CHANNELS.WINDOW_SET_SCALE, { scale }),
  setClickThrough: (ignore: boolean): Promise<{ ignore: boolean }> =>
    ipcRenderer.invoke(IPC_CHANNELS.WINDOW_SET_CLICK_THROUGH, { ignore }),
  getSpriteMask: (file: string): Promise<SpriteMask> =>
    ipcRenderer.invoke(IPC_CHANNELS.APP_GET_SPRITE_MASK, { file }),

  // 屏幕行走与工作区查询
  moveStep: (payload: WindowMoveStepPayload): Promise<WindowMoveStepResult> =>
    ipcRenderer.invoke(IPC_CHANNELS.WINDOW_MOVE_STEP, payload),
  commitPosition: (): Promise<CommitPositionResult> =>
    ipcRenderer.invoke(IPC_CHANNELS.WINDOW_COMMIT_POSITION),
  getWorkArea: (): Promise<WorkAreaInfo> =>
    ipcRenderer.invoke(IPC_CHANNELS.WINDOW_GET_WORK_AREA),

  // 侧面隐藏探头模式
  setSideHide: (payload: SetSideHidePayload): Promise<SideHideState> =>
    ipcRenderer.invoke(IPC_CHANNELS.WINDOW_SET_SIDE_HIDE, payload),
  getSideHide: (): Promise<SideHideState> =>
    ipcRenderer.invoke(IPC_CHANNELS.WINDOW_GET_SIDE_HIDE),
  onSideHideChanged: (cb: (state: SideHideState) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, state: SideHideState): void => {
      cb(state);
    };
    ipcRenderer.on(IPC_CHANNELS.WINDOW_SIDE_HIDE_CHANGED, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.WINDOW_SIDE_HIDE_CHANGED, listener);
  },

  resetPosition: (): Promise<AppConfig> =>
    ipcRenderer.invoke(IPC_CHANNELS.WINDOW_RESET_POSITION),
  triggerState: (state: PetState): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke(IPC_CHANNELS.PET_TRIGGER_STATE, { state }),

  hide: (): void => ipcRenderer.send(IPC_CHANNELS.WINDOW_HIDE),
  show: (): void => ipcRenderer.send(IPC_CHANNELS.WINDOW_SHOW),

  onFullscreenChanged: (cb: (active: boolean) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: { active: boolean }): void => {
      cb(payload.active);
    };
    ipcRenderer.on(IPC_CHANNELS.SYSTEM_FULLSCREEN_CHANGED, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.SYSTEM_FULLSCREEN_CHANGED, listener);
  },
  onPowerEvent: (cb: (type: PowerType) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: { type: string }): void => {
      cb(payload.type as PowerType);
    };
    ipcRenderer.on(IPC_CHANNELS.SYSTEM_POWER_EVENT, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.SYSTEM_POWER_EVENT, listener);
  },
  onKeyboardInput: (cb: (ev: KeyboardInputEvent) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, ev: KeyboardInputEvent): void => {
      cb(ev);
    };
    ipcRenderer.on(IPC_CHANNELS.SYSTEM_KEYBOARD_INPUT, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.SYSTEM_KEYBOARD_INPUT, listener);
  },
  onTrayAction: (cb: (action: TrayAction, state?: PetState) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: TrayActionPayload): void => {
      cb(payload.action, payload.state);
    };
    ipcRenderer.on(IPC_CHANNELS.TRAY_ACTION, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.TRAY_ACTION, listener);
  },

  onConfigChanged: (cb: (config: AppConfig) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, config: AppConfig): void => {
      cb(config);
    };
    ipcRenderer.on(IPC_CHANNELS.CONFIG_CHANGED, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.CONFIG_CHANGED, listener);
  },

  onPositionUpdate: (cb: (payload: PositionPayload) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: PositionPayload): void => {
      cb(payload);
    };
    ipcRenderer.on(IPC_CHANNELS.WINDOW_POSITION, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.WINDOW_POSITION, listener);
  },

  onCursorTrack: (cb: (payload: { nx: number; ny: number }) => void): (() => void) => {
    const listener = (
      _e: Electron.IpcRendererEvent,
      payload: { nx: number; ny: number },
    ): void => {
      cb(payload);
    };
    ipcRenderer.on(IPC_CHANNELS.CURSOR_TRACK, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.CURSOR_TRACK, listener);
  },

  togglePause: (): Promise<AppConfig> => ipcRenderer.invoke(IPC_CHANNELS.APP_TOGGLE_PAUSE),
  toggleMute: (): Promise<AppConfig> => ipcRenderer.invoke(IPC_CHANNELS.APP_TOGGLE_MUTE),
  toggleHidden: (): Promise<AppConfig> => ipcRenderer.invoke(IPC_CHANNELS.APP_TOGGLE_HIDDEN),
  openSettings: (): Promise<{ ok: boolean }> => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_OPEN),
  quit: (): void => ipcRenderer.send(IPC_CHANNELS.APP_QUIT),
};

contextBridge.exposeInMainWorld('xxl', api);

export type XXLApi = typeof api;

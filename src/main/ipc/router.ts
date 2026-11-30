import { ipcMain, app } from 'electron';
import { IPC_CHANNELS } from '@shared/constants/channels.js';
import {
  ConfigResetPayloadSchema,
  ConfigSetPayloadSchema,
  DragMovePayloadSchema,
  DragStartPayloadSchema,
  SetClickThroughPayloadSchema,
  SetLockedPayloadSchema,
  SetScalePayloadSchema,
  SetSideHidePayloadSchema,
  SpriteMaskRequestSchema,
  TriggerStatePayloadSchema,
  WindowMoveStepPayloadSchema,
} from '@shared/schemas/index.js';
import type { PetState } from '@shared/types/index.js';
import {
  applyAlwaysOnTop,
  applyScaleToWindow,
  beginDrag,
  commitWindowPosition,
  endDrag,
  getSideHideState,
  getWorkAreaInfo,
  hidePet,
  moveWindowStep,
  resetPetPosition,
  setClickThrough,
  setLocked,
  setScale,
  setSideHide,
  showPet,
  updateDrag,
} from '../windows/pet-window.js';
import { getConfig, resetConfig, updateConfig } from '../persistence/config-store.js';
import { logError, logWarn } from '../persistence/logger.js';
import { getSpriteMask } from '../system/sprite-mask.js';
import { isFullscreenActive, setFullscreenWatchEnabled } from '../system/fullscreen-watcher.js';
import { broadcastTrayAction } from './broadcast.js';
import { openSettingsWindow } from '../windows/settings-window.js';
import type { z } from 'zod';

type IpcHandler = (event: Electron.IpcMainInvokeEvent, ...args: unknown[]) => unknown;

function safeHandle(channel: string, handler: IpcHandler): void {
  ipcMain.handle(channel, async (event, ...args) => {
    try {
      return await handler(event, ...args);
    } catch (err) {
      logError(`IPC:${channel}`, 'handler error', err);
      throw err;
    }
  });
}

function validate<T extends z.ZodTypeAny>(schema: T, payload: unknown, channel: string): z.infer<T> {
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    logWarn(`IPC:${channel}`, 'schema validation failed', parsed.error.issues);
    throw new Error(`Invalid payload for ${channel}`);
  }
  return parsed.data;
}

export async function dispatchTriggerState(state: PetState): Promise<{ ok: boolean }> {
  const cfg = getConfig();
  if (cfg.state.paused || cfg.state.suspended || cfg.state.hidden || isFullscreenActive()) {
    return { ok: false };
  }
  const isSideHidden = getSideHideState().mode !== 'none';
  if (cfg.window.locked && (state === 'walking' || state === 'sideHiding' || isSideHidden)) {
    return { ok: false };
  }
  if (state === 'sideHiding') {
    // setSideHide 内部已通过 broadcastSideHide 同步渲染层进入 sideHiding，避免冗余二次触发
    await setSideHide({ action: 'enter', animate: true });
    return { ok: true };
  }
  if (isSideHidden) {
    await setSideHide({ action: 'reveal', animate: true });
  }
  broadcastTrayAction('trigger-state', state);
  return { ok: true };
}

export function registerAllHandlers(): void {
  safeHandle(IPC_CHANNELS.APP_PING, () => ({ pong: true }));
  safeHandle(IPC_CHANNELS.APP_GET_VERSION, () => app.getVersion());

  safeHandle(IPC_CHANNELS.CONFIG_GET, () => getConfig());
  safeHandle(IPC_CHANNELS.CONFIG_SET, async (_e, payload) => {
    const partial = validate(ConfigSetPayloadSchema, payload, IPC_CHANNELS.CONFIG_SET);
    const updated = await updateConfig(partial);

    if (partial.settings?.alwaysOnTop !== undefined) {
      applyAlwaysOnTop(updated.settings.alwaysOnTop);
    }
    if (partial.settings?.autoHideFullscreen !== undefined) {
      setFullscreenWatchEnabled(updated.settings.autoHideFullscreen);
    }
    if (partial.settings?.petSize !== undefined || partial.window?.scale !== undefined) {
      const applied = applyScaleToWindow(updated.window.scale);
      if (
        applied &&
        (applied.rect.x !== updated.window.x ||
          applied.rect.y !== updated.window.y ||
          applied.displayId !== updated.window.displayId)
      ) {
        return await updateConfig({
          window: {
            ...updated.window,
            x: applied.rect.x,
            y: applied.rect.y,
            displayId: applied.displayId,
          },
        });
      }
    }
    return updated;
  });

  safeHandle(IPC_CHANNELS.CONFIG_RESET, async (_e, payload) => {
    const opts = validate(ConfigResetPayloadSchema, payload, IPC_CHANNELS.CONFIG_RESET);
    const updated = await resetConfig(opts);
    applyAlwaysOnTop(updated.settings.alwaysOnTop);
    setFullscreenWatchEnabled(updated.settings.autoHideFullscreen);
    if (opts?.resetPosition) {
      return await resetPetPosition();
    }
    // resetConfig 将 state.hidden 恢复为 false，同步恢复窗口可见
    if (!updated.state.hidden) {
      showPet();
    }
    const applied = applyScaleToWindow(updated.window.scale);
    if (
      applied &&
      (applied.rect.x !== updated.window.x ||
        applied.rect.y !== updated.window.y ||
        applied.displayId !== updated.window.displayId)
    ) {
      return await updateConfig({
        window: {
          ...updated.window,
          x: applied.rect.x,
          y: applied.rect.y,
          displayId: applied.displayId,
        },
      });
    }
    return updated;
  });

  safeHandle(IPC_CHANNELS.WINDOW_SET_LOCKED, async (_e, payload) => {
    const { locked } = validate(SetLockedPayloadSchema, payload, IPC_CHANNELS.WINDOW_SET_LOCKED);
    await setLocked(locked);
    return getConfig();
  });

  safeHandle(IPC_CHANNELS.WINDOW_SET_SCALE, async (_e, payload) => {
    const { scale } = validate(SetScalePayloadSchema, payload, IPC_CHANNELS.WINDOW_SET_SCALE);
    await setScale(scale);
    return getConfig();
  });

  safeHandle(IPC_CHANNELS.WINDOW_SET_CLICK_THROUGH, (_e, payload) => {
    const { ignore } = validate(
      SetClickThroughPayloadSchema,
      payload,
      IPC_CHANNELS.WINDOW_SET_CLICK_THROUGH,
    );
    setClickThrough(ignore);
    return { ignore };
  });

  safeHandle(IPC_CHANNELS.APP_GET_SPRITE_MASK, (_e, payload) => {
    const { file } = validate(SpriteMaskRequestSchema, payload, IPC_CHANNELS.APP_GET_SPRITE_MASK);
    return getSpriteMask(file);
  });

  // 屏幕行走与工作区
  safeHandle(IPC_CHANNELS.WINDOW_MOVE_STEP, (_e, payload) => {
    const parsed = validate(WindowMoveStepPayloadSchema, payload, IPC_CHANNELS.WINDOW_MOVE_STEP);
    return moveWindowStep(parsed);
  });

  safeHandle(IPC_CHANNELS.WINDOW_COMMIT_POSITION, async () => {
    return await commitWindowPosition();
  });

  safeHandle(IPC_CHANNELS.WINDOW_GET_WORK_AREA, () => {
    return getWorkAreaInfo();
  });

  // 侧面隐藏探头
  safeHandle(IPC_CHANNELS.WINDOW_SET_SIDE_HIDE, async (_e, payload) => {
    const parsed = validate(SetSideHidePayloadSchema, payload, IPC_CHANNELS.WINDOW_SET_SIDE_HIDE);
    return await setSideHide(parsed);
  });

  safeHandle(IPC_CHANNELS.WINDOW_GET_SIDE_HIDE, () => {
    return getSideHideState();
  });

  safeHandle(IPC_CHANNELS.WINDOW_RESET_POSITION, async () => {
    return await resetPetPosition();
  });

  safeHandle(IPC_CHANNELS.PET_TRIGGER_STATE, async (_e, payload) => {
    const { state } = validate(TriggerStatePayloadSchema, payload, IPC_CHANNELS.PET_TRIGGER_STATE);
    return await dispatchTriggerState(state);
  });

  ipcMain.on(IPC_CHANNELS.WINDOW_DRAG_START, (_event, payload) => {
    const result = DragStartPayloadSchema.safeParse(payload);
    if (!result.success) {
      logWarn('IPC:drag-start', 'invalid payload', result.error.issues);
      return;
    }
    beginDrag();
  });

  ipcMain.on(IPC_CHANNELS.WINDOW_DRAG_MOVE, (_event, payload) => {
    const result = DragMovePayloadSchema.safeParse(payload);
    if (!result.success) {
      logWarn('IPC:drag-move', 'invalid payload', result.error.issues);
      return;
    }
    updateDrag();
  });

  ipcMain.on(IPC_CHANNELS.WINDOW_DRAG_END, () => {
    void endDrag();
  });

  ipcMain.on(IPC_CHANNELS.WINDOW_HIDE, () => {
    hidePet();
    const cfg = getConfig();
    if (!cfg.state.hidden) {
      void updateConfig({ state: { ...cfg.state, hidden: true } });
    }
  });

  ipcMain.on(IPC_CHANNELS.WINDOW_SHOW, () => {
    showPet();
    const cfg = getConfig();
    if (cfg.state.hidden) {
      void updateConfig({ state: { ...cfg.state, hidden: false } });
    }
  });

  safeHandle(IPC_CHANNELS.APP_TOGGLE_PAUSE, async () => {
    const cfg = getConfig();
    return await updateConfig({ state: { ...cfg.state, paused: !cfg.state.paused } });
  });

  safeHandle(IPC_CHANNELS.APP_TOGGLE_MUTE, async () => {
    const cfg = getConfig();
    return await updateConfig({ state: { ...cfg.state, muted: !cfg.state.muted } });
  });

  safeHandle(IPC_CHANNELS.APP_TOGGLE_HIDDEN, async () => {
    const cfg = getConfig();
    const nextHidden = !cfg.state.hidden;
    if (nextHidden) hidePet();
    else showPet();
    return await updateConfig({ state: { ...cfg.state, hidden: nextHidden } });
  });

  safeHandle(IPC_CHANNELS.SETTINGS_OPEN, async () => {
    await openSettingsWindow();
    return { ok: true };
  });

  ipcMain.on(IPC_CHANNELS.APP_QUIT, () => {
    app.quit();
  });
}

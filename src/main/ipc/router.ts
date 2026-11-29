import { ipcMain, app } from 'electron';
import { IPC_CHANNELS } from '@shared/constants/channels.js';
import {
  DragStartPayloadSchema,
  SetLockedPayloadSchema,
  SetScalePayloadSchema,
  ConfigSetPayloadSchema,
  SetClickThroughPayloadSchema,
  SpriteMaskRequestSchema,
} from '@shared/schemas/index.js';
import {
  beginDrag,
  updateDrag,
  endDrag,
  setLocked,
  setScale,
  setClickThrough,
  showPet,
  hidePet,
} from '../windows/pet-window.js';
import { getConfig, updateConfig } from '../persistence/config-store.js';
import { getSpriteMask } from '../system/sprite-mask.js';
import { openSettingsWindow } from '../windows/settings-window.js';
import type { z } from 'zod';

type IpcHandler = (event: Electron.IpcMainInvokeEvent, ...args: unknown[]) => unknown;

function safeHandle(channel: string, handler: IpcHandler): void {
  ipcMain.handle(channel, async (event, ...args) => {
    try {
      return await handler(event, ...args);
    } catch (err) {
      console.error(`[IPC][${channel}] handler error:`, err);
      throw err;
    }
  });
}

function validate<T extends z.ZodTypeAny>(schema: T, payload: unknown, channel: string): z.infer<T> {
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    console.error(`[IPC][${channel}] schema validation failed:`, parsed.error.issues);
    throw new Error(`Invalid payload for ${channel}`);
  }
  return parsed.data;
}

export function registerAllHandlers(): void {
  safeHandle(IPC_CHANNELS.APP_PING, () => ({ pong: true }));
  safeHandle(IPC_CHANNELS.APP_GET_VERSION, () => app.getVersion());

  safeHandle(IPC_CHANNELS.CONFIG_GET, () => getConfig());
  safeHandle(IPC_CHANNELS.CONFIG_SET, async (_e, payload) => {
    const partial = validate(ConfigSetPayloadSchema, payload, IPC_CHANNELS.CONFIG_SET);
    return await updateConfig(partial);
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
    const { ignore } = validate(SetClickThroughPayloadSchema, payload, IPC_CHANNELS.WINDOW_SET_CLICK_THROUGH);
    setClickThrough(ignore);
    return { ignore };
  });

  safeHandle(IPC_CHANNELS.APP_GET_SPRITE_MASK, (_e, payload) => {
    const { file } = validate(SpriteMaskRequestSchema, payload, IPC_CHANNELS.APP_GET_SPRITE_MASK);
    return getSpriteMask(file);
  });

  ipcMain.on(IPC_CHANNELS.WINDOW_DRAG_START, (_event, payload) => {
    const result = DragStartPayloadSchema.safeParse(payload);
    if (!result.success) {
      console.warn('[IPC][drag-start] invalid payload', result.error.issues);
      return;
    }
    beginDrag();
  });

  ipcMain.on(IPC_CHANNELS.WINDOW_DRAG_MOVE, () => {
    updateDrag();
  });

  ipcMain.on(IPC_CHANNELS.WINDOW_DRAG_END, () => {
    void endDrag();
  });

  ipcMain.on(IPC_CHANNELS.WINDOW_HIDE, () => hidePet());
  ipcMain.on(IPC_CHANNELS.WINDOW_SHOW, () => showPet());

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

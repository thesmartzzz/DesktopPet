import { promises as fs } from 'node:fs';
import { dirname } from 'node:path';
import { screen } from 'electron';
import { AppConfigSchema, type AppConfigPartial } from '@shared/schemas/index.js';
import type { AppConfig } from '@shared/types/index.js';
import { userDataPath } from './paths.js';
import { broadcastConfig } from '../ipc/broadcast.js';

const CONFIG_VERSION = 1;

const DEFAULT_CONFIG: AppConfig = {
  version: CONFIG_VERSION,
  window: {
    x: 0,
    y: 0,
    displayId: 0,
    scale: 1.0,
    locked: false,
    edge: null,
  },
  settings: {
    alwaysOnTop: true,
    edgeSnap: true,
    autoHideFullscreen: true,
    eyeTracking: true,
    soundEnabled: true,
    volume: 0.7,
    petSize: 1.0,
    interactionFrequency: 4,
  },
  state: {
    muted: false,
    paused: false,
    hidden: false,
    suspended: false,
    lastNormalState: 'idle',
    lastExitNormal: true,
  },
};

let cachedConfig: AppConfig | null = null;
let configFilePath: string | null = null;
const mainListeners = new Set<(cfg: AppConfig) => void>();

export function onConfigChangeMain(listener: (cfg: AppConfig) => void): () => void {
  mainListeners.add(listener);
  return () => {
    mainListeners.delete(listener);
  };
}

function getConfigFile(): string {
  if (!configFilePath) {
    configFilePath = userDataPath('config.json');
  }
  return configFilePath;
}

function buildDefaultConfig(): AppConfig {
  const primary = screen.getPrimaryDisplay();
  const wa = primary.workArea;
  const size = { width: 400, height: 480 };
  return {
    ...DEFAULT_CONFIG,
    window: {
      ...DEFAULT_CONFIG.window,
      x: wa.x + wa.width - size.width - 40,
      y: wa.y + wa.height - size.height - 40,
      displayId: primary.id,
    },
  };
}

function deepMerge<T>(base: T, override: unknown): T {
  if (typeof base !== 'object' || base === null) return base;
  if (typeof override !== 'object' || override === null) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(override as Record<string, unknown>)) {
    const bv = (base as Record<string, unknown>)[k];
    if (
      typeof bv === 'object' &&
      bv !== null &&
      !Array.isArray(bv) &&
      typeof v === 'object' &&
      v !== null &&
      !Array.isArray(v)
    ) {
      out[k] = deepMerge(bv, v);
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

async function ensureDir(filePath: string): Promise<void> {
  await fs.mkdir(dirname(filePath), { recursive: true });
}

async function backupCorrupt(filePath: string): Promise<void> {
  try {
    const backupPath = `${filePath}.bak.${Date.now()}`;
    await fs.rename(filePath, backupPath);
    console.warn(`[config-store] Corrupt config backed up to ${backupPath}`);
  } catch (err) {
    console.error('[config-store] Backup failed:', err);
  }
}

export async function loadConfig(): Promise<AppConfig> {
  const filePath = getConfigFile();
  const defaults = buildDefaultConfig();

  try {
    await ensureDir(filePath);
    const raw = await fs.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as unknown;
    const merged = deepMerge(defaults, parsed);
    const validated = AppConfigSchema.parse(merged);
    cachedConfig = validated;
    return validated;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      cachedConfig = defaults;
      await saveConfig(defaults);
      return defaults;
    }
    console.error('[config-store] Load failed, using defaults:', err);
    await backupCorrupt(filePath);
    cachedConfig = defaults;
    await saveConfig(defaults);
    return defaults;
  }
}

export async function saveConfig(config: AppConfig): Promise<void> {
  const filePath = getConfigFile();
  await ensureDir(filePath);
  const tmpPath = `${filePath}.tmp`;
  const json = JSON.stringify(config, null, 2);
  await fs.writeFile(tmpPath, json, 'utf-8');
  await fs.rename(tmpPath, filePath);
  cachedConfig = config;
}

export function getConfig(): AppConfig {
  if (!cachedConfig) {
    throw new Error('[config-store] getConfig called before loadConfig');
  }
  return cachedConfig;
}

export async function updateConfig(partial: AppConfigPartial): Promise<AppConfig> {
  const current = getConfig();
  const merged = deepMerge(current, partial);
  const validated = AppConfigSchema.parse(merged);
  await saveConfig(validated);
  broadcastConfig(validated);
  for (const listener of mainListeners) {
    try {
      listener(validated);
    } catch (err) {
      console.error('[config-store] main listener error:', err);
    }
  }
  return validated;
}

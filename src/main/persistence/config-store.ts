import { promises as fs, mkdirSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { dirname } from 'node:path';
import { screen } from 'electron';
import { AppConfigSchema, type AppConfigPartial } from '@shared/schemas/index.js';
import type { AppConfig, ConfigResetPayload } from '@shared/types/index.js';
import { userDataPath } from './paths.js';
import { broadcastConfig } from '../ipc/broadcast.js';
import { logInfo, logWarn, logError } from './logger.js';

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
    sideHidden: null,
    facing: 'front',
  },
  settings: {
    alwaysOnTop: true,
    edgeSnap: true,
    autoHideFullscreen: true,
    eyeTracking: true,
    soundEnabled: true,
    volume: 0.7,
    petSize: 1.0,
    interactionFrequency: 5,
    autoWalk: true,
    sideHideOnEdge: true,
    walkCrossDisplay: false,
    autoRandomActions: true,
    keyboardFollow: true,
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

// 串行写队列，防止 Windows 并发覆盖同一 tmp 文件触发 EPERM/EBUSY
let writeQueue: Promise<void> = Promise.resolve();
let writeSeq = 0;

export function onConfigChangeMain(listener: (cfg: AppConfig) => void): () => void {
  mainListeners.add(listener);
  return () => {
    mainListeners.delete(listener);
  };
}

function notifyMainListeners(cfg: AppConfig): void {
  for (const listener of mainListeners) {
    try {
      listener(cfg);
    } catch (err) {
      logError('config-store', 'main listener error', err);
    }
  }
}

function getConfigFile(): string {
  if (!configFilePath) {
    configFilePath = userDataPath('config.json');
  }
  return configFilePath;
}

export function buildDefaultConfig(): AppConfig {
  const primary = screen.getPrimaryDisplay();
  const wa = primary.workArea;
  const size = { width: 400, height: 480 };
  return {
    ...DEFAULT_CONFIG,
    window: {
      ...DEFAULT_CONFIG.window,
      x: wa.x + wa.width - size.width - 24,
      y: wa.y + wa.height - size.height + 28,
      displayId: primary.id,
    },
    settings: { ...DEFAULT_CONFIG.settings },
    state: { ...DEFAULT_CONFIG.state },
  };
}

function deepMerge<T>(base: T, override: unknown): T {
  if (typeof base !== 'object' || base === null) return base;
  if (typeof override !== 'object' || override === null) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(override as Record<string, unknown>)) {
    if (v === undefined) continue;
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
    logWarn('config-store', `Corrupt config backed up to ${backupPath}`);
  } catch (err) {
    logError('config-store', 'Backup failed', err);
  }
}

async function atomicWriteFile(filePath: string, json: string): Promise<void> {
  await ensureDir(filePath);
  const tmpPath = `${filePath}.${process.pid}.${++writeSeq}.tmp`;
  try {
    await fs.writeFile(tmpPath, json, 'utf-8');
    // Windows 上 rename 覆盖偶发 EPERM/EBUSY，最多重试 3 次
    let lastErr: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await fs.rename(tmpPath, filePath);
        return;
      } catch (err) {
        lastErr = err;
        const code = (err as NodeJS.ErrnoException).code;
        if (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES') break;
        await new Promise((r) => setTimeout(r, 25 * (attempt + 1)));
      }
    }
    // 兜底直接覆写，避免配置丢失
    await fs.writeFile(filePath, json, 'utf-8');
    await fs.unlink(tmpPath).catch(() => undefined);
    if (lastErr) {
      logWarn('config-store', 'Atomic rename fell back to direct write', lastErr);
    }
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => undefined);
    throw err;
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
    // 确保 scale 与 petSize 启动时对齐（以 window.scale 为准）
    if (validated.settings.petSize !== validated.window.scale) {
      validated.settings.petSize = validated.window.scale;
    }
    cachedConfig = validated;
    return validated;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      cachedConfig = defaults;
      await saveConfig(defaults);
      logInfo('config-store', 'Created initial default config.json');
      return defaults;
    }
    logError('config-store', 'Load failed, backing up and restoring defaults', err);
    await backupCorrupt(filePath);
    cachedConfig = defaults;
    await saveConfig(defaults);
    return defaults;
  }
}

export async function saveConfig(config: AppConfig): Promise<void> {
  cachedConfig = config;
  const filePath = getConfigFile();
  const json = JSON.stringify(config, null, 2);
  const task = writeQueue.then(() => atomicWriteFile(filePath, json));
  // 保持队列不断链
  writeQueue = task.catch((err) => {
    logError('config-store', 'Queued saveConfig failed', err);
  });
  await task;
}

/** 退出阶段同步落盘（用于 before-quit 写入 lastExitNormal: true） */
export function saveConfigSync(config: AppConfig): void {
  cachedConfig = config;
  const filePath = getConfigFile();
  const tmpPath = `${filePath}.${process.pid}.sync.tmp`;
  try {
    mkdirSync(dirname(filePath), { recursive: true });
    const json = JSON.stringify(config, null, 2);
    writeFileSync(tmpPath, json, 'utf-8');
    try {
      renameSync(tmpPath, filePath);
    } catch {
      writeFileSync(filePath, json, 'utf-8');
      try {
        unlinkSync(tmpPath);
      } catch {
        // ignore
      }
    }
  } catch (err) {
    logError('config-store', 'saveConfigSync failed', err);
    try {
      unlinkSync(tmpPath);
    } catch {
      // ignore
    }
  }
}

export function getConfig(): AppConfig {
  if (!cachedConfig) {
    throw new Error('[config-store] getConfig called before loadConfig');
  }
  return cachedConfig;
}

/**
 * 启动检查上次退出状态：
 * - 若上次 lastExitNormal 为 false，记录异常退出恢复日志并清理暂态；
 * - 始终重置 suspended=false，并将本次运行标记为 lastExitNormal=false（正常退出时置 true）。
 */
export async function markStartupRunning(): Promise<{ recoveredFromCrash: boolean }> {
  const current = getConfig();
  const recoveredFromCrash = !current.state.lastExitNormal;
  if (recoveredFromCrash) {
    logWarn(
      'recovery',
      'Previous session did not exit cleanly; clearing transient state and recovering.',
    );
  }
  const next: AppConfig = {
    ...current,
    state: {
      ...current.state,
      suspended: false,
      lastExitNormal: false,
      // 异常崩溃时若停留在隐藏态，自动恢复可见防止找不到桌宠
      hidden: recoveredFromCrash ? false : current.state.hidden,
    },
  };
  await saveConfig(next);
  return { recoveredFromCrash };
}

export async function updateConfig(partial: AppConfigPartial): Promise<AppConfig> {
  const current = getConfig();
  const merged = deepMerge(current, partial);

  // 双向同步 window.scale 与 settings.petSize
  const hasScale = partial.window?.scale !== undefined;
  const hasPetSize = partial.settings?.petSize !== undefined;
  if (hasPetSize && !hasScale) {
    merged.window.scale = merged.settings.petSize;
  } else if (hasScale && !hasPetSize) {
    merged.settings.petSize = merged.window.scale;
  }

  const validated = AppConfigSchema.parse(merged);
  await saveConfig(validated);
  broadcastConfig(validated);
  notifyMainListeners(validated);
  return validated;
}

export async function resetConfig(opts?: ConfigResetPayload): Promise<AppConfig> {
  const current = getConfig();
  const defaults = buildDefaultConfig();
  const next: AppConfig = {
    ...defaults,
    window: opts?.resetPosition
      ? { ...defaults.window }
      : {
          ...defaults.window,
          x: current.window.x,
          y: current.window.y,
          displayId: current.window.displayId,
          edge: current.window.edge,
          sideHidden: current.window.sideHidden,
          facing: current.window.facing,
          scale: defaults.window.scale,
          locked: false,
        },
    state: {
      ...defaults.state,
      lastExitNormal: current.state.lastExitNormal,
    },
  };
  const validated = AppConfigSchema.parse(next);
  await saveConfig(validated);
  broadcastConfig(validated);
  notifyMainListeners(validated);
  logInfo('config-store', 'Config reset to defaults', { resetPosition: Boolean(opts?.resetPosition) });
  return validated;
}

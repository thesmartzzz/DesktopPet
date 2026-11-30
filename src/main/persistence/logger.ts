import { promises as fs, appendFileSync, mkdirSync, statSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';
import { app } from 'electron';
import { logsPath } from './paths.js';

const MAX_LOG_BYTES = 2 * 1024 * 1024; // 2 MB

let writeChain: Promise<void> = Promise.resolve();

function resolveLogFile(): string | null {
  try {
    if (!app.isReady()) return null;
    return logsPath('xxl.log');
  } catch {
    return null;
  }
}

function formatLine(level: 'INFO' | 'WARN' | 'ERROR', tag: string, msg: string, extra?: unknown): string {
  const ts = new Date().toISOString();
  let suffix = '';
  if (extra !== undefined) {
    if (extra instanceof Error) {
      suffix = ` | ${extra.stack ?? extra.message}`;
    } else {
      try {
        suffix = ` | ${JSON.stringify(extra)}`;
      } catch {
        suffix = ` | ${String(extra)}`;
      }
    }
  }
  return `[${ts}] [${level}] [${tag}] ${msg}${suffix}\n`;
}

async function appendAsync(line: string): Promise<void> {
  const file = resolveLogFile();
  if (!file) return;
  try {
    await fs.mkdir(dirname(file), { recursive: true });
    try {
      const st = await fs.stat(file);
      if (st.size >= MAX_LOG_BYTES) {
        const rotated = `${file}.1`;
        await fs.rm(rotated, { force: true }).catch(() => undefined);
        await fs.rename(file, rotated).catch(() => undefined);
      }
    } catch {
      // 文件尚不存在，忽略
    }
    await fs.appendFile(file, line, 'utf-8');
  } catch {
    // 日志落盘失败不影响主流程
  }
}

function enqueue(line: string): void {
  writeChain = writeChain.then(() => appendAsync(line)).catch(() => undefined);
}

export function logInfo(tag: string, msg: string, extra?: unknown): void {
  if (extra !== undefined) console.log(`[${tag}] ${msg}`, extra);
  else console.log(`[${tag}] ${msg}`);
  enqueue(formatLine('INFO', tag, msg, extra));
}

export function logWarn(tag: string, msg: string, extra?: unknown): void {
  if (extra !== undefined) console.warn(`[${tag}] ${msg}`, extra);
  else console.warn(`[${tag}] ${msg}`);
  enqueue(formatLine('WARN', tag, msg, extra));
}

export function logError(tag: string, msg: string, extra?: unknown): void {
  if (extra !== undefined) console.error(`[${tag}] ${msg}`, extra);
  else console.error(`[${tag}] ${msg}`);
  enqueue(formatLine('ERROR', tag, msg, extra));
}

/** 退出前同步写一条日志，确保落盘 */
export function logSync(level: 'INFO' | 'WARN' | 'ERROR', tag: string, msg: string, extra?: unknown): void {
  const line = formatLine(level, tag, msg, extra);
  const file = resolveLogFile();
  if (!file) return;
  try {
    mkdirSync(dirname(file), { recursive: true });
    try {
      const st = statSync(file);
      if (st.size >= MAX_LOG_BYTES) {
        renameSync(file, `${file}.1`);
      }
    } catch {
      // ignore
    }
    appendFileSync(file, line, 'utf-8');
  } catch {
    // ignore
  }
}

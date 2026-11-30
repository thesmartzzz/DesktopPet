import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import type { KeyboardInputEvent } from '@shared/types/index.js';
import { broadcastKeyboardInput } from '../ipc/broadcast.js';
import { getConfig } from '../persistence/config-store.js';
import { logInfo, logWarn } from '../persistence/logger.js';
import { getPetWindow, getSideHideState } from '../windows/pet-window.js';
import { isFullscreenActive } from './fullscreen-watcher.js';

const SAME_KEY_MIN_INTERVAL_MS = 55;
const DIFF_KEY_MIN_INTERVAL_MS = 16;

let enabled = false;
let started = false;
let worker: ChildProcessWithoutNullStreams | null = null;
let workerFailed = false;
let stdoutBuf = '';

// 仅保留瞬时节流标量，严禁缓存任何按键历史或写入日志/磁盘
let lastVk = -1;
let lastVkAt = 0;
let lastAnyAt = 0;
let lastSpaceHand: 'left' | 'right' = 'left';

interface KeyMapping {
  key: string;
  shiftKey?: string;
  code: string;
  hand: 'left' | 'right';
  row: number;
  colNorm: number;
}

const VK_MAP: Record<number, KeyMapping> = {
  // Row 0: Esc / 数字与符号顶排 / Backspace / F1-F12
  0x1b: { key: 'Esc', code: 'Escape', hand: 'left', row: 0, colNorm: 0.03 },
  0xc0: { key: '`', shiftKey: '~', code: 'Backquote', hand: 'left', row: 0, colNorm: 0.04 },
  0x31: { key: '1', shiftKey: '!', code: 'Digit1', hand: 'left', row: 0, colNorm: 0.11 },
  0x32: { key: '2', shiftKey: '@', code: 'Digit2', hand: 'left', row: 0, colNorm: 0.18 },
  0x33: { key: '3', shiftKey: '#', code: 'Digit3', hand: 'left', row: 0, colNorm: 0.25 },
  0x34: { key: '4', shiftKey: '$', code: 'Digit4', hand: 'left', row: 0, colNorm: 0.32 },
  0x35: { key: '5', shiftKey: '%', code: 'Digit5', hand: 'left', row: 0, colNorm: 0.39 },
  0x36: { key: '6', shiftKey: '^', code: 'Digit6', hand: 'right', row: 0, colNorm: 0.5 },
  0x37: { key: '7', shiftKey: '&', code: 'Digit7', hand: 'right', row: 0, colNorm: 0.57 },
  0x38: { key: '8', shiftKey: '*', code: 'Digit8', hand: 'right', row: 0, colNorm: 0.64 },
  0x39: { key: '9', shiftKey: '(', code: 'Digit9', hand: 'right', row: 0, colNorm: 0.71 },
  0x30: { key: '0', shiftKey: ')', code: 'Digit0', hand: 'right', row: 0, colNorm: 0.78 },
  0xbd: { key: '-', shiftKey: '_', code: 'Minus', hand: 'right', row: 0, colNorm: 0.84 },
  0xbb: { key: '=', shiftKey: '+', code: 'Equal', hand: 'right', row: 0, colNorm: 0.9 },
  0x08: { key: '⌫', code: 'Backspace', hand: 'right', row: 0, colNorm: 0.96 },
  0x2e: { key: 'Del', code: 'Delete', hand: 'right', row: 0, colNorm: 0.97 },

  // Function keys F1..F12
  0x70: { key: 'F1', code: 'F1', hand: 'left', row: 0, colNorm: 0.08 },
  0x71: { key: 'F2', code: 'F2', hand: 'left', row: 0, colNorm: 0.15 },
  0x72: { key: 'F3', code: 'F3', hand: 'left', row: 0, colNorm: 0.22 },
  0x73: { key: 'F4', code: 'F4', hand: 'left', row: 0, colNorm: 0.3 },
  0x74: { key: 'F5', code: 'F5', hand: 'left', row: 0, colNorm: 0.38 },
  0x75: { key: 'F6', code: 'F6', hand: 'left', row: 0, colNorm: 0.46 },
  0x76: { key: 'F7', code: 'F7', hand: 'right', row: 0, colNorm: 0.54 },
  0x77: { key: 'F8', code: 'F8', hand: 'right', row: 0, colNorm: 0.62 },
  0x78: { key: 'F9', code: 'F9', hand: 'right', row: 0, colNorm: 0.7 },
  0x79: { key: 'F10', code: 'F10', hand: 'right', row: 0, colNorm: 0.78 },
  0x7a: { key: 'F11', code: 'F11', hand: 'right', row: 0, colNorm: 0.86 },
  0x7b: { key: 'F12', code: 'F12', hand: 'right', row: 0, colNorm: 0.94 },

  // Row 1: Tab + QWERTYUIOP[]\
  0x09: { key: 'Tab', code: 'Tab', hand: 'left', row: 1, colNorm: 0.05 },
  0x51: { key: 'Q', code: 'KeyQ', hand: 'left', row: 1, colNorm: 0.13 },
  0x57: { key: 'W', code: 'KeyW', hand: 'left', row: 1, colNorm: 0.21 },
  0x45: { key: 'E', code: 'KeyE', hand: 'left', row: 1, colNorm: 0.28 },
  0x52: { key: 'R', code: 'KeyR', hand: 'left', row: 1, colNorm: 0.36 },
  0x54: { key: 'T', code: 'KeyT', hand: 'left', row: 1, colNorm: 0.43 },
  0x59: { key: 'Y', code: 'KeyY', hand: 'right', row: 1, colNorm: 0.51 },
  0x55: { key: 'U', code: 'KeyU', hand: 'right', row: 1, colNorm: 0.58 },
  0x49: { key: 'I', code: 'KeyI', hand: 'right', row: 1, colNorm: 0.66 },
  0x4f: { key: 'O', code: 'KeyO', hand: 'right', row: 1, colNorm: 0.73 },
  0x50: { key: 'P', code: 'KeyP', hand: 'right', row: 1, colNorm: 0.8 },
  0xdb: { key: '[', shiftKey: '{', code: 'BracketLeft', hand: 'right', row: 1, colNorm: 0.86 },
  0xdd: { key: ']', shiftKey: '}', code: 'BracketRight', hand: 'right', row: 1, colNorm: 0.92 },
  0xdc: { key: '\\', shiftKey: '|', code: 'Backslash', hand: 'right', row: 1, colNorm: 0.96 },

  // Row 2: Caps + ASDFGHJKL;' + Enter
  0x14: { key: 'Caps', code: 'CapsLock', hand: 'left', row: 2, colNorm: 0.06 },
  0x41: { key: 'A', code: 'KeyA', hand: 'left', row: 2, colNorm: 0.15 },
  0x53: { key: 'S', code: 'KeyS', hand: 'left', row: 2, colNorm: 0.23 },
  0x44: { key: 'D', code: 'KeyD', hand: 'left', row: 2, colNorm: 0.31 },
  0x46: { key: 'F', code: 'KeyF', hand: 'left', row: 2, colNorm: 0.38 },
  0x47: { key: 'G', code: 'KeyG', hand: 'left', row: 2, colNorm: 0.46 },
  0x48: { key: 'H', code: 'KeyH', hand: 'right', row: 2, colNorm: 0.54 },
  0x4a: { key: 'J', code: 'KeyJ', hand: 'right', row: 2, colNorm: 0.61 },
  0x4b: { key: 'K', code: 'KeyK', hand: 'right', row: 2, colNorm: 0.69 },
  0x4c: { key: 'L', code: 'KeyL', hand: 'right', row: 2, colNorm: 0.76 },
  0xba: { key: ';', shiftKey: ':', code: 'Semicolon', hand: 'right', row: 2, colNorm: 0.83 },
  0xde: { key: "'", shiftKey: '"', code: 'Quote', hand: 'right', row: 2, colNorm: 0.89 },
  0x0d: { key: '↵', code: 'Enter', hand: 'right', row: 2, colNorm: 0.95 },

  // Row 3: Shift + ZXCVBNM,./ + RShift
  0xa0: { key: 'Shift', code: 'ShiftLeft', hand: 'left', row: 3, colNorm: 0.08 },
  0x10: { key: 'Shift', code: 'ShiftLeft', hand: 'left', row: 3, colNorm: 0.08 },
  0x5a: { key: 'Z', code: 'KeyZ', hand: 'left', row: 3, colNorm: 0.18 },
  0x58: { key: 'X', code: 'KeyX', hand: 'left', row: 3, colNorm: 0.26 },
  0x43: { key: 'C', code: 'KeyC', hand: 'left', row: 3, colNorm: 0.34 },
  0x56: { key: 'V', code: 'KeyV', hand: 'left', row: 3, colNorm: 0.41 },
  0x42: { key: 'B', code: 'KeyB', hand: 'left', row: 3, colNorm: 0.48 },
  0x4e: { key: 'N', code: 'KeyN', hand: 'right', row: 3, colNorm: 0.56 },
  0x4d: { key: 'M', code: 'KeyM', hand: 'right', row: 3, colNorm: 0.64 },
  0xbc: { key: ',', shiftKey: '<', code: 'Comma', hand: 'right', row: 3, colNorm: 0.71 },
  0xbe: { key: '.', shiftKey: '>', code: 'Period', hand: 'right', row: 3, colNorm: 0.78 },
  0xbf: { key: '/', shiftKey: '?', code: 'Slash', hand: 'right', row: 3, colNorm: 0.85 },
  0xa1: { key: 'Shift', code: 'ShiftRight', hand: 'right', row: 3, colNorm: 0.94 },

  // Row 4: Ctrl / Win / Alt / Space / Arrows
  0xa2: { key: 'Ctrl', code: 'ControlLeft', hand: 'left', row: 4, colNorm: 0.07 },
  0x11: { key: 'Ctrl', code: 'ControlLeft', hand: 'left', row: 4, colNorm: 0.07 },
  0x5b: { key: 'Win', code: 'MetaLeft', hand: 'left', row: 4, colNorm: 0.16 },
  0xa4: { key: 'Alt', code: 'AltLeft', hand: 'left', row: 4, colNorm: 0.24 },
  0x12: { key: 'Alt', code: 'AltLeft', hand: 'left', row: 4, colNorm: 0.24 },
  0x20: { key: 'Space', code: 'Space', hand: 'right', row: 4, colNorm: 0.5 },
  0xa5: { key: 'Alt', code: 'AltRight', hand: 'right', row: 4, colNorm: 0.72 },
  0xa3: { key: 'Ctrl', code: 'ControlRight', hand: 'right', row: 4, colNorm: 0.79 },
  0x25: { key: '←', code: 'ArrowLeft', hand: 'right', row: 4, colNorm: 0.86 },
  0x26: { key: '↑', code: 'ArrowUp', hand: 'right', row: 4, colNorm: 0.91 },
  0x28: { key: '↓', code: 'ArrowDown', hand: 'right', row: 4, colNorm: 0.91 },
  0x27: { key: '→', code: 'ArrowRight', hand: 'right', row: 4, colNorm: 0.96 },

  // Numpad
  0x60: { key: '0', code: 'Numpad0', hand: 'right', row: 4, colNorm: 0.92 },
  0x61: { key: '1', code: 'Numpad1', hand: 'right', row: 3, colNorm: 0.88 },
  0x62: { key: '2', code: 'Numpad2', hand: 'right', row: 3, colNorm: 0.92 },
  0x63: { key: '3', code: 'Numpad3', hand: 'right', row: 3, colNorm: 0.96 },
  0x64: { key: '4', code: 'Numpad4', hand: 'right', row: 2, colNorm: 0.88 },
  0x65: { key: '5', code: 'Numpad5', hand: 'right', row: 2, colNorm: 0.92 },
  0x66: { key: '6', code: 'Numpad6', hand: 'right', row: 2, colNorm: 0.96 },
  0x67: { key: '7', code: 'Numpad7', hand: 'right', row: 1, colNorm: 0.88 },
  0x68: { key: '8', code: 'Numpad8', hand: 'right', row: 1, colNorm: 0.92 },
  0x69: { key: '9', code: 'Numpad9', hand: 'right', row: 1, colNorm: 0.96 },
  0x6a: { key: '*', code: 'NumpadMultiply', hand: 'right', row: 0, colNorm: 0.92 },
  0x6b: { key: '+', code: 'NumpadAdd', hand: 'right', row: 1, colNorm: 0.96 },
  0x6d: { key: '-', code: 'NumpadSubtract', hand: 'right', row: 0, colNorm: 0.96 },
  0x6e: { key: '.', code: 'NumpadDecimal', hand: 'right', row: 4, colNorm: 0.96 },
  0x6f: { key: '/', code: 'NumpadDivide', hand: 'right', row: 0, colNorm: 0.88 },
};

export function mapVkCodeToEvent(vkCode: number, shiftHeld: boolean, ts: number): KeyboardInputEvent | null {
  const entry = VK_MAP[vkCode];
  if (!entry) return null;

  let hand = entry.hand;
  if (vkCode === 0x20) {
    // 空格键左右拇指交替敲击，动效更自然
    hand = lastSpaceHand === 'left' ? 'right' : 'left';
    lastSpaceHand = hand;
  }

  return {
    key: shiftHeld && entry.shiftKey ? entry.shiftKey : entry.key,
    code: entry.code,
    hand,
    row: entry.row,
    colNorm: entry.colNorm,
    ts,
  };
}

function buildPsHookScript(): string {
  // 纯 ASCII 协议：仅通过后台队列输出 "K <vkCode> <shiftBit>"，钩子回调零 I/O 阻塞、第一时间 CallNextHookEx
  return `
$ProgressPreference = 'SilentlyContinue'
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -ReferencedAssemblies System.Windows.Forms -TypeDefinition @"
using System;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

public static class XxlKeyboardHook {
  private const int WH_KEYBOARD_LL = 13;
  private const int WM_KEYDOWN = 0x0100;
  private const int WM_SYSKEYDOWN = 0x0104;
  private const int VK_SHIFT = 0x10;

  private delegate IntPtr LowLevelKeyboardProc(int nCode, IntPtr wParam, IntPtr lParam);
  private static LowLevelKeyboardProc _proc = HookCallback;
  private static IntPtr _hookId = IntPtr.Zero;
  private static readonly ConcurrentQueue<string> _queue = new ConcurrentQueue<string>();
  private static readonly AutoResetEvent _signal = new AutoResetEvent(false);
  private static volatile bool _running = true;

  [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
  private static extern IntPtr SetWindowsHookEx(int idHook, LowLevelKeyboardProc lpfn, IntPtr hMod, uint dwThreadId);

  [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
  [return: MarshalAs(UnmanagedType.Bool)]
  private static extern bool UnhookWindowsHookEx(IntPtr hhk);

  [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
  private static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);

  [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
  private static extern IntPtr GetModuleHandle(string lpModuleName);

  [DllImport("user32.dll")]
  private static extern short GetKeyState(int nVirtKey);

  private static IntPtr HookCallback(int nCode, IntPtr wParam, IntPtr lParam) {
    if (nCode >= 0) {
      int msg = wParam.ToInt32();
      if (msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN) {
        int vk = Marshal.ReadInt32(lParam);
        int shift = (GetKeyState(VK_SHIFT) & 0x8000) != 0 ? 1 : 0;
        if (_queue.Count < 64) {
          _queue.Enqueue("K " + vk.ToString() + " " + shift.ToString());
          _signal.Set();
        }
      }
    }
    return CallNextHookEx(_hookId, nCode, wParam, lParam);
  }

  public static int Run() {
    IntPtr hMod = IntPtr.Zero;
    using (Process curProcess = Process.GetCurrentProcess())
    using (ProcessModule curModule = curProcess.MainModule) {
      if (curModule != null) {
        hMod = GetModuleHandle(curModule.ModuleName);
      }
    }

    _hookId = SetWindowsHookEx(WH_KEYBOARD_LL, _proc, hMod, 0);
    if (_hookId == IntPtr.Zero) {
      Console.Out.WriteLine("ERR_HOOK");
      Console.Out.Flush();
      return 1;
    }

    Thread writer = new Thread(() => {
      try {
        while (_running) {
          _signal.WaitOne(200);
          string item;
          while (_queue.TryDequeue(out item)) {
            Console.Out.WriteLine(item);
          }
          Console.Out.Flush();
        }
      } catch { }
    });
    writer.IsBackground = true;
    writer.Start();

    Thread stdinWatcher = new Thread(() => {
      try {
        while (_running) {
          string line = Console.In.ReadLine();
          if (line == null || line == "EXIT") {
            _running = false;
            _signal.Set();
            Application.Exit();
            break;
          }
        }
      } catch {
        _running = false;
        Application.Exit();
      }
    });
    stdinWatcher.IsBackground = true;
    stdinWatcher.Start();

    Console.Out.WriteLine("READY");
    Console.Out.Flush();

    try {
      Application.Run();
    } finally {
      _running = false;
      _signal.Set();
      if (_hookId != IntPtr.Zero) {
        UnhookWindowsHookEx(_hookId);
        _hookId = IntPtr.Zero;
      }
    }
    return 0;
  }
}
"@
[void][XxlKeyboardHook]::Run()
`;
}

function canBroadcastKeyboardInput(): boolean {
  if (!enabled) return false;
  const cfg = getConfig();
  if (!cfg.settings.keyboardFollow) return false;
  if (cfg.state.paused || cfg.state.suspended || cfg.state.hidden) return false;
  if (isFullscreenActive()) return false;
  if (getSideHideState().mode !== 'none') return false;
  const win = getPetWindow();
  if (!win || win.isDestroyed() || !win.isVisible()) return false;
  return true;
}

function handleWorkerLine(line: string): void {
  const trimmed = line.trim();
  if (!trimmed) return;
  if (trimmed === 'READY') {
    logInfo('keyboard-watcher', 'Global keyboard hook ready');
    return;
  }
  if (trimmed === 'ERR_HOOK') {
    logWarn('keyboard-watcher', 'SetWindowsHookEx failed; degrading gracefully');
    workerFailed = true;
    cleanupWorker(true);
    return;
  }
  if (!trimmed.startsWith('K ')) return;
  if (!canBroadcastKeyboardInput()) return;

  const parts = trimmed.split(' ');
  const vkCode = Number(parts[1]);
  const shiftHeld = parts[2] === '1';
  if (!Number.isInteger(vkCode) || vkCode <= 0 || vkCode > 0xff) return;

  const now = Date.now();
  if (vkCode === lastVk) {
    if (now - lastVkAt < SAME_KEY_MIN_INTERVAL_MS) return;
  } else {
    if (now - lastAnyAt < DIFF_KEY_MIN_INTERVAL_MS) return;
  }

  const ev = mapVkCodeToEvent(vkCode, shiftHeld, now);
  if (!ev) return;

  lastVk = vkCode;
  lastVkAt = now;
  lastAnyAt = now;

  // 纯内存即时广播单次事件即弃，绝不写日志/磁盘
  broadcastKeyboardInput(ev);
}

function ensureWorker(): void {
  if (process.platform !== 'win32') {
    workerFailed = true;
    return;
  }
  if (worker || workerFailed) return;

  try {
    const script = buildPsHookScript();
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
      {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      },
    );

    worker = child;
    stdoutBuf = '';

    child.stdout.setEncoding('utf-8');
    child.stdout.on('data', (chunk: string) => {
      stdoutBuf += chunk;
      let idx = stdoutBuf.indexOf('\n');
      while (idx !== -1) {
        const line = stdoutBuf.slice(0, idx);
        stdoutBuf = stdoutBuf.slice(idx + 1);
        handleWorkerLine(line);
        idx = stdoutBuf.indexOf('\n');
      }
    });

    child.stderr.setEncoding('utf-8');
    child.stderr.on('data', (chunk: string) => {
      const msg = chunk.trim();
      if (!msg || msg.startsWith('#< CLIXML') || msg.includes('S="progress"')) return;
      logWarn('keyboard-watcher', `ps stderr: ${msg}`);
    });

    child.on('error', (err) => {
      logWarn('keyboard-watcher', 'PowerShell keyboard worker unavailable; degrading gracefully', err);
      workerFailed = true;
      cleanupWorker(true);
    });

    child.on('exit', () => {
      if (worker === child) {
        worker = null;
      }
    });
  } catch (err) {
    logWarn('keyboard-watcher', 'Failed to spawn keyboard worker', err);
    workerFailed = true;
    cleanupWorker(true);
  }
}

function cleanupWorker(immediate = false): void {
  const child = worker;
  worker = null;
  stdoutBuf = '';
  lastVk = -1;
  lastVkAt = 0;
  lastAnyAt = 0;
  if (!child) return;

  try {
    child.stdin.write('EXIT\n');
    child.stdin.end();
  } catch {
    // ignore
  }
  if (immediate) {
    try {
      if (!child.killed) child.kill();
    } catch {
      // ignore
    }
    return;
  }
  setTimeout(() => {
    try {
      if (!child.killed) child.kill();
    } catch {
      // ignore
    }
  }, 250);
}

export function startKeyboardWatcher(): void {
  if (started) return;
  started = true;
  if (enabled && !workerFailed) {
    ensureWorker();
  }
}

export function setKeyboardWatchEnabled(v: boolean): void {
  if (enabled === v) return;
  enabled = v;
  if (v) {
    if (started && !workerFailed) {
      ensureWorker();
    }
  } else {
    // 关闭键盘联动时立刻停止子进程，实现零资源占用与彻底卸载钩子
    cleanupWorker(true);
  }
}

export function stopKeyboardWatcher(immediate = true): void {
  started = false;
  enabled = false;
  cleanupWorker(immediate);
}

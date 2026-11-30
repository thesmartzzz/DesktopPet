import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { broadcastFullscreen } from '../ipc/broadcast.js';
import { logInfo, logWarn } from '../persistence/logger.js';

const POLL_INTERVAL_MS = 1000;

type FullscreenChangeHandler = (active: boolean) => void;

let enabled = false;
let started = false;
let timer: ReturnType<typeof setInterval> | null = null;
let lastActive = false;
let changeHandler: FullscreenChangeHandler | null = null;

// 常驻隐藏 PowerShell Win32 检测子进程，避免定时重复 spawn 带来 CPU 峰值
let worker: ChildProcessWithoutNullStreams | null = null;
let workerReady = false;
let workerFailed = false;
let pendingReply = false;
let stdoutBuf = '';

function buildPsScript(selfPid: number): string {
  // 通过单次 Add-Type 编译轻量 Win32 P/Invoke，stdin 驱动按需查询
  return `
$ProgressPreference = 'SilentlyContinue'
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class XxlFullscreenDetector {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left, Top, Right, Bottom; }

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
  public struct MONITORINFO {
    public int cbSize;
    public RECT rcMonitor;
    public RECT rcWork;
    public uint dwFlags;
  }

  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll", CharSet = CharSet.Auto)] static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hWnd, uint dwFlags);
  [DllImport("user32.dll", CharSet = CharSet.Auto)] static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hWnd, int nIndex);
  [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int pquns);

  const int GWL_STYLE = -16;
  const int WS_CAPTION = 0x00C00000;
  const uint MONITOR_DEFAULTTONEAREST = 2;

  static bool IsExcludedClass(string cls) {
    return cls == "Progman"
      || cls == "WorkerW"
      || cls == "Shell_TrayWnd"
      || cls == "Shell_SecondaryTrayWnd"
      || cls == "NotifyIconOverflowWindow"
      || cls == "ImmersiveLauncher"
      || cls == "TopLevelWindowForOverflowXamlIsland"
      || cls == "EdgeUiInputTopWndClass"
      || cls == "MultitaskingViewFrame"
      || cls == "ForegroundStaging";
  }

  public static bool IsFullscreen(uint selfPid) {
    IntPtr hwnd = GetForegroundWindow();
    if (hwnd == IntPtr.Zero || !IsWindowVisible(hwnd) || IsIconic(hwnd)) return false;

    uint pid = 0;
    GetWindowThreadProcessId(hwnd, out pid);
    if (pid == selfPid) return false;

    StringBuilder sb = new StringBuilder(256);
    GetClassName(hwnd, sb, sb.Capacity);
    string cls = sb.ToString();
    if (IsExcludedClass(cls)) return false;

    RECT wr;
    if (!GetWindowRect(hwnd, out wr)) return false;

    IntPtr hMon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
    if (hMon == IntPtr.Zero) return false;

    MONITORINFO mi = new MONITORINFO();
    mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
    if (!GetMonitorInfo(hMon, ref mi)) return false;

    RECT mon = mi.rcMonitor;
    bool coversMonitor =
      wr.Left <= mon.Left + 2 &&
      wr.Top <= mon.Top + 2 &&
      wr.Right >= mon.Right - 2 &&
      wr.Bottom >= mon.Bottom - 2;
    if (!coversMonitor) return false;

    int quns = 0;
    int hr = SHQueryUserNotificationState(out quns);
    if (hr == 0 && (quns == 2 || quns == 3 || quns == 4)) return true;

    int style = GetWindowLong(hwnd, GWL_STYLE);
    bool hasCaption = (style & WS_CAPTION) == WS_CAPTION;
    return !hasCaption;
  }
}
"@
[Console]::Out.WriteLine("READY")
[Console]::Out.Flush()
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line -or $line -eq "EXIT") { break }
  $res = [XxlFullscreenDetector]::IsFullscreen([uint32]${selfPid})
  if ($res) { [Console]::Out.WriteLine("1") } else { [Console]::Out.WriteLine("0") }
  [Console]::Out.Flush()
}
`;
}

function setFullscreenState(active: boolean): void {
  if (active === lastActive) return;
  lastActive = active;
  logInfo('fullscreen-watcher', active ? 'Foreground fullscreen detected' : 'Foreground fullscreen exited');
  try {
    changeHandler?.(active);
  } catch (err) {
    logWarn('fullscreen-watcher', 'changeHandler error', err);
  }
  broadcastFullscreen(active);
}

function handleWorkerLine(line: string): void {
  const trimmed = line.trim();
  if (!trimmed) return;
  if (trimmed === 'READY') {
    workerReady = true;
    return;
  }
  pendingReply = false;
  if (!enabled) return;
  if (trimmed === '1') {
    setFullscreenState(true);
  } else if (trimmed === '0') {
    setFullscreenState(false);
  }
}

function ensureWorker(): void {
  if (process.platform !== 'win32') {
    workerFailed = true;
    return;
  }
  if (worker || workerFailed) return;

  try {
    const script = buildPsScript(process.pid);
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
    workerReady = false;
    pendingReply = false;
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
      logWarn('fullscreen-watcher', `ps stderr: ${msg}`);
    });

    child.on('error', (err) => {
      logWarn('fullscreen-watcher', 'PowerShell worker unavailable, degrading gracefully', err);
      workerFailed = true;
      cleanupWorker();
    });

    child.on('exit', () => {
      if (worker === child) {
        worker = null;
        workerReady = false;
        pendingReply = false;
      }
    });
  } catch (err) {
    logWarn('fullscreen-watcher', 'Failed to spawn fullscreen worker', err);
    workerFailed = true;
    cleanupWorker();
  }
}

function cleanupWorker(immediate = false): void {
  const child = worker;
  worker = null;
  workerReady = false;
  pendingReply = false;
  stdoutBuf = '';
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
  }, 300);
}

function tick(): void {
  if (!enabled || workerFailed) return;
  if (!worker) {
    ensureWorker();
    return;
  }
  if (!workerReady || pendingReply) return;
  try {
    pendingReply = true;
    worker.stdin.write('CHECK\n');
  } catch {
    pendingReply = false;
    cleanupWorker();
  }
}

export function startFullscreenWatcher(onChange?: FullscreenChangeHandler): void {
  if (onChange) changeHandler = onChange;
  if (started) return;
  started = true;
  if (enabled) ensureWorker();
  timer = setInterval(tick, POLL_INTERVAL_MS);
}

export function stopFullscreenWatcher(): void {
  started = false;
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  // 退出阶段直接同步杀掉子进程，避免 will-quit 期间 300ms 定时器未触发留下孤儿进程
  cleanupWorker(true);
  if (lastActive) {
    lastActive = false;
  }
}

export function setFullscreenWatchEnabled(v: boolean): void {
  if (enabled === v) return;
  enabled = v;
  if (v) {
    if (started && !workerFailed) ensureWorker();
  } else {
    if (lastActive) {
      setFullscreenState(false);
    }
    cleanupWorker();
  }
}

export function isFullscreenActive(): boolean {
  return lastActive;
}

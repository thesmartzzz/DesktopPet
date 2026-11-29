# XXL Desktop Pet — 架构设计

> 消费者：本项目的开发者与后续维护者。文件承担技术选型说明 + 进程/模块边界 + 安全约束的可执行说明。

## 1. 总体进程结构

```
┌─────────────────────────────────────────────┐
│                Electron App                 │
│                                             │
│  ┌──────────────┐         ┌───────────────┐ │
│  │ Main Process │◀──IPC──▶│ Preload Bridge│ │
│  │  (Node 20)   │         │ (contextBridge)│ │
│  └──────┬───────┘         └───────┬───────┘ │
│         │                          │        │
│         │                    ┌─────▼──────┐ │
│         │                    │  Renderer  │ │
│         │                    │ (Vue 3 SPA)│ │
│         │                    └────────────┘ │
│  Windows / 托盘 / 系统事件 / 持久化 / 单例锁 │
└─────────────────────────────────────────────┘
```

- **主进程**：窗口生命周期、托盘、系统事件 (`powerMonitor`)、单实例锁、持久化 IO、DPI/多显示器计算、全屏检测。
- **Preload**：`contextBridge.exposeInMainWorld('xxl', ...)` 暴露白名单方法，全部经过 zod 校验。
- **渲染进程**：Vue 3 SPA，承载 Live2D 渲染、状态机、交互控制、台词气泡、设置界面。

## 2. 目录结构

```
src/
├─ main/                    # Electron 主进程
│  ├─ index.ts              # 入口，app.on('ready') 等
│  ├─ windows/
│  │  ├─ pet-window.ts      # 桌宠透明窗
│  │  └─ settings-window.ts # 设置窗（阶段 5 起用）
│  ├─ tray/index.ts         # 托盘（阶段 5）
│  ├─ system/
│  │  ├─ display-manager.ts # 显示器/DPI/工作区
│  │  ├─ power-monitor.ts   # 锁屏/休眠
│  │  └─ fullscreen-watcher.ts # 前台窗全屏检测（阶段 5）
│  ├─ persistence/
│  │  ├─ config-store.ts    # 配置读写 + zod 校验 + 原子写
│  │  └─ paths.ts           # userData 路径
│  └─ ipc/
│     ├─ channels.ts        # 通道常量
│     ├─ router.ts          # 白名单注册
│     └─ handlers/          # 每个通道一个 handler
├─ preload/
│  └─ index.ts              # contextBridge 暴露
├─ renderer/
│  ├─ App.vue
│  ├─ main.ts
│  ├─ components/
│  ├─ live2d/               # 阶段 3：Adapter + Mock
│  ├─ state-machine/        # 阶段 4
│  ├─ interactions/         # 拖拽/单击/追踪
│  ├─ dialogues/            # 阶段 6：台词
│  ├─ audio/                # 阶段 6：sfx
│  ├─ settings/             # 阶段 5：设置面板 Vue
│  └─ styles/
├─ shared/
│  ├─ types/                # 跨进程类型
│  ├─ constants/            # 通道名、默认值
│  └─ schemas/              # zod schema
└─ assets/
   ├─ live2d/               # 阶段 3 起
   ├─ sounds/               # 复制自 assets/sound/OGG
   └─ icons/                # 托盘 + 应用图标
```

## 3. 技术选型与版本锁定

| 层 | 选型 | 版本目标 | 备注 |
|---|---|---|---|
| Runtime | Electron | `^33.0.0` | Chromium 130, Node 20 LTS |
| 构建器 | electron-vite | `^3.0.0` | main/preload/renderer 三入口 |
| Vite | `vite` | `^6.0.0` | electron-vite 3 支持 |
| Vue | `vue` | `^3.5.0` | Composition API + `<script setup>` |
| TS | `typescript` | `~5.6.0` | strict mode |
| 校验 | `zod` | `^3.23.0` | IPC + config schema |
| 打包 | `electron-builder` | `^25.0.0` | Windows NSIS + portable |
| Live2D | `pixi-live2d-display-lipsyncpatch` + `pixi.js@7` + Cubism 5 Core JS | 阶段 3 决策 | 兼容性 spike 必须先跑 |

**版本兼容性验证策略**（对应 R1）：阶段 3 首个工作项是最小 spike，加载 sample Cubism 5 model，能启动运行即锁版本；否则降级到 PixiJS 6 + guansss 原版。

## 4. IPC 通道白名单

通道命名 `namespace:action`，全部走 zod 校验，未在白名单内的调用抛错。

| 通道 | 方向 | 载荷 | 用途 | 阶段 |
|---|---|---|---|---|
| `app:ping` | R→M→R | `void → { pong: true }` | 联通性自检 | 1 |
| `app:get-version` | R→M→R | `void → string` | 版本号 | 1 |
| `window:drag-start` | R→M | `{ x: number; y: number }` | 手工拖动起始 | 2 |
| `window:drag-move` | R→M | `{ dx: number; dy: number }` | 拖动过程 | 2 |
| `window:drag-end` | R→M | `void` | 拖动结束（触发吸附） | 2 |
| `window:set-locked` | R→M | `{ locked: boolean }` | 锁定位置 | 5 |
| `window:set-scale` | R→M | `{ scale: number }` | 缩放 | 2 |
| `window:set-click-through` | R→M→R | `{ ignore: boolean } → { ignore: boolean }` | 鼠标穿透开关；拖动期间主进程强制不穿透 | 8 |
| `app:get-sprite-mask` | R→M→R | `{ file: string } → SpriteMask` | 精灵图透明度掩码（仅白名单文件名），用于命中测试 | 8 |
| `window:hide` / `window:show` | R→M | `void` | 显示/隐藏 | 5 |
| `config:get` | R→M→R | `void → AppConfig` | 读取配置 | 2 |
| `config:set` | R→M→R | `Partial<AppConfig>` | 更新配置 | 2 |
| `system:fullscreen-changed` | M→R | `{ active: boolean }` | 前台全屏事件 | 5 |
| `system:power-event` | M→R | `{ type: 'lock' \| 'unlock' \| 'suspend' \| 'resume' }` | 电源事件 | 5 |
| `tray:action` | M→R | `{ action: TrayAction }` | 托盘菜单转发 | 5 |

**红线**：renderer 不能直接访问 Node.js；preload 只暴露以上白名单方法，任何未在此表的调用在 handler 阶段 reject。

## 5. 安全约束（Electron Hardening）

```ts
webPreferences: {
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,             // 阶段 1 起启用
  preload: <preload path>,
  webSecurity: true,
  allowRunningInsecureContent: false,
  spellcheck: false,
}
```

- CSP 由主进程注入 `default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'`。
  - `style-src 'unsafe-inline'` 用于 Vue SFC 注入的样式；`script-src` 保持严格。
  - `connect-src 'self'` 阻止任何外网请求。
- `session.defaultSession.webRequest.onBeforeRequest` 拦截 `http(s)://` 请求，仅放行 `file://` 与 `devtools://`（生产环境）。
- `app.on('web-contents-created')` 内监听 `will-navigate` / `setWindowOpenHandler`，全部拒绝。
- 所有 IPC handler 首行做 zod schema 校验，失败即 reject 且写入日志。

## 6. 窗口初始参数（阶段 1）

```ts
new BrowserWindow({
  width: 400,
  height: 480,
  transparent: true,
  frame: false,
  resizable: false,
  skipTaskbar: true,
  alwaysOnTop: true,
  hasShadow: false,
  backgroundColor: '#00000000',
  focusable: false,      // 不抢键盘焦点；位置锁定等操作走托盘菜单
  show: false,           // ready-to-show 后再显示
  webPreferences: { ...见上 }
})
```

阶段 2 起加：`setAlwaysOnTop(true, 'screen-saver')`（跨越屏保层级）。

### 点击穿透

窗口对鼠标默认"透明"（`setIgnoreMouseEvents(true, { forward: true })`），点击落到下层窗口。渲染进程按精灵图的 alpha 做命中测试：光标落在角色身上才恢复可交互，并据此显示悬停层。掩码由主进程 `system/sprite-mask.ts` 用 `nativeImage` 解码并降采样成网格，渲染进程只能按白名单文件名请求。拖动期间主进程强制保持可交互，避免收不到松开事件。

## 7. 状态机（阶段 4 详设）

见 [`doc/PRODUCT_SPEC.md`](doc/PRODUCT_SPEC.md) §状态机。核心：

```
initializing → idle
             ↔ observing / peeking / listeningMusic / yawning / typing
             → dragging (来自输入)
             → paused / hidden / suspended (来自系统)
```

优先级：`hidden/suspended > paused > dragging > 用户点击 > 系统事件 > 随机 > idle`。

### 连续姿态层（`renderer/anim/pose-controller.ts`）

状态机只产出"基础状态"。`PoseController` 每帧把三类东西合成目标姿态，各通道用指数缓动 / 弹簧逼近后交给渲染器写成 CSS transform：

1. 基础状态自带的节奏：听歌摇摆、打字抖动、哈欠伸展、拖动挣扎……
2. 输入叠加：朝光标倾身、拖动惯性（由窗口位置变化率得到拖动速度）
3. 持续叠加：呼吸、单击弹簧

帧循环在 `components/PetCanvas.vue`：活跃时逐帧渲染，空闲时降到 24fps。全部参数集中在 `render/config.ts` 的 `pose` 一节，位移以参考高度 480px 为单位。

## 8. 持久化数据

- 位置：`app.getPath('userData')/config.json`
- 原子写：写入 `config.json.tmp` → `rename`。
- 损坏时：备份为 `config.json.bak.<epoch>`，落默认值，写入日志。
- schema 版本 `configVersion` 便于以后迁移。

## 9. 日志

- 主进程使用 `electron-log` 或 stdout（阶段 7 决定，阶段 1 直接 `console`）。
- 位置：`app.getPath('logs')/xxl.log`。

## 10. 构建与打包

- `pnpm dev`：`electron-vite dev`（HMR）
- `pnpm build`：`electron-vite build`（产 dist）
- `pnpm typecheck`：三份 tsconfig 分别过 tsc --noEmit
- `pnpm dist:win`：`electron-builder --win nsis portable`（阶段 7）

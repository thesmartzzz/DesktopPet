# XXL Desktop Pet — 任务清单（阶段化）

> 每阶段末尾必须通过 Gate（typecheck + build），未通过不进入下阶段。
> 已完成项打勾 `[x]`。

## 阶段 1 — 工程骨架 + 透明窗 + 安全 IPC

- [x] `package.json` / `pnpm-lock` / `.npmrc` / `.gitignore` / `.editorconfig`
- [x] `tsconfig.base.json` + `tsconfig.main.json` + `tsconfig.preload.json` + `tsconfig.renderer.json` + 根 `tsconfig.json` refs
- [x] `electron.vite.config.ts`（三入口）
- [x] `src/main/index.ts`：`app.whenReady`、单实例锁、CSP header、导航拦截
- [x] `src/main/windows/pet-window.ts`：透明/无边框/置顶/skipTaskbar/hasShadow=false
- [x] `src/main/ipc/`：channels 常量、router、handler：`app:ping` / `app:get-version`
- [x] `src/preload/index.ts`：contextBridge 白名单暴露
- [x] `src/renderer/index.html` + `main.ts` + `App.vue`：占位 UI + `xxl.ping()` 自检
- [x] `src/shared/`：types + channel 常量
- [x] `pnpm install` 通过
- [x] `pnpm typecheck` 通过
- [x] `pnpm build` 通过
- [x] Gate：手动 `pnpm dev` 验证窗口透明置顶不显示任务栏 + 第二实例被拒 + preload 白名单外调用抛错

## 阶段 2 — 拖拽 / 吸附 / 多显示器 / DPI / 持久化

- [x] `src/main/system/display-manager.ts`：workArea 计算、跨屏切换、DPI 事件
- [x] `src/main/persistence/config-store.ts`：zod schema + 原子写 + 备份恢复
- [x] `window:drag-*` IPC + renderer 侧鼠标事件转发
- [x] 边缘吸附算法（左右上下阈值可配置）
- [x] `window:set-scale` + `AppConfig.scale` 持久化
- [x] 显示器断开自动移动到可用屏
- [x] 单实例锁复用（second-instance 事件唤起主窗）
- [x] Gate：typecheck + build + 手动多屏 + 破坏 config.json 后能进桌面

## 阶段 3 — Live2D 渲染层 + Mock + 眼球追踪

- [ ] 版本兼容性 spike：pixi@7 + pixi-live2d-display-lipsyncpatch + Cubism 5 Core 在 Electron 33 加载 sample model（**延后到阶段 3.5**）
- [ ] 决策记录到 `ARCHITECTURE.md`（**延后到阶段 3.5**）
- [x] `src/renderer/live2d/model-adapter.ts`：统一接口（re-export from shared）
- [x] `src/renderer/live2d/mock-adapter.ts`：Canvas 2D 简笔画 XXL + 呼吸/眨眼/瞳孔追踪
- [x] `src/renderer/live2d/live2d-adapter.ts`：骨架，`loadModel` 抛未实现，触发工厂回退 Mock
- [x] `src/renderer/live2d/create-adapter.ts`：工厂路由，manifest/model 缺失自动降级 Mock
- [x] 眼球追踪 (`setEyeTracking`)：主进程 30fps 采样 `getCursorScreenPoint` + 归一化广播
- [x] `src/main/system/cursor-tracker.ts`：追踪半径 500px，无窗口/隐藏时空转
- [x] `src/renderer/components/PetCanvas.vue`：canvas + adapter 挂载 + `onCursorTrack` 订阅
- [x] `src/assets/live2d/xxl/live2d-manifest.json`：6 业务动作骨架映射，publicDir 复制到产物
- [x] Gate：typecheck + build + 冒烟 4 electron 进程 + Mock 渲染路径可达

## 阶段 4 — 状态机 + 六动作 + 优先级

- [x] `src/renderer/state/pet-state-machine.ts`：7 状态（含 `yawning`）+ 优先级表 + 超时自回落
- [x] 六动作接线：idle / peek / music / yawn / dragStruggle / typing → adapter motion + expression + accessory
- [x] 单击 → `requestState('observing')`；拖拽 → `forceState('dragging')`；peek → `forceState('peeking')`
- [x] 优先级阻断：`requestState` 低优先级请求被拒（`dragging=10 > music/typing=3 > observe/yawn=2 > peek=1 > idle=0`）
- [x] `src/renderer/components/DebugPanel.vue`：7 状态按钮 + 6 表情按钮 + 3 配饰 checkbox + 最近历史
- [x] `?debug=1` query 或 `import.meta.env.DEV` 时可见
- [x] Gate：typecheck + build + 冒烟 4 electron 进程 + DebugPanel 挂载路径可达

## 阶段 5 — 托盘 / 设置 / 静音 / 暂停 / 全屏 / 锁屏

- [x] `src/main/tray/index.ts`：Tray + 6 项菜单（显示/暂停/静音/锁定/设置/退出）+ `onConfigChangeMain` 订阅重建菜单
- [x] `src/assets/icons/tray-{16,32,64}.png`：PowerShell System.Drawing 生成
- [x] `src/main/system/fullscreen-watcher.ts`：**骨架** setEnabled/start/stop + broadcastFullscreen（Win32 `GetForegroundWindow` 检测延后到阶段 5.5）
- [x] `src/main/system/power-monitor.ts`：`lock-screen`/`unlock-screen`/`suspend`/`resume` → 更新 `state.suspended` + `broadcastPowerEvent`
- [x] `src/renderer/components/SettingsView.vue`：占位设置面板（5 个 boolean 选项 + 状态展示）
- [x] `src/main/windows/settings-window.ts`：独立窗口 480×560，`?view=settings` query 触发 renderer 路由
- [x] IPC `APP_TOGGLE_PAUSE/MUTE/HIDDEN` + `SETTINGS_OPEN` + `APP_QUIT` handler
- [x] `cursor-tracker`：paused/suspended/hidden/eyeTracking 关闭时跳过广播
- [x] renderer `App.vue`：`isPaused` 灰度滤镜、`isSuspended` badge、`isMuted` badge、`isLocked` badge + `onPowerEvent` 订阅
- [x] `PetCanvas.vue`：`paused` prop 联动状态机 `machine.pause()/resume()`
- [x] `state.hidden` + `state.suspended` 字段进 config schema
- [x] `main/index.ts`：`window-all-closed` 不退出（托盘常驻），`will-quit` 清理 tray/power/fullscreen
- [x] Gate：typecheck + build + 冒烟 4 electron 进程 + 托盘图标复制到 `out/renderer/icons/`

## 阶段 6 — 台词系统 + 提示音

- [x] `src/renderer/audio/sound-player.ts`：单例池 + config 同步 + 互斥 + typing 5s 淡出 + guard 静默降级
- [x] `src/renderer/audio/use-sound.ts`：Vue composable + onConfigChanged 订阅
- [x] `src/assets/sounds/`：8 个 OGG（click/drag-start/drag-drop/peek/pop/headphones/typing/yawn/notification）
- [x] `src/assets/sounds/peek.ogg`：ffmpeg 二次处理（高通 200Hz + 低架 -4dB + -6dB + 20/80ms 淡入淡出）
- [x] `src/shared/types/dialogue.ts` + `schemas`：Dialogue + DialogueLibrary + zod
- [x] `src/assets/dialogues/dialogues.json`：**45 条** 台词，7 分类分布（daily 8 / coding 8 / tired 6 / greeting 6 / idle 6 / interaction 5 / system 6），全部合规
- [x] `src/renderer/dialogues/dialogue-store.ts`：fetch 加载 + zod 校验 + 加权抽取 + cooldown + timeRange + 状态过滤 + 单例
- [x] `src/renderer/dialogues/scheduler.ts`:3–5 分钟随机抖动 + start/stop/reset + canTick 门控
- [x] `src/renderer/components/DialogueBubble.vue`:气泡 + fade in/out spring 动画 + 简化为单侧顶部定位
- [x] `App.vue` 集成：`onMounted` load store + scheduler start · `watch` paused/suspended/hidden/dragging → stop + hideDialogue · 点击/拖拽/power event 抢占 · observing 状态时立即弹词
- [x] Gate:typecheck + build + 冒烟 4 electron 进程 + 无 stderr + 产物 dialogues/sounds 完整

## 阶段 7 — 测试 / 恢复 / 打包 / 文档

- [ ] `README.md`：安装/开发/构建/使用
- [ ] 异常退出恢复端到端测试
- [ ] Windows 125% / 150% / 200% DPI 手测
- [ ] `electron-builder` 配置 + `pnpm dist:win`
- [ ] Gate：全部 20 项验收

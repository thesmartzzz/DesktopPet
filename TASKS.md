# XXL Desktop Pet — 任务清单（阶段化）

> 每阶段末尾必须通过 Gate（typecheck + build），未通过不进入下阶段。
> 已完成项打勾 `[x]`；需人工实机目视确认或延后项保留 `[ ]`。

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

- [x] `src/main/system/display-manager.ts`：workArea 计算、跨屏切换、DPI 事件、基于可见内容区的边界钳制
- [x] `src/main/persistence/config-store.ts`：zod schema + 串行写队列 + 原子写 + 备份恢复 + `resetConfig()`
- [x] `window:drag-*` IPC（含 `DragMovePayloadSchema` 校验）+ renderer 侧鼠标事件转发
- [x] 边缘吸附算法（左右上下阈值可配置，完整尺寸吸附不压扁；贴左/右/顶边缘可选进入约 2/3 探头隐藏）
- [x] `window:set-scale` + `window.scale` / `settings.petSize` 双向同步与持久化
- [x] 显示器断开自动移动到可用屏 + 锁屏/休眠唤醒重检显示器与 DPI
- [x] 单实例锁复用（`second-instance` 事件唤起主窗并同步 `state.hidden = false`）
- [x] Gate：typecheck + build + 手动多屏 + 破坏 config.json 后能进桌面

## 阶段 3 — 渲染层（双层精灵+SVG / 多帧步态 / Live2D 预留）+ 眼球追踪

- [ ] 版本兼容性 spike：pixi@7 + pixi-live2d-display-lipsyncpatch + Cubism 5 Core 在 Electron 33 加载真实 `.moc3` 模型（待 Live2D 导出文件就绪后推进）
- [ ] Live2D 选型决策记录补写到 `ARCHITECTURE.md`
- [x] `src/renderer/live2d/model-adapter.ts`：统一接口（re-export from shared）
- [x] `src/renderer/live2d/mock-adapter.ts`：Canvas 2D 简笔画 XXL + 呼吸/眨眼/瞳孔追踪
- [x] `src/renderer/live2d/live2d-adapter.ts`：骨架，`loadModel` 抛未实现，触发工厂回退
- [x] `src/renderer/render/`：双层混合渲染器（精绘精灵底图 + 4 帧 Q 版迈步精灵 `walk_0~3.png` + 赛璐璐 SVG 道具层 + 非镜像粒子特效层）+ 像素透明度点击穿透命中测试（含 `clipMode: 'css'` X/Y 补偿与 180° 倒挂逆变换）
- [x] 眼球追踪 (`setEyeTracking`)：主进程 30fps 采样 `getCursorScreenPoint` + 归一化广播（关闭时自动归零）
- [x] `src/main/system/cursor-tracker.ts`：追踪半径 500px，无窗口/隐藏/暂停/挂起时空转
- [x] `src/renderer/components/PetCanvas.vue`：渲染挂载 + `onCursorTrack` 订阅 + 连续姿态驱动 + `[data-pet-interactive="1"]` 穿透放行
- [x] `src/assets/live2d/xxl/live2d-manifest.json`：动作骨架映射，publicDir 复制到产物
- [x] Gate：typecheck + build + 冒烟 Electron 进程 + 渲染路径可达

## 阶段 4 — 13 态状态机 + 敲键盘 + 顶/侧 2/3 探头 + 多帧行走 + 头顶悬浮条

- [x] `src/shared/types/pet-state.ts` + `src/renderer/state/pet-state-machine.ts`：扩展至 13 状态（`idle` / `observing` / `peeking` / `listeningMusic` / `yawning` / `dragging` / `typing` / `walking` / `sideHiding` / `sleeping` / `thinking` / `happy` / `stretching`）+ 优先级表 + 独立冷却 + 超时流转
- [x] **实时键盘联动（`typing`）**：Windows `WH_KEYBOARD_LL` 纯本地实时按键识别（零记录、零落盘、关闭即销毁子进程）+ 胸前赛璐璐键盘与键帽按压点亮 + 左右手按标准 QWERTY 指法独立位移敲击 + 非镜像实时字母气泡与当前按键胶囊（停敲 2s 自动收起，完全取代旧盲打动效）
- [x] **侧边与顶部倒挂 2/3 探头（`sideHiding`）**：
  - 左右边缘向屏内倾斜 `±19°` 探出约 2/3 个头（悬停 ~88% 不回退倾角），零窗口截断、左右完全对称
  - 顶部边缘 180° 倒挂探出约 2/3 个头（悬停 ~90%，躯干与双腿 0px 露馅），支持单击滑回与拖拽拎出
  - 多屏共享内边缘（左/右/顶）自动切换 `clipMode: 'css'`（含 `clipOffsetPx` / `clipOffsetYPx`）防穿帮
- [x] **多帧屏幕行走（`walking`）**：`scripts/generate-walk-sprites.py` 生成 4 帧 `walk_0~3.png` Q 版迈步精灵 + 步态脉动速度曲线 `WalkController` + 落地尘埃与投影 + 主进程 `window:move-step` / `commit-position` + 打断即停
- [x] **扩展状态表现**：`listeningMusic`（头戴耳机 + 音符）、`sleeping`（缓呼吸打盹 + `Z z z` + 点击惊醒）、`thinking`（思考云 + `💡`）、`stretching`（伸懒腰）、`happy`（连击摸头/编译通过彩蛋 + `click.png` 启用 + 星星爱心）、`dragging`（顶部后领拎点悬空物理钟摆 + 重力拉伸与汗滴挣扎特效 + 拖动全程静音并静默弹出「又被抓到了！」等专属气泡 + 松手微弹落地）
- [x] **自主行为调度器**：统一读取 `interactionFrequency`（1–10 档，默认 5 档）、时段权重、独立冷却、最近 2 次防连复与行为链衔接
- [x] **头顶悬浮快捷状态条（`FloatingActionBar.vue`）**：悬浮于头顶留白区（总高 ≤ 74px 零遮挡），支持键盘实时联动开关/状态指示与常用动作快捷切换、📌 固定/自动隐藏及顶挂/侧藏极简召回胶囊
- [x] `src/renderer/components/DebugPanel.vue`：默认仅 `?debug=1` 显式开启（不再在 `pnpm dev` 默认遮挡桌宠）；支持 13 态、左/右/顶隐藏测试、行走测试、模拟敲键 `(X/X/L/↵)`、`.tag-sprite` 与冷却调度监控

## 阶段 5 — 托盘 / 完整设置 / 静音 / 暂停 / 全屏检测 / 锁屏

- [x] `src/main/tray/index.ts`：Tray + 实时同步菜单（显示/边缘探头隐藏左·右·顶·召回/暂停/键盘实时联动开关/静音/锁定/快捷动作子菜单/回到默认位置/打开设置/退出）
- [x] `src/main/system/keyboard-watcher.ts`：常驻隐藏 PowerShell Win32 `WH_KEYBOARD_LL` 纯内存本地按键识别（零记录、零落盘、节流防风暴、门控与即时销毁）
- [x] `src/assets/icons/tray-{16,32,64}.png`：托盘图标及 `electron-builder.yml` `asarUnpack` 兼容
- [x] `src/main/system/fullscreen-watcher.ts`：Windows 前台全屏真实检测（常驻隐藏 PowerShell Win32 P/Invoke）+ 非持久化 `fullscreenHidden` 运行态 + `onConfigChangeMain` 动态开关联动 + 退出即时清理子进程
- [x] `src/main/system/power-monitor.ts`：`lock-screen`/`unlock-screen`/`suspend`/`resume` → 更新 `state.suspended` + 唤醒重检显示器拓扑与 DPI + `broadcastPowerEvent`
- [x] `src/renderer/components/SettingsView.vue`：对齐 `PRODUCT_SPEC.md §14` 的完整设置界面（基础窗口/行为与互动含「键盘实时联动」/8 项快捷动作含顶部倒挂/桌宠大小/音量与柔和点击音试听/频率滑块/重置位置与恢复默认/版本与实时状态）
- [x] `src/main/windows/settings-window.ts`：独立设置窗（补齐 `allowRunningInsecureContent: false`、`spellcheck: false` 安全项）
- [x] `alwaysOnTop` 修改即时生效 + `config:reset`（含恢复可见与缩放重算）+ `window:reset-position` + `pet:trigger-state` 等全部 IPC 通道落地
- [x] `src/main/persistence/logger.ts`：本地文件日志 `logs/xxl.log` 落盘与 `lastExitNormal` 退出标记修复
- [x] `main/index.ts`：`window-all-closed` 托盘常驻、`ready-to-show` 隐藏态防闪现、`will-quit` 完整清理

## 阶段 6 — 台词系统 + 温润提示音

- [x] `src/assets/sounds/click-soft-warm.ogg`：Python + ffmpeg 合成温润软木/泡泡轻「笃」点击音（零 >2.2kHz 刺耳高频）
- [x] `src/renderer/audio/sound-player.ts`：单例池 + 柔和增益配平（`click`/`pop`/`notification`/`typing`）+ 350ms 互动音防叠播保护 + `stop(fadeMs)` 平滑淡出停音 + `playTest()` 试听 + `typing` 12.5s 循环覆盖 + guard 静默降级
- [x] `src/renderer/audio/use-sound.ts`：Vue composable（引用计数防多消费误销毁）+ 导出 `play` / `stop` / `playTest`
- [x] `src/shared/types/dialogue.ts` + `src/shared/schemas/index.ts`：`allowedStates` 升级为 13 态强类型校验
- [x] `src/assets/dialogues/dialogues.json`：保留原 45 条并合规扩展至 **93 条**，完整覆盖全部 13 个状态（7 大分类；其中 `dragging` 含 12 条静默短冷却专属台词如「又被抓到了！」）
- [x] `src/renderer/dialogues/dialogue-store.ts` & `scheduler.ts`：加权抽取 + 冷却 + 时段 + 状态过滤 + 接入 `interactionFrequency`
- [x] `src/renderer/components/DialogueBubble.vue`：支持 `align: 'center' | 'left-edge' | 'right-edge' | 'top-edge'` 与 `clipMode`，贴左/右/顶边缘探头时向内防裁切定位

## 阶段 7 — 测试 / 恢复 / 打包 / 文档

- [x] `README.md`：中文完整文档（13 态与顶/侧 2/3 探头、像素级眼球追踪、实时键盘联动及零记录隐私声明、多帧行走、头顶悬浮条、温润音效、安装开发打包命令、交互与托盘操作）
- [x] `electron-builder.yml`（含 `asarUnpack`）与 `scripts/pack-portable.mjs` 便携打包脚本就绪
- [ ] 异常退出恢复与配置损坏恢复端到端实测
- [ ] Windows 125% / 150% / 200% 多 DPI 与多显示器人工目视验收
- [ ] 运行 `pnpm dist:win` / `pnpm dist:portable` 产出并实机验收安装包
- [ ] Gate：完成 `doc/PRODUCT_SPEC.md §17` 全部 20 项最终验收记录

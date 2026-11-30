export const petRenderConfig = {
  rendererMode: 'sprite' as 'sprite' | 'live2d',
  spriteBasePath: './sprites',
  defaultState: 'idle',
  anchor: 'bottom-center',
  preserveAspectRatio: true,
  preloadSprites: true,

  timing: {
    blinkFrameMs: 115,
    /** 行走完整两步循环频率（Hz）：1.75Hz × 4 帧 = 7.0 fps，自然轻快 Q 版步频 */
    walkCycleHz: 1.75,
  },

  /** Live2D 级原画像素分层眼球追踪参数（位移基于 512x512 原图坐标系） */
  eye: {
    basePath: './sprites/eyes',
    /** 眼球阻尼时间常数（秒）：0.065s 敏捷跟手且平滑无瞬移抖动 */
    tauSec: 0.065,
    /** 512 坐标系水平最大行程（±5.8px 既灵动又贴合原画眼眶宽度） */
    maxOffsetX512: 5.8,
    /** 512 坐标系垂直最大行程（±3.8px 避免上下穿帮） */
    maxOffsetY512: 3.8,
    /** 收敛判定阈值，收敛后自动恢复低功耗空闲帧率 */
    settleEpsilon: 0.004,
  },

  // 连续姿态层（anim/pose-controller）。位移以"参考正方形边长 400px"为单位，渲染器按实际绘制尺寸换算
  pose: {
    // 空闲时的帧间隔；活跃时逐帧渲染
    idleFrameMs: 1000 / 24,
    // 最近一次输入之后多久内保持活跃
    activeWindowMs: 1200,
    maxDtSec: 0.06,

    // 各通道的指数缓动速率（每秒）；拖动时用 easeDrag，反应更快
    easeOffset: 14,
    easeRotate: 12,
    easeScale: 12,
    easeDrag: 24,

    // 朝光标倾身的幅度
    leanXpx: 6,
    leanYpx: 2,
    leanDeg: 2.5,

    // 单击弹簧：初速度为负表示向上弹起；位移同时转成拉伸/压扁
    clickStiffness: 330,
    clickDamping: 29,
    clickKick: -520,
    clickStretchPerPx: 0.012,
    clickStretchMax: 0.06,

    // 拖动（拎起后脖颈悬空钟摆物理）：以顶部衣领为支点，向右拖时下半身向左甩(+θ)，骤停后阻尼回摆
    dragPendulumPerPxSec: 0.022,
    dragPendulumMaxDeg: 22,
    dragPendulumStiffness: 88,
    dragPendulumDamping: 7.4,
    dragLiftOffsetY: -13,
    dragStretchScaleY: 1.06,
    dragStretchScaleX: 0.94,
    dragShiftPerPxSec: 0.016,
    dragShiftMax: 9,
    dragWobbleDeg: 3.8,
    dragWobbleRadPerSec: 11.5,
    dragVelocitySmooth: 0.42,
    // 超过这么久没有新的拖动采样，就认为鼠标已停下
    dragStaleMs: 80,
    // 放手落地瞬间微压扁回弹初速度（正值向下压）
    dragLandDropKick: 380,

    // 呼吸
    breathPeriodMs: 3000,
    breathPx: 2,
    breathScale: 0.006,
    sleepBreathPeriodMs: 4200,
    sleepBreathPx: 2.2,
    sleepBreathScale: 0.012,

    // 侧边隐藏探头：与主进程 computeSideHideGeometry 19° 实测像素几何一致（约 2/3 头部、0 窗边截断）
    sideHideTiltDeg: 19,
    sideHidePeekTiltDeg: 19,
    sideHideBreathXpx: 1.8,

    // 顶部倒挂探头：绕底框精灵中心 (0.5W, H - 0.5W) 倒挂 180° + 轻柔钟摆微晃
    topHideBaseDeg: 180,
    topHideSwayDeg: 2.2,
    topHideBreathYpx: 1.5,

    // 屏幕行走次级弹性动效（主步态动作由 4 帧 walk_0~3 演绎，这里叠加丝滑 60fps 衔接微起伏与前倾）
    walkMicroBobPx: 2.6,
    walkSwayDeg: 1.9,
    walkLeanForwardDeg: 2.1,
    walkSquashAmount: 0.018,
  },
} as const;

export type PetRenderConfig = typeof petRenderConfig;

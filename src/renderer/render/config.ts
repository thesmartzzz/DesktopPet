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

    // 拖动：身体向运动反方向滞后，并叠加挣扎摆动
    dragTiltPerPxSec: 0.012,
    dragTiltMax: 10,
    dragShiftPerPxSec: 0.03,
    dragShiftMax: 12,
    dragWobbleDeg: 3.5,
    dragWobbleRadPerSec: 10,
    dragScale: 1.03,
    dragVelocitySmooth: 0.4,
    // 超过这么久没有新的拖动采样，就认为鼠标已停下
    dragStaleMs: 80,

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

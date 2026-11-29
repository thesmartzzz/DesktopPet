export const petRenderConfig = {
  rendererMode: 'sprite' as 'sprite' | 'live2d',
  spriteBasePath: './sprites',
  defaultState: 'idle',
  anchor: 'bottom-center',
  preserveAspectRatio: true,
  preloadSprites: true,

  timing: {
    blinkFrameMs: 90,
  },

  // 连续姿态层（anim/pose-controller）。位移以"参考高度 480px"为单位，渲染器按实际显示尺寸换算
  pose: {
    // 空闲时的帧间隔；活跃时逐帧渲染
    idleFrameMs: 1000 / 24,
    // 最近一次输入之后多久内保持活跃
    activeWindowMs: 1200,
    maxDtSec: 0.06,

    // 各通道的指数缓动速率（每秒）；拖动时用 easeDrag，反应更快
    easeOffset: 14,
    easeRotate: 10,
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
    sleepBreathPx: 1,
    sleepBreathScale: 0.005,
  },
} as const;

export type PetRenderConfig = typeof petRenderConfig;

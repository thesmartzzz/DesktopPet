export const petRenderConfig = {
  rendererMode: 'sprite' as 'sprite' | 'live2d',
  spriteBasePath: './sprites',
  defaultState: 'idle',
  anchor: 'bottom-center',
  preserveAspectRatio: true,
  preloadSprites: true,

  timing: {
    blinkFrameMs: 90,
    clickBounceMs: 220,
    idleBobPeriodMs: 3000,
    idleBobPx: 2,
    idleBobScale: 0.006,
    sleepBreathPeriodMs: 4200,
    sleepBreathPx: 1,
    sleepBreathScale: 0.005,
    fallbackActionMs: 900,
  },

  interaction: {
    clickLiftPx: 4,
    clickScale: 1.02,
    dragTiltDeg: 3,
    dragTiltSampleMs: 60,
  },
} as const;

export type PetRenderConfig = typeof petRenderConfig;

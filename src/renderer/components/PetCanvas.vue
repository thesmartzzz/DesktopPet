<template>
  <div ref="rootRef" class="pet-canvas-wrap"></div>
</template>

<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import type { ModelAdapter } from '../live2d/model-adapter';
import type { PetRenderer, RendererKind } from '../render/pet-renderer';
import { createPetRenderer } from '../render/create-renderer';
import { petRenderConfig } from '../render/config';
import { PoseController, type SpritePose } from '../anim/pose-controller';
import { PetStateMachine, type PetState, type StateChange } from '../state/pet-state-machine';

const props = defineProps<{
  bodyDirection?: 'left' | 'right' | 'front';
  eyeTrackingEnabled?: boolean;
  dragging?: boolean;
  edge?: 'left' | 'right' | 'top' | 'bottom' | null;
  paused?: boolean;
}>();

const emit = defineEmits<{
  (e: 'ready', payload: { kind: RendererKind; reason: string }): void;
  (e: 'state-change', payload: { current: PetState; history: StateChange[] }): void;
  (e: 'hover', over: boolean): void;
  (e: 'pose', pose: SpritePose): void;
}>();

// 调试面板里姿态数值的刷新间隔
const POSE_EMIT_INTERVAL_MS = 120;

const rootRef = ref<HTMLElement | null>(null);
const rendererKind = ref<RendererKind | null>(null);
const rendererReason = ref<string>('');

let renderer: PetRenderer | null = null;
let adapter: ModelAdapter | null = null;
let unsubCursor: (() => void) | null = null;
let unsubPosition: (() => void) | null = null;
let machine: PetStateMachine | null = null;
const pose = new PoseController();
let blinkTimer: ReturnType<typeof setTimeout> | null = null;

let rafId: number | null = null;
let loopRunning = false;
let lastFrameAt = 0;
let lastPoseEmittedAt = 0;
let lastDragSample: { x: number; y: number; at: number } | null = null;
let lastPointer = { x: 0, y: 0 };
let overSprite = false;

// ---- 每帧循环：状态 → 连续姿态 → 渲染器 --------------------------------

function renderFrame(now: number): void {
  if (!renderer) return;
  const maxDt = petRenderConfig.pose.maxDtSec;
  const dt = lastFrameAt > 0 ? Math.min(Math.max((now - lastFrameAt) / 1000, 0), maxDt) : 1 / 60;
  lastFrameAt = now;
  const next = pose.update(dt, now);
  renderer.setPose(next);
  if (now - lastPoseEmittedAt >= POSE_EMIT_INTERVAL_MS) {
    lastPoseEmittedAt = now;
    emit('pose', next);
  }
}

function frame(now: number): void {
  rafId = null;
  if (!loopRunning) return;
  // 活跃时逐帧渲染；空闲时降到固定帧率，呼吸这类慢动画看不出差别
  const interval = pose.isActive(now) ? 0 : petRenderConfig.pose.idleFrameMs;
  if (lastFrameAt > 0 && now - lastFrameAt < interval - 1) {
    rafId = requestAnimationFrame(frame);
    return;
  }
  renderFrame(now);
  rafId = requestAnimationFrame(frame);
}

function startLoop(): void {
  if (loopRunning) return;
  loopRunning = true;
  lastFrameAt = 0;
  rafId = requestAnimationFrame(frame);
}

function stopLoop(): void {
  loopRunning = false;
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

/** 输入事件到来时立即补一帧，不等下一次节拍 */
function renderNow(): void {
  if (loopRunning) renderFrame(performance.now());
}

// ---- 点击穿透：只有角色身上可点击 --------------------------------------

function setOver(next: boolean): void {
  if (next === overSprite) return;
  overSprite = next;
  emit('hover', next);
  // 光标不在角色身上时让窗口对鼠标透明，点击落到下层窗口
  window.xxl.setClickThrough(!next).catch((err) => {
    console.error('[XXL] setClickThrough failed', err);
  });
}

function evaluatePoint(clientX: number, clientY: number): void {
  // 调试面板这类界面元素始终可交互
  if (document.elementFromPoint(clientX, clientY)?.closest('[data-pet-interactive]')) {
    setOver(true);
    return;
  }
  // 不支持命中测试的渲染器保持整窗可点击
  setOver(renderer?.hitTest?.(clientX, clientY) ?? true);
}

function onMouseMove(e: MouseEvent): void {
  lastPointer = { x: e.clientX, y: e.clientY };
  evaluatePoint(e.clientX, e.clientY);
}

function onMouseOut(e: MouseEvent): void {
  // relatedTarget 为空表示光标离开了整个窗口
  if (e.relatedTarget === null) setOver(false);
}

// ---- 生命周期 ----------------------------------------------------------

onMounted(async () => {
  const root = rootRef.value;
  if (!root) return;

  const bundle = await createPetRenderer(root);
  renderer = bundle.renderer;
  adapter = bundle.adapter;
  rendererKind.value = bundle.kind;
  rendererReason.value = bundle.reason ?? '';
  emit('ready', { kind: bundle.kind, reason: bundle.reason ?? '' });

  applyBodyDirection(props.bodyDirection);

  pose.reset(performance.now());
  machine = new PetStateMachine({
    getAdapter: () => adapter,
    onChange: (_change, current) => {
      // 状态机决定基础状态，连续姿态由 PoseController 每帧计算
      pose.setState(current, performance.now());
      renderer?.setState(current);
      emit('state-change', {
        current,
        history: machine?.getHistory() ?? [],
      });
      renderNow();
    },
  });
  machine.start();
  if (props.paused) machine.pause();

  if (props.dragging) machine.setDragging(true);
  if (props.edge) machine.setPeekEdge(props.edge);

  unsubCursor = window.xxl.onCursorTrack((payload) => {
    if (!adapter) return;
    if (props.eyeTrackingEnabled === false) return;
    adapter.setEyeTracking(payload.nx, payload.ny);
    // 精灵模式下没有可动的眼睛，用身体朝光标倾身来表现"在看"
    pose.setCursor(payload.nx, payload.ny, performance.now());
  });

  unsubPosition = window.xxl.onPositionUpdate((payload) => {
    if (!payload.dragging) {
      lastDragSample = null;
      return;
    }
    // 拖动时窗口跟着光标走，窗口位置的变化率就是拖动速度
    const now = performance.now();
    if (lastDragSample) {
      const sec = (now - lastDragSample.at) / 1000;
      if (sec > 0.004) {
        pose.setDragVelocity(
          (payload.x - lastDragSample.x) / sec,
          (payload.y - lastDragSample.y) / sec,
          now,
        );
      }
    }
    lastDragSample = { x: payload.x, y: payload.y, at: now };
  });

  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseout', onMouseOut);

  scheduleBlink();
  if (!props.paused) startLoop();
});

function applyBodyDirection(dir: 'left' | 'right' | 'front' | undefined): void {
  if (!renderer) return;
  if (!dir || dir === 'front') {
    renderer.setFlipX(false);
    return;
  }
  renderer.setFlipX(dir === 'left');
}

function scheduleBlink(): void {
  clearBlink();
  if (petRenderConfig.rendererMode !== 'sprite') return;
  const nextIn = 2400 + Math.random() * 3200;
  blinkTimer = setTimeout(() => {
    blinkTimer = null;
    if (!renderer) return;
    if (props.paused) {
      scheduleBlink();
      return;
    }
    renderer.triggerBlink();
    scheduleBlink();
  }, nextIn);
}

function clearBlink(): void {
  if (blinkTimer) {
    clearTimeout(blinkTimer);
    blinkTimer = null;
  }
}

watch(
  () => props.dragging,
  (v) => {
    machine?.setDragging(Boolean(v));
    pose.setDragging(Boolean(v));
    if (!v) {
      lastDragSample = null;
      // 松手后光标可能停在透明区域，按最后位置重新判定一次穿透
      evaluatePoint(lastPointer.x, lastPointer.y);
    }
    renderNow();
  },
);

watch(
  () => props.edge,
  (edge) => {
    if (!machine) return;
    machine.setPeekEdge(edge ?? null);
    if (edge && !props.dragging) {
      machine.forceState('peeking', 'system');
    }
  },
);

watch(
  () => props.bodyDirection,
  (dir) => {
    if (adapter) adapter.setBodyDirection(dir ?? 'front');
    applyBodyDirection(dir);
  },
);

watch(
  () => props.paused,
  (v) => {
    if (!machine) return;
    if (v) {
      machine.pause();
      stopLoop();
    } else {
      machine.resume();
      startLoop();
    }
  },
);

onBeforeUnmount(() => {
  stopLoop();
  clearBlink();
  window.removeEventListener('mousemove', onMouseMove);
  window.removeEventListener('mouseout', onMouseOut);
  unsubCursor?.();
  unsubCursor = null;
  unsubPosition?.();
  unsubPosition = null;
  machine?.stop();
  machine = null;
  if (renderer) {
    renderer.destroy();
    renderer = null;
  }
  if (adapter) {
    adapter.destroy();
    adapter = null;
  }
});

defineExpose({
  getAdapter: (): ModelAdapter | null => adapter,
  getMachine: (): PetStateMachine | null => machine,
  getRenderer: (): PetRenderer | null => renderer,
  triggerClickBounce: (): void => {
    pose.click(performance.now());
    renderNow();
  },
});
</script>

<style scoped>
.pet-canvas-wrap {
  position: relative;
  width: 100%;
  height: 100%;
  display: block;
}

.pet-canvas {
  width: 100%;
  height: 100%;
  display: block;
  pointer-events: none;
}

.pet-canvas-wrap {
  overflow: visible;
}
</style>

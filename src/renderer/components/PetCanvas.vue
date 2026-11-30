<template>
  <div ref="rootRef" class="pet-canvas-wrap"></div>
</template>

<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import type { KeyboardInputEvent, SideHideState } from '@shared/types/index.js';
import type { ModelAdapter } from '../live2d/model-adapter';
import type { PetRenderer, RendererKind } from '../render/pet-renderer';
import { createPetRenderer } from '../render/create-renderer';
import { petRenderConfig } from '../render/config';
import { PoseController, type SpritePose } from '../anim/pose-controller';
import {
  PetStateMachine,
  type PetState,
  type StateChange,
  type StateReason,
} from '../state/pet-state-machine';
import type { WalkDirection } from '../render/pet-props-svg';

const props = defineProps<{
  bodyDirection?: 'left' | 'right' | 'front';
  walkDirection?: WalkDirection | null;
  sideHide?: SideHideState | null;
  eyeTrackingEnabled?: boolean;
  dragging?: boolean;
  edge?: 'left' | 'right' | 'top' | 'bottom' | null;
  paused?: boolean;
  canEnterState?: (target: PetState, reason: StateReason) => boolean;
}>();

const emit = defineEmits<{
  (e: 'ready', payload: { kind: RendererKind; reason: string }): void;
  (e: 'state-change', payload: { current: PetState; history: StateChange[] }): void;
  (e: 'hover', over: boolean): void;
  (e: 'pose', pose: SpritePose): void;
  (e: 'thinking-idea'): void;
}>();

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
let thinkingIdeaTimer: ReturnType<typeof setTimeout> | null = null;

let rafId: number | null = null;
let loopRunning = false;
let lastFrameAt = 0;
let lastPoseEmittedAt = 0;
let lastDragSample: { x: number; y: number; at: number } | null = null;
let lastPointer = { x: 0, y: 0 };
let overSprite = false;
let clickThroughIgnored: boolean | null = null;

// ---- 每帧循环：状态 → 连续姿态 + 多帧行走切帧 → 渲染器 -------------------

function renderFrame(now: number): void {
  if (!renderer) return;
  const maxDt = petRenderConfig.pose.maxDtSec;
  const dt = lastFrameAt > 0 ? Math.min(Math.max((now - lastFrameAt) / 1000, 0), maxDt) : 1 / 60;
  lastFrameAt = now;

  // 行走态与 PoseController / WalkController 同频切换 4 帧步行精灵 (walk_0 ~ walk_3)
  if (machine?.getState() === 'walking') {
    const walkPhase = pose.getWalkPhase(now);
    const frameIdx = (Math.floor(walkPhase * 4) % 4) as 0 | 1 | 2 | 3;
    renderer.setWalkFrame?.(frameIdx);
  }

  const next = pose.update(dt, now);
  renderer.setPose(next);
  renderer.tickEyeTracking?.(dt);
  renderer.tickTyping?.(dt, now);
  if (now - lastPoseEmittedAt >= POSE_EMIT_INTERVAL_MS) {
    lastPoseEmittedAt = now;
    emit('pose', next);
  }
}

function frame(now: number): void {
  rafId = null;
  if (!loopRunning) return;
  const active =
    pose.isActive(now) ||
    Boolean(renderer?.isEyeAnimating?.()) ||
    Boolean(renderer?.isTypingAnimating?.());
  const interval = active ? 0 : petRenderConfig.pose.idleFrameMs;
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

function renderNow(): void {
  if (loopRunning) renderFrame(performance.now());
}

// ---- 点击穿透：扫描角色 alpha 掩码 + 可见 [data-pet-interactive] 包围盒 ---

function isPointInInteractiveOverlay(clientX: number, clientY: number): boolean {
  const nodes = document.querySelectorAll<HTMLElement>('[data-pet-interactive]');
  for (const el of nodes) {
    if (el.getAttribute('data-pet-interactive') === '0') continue;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    if (
      clientX >= rect.left &&
      clientX <= rect.right &&
      clientY >= rect.top &&
      clientY <= rect.bottom
    ) {
      return true;
    }
  }
  return false;
}

function updateClickThrough(shouldIgnore: boolean): void {
  if (shouldIgnore === clickThroughIgnored) return;
  clickThroughIgnored = shouldIgnore;
  window.xxl.setClickThrough(shouldIgnore).catch((err) => {
    console.error('[XXL] setClickThrough failed', err);
  });
}

function setOverSprite(next: boolean): void {
  if (next === overSprite) return;
  overSprite = next;
  emit('hover', next);
}

function evaluatePoint(clientX: number, clientY: number): void {
  const overOverlay = isPointInInteractiveOverlay(clientX, clientY);
  if (overOverlay) {
    // 鼠标在头顶悬浮快捷条或调试面板上：立刻放行点击，不误触角色本体 hover
    setOverSprite(false);
    updateClickThrough(false);
    return;
  }
  const spriteHit = renderer?.hitTest?.(clientX, clientY) ?? true;
  setOverSprite(spriteHit);
  updateClickThrough(!spriteHit);
}

function onMouseMove(e: MouseEvent): void {
  lastPointer = { x: e.clientX, y: e.clientY };
  evaluatePoint(e.clientX, e.clientY);
}

function onMouseOut(e: MouseEvent): void {
  if (e.relatedTarget === null) {
    setOverSprite(false);
    updateClickThrough(true);
  }
}

// ---- 朝向与侧边/顶部隐藏同步 -------------------------------------------

function syncFacing(): void {
  if (!renderer) return;
  if (props.dragging || machine?.getState() === 'dragging') {
    // 拎起拖动时固定正面朝向（flipX=false），确保 drag.png 绕 0.54W 衣领支点不偏心且与汗滴/悬空影精准对齐
    adapter?.setBodyDirection('front');
    renderer.setFlipX(false);
    return;
  }
  const sh = props.sideHide;
  if (sh && sh.mode !== 'none' && sh.side) {
    if (sh.side === 'top') {
      adapter?.setBodyDirection('front');
      renderer.setFlipX(false);
      return;
    }
    const dir = sh.side === 'left' ? 'right' : 'left';
    adapter?.setBodyDirection(dir);
    renderer.setFlipX(dir === 'left');
    return;
  }
  if (machine?.getState() === 'walking' && props.walkDirection) {
    adapter?.setBodyDirection(props.walkDirection);
    renderer.setFlipX(props.walkDirection === 'left');
    return;
  }
  const dir = props.bodyDirection ?? 'front';
  adapter?.setBodyDirection(dir);
  renderer.setFlipX(dir === 'left');
}

function syncSideHideToVisuals(sh: SideHideState | null | undefined, immediate = false): void {
  const active = Boolean(sh && sh.mode !== 'none' && sh.side);
  const side = active && sh ? sh.side : null;
  const peeking = Boolean(active && sh && sh.mode === 'peeking');
  pose.setSideHideContext(side, peeking, immediate);
  renderer?.setSideHide?.({
    side,
    peeking,
    clipMode: sh?.clipMode ?? 'window',
    clipOffsetPx: active && sh ? sh.clipOffsetPx : 0,
    clipOffsetYPx: active && sh ? sh.clipOffsetYPx : 0,
  });
  syncFacing();
  renderNow();
}

function clearThinkingIdeaTimer(): void {
  if (thinkingIdeaTimer) {
    clearTimeout(thinkingIdeaTimer);
    thinkingIdeaTimer = null;
  }
}

function scheduleThinkingIdea(): void {
  clearThinkingIdeaTimer();
  renderer?.setThinkingIdea?.(false);
  if (Math.random() >= 0.4) return;
  const delayMs = 2600 + Math.floor(Math.random() * 1100);
  thinkingIdeaTimer = setTimeout(() => {
    thinkingIdeaTimer = null;
    if (machine?.getState() !== 'thinking') return;
    renderer?.setThinkingIdea?.(true);
    pose.click(performance.now());
    emit('thinking-idea');
    renderNow();
  }, delayMs);
}

// ---- 生命周期 ----------------------------------------------------------

onMounted(async () => {
  const root = rootRef.value;
  if (!root) return;

  const bundle = await createPetRenderer(root);
  renderer = bundle.renderer;
  adapter = bundle.adapter;
  renderer.setEyeTrackingEnabled?.(props.eyeTrackingEnabled !== false);
  renderer.setPaused?.(Boolean(props.paused));
  rendererKind.value = bundle.kind;
  rendererReason.value = bundle.reason ?? '';
  emit('ready', { kind: bundle.kind, reason: bundle.reason ?? '' });

  pose.reset(performance.now());
  machine = new PetStateMachine({
    getAdapter: () => adapter,
    canEnter: (target, reason) => props.canEnterState?.(target, reason) ?? true,
    onChange: (_change, current) => {
      pose.setState(current, performance.now());
      renderer?.setState(current);
      if (current === 'thinking') {
        scheduleThinkingIdea();
      } else {
        clearThinkingIdeaTimer();
        renderer?.setThinkingIdea?.(false);
      }
      syncFacing();
      emit('state-change', {
        current,
        history: machine?.getHistory() ?? [],
      });
      renderNow();
    },
  });
  machine.start();
  if (props.paused) machine.pause();

  if (props.dragging) {
    machine.setDragging(true);
    pose.setDragging(true);
  }
  if (props.edge) machine.setPeekEdge(props.edge);
  if (props.walkDirection) {
    pose.setWalkDirection(props.walkDirection);
    renderer.setWalkDirection?.(props.walkDirection);
  }
  const initiallySideHidden = Boolean(props.sideHide && props.sideHide.mode !== 'none' && props.sideHide.side);
  syncSideHideToVisuals(props.sideHide, initiallySideHidden);
  if (initiallySideHidden && !props.dragging) {
    machine.forceState('sideHiding', 'system');
  }

  unsubCursor = window.xxl.onCursorTrack((payload) => {
    if (props.eyeTrackingEnabled === false) return;
    adapter?.setEyeTracking(payload.nx, payload.ny);
    renderer?.setEyeTarget?.(payload.nx, payload.ny);
    pose.setCursor(payload.nx, payload.ny, performance.now());
  });

  unsubPosition = window.xxl.onPositionUpdate((payload) => {
    if (!payload.dragging) {
      lastDragSample = null;
      return;
    }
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
      evaluatePoint(lastPointer.x, lastPointer.y);
    }
    renderNow();
  },
);

watch(
  () => props.edge,
  (edge) => {
    machine?.setPeekEdge(edge ?? null);
    syncFacing();
  },
);

watch(
  () => props.bodyDirection,
  () => {
    syncFacing();
  },
);

watch(
  () => props.walkDirection,
  (dir) => {
    if (dir) {
      pose.setWalkDirection(dir);
      renderer?.setWalkDirection?.(dir);
    }
    syncFacing();
  },
);

watch(
  () => props.eyeTrackingEnabled,
  (enabled) => {
    const isEnabled = enabled !== false;
    renderer?.setEyeTrackingEnabled?.(isEnabled);
    if (!isEnabled) {
      adapter?.setEyeTracking(0, 0);
      pose.setCursor(0, 0, performance.now());
    }
    renderNow();
  },
);

watch(
  () => props.sideHide,
  (sh) => {
    syncSideHideToVisuals(sh);
    if (machine && !props.dragging) {
      if (sh && sh.mode !== 'none' && sh.side) {
        if (machine.getState() !== 'sideHiding') {
          machine.forceState('sideHiding', 'system');
        }
      } else if (machine.getState() === 'sideHiding') {
        machine.forceState('idle', 'system');
      }
    }
    // 仅在 clipMode === 'css'（窗口未移动，lastPointer 仍有效）时重算命中；
    // clipMode === 'window' 时窗口自身已滑移，旧 lastPointer 已过期，等待真实指针事件避免悬停乒乓震荡
    if (sh?.clipMode === 'css') {
      requestAnimationFrame(() => evaluatePoint(lastPointer.x, lastPointer.y));
    }
  },
  { deep: true },
);

watch(
  () => props.paused,
  (v) => {
    const isPaused = Boolean(v);
    renderer?.setPaused?.(isPaused);
    if (!machine) return;
    if (isPaused) {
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
  clearThinkingIdeaTimer();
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
  triggerKeystroke: (ev: KeyboardInputEvent): void => {
    if (props.paused) return;
    pose.triggerKeyTap(ev.hand, performance.now());
    renderer?.triggerKeystroke?.(ev);
    renderNow();
  },
  recheckPointer: (): void => {
    evaluatePoint(lastPointer.x, lastPointer.y);
  },
});
</script>

<style scoped>
.pet-canvas-wrap {
  position: relative;
  width: 100%;
  height: 100%;
  display: block;
  overflow: hidden;
}

.pet-canvas {
  width: 100%;
  height: 100%;
  display: block;
  pointer-events: none;
}
</style>

<template>
  <div ref="rootRef" class="pet-canvas-wrap"></div>
</template>

<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import type { ModelAdapter } from '../live2d/model-adapter';
import type { PetRenderer, RendererKind } from '../render/pet-renderer';
import { createPetRenderer } from '../render/create-renderer';
import { petRenderConfig } from '../render/config';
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
}>();

const rootRef = ref<HTMLElement | null>(null);
const rendererKind = ref<RendererKind | null>(null);
const rendererReason = ref<string>('');

let renderer: PetRenderer | null = null;
let adapter: ModelAdapter | null = null;
let unsubCursor: (() => void) | null = null;
let machine: PetStateMachine | null = null;
let blinkTimer: ReturnType<typeof setTimeout> | null = null;

let lastDragScreenX = 0;
let lastDragScreenY = 0;
let lastDragSampleAt = 0;
let dragTiltDeg = 0;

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

  machine = new PetStateMachine({
    getAdapter: () => adapter,
    onChange: (_change, current) => {
      renderer?.setState(current);
      emit('state-change', {
        current,
        history: machine?.getHistory() ?? [],
      });
    },
  });
  machine.start();

  if (props.dragging) machine.setDragging(true);
  if (props.edge) machine.setPeekEdge(props.edge);

  unsubCursor = window.xxl.onCursorTrack((payload) => {
    if (!adapter) return;
    if (props.eyeTrackingEnabled === false) return;
    adapter.setEyeTracking(payload.nx, payload.ny);
    if (props.dragging && rendererKind.value === 'sprite') {
      sampleDragTilt(payload.nx);
    }
  });

  scheduleBlink();
});

function applyBodyDirection(dir: 'left' | 'right' | 'front' | undefined): void {
  if (!renderer) return;
  if (!dir || dir === 'front') {
    renderer.setFlipX(false);
    return;
  }
  renderer.setFlipX(dir === 'left');
}

function sampleDragTilt(nx: number): void {
  const now = performance.now();
  const { dragTiltSampleMs } = petRenderConfig.interaction;
  if (now - lastDragSampleAt < dragTiltSampleMs) return;
  lastDragSampleAt = now;
  const target = nx > 0.15 ? petRenderConfig.interaction.dragTiltDeg
    : nx < -0.15 ? -petRenderConfig.interaction.dragTiltDeg
    : 0;
  if (target !== dragTiltDeg) {
    dragTiltDeg = target;
    renderer?.setRotation(target);
  }
  void lastDragScreenX;
  void lastDragScreenY;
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
    if (!v) {
      dragTiltDeg = 0;
      renderer?.setRotation(0);
    }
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
    if (v) machine.pause();
    else machine.resume();
  },
);

onBeforeUnmount(() => {
  clearBlink();
  unsubCursor?.();
  unsubCursor = null;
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
    renderer?.triggerClickBounce();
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

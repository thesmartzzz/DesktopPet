<template>
  <SettingsView v-if="viewMode === 'settings'" />
  <div v-else class="pet-container" :class="edgeClass">
    <div
      ref="petRef"
      class="pet-placeholder"
      :class="{ dragging: isDragging, locked: isLocked, paused: isPaused, muted: isMuted }"
    >
      <PetCanvas
        ref="canvasRef"
        class="pet-canvas-slot"
        :body-direction="bodyDirection"
        :eye-tracking-enabled="eyeTrackingEnabled"
        :dragging="isDragging"
        :edge="currentEdge"
        :paused="isPaused || isSuspended"
        @ready="onAdapterReady"
        @state-change="onStateChange"
      />
      <DialogueBubble
        :visible="dialogueVisible && currentDialogue !== null && currentEdge === null"
        :text="currentDialogue?.text ?? ''"
      />
      <div class="status">{{ statusText }}</div>
      <div class="debug">
        <div>v{{ version }}</div>
        <div v-if="displayId !== null">display #{{ displayId }}</div>
        <div v-if="config">
          {{ Math.round(displayX) }},{{ Math.round(displayY) }} · scale
          {{ config.window.scale.toFixed(2) }}
        </div>
        <div class="badges">
          <span v-if="isPaused" class="badge badge-pause">paused</span>
          <span v-if="isMuted" class="badge badge-mute">mute</span>
          <span v-if="isLocked" class="badge badge-lock">lock</span>
          <span v-if="isSuspended" class="badge badge-suspend">suspended</span>
        </div>
        <div class="hint">
          {{ isLocked ? 'locked · unlock to drag' : 'drag me · scroll to resize · L to lock' }}
        </div>
      </div>
    </div>
    <DebugPanel
      v-if="showDebug"
      :current-state="petState"
      :history="petHistory"
      :adapter-kind="adapterKind"
      :adapter-reason="adapterReason"
      :get-machine="() => canvasRef?.getMachine() ?? null"
      :get-adapter="() => canvasRef?.getAdapter() ?? null"
    />
  </div>
</template>

<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, computed, watch } from 'vue';
import { useWindowDrag } from './interactions/use-window-drag';
import { useSound } from './audio/use-sound';
import PetCanvas from './components/PetCanvas.vue';
import DebugPanel from './components/DebugPanel.vue';
import SettingsView from './components/SettingsView.vue';
import DialogueBubble from './components/DialogueBubble.vue';
import { getDialogueStore } from './dialogues/dialogue-store';
import { DialogueScheduler } from './dialogues/scheduler';
import type { AppConfig, EdgeSide } from '../shared/types';
import type { PetState, StateChange } from './state/pet-state-machine';
import type { RendererKind } from './render/pet-renderer';
import type { Dialogue } from '@shared/types/dialogue';

const viewMode = new URLSearchParams(window.location.search).get('view');
const sound = useSound();

const currentDialogue = ref<Dialogue | null>(null);
const dialogueVisible = ref(false);
let dialogueTimer: ReturnType<typeof setTimeout> | null = null;
const dialogueStore = getDialogueStore();
let scheduler: DialogueScheduler | null = null;

function clearDialogueTimer(): void {
  if (dialogueTimer) {
    clearTimeout(dialogueTimer);
    dialogueTimer = null;
  }
}

function hideDialogue(): void {
  clearDialogueTimer();
  dialogueVisible.value = false;
}

function showDialogueForState(state: PetState): void {
  if (isPaused.value || isSuspended.value || isHidden.value) return;
  if (isDragging.value) return;
  if (currentEdge.value !== null) return;
  const picked = dialogueStore.pick(state);
  if (!picked) return;
  clearDialogueTimer();
  currentDialogue.value = picked;
  dialogueVisible.value = true;
  if (picked.sound === 'notification') sound.play('notification');
  const durationMs = Math.min(6000, Math.max(3000, picked.text.length * 220));
  dialogueTimer = setTimeout(() => {
    dialogueVisible.value = false;
  }, durationMs);
}

function canTickScheduler(): boolean {
  if (!config.value) return false;
  if (isPaused.value || isSuspended.value || isHidden.value) return false;
  if (isDragging.value) return false;
  if (petState.value !== 'idle') return false;
  return true;
}

const petRef = ref<HTMLElement | null>(null);
const canvasRef = ref<InstanceType<typeof PetCanvas> | null>(null);
const version = ref('?.?.?');
const config = ref<AppConfig | null>(null);
const clickCount = ref(0);
const isDragging = ref(false);
const livePosition = ref<{ x: number; y: number; displayId: number } | null>(null);
const petState = ref<PetState>('idle');
const petHistory = ref<StateChange[]>([]);
const adapterKind = ref<RendererKind | null>(null);
const adapterReason = ref<string>('');

const showDebug = computed(() => {
  const params = new URLSearchParams(window.location.search);
  return params.has('debug') || params.get('debug') === '1' || import.meta.env.DEV;
});

function onAdapterReady(payload: { kind: RendererKind; reason: string }): void {
  adapterKind.value = payload.kind;
  adapterReason.value = payload.reason;
}

function onStateChange(payload: { current: PetState; history: StateChange[] }): void {
  const prev = petState.value;
  petState.value = payload.current;
  petHistory.value = payload.history;
  if (payload.current === prev) return;

  const last = payload.history[payload.history.length - 1];
  const reason = last?.reason;
  if (reason === 'user' || reason === 'drag-start' || reason === 'debug') {
    hideDialogue();
  }

  switch (payload.current) {
    case 'observing':
      sound.play('pop');
      if (reason === 'user') showDialogueForState('observing');
      break;
    case 'peeking':
      sound.play('peek');
      break;
    case 'listeningMusic':
      sound.play('headphones');
      break;
    case 'typing':
      sound.play('typing');
      break;
    case 'yawning':
      sound.play('yawn');
      break;
  }
}

const isLocked = computed(() => config.value?.window.locked ?? false);
const isPaused = computed(() => config.value?.state.paused ?? false);
const isMuted = computed(() => config.value?.state.muted ?? false);
const isSuspended = computed(() => config.value?.state.suspended ?? false);
const isHidden = computed(() => config.value?.state.hidden ?? false);
const displayId = computed(
  () => livePosition.value?.displayId ?? config.value?.window.displayId ?? null,
);
const displayX = computed(
  () => livePosition.value?.x ?? config.value?.window.x ?? 0,
);
const displayY = computed(
  () => livePosition.value?.y ?? config.value?.window.y ?? 0,
);
const currentEdge = computed<EdgeSide>(() => {
  if (isDragging.value) return null;
  return config.value?.window.edge ?? null;
});
const edgeClass = computed(() => (currentEdge.value ? `edge-${currentEdge.value}` : ''));
const bodyDirection = computed<'left' | 'right' | 'front'>(() => {
  const edge = config.value?.window.edge;
  if (edge === 'left') return 'right';
  if (edge === 'right') return 'left';
  return 'front';
});
const eyeTrackingEnabled = computed(() => config.value?.settings.eyeTracking ?? true);
const statusText = computed(() => {
  if (!config.value) return 'Loading...';
  if (isLocked.value) return `locked · clicks ${clickCount.value}`;
  return `Ready · clicks ${clickCount.value}`;
});

const CLICK_CANDIDATES: PetState[] = [
  'observing',
  'listeningMusic',
  'yawning',
  'typing',
  'peeking',
];

let lastClickPick: PetState | null = null;

function pickRandomClickState(): PetState {
  const pool = CLICK_CANDIDATES.filter((s) => s !== lastClickPick);
  const candidates = pool.length > 0 ? pool : CLICK_CANDIDATES;
  const idx = Math.floor(Math.random() * candidates.length);
  const pick = candidates[idx] ?? 'observing';
  lastClickPick = pick;
  return pick;
}

useWindowDrag(() => petRef.value, {
  onClick: () => {
    clickCount.value += 1;
    sound.play('click');
    hideDialogue();
    canvasRef.value?.triggerClickBounce();
    const pick = pickRandomClickState();
    canvasRef.value?.getMachine()?.forceState(pick, 'user');
  },
  isLocked: () => isLocked.value,
  onDragChange: (v) => {
    isDragging.value = v;
    sound.play(v ? 'drag-start' : 'drag-drop');
    if (v) hideDialogue();
  },
});

async function refreshConfig(): Promise<void> {
  try {
    config.value = await window.xxl.getConfig();
  } catch (err) {
    console.error('[XXL] getConfig failed', err);
  }
}

async function onWheel(e: WheelEvent): Promise<void> {
  if (isLocked.value) return;
  const cur = config.value?.window.scale ?? 1;
  const delta = e.deltaY < 0 ? 0.05 : -0.05;
  const next = Math.round((cur + delta) * 100) / 100;
  const clamped = Math.max(0.5, Math.min(2.0, next));
  if (clamped === cur) return;
  try {
    config.value = await window.xxl.setScale(clamped);
  } catch (err) {
    console.error('[XXL] setScale failed', err);
  }
}

async function onKey(e: KeyboardEvent): Promise<void> {
  if (e.key === 'l' || e.key === 'L') {
    try {
      config.value = await window.xxl.setLocked(!isLocked.value);
    } catch (err) {
      console.error('[XXL] setLocked failed', err);
    }
  }
}

let unsubConfig: (() => void) | null = null;
let unsubPos: (() => void) | null = null;
let unsubPower: (() => void) | null = null;

onMounted(async () => {
  try {
    const ping = await window.xxl.ping();
    if (!ping.pong) throw new Error('ping failed');
    version.value = await window.xxl.getVersion();
    await refreshConfig();
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('keydown', onKey);

    unsubConfig = window.xxl.onConfigChanged((next) => {
      config.value = next;
    });
    unsubPos = window.xxl.onPositionUpdate((payload) => {
      if (payload.dragging) {
        livePosition.value = { x: payload.x, y: payload.y, displayId: payload.displayId };
      } else {
        livePosition.value = null;
      }
    });
    unsubPower = window.xxl.onPowerEvent((type) => {
      if (type === 'lock' || type === 'suspend') hideDialogue();
    });

    await dialogueStore.load();
    scheduler = new DialogueScheduler({
      canTick: canTickScheduler,
      onTick: () => {
        if (!canTickScheduler()) return;
        showDialogueForState(petState.value);
      },
    });
    scheduler.start();
  } catch (err) {
    console.error('[XXL] init failed', err);
  }
});

watch(
  () => [isPaused.value, isSuspended.value, isHidden.value, isDragging.value] as const,
  ([p, s, h, d]) => {
    if (p || s || h || d) {
      hideDialogue();
      scheduler?.stop();
    } else {
      scheduler?.start();
    }
  },
);

onBeforeUnmount(() => {
  window.removeEventListener('wheel', onWheel);
  window.removeEventListener('keydown', onKey);
  clearDialogueTimer();
  scheduler?.stop();
  scheduler = null;
  unsubConfig?.();
  unsubPos?.();
  unsubPower?.();
});
</script>

<style scoped>
.pet-container {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
}

.pet-placeholder {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0;
  padding: 0;
  background: transparent;
  border-radius: 0;
  backdrop-filter: none;
  border: none;
  cursor: grab;
  touch-action: none;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  transition: transform 0.15s ease;
}

.pet-canvas-slot {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  width: 100%;
  height: 100%;
}

.pet-placeholder.dragging {
  cursor: grabbing;
  transform: scale(1.03) rotate(-1.5deg);
}

.pet-placeholder.locked {
  cursor: not-allowed;
}

.pet-placeholder.paused {
  filter: grayscale(0.6) brightness(0.75);
}

.pet-placeholder.muted {
  opacity: 0.85;
}

.status,
.debug {
  opacity: 0;
  transition: opacity 0.2s ease;
  pointer-events: none;
}

.pet-placeholder:hover .status,
.pet-placeholder:hover .debug {
  opacity: 1;
}

.badges {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 2px;
  justify-content: center;
}

.badge {
  padding: 1px 4px;
  border-radius: 3px;
  font-size: 8px;
  font-family: 'Consolas', monospace;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: #fff;
}

.badge-pause { background: rgba(148, 163, 184, 0.7); }
.badge-mute { background: rgba(100, 116, 139, 0.7); }
.badge-lock { background: rgba(245, 158, 11, 0.7); }
.badge-suspend { background: rgba(220, 100, 100, 0.7); }

.pet-container.edge-left .pet-placeholder,
.pet-container.edge-right .pet-placeholder,
.pet-container.edge-top .pet-placeholder,
.pet-container.edge-bottom .pet-placeholder {
  background: rgba(30, 50, 100, 0.75);
  border-radius: 12px;
  border: 2px solid rgba(120, 180, 255, 0.5);
  padding: 8px;
}

.pet-container.edge-left .pet-placeholder {
  border-left: none;
  border-top-right-radius: 12px;
  border-bottom-right-radius: 12px;
  box-shadow: 4px 0 14px rgba(0, 0, 0, 0.4);
}

.pet-container.edge-right .pet-placeholder {
  border-right: none;
  border-top-left-radius: 12px;
  border-bottom-left-radius: 12px;
  box-shadow: -4px 0 14px rgba(0, 0, 0, 0.4);
}

.pet-container.edge-top .pet-placeholder {
  border-top: none;
  border-bottom-left-radius: 12px;
  border-bottom-right-radius: 12px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.4);
}

.pet-container.edge-bottom .pet-placeholder {
  border-bottom: none;
  border-top-left-radius: 12px;
  border-top-right-radius: 12px;
  box-shadow: 0 -4px 14px rgba(0, 0, 0, 0.4);
}

.pet-container.edge-left .debug,
.pet-container.edge-right .debug,
.pet-container.edge-top .debug,
.pet-container.edge-bottom .debug,
.pet-container.edge-left .status,
.pet-container.edge-right .status,
.pet-container.edge-top .status,
.pet-container.edge-bottom .status {
  display: none;
}

.pet-container.edge-left .pet-body,
.pet-container.edge-right .pet-body {
  font-size: 18px;
  letter-spacing: 0;
}

.pet-container.edge-top .pet-body,
.pet-container.edge-bottom .pet-body {
  font-size: 18px;
}

.pet-container.edge-top .pet-placeholder,
.pet-container.edge-bottom .pet-placeholder {
  flex-direction: row;
  gap: 10px;
}

.pet-container.edge-top .pet-face,
.pet-container.edge-bottom .pet-face {
  margin-bottom: 0;
}

.pet-face {
  display: flex;
  gap: 16px;
  margin-bottom: 8px;
}

.eye {
  width: 12px;
  height: 12px;
  background: #fff;
  border-radius: 50%;
  animation: blink 3s infinite;
}

@keyframes blink {
  0%, 98%, 100% {
    transform: scaleY(1);
  }
  99% {
    transform: scaleY(0.1);
  }
}

.pet-body {
  font-size: 32px;
  font-weight: bold;
  color: #5BA4E5;
  text-shadow: 
    -1px -1px 0 #fff,
    1px -1px 0 #fff,
    -1px 1px 0 #fff,
    1px 1px 0 #fff;
  letter-spacing: 2px;
}

.status {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.85);
  margin-top: 4px;
}

.debug {
  font-size: 10px;
  color: rgba(255, 255, 255, 0.6);
  text-align: center;
  line-height: 1.4;
  font-family: 'Consolas', 'Cascadia Code', 'Courier New', monospace;
}

.debug .hint {
  margin-top: 4px;
  color: rgba(180, 220, 255, 0.7);
  font-size: 9px;
}
</style>

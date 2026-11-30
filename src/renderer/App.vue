<template>
  <SettingsView v-if="viewMode === 'settings'" />
  <div v-else class="pet-container">
    <div
      ref="petRef"
      class="pet-stage"
      :class="{
        dragging: isDragging,
        locked: isLocked,
        paused: isPaused,
        muted: isMuted,
        'is-over': isOver,
        'is-side-hidden': isSideHidden,
      }"
    >
      <PetCanvas
        ref="canvasRef"
        class="pet-canvas-slot"
        :body-direction="bodyDirection"
        :walk-direction="walkDirection"
        :side-hide="sideHideState"
        :eye-tracking-enabled="eyeTrackingEnabled"
        :dragging="isDragging"
        :edge="currentEdge"
        :paused="isPaused || isSuspended || isHidden || isFullscreenHidden"
        :can-enter-state="canEnterPetState"
        @ready="onAdapterReady"
        @state-change="onStateChange"
        @hover="onPetHoverChange"
        @pose="petPose = $event"
        @thinking-idea="onThinkingIdea"
      />
      <!-- 头顶零遮挡悬浮快捷状态条（移到桌宠或悬浮条时浮现，点 📌 常驻） -->
      <FloatingActionBar
        :visible="actionBarVisible"
        :current-state="petState"
        :walking="isWalking"
        :side-hide="sideHideState"
        :locked="isLocked"
        :pinned="actionBarPinned"
        :keyboard-follow="keyboardFollowEnabled"
        @select-state="onActionBarSelectState"
        @toggle-walk="handleWalkToggleFromBar"
        @toggle-keyboard-follow="toggleKeyboardFollow"
        @side-hide="onActionBarSideHide"
        @open-settings="onOpenSettings"
        @toggle-pin="actionBarPinned = !actionBarPinned"
        @pointer-enter="onActionBarPointerEnter"
        @pointer-leave="onActionBarPointerLeave"
      />
      <div
        class="bubble-slot"
        :class="{ 'below-pinned-bar': actionBarVisible && !isSideHidden }"
      >
        <DialogueBubble
          :visible="dialogueVisible && currentDialogue !== null"
          :text="currentDialogue?.text ?? ''"
          :align="bubbleAlign"
          :clip-mode="sideHideState.clipMode"
        />
      </div>
      <!-- 常规态极简状态徽章（仅存在特殊系统态时轻提示，无英文调试噪音） -->
      <div v-if="hasSystemBadges && !showDebug" class="mini-badges">
        <span v-if="isPaused" class="badge badge-pause">暂停</span>
        <span v-if="isMuted" class="badge badge-mute">静音</span>
        <span v-if="isLocked" class="badge badge-lock">锁定</span>
        <span v-if="isSuspended" class="badge badge-suspend">休眠</span>
      </div>
      <!-- 仅显式 ?debug=1 时可见的诊断覆盖层 -->
      <div v-if="showDebug" class="debug-overlay">
        <div class="status">{{ statusText }}</div>
        <div class="debug">
          <div>v{{ version }} · {{ petState }}</div>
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
            {{ isLocked ? 'locked · unlock to drag' : 'drag me · scroll to resize' }}
          </div>
        </div>
      </div>
    </div>
    <DebugPanel
      v-if="showDebug"
      :current-state="petState"
      :history="petHistory"
      :adapter-kind="adapterKind"
      :adapter-reason="adapterReason"
      :pose="petPose"
      :side-hide="sideHideState"
      :walking="isWalking"
      :get-machine="() => canvasRef?.getMachine() ?? null"
      :get-adapter="() => canvasRef?.getAdapter() ?? null"
      :on-side-hide-action="handleSideHideAction"
      :on-walk-toggle="handleWalkToggle"
      :on-simulate-key="handleSimulatedKeyInput"
    />
  </div>
</template>

<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, computed, watch } from 'vue';
import { useWindowDrag } from './interactions/use-window-drag';
import { WalkController } from './interactions/walk-controller';
import { useSound } from './audio/use-sound';
import PetCanvas from './components/PetCanvas.vue';
import DebugPanel from './components/DebugPanel.vue';
import FloatingActionBar from './components/FloatingActionBar.vue';
import SettingsView from './components/SettingsView.vue';
import DialogueBubble, { type BubbleAlign } from './components/DialogueBubble.vue';
import { getDialogueStore } from './dialogues/dialogue-store';
import { AutonomousBehaviorScheduler } from './state/autonomous-scheduler';
import type {
  AppConfig,
  EdgeSide,
  KeyboardInputEvent,
  PetState,
  SideHideAction,
  SideHideEdge,
  SideHideState,
  TrayAction,
} from '@shared/types/index.js';
import type { StateChange, StateReason } from './state/pet-state-machine';
import type { RendererKind } from './render/pet-renderer';
import { NEUTRAL_POSE, type SpritePose } from './anim/pose-controller';
import type { Dialogue } from '@shared/types/dialogue';
import type { WalkDirection } from './render/pet-props-svg';

const viewMode = new URLSearchParams(window.location.search).get('view');
const sound = useSound();

const CLICK_THROTTLE_MS = 1200;
const DOUBLE_CLICK_WINDOW_MS = 2000;
const SIDE_HIDE_RETREAT_DELAY_MS = 450;
const ACTION_BAR_HIDE_DELAY_MS = 700;
const DRAG_DIALOGUE_REFRESH_MS = 4500;
const DRAG_DROP_BUBBLE_LINGER_MS = 1000;

const DEFAULT_SIDE_HIDE: SideHideState = {
  side: null,
  mode: 'none',
  clipMode: 'window',
  clipOffsetPx: 0,
  clipOffsetYPx: 0,
  animating: false,
};

const isOver = ref(false);
const isOverActionBar = ref(false);
const actionBarHoverOpen = ref(false);
const actionBarPinned = ref(false);
const petPose = ref<SpritePose>({ ...NEUTRAL_POSE });
const currentDialogue = ref<Dialogue | null>(null);
const dialogueVisible = ref(false);
let dialogueTimer: ReturnType<typeof setTimeout> | null = null;
const dialogueStore = getDialogueStore();

const petRef = ref<HTMLElement | null>(null);
const canvasRef = ref<InstanceType<typeof PetCanvas> | null>(null);
const version = ref('?.?.?');
const config = ref<AppConfig | null>(null);
const clickCount = ref(0);
const isDragging = ref(false);
const isFullscreenHidden = ref(false);
const livePosition = ref<{ x: number; y: number; displayId: number } | null>(null);
const petState = ref<PetState>('idle');
const petHistory = ref<StateChange[]>([]);
const adapterKind = ref<RendererKind | null>(null);
const adapterReason = ref<string>('');
const sideHideState = ref<SideHideState>({ ...DEFAULT_SIDE_HIDE });
const walkDirection = ref<WalkDirection | null>(null);

let behaviorScheduler: AutonomousBehaviorScheduler | null = null;
let walkController: WalkController | null = null;
let sideHideRetreatTimer: ReturnType<typeof setTimeout> | null = null;
let actionBarHideTimer: ReturnType<typeof setTimeout> | null = null;
let dragDialogueRefreshTimer: ReturnType<typeof setTimeout> | null = null;
let dragDropHideTimer: ReturnType<typeof setTimeout> | null = null;
let lastClickHandledAt = 0;
let recentClickAts: number[] = [];
/** 防止进入侧边/顶部隐藏 IPC 在途期间重复触发 */
let sideHideBusy = false;

// 仅在 URL 显式传入 ?debug 或 ?debug=1 时展示调试大面板（pnpm dev 默认隐藏，不挡桌宠）
const showDebug = computed(() => {
  const params = new URLSearchParams(window.location.search);
  return params.has('debug') && params.get('debug') !== '0';
});

const isLocked = computed(() => config.value?.window.locked ?? false);
const isPaused = computed(() => config.value?.state.paused ?? false);
const isMuted = computed(() => config.value?.state.muted ?? false);
const isSuspended = computed(() => config.value?.state.suspended ?? false);
const isHidden = computed(() => config.value?.state.hidden ?? false);
const isSideHidden = computed(
  () => sideHideState.value.mode !== 'none' && sideHideState.value.side !== null,
);
const isWalking = computed(() => petState.value === 'walking');
const hasSystemBadges = computed(
  () => isPaused.value || isMuted.value || isLocked.value || isSuspended.value,
);

const actionBarVisible = computed(() => {
  if (isDragging.value || !canActNow()) return false;
  if (actionBarPinned.value) return true;
  // 非固定态：常规模式下若正在弹台词气泡且光标不在悬浮条上，先让位给气泡避免重叠
  if (dialogueVisible.value && !isOverActionBar.value && !isSideHidden.value) {
    return false;
  }
  return actionBarHoverOpen.value;
});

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
const bodyDirection = computed<'left' | 'right' | 'front'>(() => {
  if (isDragging.value) return 'front';
  if (isSideHidden.value && sideHideState.value.side) {
    if (sideHideState.value.side === 'top') return 'front';
    return sideHideState.value.side === 'left' ? 'right' : 'left';
  }
  const edge = config.value?.window.edge;
  if (edge === 'left') return 'right';
  if (edge === 'right') return 'left';
  return config.value?.window.facing ?? 'front';
});
const bubbleAlign = computed<BubbleAlign>(() => {
  if (isDragging.value || !isSideHidden.value || !sideHideState.value.side) return 'center';
  if (sideHideState.value.side === 'top') return 'top-edge';
  return sideHideState.value.side === 'left' ? 'left-edge' : 'right-edge';
});
const eyeTrackingEnabled = computed(() => config.value?.settings.eyeTracking ?? true);
const keyboardFollowEnabled = computed(() => config.value?.settings.keyboardFollow ?? true);
const statusText = computed(() => {
  if (!config.value) return 'Loading...';
  if (isLocked.value) return `locked · clicks ${clickCount.value}`;
  return `Ready · clicks ${clickCount.value}`;
});

// ---- 头顶悬浮条显隐协调 ------------------------------------------------

function clearActionBarHideTimer(): void {
  if (actionBarHideTimer) {
    clearTimeout(actionBarHideTimer);
    actionBarHideTimer = null;
  }
}

function scheduleActionBarHide(): void {
  clearActionBarHideTimer();
  if (actionBarPinned.value) return;
  actionBarHideTimer = setTimeout(() => {
    actionBarHideTimer = null;
    if (!isOver.value && !isOverActionBar.value) {
      actionBarHoverOpen.value = false;
    }
  }, ACTION_BAR_HIDE_DELAY_MS);
}

function onActionBarPointerEnter(): void {
  isOverActionBar.value = true;
  clearActionBarHideTimer();
  clearSideHideRetreatTimer();
  actionBarHoverOpen.value = true;
}

function onActionBarPointerLeave(): void {
  isOverActionBar.value = false;
  if (!isOver.value) {
    scheduleActionBarHide();
    scheduleSideHideRetreatIfNeeded();
  }
}

function onActionBarSelectState(state: PetState): void {
  behaviorScheduler?.notifyUserInteraction();
  sound.play('click');
  triggerStateFromExternal(state, 'user');
}

function handleWalkToggleFromBar(): void {
  behaviorScheduler?.notifyUserInteraction();
  sound.play('click');
  const machine = canvasRef.value?.getMachine();
  if (!machine) return;
  if (petState.value === 'walking') {
    walkController?.stop(true);
    walkDirection.value = null;
    machine.forceState('idle', 'user');
  } else {
    startWalkingState('user');
  }
}

function onActionBarSideHide(target: 'left' | 'right' | 'top' | 'reveal'): void {
  behaviorScheduler?.notifyUserInteraction();
  sound.play('click');
  if (target === 'reveal') {
    void revealFromSideHide('observing', 'user');
  } else {
    void enterSideHide(target, 'user');
  }
}

function onOpenSettings(): void {
  sound.play('click');
  void window.xxl.openSettings().catch((err) => {
    console.warn('[XXL] openSettings failed:', err);
  });
}

async function toggleKeyboardFollow(): Promise<void> {
  behaviorScheduler?.notifyUserInteraction();
  sound.play('click');
  const nextVal = !keyboardFollowEnabled.value;
  try {
    config.value = await window.xxl.setConfig({
      settings: { keyboardFollow: nextVal },
    });
  } catch (err) {
    console.warn('[XXL] toggleKeyboardFollow failed:', err);
  }
  if (!nextVal) {
    const machine = canvasRef.value?.getMachine();
    if (machine?.getState() === 'typing') {
      machine.forceState('idle', 'system');
    }
  }
}

/** 实时键盘联动入口：处理本机全局按键事件与 DebugPanel 模拟测试按键 */
function handleKeyboardInput(ev: KeyboardInputEvent, fromDebug = false): void {
  if (!fromDebug && !keyboardFollowEnabled.value) return;
  if (!canActNow() || isSideHidden.value || isDragging.value) return;
  const machine = canvasRef.value?.getMachine();
  if (!machine) return;

  // 若正在屏幕散步，先干净停步落盘再切入实时敲键盘
  if (petState.value === 'walking' || walkController?.isWalking()) {
    walkController?.stop(true);
    walkDirection.value = null;
  }

  if (machine.getState() === 'typing') {
    machine.keepAlive('typing');
  } else {
    const entered = machine.forceState('typing', fromDebug ? 'debug' : 'user');
    if (!entered && machine.getState() !== 'typing') return;
  }

  canvasRef.value?.triggerKeystroke(ev);
  behaviorScheduler?.notifyUserInteraction();
}

function handleSimulatedKeyInput(ev: KeyboardInputEvent): void {
  handleKeyboardInput(ev, true);
}

// ---- 气泡与音频辅助 ----------------------------------------------------

function clearDialogueTimer(): void {
  if (dialogueTimer) {
    clearTimeout(dialogueTimer);
    dialogueTimer = null;
  }
}

function clearDragDialogueTimers(): void {
  if (dragDialogueRefreshTimer) {
    clearTimeout(dragDialogueRefreshTimer);
    dragDialogueRefreshTimer = null;
  }
  if (dragDropHideTimer) {
    clearTimeout(dragDropHideTimer);
    dragDropHideTimer = null;
  }
}

function hideDialogue(): void {
  clearDialogueTimer();
  clearDragDialogueTimers();
  dialogueVisible.value = false;
}

function canShowDialogue(allowDuringDrag = false): boolean {
  if (!config.value) return false;
  if (isPaused.value || isSuspended.value || isHidden.value || isFullscreenHidden.value) {
    return false;
  }
  if (isDragging.value && !allowDuringDrag) return false;
  return true;
}

function canActNow(): boolean {
  return canShowDialogue(false);
}

function showDialogueForState(
  state: PetState,
  opts: {
    ignoreCooldownIfEmpty?: boolean;
    playNotification?: boolean;
    silent?: boolean;
    allowDuringDrag?: boolean;
    durationMs?: number;
  } = {},
): void {
  if (!canShowDialogue(Boolean(opts.allowDuringDrag))) return;
  const picked = dialogueStore.pick(state, new Date(), {
    ignoreCooldownIfEmpty: opts.ignoreCooldownIfEmpty,
  });
  if (!picked) return;
  clearDialogueTimer();
  if (dragDropHideTimer) {
    clearTimeout(dragDropHideTimer);
    dragDropHideTimer = null;
  }
  currentDialogue.value = picked;
  dialogueVisible.value = true;
  if (!opts.silent && opts.playNotification !== false && picked.sound === 'notification') {
    sound.play('notification');
  }
  const durationMs =
    opts.durationMs ?? Math.min(6000, Math.max(2800, picked.text.length * 220));
  dialogueTimer = setTimeout(() => {
    dialogueVisible.value = false;
  }, durationMs);
}

/** 拖动期间静默弹出被抓台词，连续拖动超过 4.5s 自动静音换下一句 */
function showDraggingDialogue(): void {
  clearDragDialogueTimers();
  showDialogueForState('dragging', {
    ignoreCooldownIfEmpty: true,
    silent: true,
    allowDuringDrag: true,
    durationMs: DRAG_DIALOGUE_REFRESH_MS + 600,
  });
  dragDialogueRefreshTimer = setTimeout(() => {
    dragDialogueRefreshTimer = null;
    if (isDragging.value) {
      showDraggingDialogue();
    }
  }, DRAG_DIALOGUE_REFRESH_MS);
}

// ---- 侧边 / 顶部倒挂隐藏（约 2/3 脑袋探出）三段交互 ---------------------

function clearSideHideRetreatTimer(): void {
  if (sideHideRetreatTimer) {
    clearTimeout(sideHideRetreatTimer);
    sideHideRetreatTimer = null;
  }
}

function scheduleSideHideRetreatIfNeeded(): void {
  if (sideHideState.value.mode !== 'peeking' || isDragging.value) return;
  if (isOver.value || isOverActionBar.value) return;
  clearSideHideRetreatTimer();
  sideHideRetreatTimer = setTimeout(() => {
    sideHideRetreatTimer = null;
    if (
      isOver.value ||
      isOverActionBar.value ||
      isDragging.value ||
      sideHideState.value.mode !== 'peeking'
    ) {
      return;
    }
    void window.xxl
      .setSideHide({ action: 'enter', side: sideHideState.value.side ?? undefined, animate: true })
      .then((next) => {
        if (!isSideHidden.value || isDragging.value) return;
        sideHideState.value = next;
      })
      .catch(() => void 0);
  }, SIDE_HIDE_RETREAT_DELAY_MS);
}

async function applySideHideStateFromMain(next: SideHideState): Promise<void> {
  sideHideState.value = next;
  const machine = canvasRef.value?.getMachine();
  if (next.mode !== 'none' && next.side) {
    walkController?.stop(false);
    walkDirection.value = null;
    if (machine && !isDragging.value && machine.getState() !== 'sideHiding') {
      machine.forceState('sideHiding', 'system');
    }
  } else {
    clearSideHideRetreatTimer();
    behaviorScheduler?.cancelAutoRevealFromSideHide();
    if (machine && machine.getState() === 'sideHiding') {
      machine.forceState('idle', 'system');
    }
  }
}

async function enterSideHide(
  side?: SideHideEdge,
  origin: 'user' | 'autonomous' | 'debug' = 'user',
): Promise<void> {
  const fallbackFromRejected = (): void => {
    const machine = canvasRef.value?.getMachine();
    if (machine && (machine.getState() === 'walking' || machine.getState() === 'sideHiding')) {
      machine.forceState('idle', 'system');
    }
  };

  if (sideHideBusy || isDragging.value || isLocked.value || !canActNow()) {
    fallbackFromRejected();
    return;
  }
  sideHideBusy = true;
  clearSideHideRetreatTimer();
  walkController?.stop(false);
  walkDirection.value = null;
  try {
    const next = await window.xxl.setSideHide({
      action: 'enter',
      side,
      animate: true,
    });
    await applySideHideStateFromMain(next);
    if (next.mode === 'none') {
      fallbackFromRejected();
    } else if (origin === 'autonomous') {
      behaviorScheduler?.scheduleAutoRevealFromSideHide();
    }
  } catch (err) {
    console.warn('[XXL] enterSideHide failed:', err);
    fallbackFromRejected();
  } finally {
    sideHideBusy = false;
  }
}

async function revealFromSideHide(
  nextState: PetState = 'observing',
  reason: StateReason = 'user',
): Promise<void> {
  clearSideHideRetreatTimer();
  behaviorScheduler?.cancelAutoRevealFromSideHide();
  if (!isSideHidden.value) return;
  try {
    const next = await window.xxl.setSideHide({ action: 'reveal', animate: true });
    sideHideState.value = next;
  } catch (err) {
    console.warn('[XXL] revealFromSideHide failed:', err);
  }
  const machine = canvasRef.value?.getMachine();
  if (machine && nextState !== 'idle') {
    machine.forceState(nextState, reason);
  } else if (machine && machine.getState() === 'sideHiding') {
    machine.forceState('idle', reason);
  }
}

function handleSideHideAction(action: SideHideAction, side?: SideHideEdge): void {
  clearSideHideRetreatTimer();
  behaviorScheduler?.cancelAutoRevealFromSideHide();
  if (action === 'enter') {
    void enterSideHide(side, 'debug');
    return;
  }
  void window.xxl
    .setSideHide({ action, side, animate: true })
    .then((next) => applySideHideStateFromMain(next))
    .catch((err) => console.warn('[XXL] setSideHide failed:', err));
}

function onPetHoverChange(over: boolean): void {
  isOver.value = over;

  if (over) {
    clearActionBarHideTimer();
    actionBarHoverOpen.value = true;
  } else if (!isOverActionBar.value) {
    scheduleActionBarHide();
  }

  if (!isSideHidden.value || isDragging.value || !canActNow()) return;

  if (over) {
    clearSideHideRetreatTimer();
    if (sideHideState.value.mode === 'hidden') {
      void window.xxl
        .setSideHide({ action: 'peek', side: sideHideState.value.side ?? undefined, animate: true })
        .then((next) => {
          if (!isSideHidden.value || isDragging.value) return;
          sideHideState.value = next;
          if (next.mode === 'peeking') {
            sound.play('peek');
            showDialogueForState('sideHiding', {
              ignoreCooldownIfEmpty: true,
              playNotification: false,
            });
          }
        })
        .catch(() => void 0);
    }
  } else {
    scheduleSideHideRetreatIfNeeded();
  }
}

// ---- 行走与状态机联动 --------------------------------------------------

function canEnterPetState(target: PetState, reason: StateReason): boolean {
  if (target === 'walking') {
    if (isLocked.value || isSideHidden.value) return false;
    if (reason === 'random' && config.value && !config.value.settings.autoWalk) return false;
  }
  if (target === 'sideHiding') {
    if (isLocked.value) return false;
  }
  return true;
}

function startWalkingState(reason: StateReason): void {
  const machine = canvasRef.value?.getMachine();
  if (!machine || !canActNow() || isLocked.value) return;

  const begin = (): void => {
    const ok =
      reason === 'random'
        ? machine.requestState('walking', reason)
        : machine.forceState('walking', reason);
    if (!ok) return;
    if (!walkController?.start()) {
      machine.forceState('idle', 'system');
    }
  };

  if (isSideHidden.value) {
    void revealFromSideHide('idle', 'system').then(begin);
  } else {
    begin();
  }
}

function handleWalkToggle(): void {
  const machine = canvasRef.value?.getMachine();
  if (!machine) return;
  if (petState.value === 'walking') {
    walkController?.stop(true);
    walkDirection.value = null;
    machine.forceState('idle', 'debug');
  } else {
    startWalkingState('debug');
  }
}

function triggerStateFromExternal(target: PetState, reason: StateReason): void {
  const machine = canvasRef.value?.getMachine();
  if (!machine) return;
  if (target === 'sideHiding') {
    void enterSideHide(undefined, reason === 'random' ? 'autonomous' : 'user');
    return;
  }
  if (target === 'walking') {
    startWalkingState(reason);
    return;
  }
  const run = (): void => {
    if (reason === 'random') {
      machine.requestState(target, reason);
    } else {
      machine.forceState(target, reason);
    }
  };
  if (isSideHidden.value) {
    void revealFromSideHide('idle', 'system').then(run);
  } else {
    run();
  }
}

function onAdapterReady(payload: { kind: RendererKind; reason: string }): void {
  adapterKind.value = payload.kind;
  adapterReason.value = payload.reason;
}

const LONG_SOUND_STATES: ReadonlySet<PetState> = new Set([
  'listeningMusic',
  'yawning',
  'sleeping',
]);

let debugProviderAttached = false;

function attachDebugInfoProvider(): void {
  if (debugProviderAttached) return;
  const machine = canvasRef.value?.getMachine();
  if (!machine || !behaviorScheduler) return;
  machine.setDebugInfoProvider(() => {
    const st = behaviorScheduler?.getStatus();
    if (!st) return {};
    return {
      nextRandomInMs:
        st.nextActionAt !== null ? Math.max(0, st.nextActionAt - Date.now()) : undefined,
      recentRandom: st.recentRandom,
    };
  });
  debugProviderAttached = true;
}

function onStateChange(payload: { current: PetState; history: StateChange[] }): void {
  attachDebugInfoProvider();
  const prev = petState.value;
  petState.value = payload.current;
  petHistory.value = payload.history;
  if (payload.current === prev) return;

  const last = payload.history[payload.history.length - 1];
  const reason: StateReason = last?.reason ?? 'system';

  if (prev === 'walking' && walkController?.isWalking()) {
    walkController.stop(true);
    walkDirection.value = null;
  }
  if (LONG_SOUND_STATES.has(prev)) {
    sound.stop(180);
  }

  let awaitingRevealForWalk = false;
  if (payload.current === 'sideHiding' && !isSideHidden.value && !sideHideBusy) {
    if (isLocked.value || !canActNow()) {
      canvasRef.value?.getMachine()?.forceState('idle', 'system');
      return;
    }
    void enterSideHide(undefined, reason === 'random' ? 'autonomous' : 'debug');
  } else if (
    prev === 'sideHiding' &&
    payload.current !== 'dragging' &&
    isSideHidden.value &&
    reason === 'debug'
  ) {
    if (isLocked.value) {
      canvasRef.value?.getMachine()?.forceState('sideHiding', 'system');
      return;
    }
    const targetAfterReveal = payload.current;
    if (targetAfterReveal === 'walking') {
      awaitingRevealForWalk = true;
    }
    void window.xxl
      .setSideHide({ action: 'reveal', animate: true })
      .then((next) => {
        sideHideState.value = next;
        const machine = canvasRef.value?.getMachine();
        if (!machine) return;
        if (next.mode !== 'none') {
          machine.forceState('sideHiding', 'system');
          return;
        }
        if (targetAfterReveal === 'walking' && machine.getState() === 'walking') {
          if (!walkController?.start()) {
            machine.forceState('idle', 'system');
          }
        }
      })
      .catch(() => {
        if (targetAfterReveal === 'walking') {
          const machine = canvasRef.value?.getMachine();
          if (machine?.getState() === 'walking') {
            machine.forceState('idle', 'system');
          }
        }
      });
  }

  if (payload.current === 'walking' && !awaitingRevealForWalk && !walkController?.isWalking()) {
    if (!walkController?.start()) {
      canvasRef.value?.getMachine()?.forceState('idle', 'system');
      return;
    }
  }

  if (reason === 'drag-start') {
    // 拖动全程静音且保留 onDragChange 立即弹出的被抓台词气泡，绝不覆盖隐藏
    return;
  }
  if (reason === 'user' || reason === 'debug') {
    hideDialogue();
  }

  const isDirect = reason === 'user' || reason === 'debug' || reason === 'chain';
  const maybeSpeak = (state: PetState, chance: number, playNotification = false): void => {
    if (isDirect || Math.random() < chance) {
      showDialogueForState(state, {
        ignoreCooldownIfEmpty: isDirect,
        playNotification,
      });
    }
  };

  switch (payload.current) {
    case 'dragging':
      showDialogueForState('dragging', {
        ignoreCooldownIfEmpty: true,
        silent: true,
        allowDuringDrag: true,
      });
      break;
    case 'observing':
      // 用户单击已在 handlePetClick 播放单声温润 click，避免 click + pop + notification 叠响
      if (reason !== 'user') sound.play('pop');
      maybeSpeak('observing', 0.65, false);
      break;
    case 'happy':
      sound.play('pop');
      maybeSpeak('happy', 1.0, false);
      break;
    case 'peeking':
      sound.play('peek');
      maybeSpeak('peeking', 0.6, false);
      break;
    case 'sideHiding':
      sound.play('peek');
      maybeSpeak('sideHiding', 0.6, false);
      break;
    case 'walking':
      if (reason !== 'user') sound.play('peek');
      maybeSpeak('walking', 0.55, false);
      break;
    case 'listeningMusic':
      sound.play('headphones');
      maybeSpeak('listeningMusic', 0.68, false);
      break;
    case 'typing':
      // 实时敲键盘联动：不再播放循环假键盘音（不干扰用户真实敲键声），低频尊重冷却轻弹一句
      if (reason !== 'debug' && Math.random() < 0.25) {
        showDialogueForState('typing', {
          ignoreCooldownIfEmpty: false,
          playNotification: false,
        });
      }
      break;
    case 'thinking':
      maybeSpeak('thinking', 0.65, reason !== 'user');
      break;
    case 'stretching':
      if (reason !== 'user') sound.play('pop');
      maybeSpeak('stretching', 0.8, false);
      break;
    case 'yawning':
      sound.play('yawn');
      maybeSpeak('yawning', 0.7, false);
      break;
    case 'sleeping':
      maybeSpeak('sleeping', 0.55, false);
      break;
  }
}

function onThinkingIdea(): void {
  if (petState.value !== 'thinking') return;
  sound.play('pop');
  showDialogueForState('thinking', {
    ignoreCooldownIfEmpty: true,
    playNotification: false,
  });
}

// ---- 单击节流 + 连击摸头彩蛋 + 单声温润音效 + 拖拽绑定 -----------------

function handlePetClick(): void {
  clickCount.value += 1;
  behaviorScheduler?.notifyUserInteraction();
  canvasRef.value?.triggerClickBounce();

  const machine = canvasRef.value?.getMachine();
  if (!machine || !canActNow()) return;

  // 1. 侧边/顶部倒挂探头中单击：平滑滑回桌面（仅一声柔和点击音）
  if (isSideHidden.value) {
    sound.play('click');
    void revealFromSideHide('observing', 'user');
    return;
  }

  // 2. 行走中单击：立刻停步注视用户
  if (petState.value === 'walking') {
    walkController?.stop(true);
    walkDirection.value = null;
    sound.play('click');
    machine.forceState('observing', 'user');
    return;
  }

  // 3. 深睡打盹中单击：惊醒并弹台词
  if (petState.value === 'sleeping') {
    sound.play('click');
    machine.forceState('observing', 'user');
    showDialogueForState('sleeping', {
      ignoreCooldownIfEmpty: true,
      playNotification: false,
    });
    return;
  }

  const now = Date.now();
  recentClickAts = recentClickAts.filter((ts) => now - ts <= DOUBLE_CLICK_WINDOW_MS);
  recentClickAts.push(now);

  // 4. 2 秒内连击 >= 2 次：触发开心摸头彩蛋（仅由 onStateChange 播放一次柔和 pop，不叠响）
  if (recentClickAts.length >= 2 && petState.value !== 'happy') {
    lastClickHandledAt = now;
    recentClickAts = [];
    machine.forceState('happy', 'user');
    return;
  }

  // 5. 常规单击：播放单声温润 click，1.2s 节流避免动作反复重启
  sound.play('click');
  if (now - lastClickHandledAt < CLICK_THROTTLE_MS) return;
  lastClickHandledAt = now;

  if (petState.value === 'observing') {
    showDialogueForState('observing', {
      ignoreCooldownIfEmpty: true,
      playNotification: false,
    });
    return;
  }
  machine.forceState('observing', 'user');
}

useWindowDrag(() => petRef.value, {
  onClick: handlePetClick,
  isLocked: () => isLocked.value,
  onDragChange: (v) => {
    isDragging.value = v;
    behaviorScheduler?.notifyUserInteraction();
    if (v) {
      clearSideHideRetreatTimer();
      clearActionBarHideTimer();
      actionBarHoverOpen.value = false;
      behaviorScheduler?.cancelAutoRevealFromSideHide();
      walkController?.stop(false);
      walkDirection.value = null;
      // 拖动全程完全静音：立即停掉打字/听歌/打哈欠等长音效，不播 drag-start，并静音弹出被抓台词
      sound.stop(120);
      showDraggingDialogue();
    } else {
      // 松手全程静音（不播 drag-drop）；被抓气泡柔和停留约 1s 后自然收起
      // 按快照比对旧台词对象：即使松手后立即切入 sideHiding 且未弹出新台词，也能准时回收旧拖动气泡
      clearDragDialogueTimers();
      if (dialogueVisible.value) {
        clearDialogueTimer();
        const droppedDialogue = currentDialogue.value;
        dragDropHideTimer = setTimeout(() => {
          dragDropHideTimer = null;
          if (!isDragging.value && currentDialogue.value === droppedDialogue) {
            hideDialogue();
          }
        }, DRAG_DROP_BUBBLE_LINGER_MS);
      }
    }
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

let unsubConfig: (() => void) | null = null;
let unsubPos: (() => void) | null = null;
let unsubPower: (() => void) | null = null;
let unsubFullscreen: (() => void) | null = null;
let unsubSideHide: (() => void) | null = null;
let unsubTrayAction: (() => void) | null = null;
let unsubKeyboard: (() => void) | null = null;

onMounted(async () => {
  if (viewMode === 'settings') return;
  try {
    const ping = await window.xxl.ping();
    if (!ping.pong) throw new Error('ping failed');
    version.value = await window.xxl.getVersion();
    await refreshConfig();
    window.addEventListener('wheel', onWheel, { passive: true });

    try {
      const initialSideHide = await window.xxl.getSideHide();
      await applySideHideStateFromMain(initialSideHide);
    } catch (err) {
      console.warn('[XXL] getSideHide unavailable:', err);
    }

    walkController = new WalkController({
      getConfig: () => config.value,
      canContinue: () => canActNow() && !isLocked.value && !isSideHidden.value,
      onDirectionChange: (dir) => {
        walkDirection.value = dir;
      },
      onRequestSideHide: (side) => {
        void enterSideHide(side, 'autonomous');
      },
      onFinish: (reason) => {
        walkDirection.value = null;
        const machine = canvasRef.value?.getMachine();
        if (reason !== 'side-hide' && machine?.getState() === 'walking') {
          machine.forceState('idle', 'timeout');
        }
      },
    });

    unsubConfig = window.xxl.onConfigChanged((next) => {
      config.value = next;
      behaviorScheduler?.onConfigUpdated(next);
      if (next.window.locked && walkController?.isWalking()) {
        walkController.stop(true);
        walkDirection.value = null;
        canvasRef.value?.getMachine()?.forceState('idle', 'system');
      }
      if (!next.settings.keyboardFollow && canvasRef.value?.getMachine()?.getState() === 'typing') {
        canvasRef.value?.getMachine()?.forceState('idle', 'system');
      }
    });

    unsubPos = window.xxl.onPositionUpdate((payload) => {
      if (payload.dragging) {
        livePosition.value = { x: payload.x, y: payload.y, displayId: payload.displayId };
      } else {
        livePosition.value = null;
      }
    });

    unsubPower = window.xxl.onPowerEvent((type) => {
      if (type === 'lock' || type === 'suspend') {
        walkController?.stop(false);
        walkDirection.value = null;
        const machine = canvasRef.value?.getMachine();
        if (machine?.getState() === 'walking') {
          machine.forceState('idle', 'system');
        }
        sound.stop(100);
        hideDialogue();
      }
    });

    unsubFullscreen = window.xxl.onFullscreenChanged((active) => {
      isFullscreenHidden.value = active;
      if (active) {
        walkController?.stop(false);
        walkDirection.value = null;
        const machine = canvasRef.value?.getMachine();
        if (machine?.getState() === 'walking') {
          machine.forceState('idle', 'system');
        }
        sound.stop(120);
        hideDialogue();
      }
    });

    unsubSideHide = window.xxl.onSideHideChanged((next) => {
      void applySideHideStateFromMain(next);
    });

    unsubKeyboard = window.xxl.onKeyboardInput((ev) => {
      handleKeyboardInput(ev, false);
    });

    unsubTrayAction = window.xxl.onTrayAction((action: TrayAction, state?: PetState) => {
      if (action === 'trigger-state' && state) {
        behaviorScheduler?.notifyUserInteraction();
        triggerStateFromExternal(state, 'user');
      } else if (action === 'reset-position') {
        walkController?.stop(false);
        walkDirection.value = null;
        const machine = canvasRef.value?.getMachine();
        if (machine?.getState() === 'walking') {
          machine.forceState('idle', 'system');
        }
        hideDialogue();
      }
    });

    await dialogueStore.load();
    behaviorScheduler = new AutonomousBehaviorScheduler({
      getConfig: () => config.value,
      getMachine: () => canvasRef.value?.getMachine() ?? null,
      canAct: canActNow,
      isSideHidden: () => isSideHidden.value,
      onTriggerAutonomousState: (picked) => {
        triggerStateFromExternal(picked, 'random');
      },
      onTriggerIdleDialogue: () => {
        showDialogueForState('idle', { playNotification: true });
      },
      onAutoRevealSideHide: () => {
        void revealFromSideHide('idle', 'timeout');
      },
    });
    attachDebugInfoProvider();
    if (canActNow()) {
      behaviorScheduler.start();
    }
  } catch (err) {
    console.error('[XXL] init failed', err);
  }
});

watch(actionBarVisible, (visible) => {
  if (!visible) {
    isOverActionBar.value = false;
    // 悬浮条隐藏后下一帧立即重检光标穿透，防止空透明区阻塞下层窗口
    requestAnimationFrame(() => canvasRef.value?.recheckPointer());
  }
});

watch(
  () =>
    [
      isPaused.value,
      isSuspended.value,
      isHidden.value,
      isFullscreenHidden.value,
      isDragging.value,
    ] as const,
  ([p, s, h, fs, d]) => {
    if (p || s || h || fs || d) {
      // 仅系统暂停/挂起/隐藏/全屏时立即清空气泡；拖动中保持“又被抓到了！”等静默气泡可见
      if (p || s || h || fs) hideDialogue();
      sound.stop(120);
      clearActionBarHideTimer();
      actionBarHoverOpen.value = false;
      if (walkController?.isWalking()) {
        walkController.stop(!d && !fs);
        walkDirection.value = null;
      }
      if (!d) {
        const machine = canvasRef.value?.getMachine();
        if (machine?.getState() === 'walking' || machine?.getState() === 'typing') {
          machine.forceState('idle', 'system');
        }
      }
      behaviorScheduler?.stop();
    } else {
      behaviorScheduler?.start();
    }
  },
);

onBeforeUnmount(() => {
  window.removeEventListener('wheel', onWheel);
  clearDialogueTimer();
  clearDragDialogueTimers();
  clearSideHideRetreatTimer();
  clearActionBarHideTimer();
  walkController?.stop(false);
  walkController = null;
  behaviorScheduler?.stop();
  behaviorScheduler = null;
  unsubConfig?.();
  unsubPos?.();
  unsubPower?.();
  unsubFullscreen?.();
  unsubSideHide?.();
  unsubTrayAction?.();
  unsubKeyboard?.();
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

.pet-stage {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 0;
  background: transparent;
  border: none;
  cursor: default;
  touch-action: none;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
}

.pet-canvas-slot {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  width: 100%;
  height: 100%;
}

.bubble-slot {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 110;
  transition: top 0.18s ease;
}

.bubble-slot.below-pinned-bar {
  top: 74px;
}

.pet-stage.is-over {
  cursor: grab;
}

.pet-stage.is-side-hidden.is-over {
  cursor: pointer;
}

.pet-stage.dragging {
  cursor: grabbing;
}

.pet-stage.locked {
  cursor: not-allowed;
}

.pet-stage.paused {
  filter: grayscale(0.6) brightness(0.78);
}

.pet-stage.muted {
  opacity: 0.92;
}

.mini-badges {
  position: absolute;
  bottom: 6px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 4px;
  pointer-events: none;
  opacity: 0.72;
  transition: opacity 0.2s ease;
}

.pet-stage.is-over .mini-badges {
  opacity: 1;
}

.debug-overlay {
  position: absolute;
  bottom: 4px;
  left: 50%;
  transform: translateX(-50%);
  opacity: 0;
  transition: opacity 0.2s ease;
  pointer-events: none;
  background: rgba(15, 23, 42, 0.72);
  padding: 4px 8px;
  border-radius: 6px;
  white-space: nowrap;
}

.pet-stage.is-over .debug-overlay {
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
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 9px;
  font-family: 'PingFang SC', 'Microsoft YaHei', 'Consolas', sans-serif;
  letter-spacing: 0.3px;
  color: #fff;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28);
}

.badge-pause { background: rgba(100, 116, 139, 0.85); }
.badge-mute { background: rgba(71, 85, 105, 0.85); }
.badge-lock { background: rgba(217, 119, 6, 0.88); }
.badge-suspend { background: rgba(220, 38, 38, 0.85); }

.status {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.9);
  text-align: center;
}

.debug {
  font-size: 10px;
  color: rgba(226, 232, 240, 0.78);
  text-align: center;
  line-height: 1.35;
  font-family: 'Consolas', 'Cascadia Code', 'Courier New', monospace;
}

.debug .hint {
  margin-top: 2px;
  color: rgba(180, 220, 255, 0.8);
  font-size: 9px;
}
</style>

<template>
  <div class="debug-panel" :class="{ collapsed }" data-pet-interactive="1">
    <div class="header" @click="collapsed = !collapsed">
      <span class="dot" :class="stateClass"></span>
      <span class="title">XXL Debug</span>
      <span class="state-label">{{ currentState }}</span>
      <span class="chevron">{{ collapsed ? '▸' : '▾' }}</span>
    </div>

    <div v-if="!collapsed" class="body">
      <div class="debug-hint">仅 ?debug=1 显示 · 日常切态请用头顶悬浮条</div>

      <section class="section">
        <div class="section-title">Adapter</div>
        <div class="adapter-line">
          <span class="tag" :class="'tag-' + (adapterKind ?? 'unknown')">
            {{ adapterKind ?? '...' }}
          </span>
          <span v-if="adapterReason" class="reason">{{ adapterReason }}</span>
        </div>
      </section>

      <section v-if="pose" class="section">
        <div class="section-title">Pose (continuous)</div>
        <div class="pose-grid mono">
          <span>x {{ pose.offsetX.toFixed(1) }}</span>
          <span>y {{ pose.offsetY.toFixed(1) }}</span>
          <span>rot {{ pose.rotationDeg.toFixed(1) }}°</span>
          <span>scale {{ pose.scaleX.toFixed(3) }} / {{ pose.scaleY.toFixed(3) }}</span>
        </div>
      </section>

      <section class="section">
        <div class="section-title">States ({{ ALL_PET_STATES.length }})</div>
        <div class="grid">
          <button
            v-for="s in ALL_PET_STATES"
            :key="s"
            class="btn"
            :class="{ active: currentState === s }"
            @click="triggerState(s)"
          >
            {{ s }}
          </button>
        </div>
      </section>

      <section class="section">
        <div class="section-title">Side / Top Hide &amp; Walk</div>
        <div class="side-meta mono" v-if="sideHide">
          <span>side: {{ sideHide.side ?? 'none' }}</span>
          <span>mode: {{ sideHide.mode }}</span>
          <span>
            clip: {{ sideHide.clipMode }}({{ sideHide.clipOffsetPx }},{{
              sideHide.clipOffsetYPx ?? 0
            }})
          </span>
        </div>
        <div class="grid grid-5">
          <button class="btn" @click="runSideHide('enter', 'left')">hide L</button>
          <button class="btn" @click="runSideHide('enter', 'right')">hide R</button>
          <button class="btn" @click="runSideHide('enter', 'top')">hide T</button>
          <button class="btn" @click="runSideHide('peek')">peek</button>
          <button class="btn" @click="runSideHide('reveal')">reveal</button>
        </div>
        <div class="walk-row">
          <button
            class="btn btn-wide"
            :class="{ active: walking || currentState === 'walking' }"
            @click="runWalkToggle"
          >
            {{ walking || currentState === 'walking' ? 'Stop Walking' : 'Start Walking' }}
          </button>
          <button class="btn" @click="runSideHide('toggle')">toggle hide</button>
        </div>
        <div class="walk-row">
          <button
            class="btn btn-wide"
            :disabled="!onSimulateKey || simulatingKeys"
            :title="onSimulateKey ? '按节奏触发 X / X / L / Enter 模拟敲键' : '未接入键盘模拟回调'"
            @click="runSimulateKeySequence"
          >
            {{ simulatingKeys ? '模拟敲键中…' : '模拟敲键 (X/X/L/↵)' }}
          </button>
        </div>
      </section>

      <section v-if="cooldownEntries.length > 0 || schedulerSummary" class="section">
        <div class="section-title">Cooldowns &amp; Scheduler</div>
        <div v-if="schedulerSummary" class="scheduler-line mono">{{ schedulerSummary }}</div>
        <div v-if="cooldownEntries.length > 0" class="cooldown-list mono">
          <span v-for="cd in cooldownEntries" :key="cd.state" class="cd-chip">
            {{ cd.state }} {{ cd.sec }}s
          </span>
        </div>
      </section>

      <section class="section">
        <div class="section-title">Expression</div>
        <div class="grid">
          <button
            v-for="e in EXPRESSIONS"
            :key="e"
            class="btn"
            @click="triggerExpression(e)"
          >
            {{ e }}
          </button>
        </div>
      </section>

      <section class="section">
        <div class="section-title">Accessory</div>
        <div class="row">
          <label class="chk">
            <input
              type="checkbox"
              :checked="accGlasses"
              @change="toggleAccessory('glasses', $event)"
            />
            glasses
          </label>
          <label class="chk">
            <input
              type="checkbox"
              :checked="accHeadphone"
              @change="toggleAccessory('headphone', $event)"
            />
            headphone
          </label>
          <label class="chk">
            <input
              type="checkbox"
              :checked="accLaptop"
              @change="toggleAccessory('laptop', $event)"
            />
            laptop
          </label>
        </div>
      </section>

      <section class="section">
        <div class="section-title">History</div>
        <ul class="history">
          <li v-for="(h, i) in recentHistory" :key="i">
            <span class="mono">{{ formatTime(h.at) }}</span>
            <span class="mono">{{ h.from }} → {{ h.to }}</span>
            <span class="reason">{{ h.reason }}</span>
          </li>
          <li v-if="recentHistory.length === 0" class="empty">no transitions yet</li>
        </ul>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import {
  PET_STATES,
  type KeyboardInputEvent,
  type PetState,
  type SideHideEdge,
  type SideHideState,
} from '@shared/types/index.js';
import type { StateChange, PetStateMachine } from '../state/pet-state-machine';
import type { SpritePose } from '../anim/pose-controller';
import type { ModelAdapter, ExpressionName, AccessoryName } from '../live2d/model-adapter';

interface CooldownEntry {
  state: string;
  sec: string;
}

const props = defineProps<{
  currentState: PetState;
  history: StateChange[];
  adapterKind: 'sprite' | 'live2d' | 'mock' | null;
  adapterReason?: string;
  pose?: SpritePose;
  sideHide?: SideHideState | null;
  walking?: boolean;
  getMachine: () => PetStateMachine | null;
  getAdapter: () => ModelAdapter | null;
  onSideHideAction?: (
    action: 'enter' | 'peek' | 'reveal' | 'toggle',
    side?: SideHideEdge,
  ) => void;
  onWalkToggle?: () => void;
  onSimulateKey?: (ev: KeyboardInputEvent) => void;
}>();

const ALL_PET_STATES: readonly PetState[] = PET_STATES;

const collapsed = ref(false);
const accGlasses = ref(true);
const accHeadphone = ref(false);
const accLaptop = ref(false);
const cooldownEntries = ref<CooldownEntry[]>([]);
const schedulerSummary = ref('');
const simulatingKeys = ref(false);

let pollTimer: ReturnType<typeof setInterval> | null = null;
const simTimers: ReturnType<typeof setTimeout>[] = [];

const EXPRESSIONS: ExpressionName[] = [
  'default',
  'happy',
  'sleepy',
  'startled',
  'typing',
  'dragging',
];

const recentHistory = computed(() => props.history.slice(-6).reverse());
const stateClass = computed(() => `state-${props.currentState}`);

function triggerState(s: PetState): void {
  const machine = props.getMachine();
  if (!machine) return;
  (machine.forceState as (target: PetState, reason: 'debug') => boolean)(s, 'debug');
}

function runSideHide(
  action: 'enter' | 'peek' | 'reveal' | 'toggle',
  side?: SideHideEdge,
): void {
  if (props.onSideHideAction) {
    props.onSideHideAction(action, side);
    return;
  }
  void window.xxl.setSideHide({ action, side });
}

function runWalkToggle(): void {
  if (props.onWalkToggle) {
    props.onWalkToggle();
    return;
  }
  const machine = props.getMachine();
  if (!machine) return;
  const next: PetState = props.walking || props.currentState === 'walking' ? 'idle' : 'walking';
  (machine.forceState as (target: PetState, reason: 'debug') => boolean)(next, 'debug');
}

function clearSimTimers(): void {
  while (simTimers.length > 0) {
    const t = simTimers.pop();
    if (t !== undefined) clearTimeout(t);
  }
  simulatingKeys.value = false;
}

function runSimulateKeySequence(): void {
  const cb = props.onSimulateKey;
  if (!cb) return;
  clearSimTimers();
  simulatingKeys.value = true;

  const sequence: Array<Omit<KeyboardInputEvent, 'ts'> & { delayMs: number }> = [
    { key: 'X', code: 'KeyX', hand: 'left', row: 3, colNorm: 0.22, delayMs: 0 },
    { key: 'X', code: 'KeyX', hand: 'left', row: 3, colNorm: 0.22, delayMs: 170 },
    { key: 'L', code: 'KeyL', hand: 'right', row: 2, colNorm: 0.78, delayMs: 340 },
    { key: '↵', code: 'Enter', hand: 'right', row: 2, colNorm: 0.94, delayMs: 520 },
  ];

  for (const step of sequence) {
    const timer = setTimeout(() => {
      cb({
        key: step.key,
        code: step.code,
        hand: step.hand,
        row: step.row,
        colNorm: step.colNorm,
        ts: Date.now(),
      });
    }, step.delayMs);
    simTimers.push(timer);
  }

  const endTimer = setTimeout(() => {
    simulatingKeys.value = false;
  }, 700);
  simTimers.push(endTimer);
}

function triggerExpression(e: ExpressionName): void {
  const adapter = props.getAdapter();
  adapter?.setExpression(e);
}

function toggleAccessory(name: AccessoryName, ev: Event): void {
  const target = ev.target as HTMLInputElement;
  const visible = target.checked;
  const adapter = props.getAdapter();
  adapter?.setAccessoryVisible(name, visible);
  if (name === 'glasses') accGlasses.value = visible;
  if (name === 'headphone') accHeadphone.value = visible;
  if (name === 'laptop') accLaptop.value = visible;
}

function pollMachineDebugInfo(): void {
  if (collapsed.value) return;
  const machine = props.getMachine() as (PetStateMachine & Record<string, unknown>) | null;
  if (!machine) {
    cooldownEntries.value = [];
    schedulerSummary.value = '';
    return;
  }

  const nextCooldowns: CooldownEntry[] = [];
  const rawCooldowns =
    typeof machine.getCooldowns === 'function'
      ? (machine.getCooldowns as () => unknown)()
      : typeof machine.getCooldownSnapshot === 'function'
        ? (machine.getCooldownSnapshot as () => unknown)()
        : null;

  if (rawCooldowns instanceof Map) {
    for (const [k, v] of rawCooldowns.entries()) {
      if (typeof v === 'number' && v > 0) {
        nextCooldowns.push({ state: String(k), sec: (v / 1000).toFixed(1) });
      }
    }
  } else if (rawCooldowns && typeof rawCooldowns === 'object') {
    for (const [k, v] of Object.entries(rawCooldowns as Record<string, unknown>)) {
      if (typeof v === 'number' && v > 0) {
        nextCooldowns.push({ state: k, sec: (v / 1000).toFixed(1) });
      }
    }
  } else if (typeof machine.getRemainingCooldown === 'function') {
    const fn = machine.getRemainingCooldown as (s: PetState) => number;
    for (const s of ALL_PET_STATES) {
      const ms = fn.call(machine, s);
      if (typeof ms === 'number' && ms > 0) {
        nextCooldowns.push({ state: s, sec: (ms / 1000).toFixed(1) });
      }
    }
  }
  cooldownEntries.value = nextCooldowns;

  const debugInfo =
    typeof machine.getDebugInfo === 'function'
      ? (machine.getDebugInfo as () => Record<string, unknown>)()
      : null;

  if (debugInfo && typeof debugInfo === 'object') {
    const parts: string[] = [];
    if (typeof debugInfo.paused === 'boolean' && debugInfo.paused) parts.push('paused');
    if (typeof debugInfo.nextRandomInMs === 'number' && debugInfo.nextRandomInMs >= 0) {
      parts.push(`next ${(debugInfo.nextRandomInMs / 1000).toFixed(0)}s`);
    }
    if (Array.isArray(debugInfo.recentRandom) && debugInfo.recentRandom.length > 0) {
      parts.push(`recent: ${debugInfo.recentRandom.join(',')}`);
    }
    if (typeof debugInfo.lastRandom === 'string' && !debugInfo.recentRandom) {
      parts.push(`last: ${debugInfo.lastRandom}`);
    }
    schedulerSummary.value = parts.join(' · ');
  } else {
    schedulerSummary.value = machine.isPaused() ? 'machine paused' : '';
  }
}

function formatTime(t: number): string {
  const d = new Date(t);
  const pad = (n: number): string => n.toString().padStart(2, '0');
  return `${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

onMounted(() => {
  pollMachineDebugInfo();
  pollTimer = setInterval(pollMachineDebugInfo, 500);
});

onBeforeUnmount(() => {
  clearSimTimers();
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
});
</script>

<style scoped>
.debug-panel {
  position: fixed;
  top: 8px;
  left: 8px;
  min-width: 248px;
  max-width: 320px;
  background: rgba(15, 20, 32, 0.94);
  color: #dfe6f0;
  border: 1px solid rgba(120, 180, 255, 0.3);
  border-radius: 8px;
  font-family: 'Consolas', 'Cascadia Code', 'Courier New', monospace;
  font-size: 11px;
  z-index: 9999;
  pointer-events: auto;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.5);
  user-select: none;
}

.debug-panel.collapsed {
  min-width: 0;
}

.header {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  cursor: pointer;
  border-bottom: 1px solid rgba(120, 180, 255, 0.15);
}

.debug-panel.collapsed .header {
  border-bottom: none;
}

.debug-hint {
  margin-bottom: 8px;
  padding: 3px 6px;
  border-radius: 4px;
  background: rgba(56, 189, 248, 0.12);
  color: #93c5fd;
  font-size: 9.5px;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #5ba4e5;
  flex-shrink: 0;
}

.dot.state-idle { background: #5ba4e5; }
.dot.state-observing { background: #7dd3fc; }
.dot.state-peeking { background: #a78bfa; }
.dot.state-listeningMusic { background: #ec4899; }
.dot.state-yawning { background: #94a3b8; }
.dot.state-dragging { background: #f59e0b; }
.dot.state-typing { background: #22c55e; }
.dot.state-walking { background: #14b8a6; }
.dot.state-sideHiding { background: #818cf8; }
.dot.state-sleeping { background: #64748b; }
.dot.state-thinking { background: #38bdf8; }
.dot.state-happy { background: #facc15; }
.dot.state-stretching { background: #fb923c; }

.title {
  font-weight: 700;
  color: #f0f6ff;
  flex: 1 1 auto;
}

.state-label {
  color: #94a3b8;
  font-size: 10px;
}

.chevron {
  color: #64748b;
}

.body {
  padding: 8px;
  max-height: 440px;
  overflow-y: auto;
}

.section {
  margin-bottom: 10px;
}

.section:last-child {
  margin-bottom: 0;
}

.section-title {
  font-size: 9px;
  text-transform: uppercase;
  letter-spacing: 1px;
  color: #64748b;
  margin-bottom: 4px;
}

.adapter-line {
  display: flex;
  gap: 6px;
  align-items: center;
  flex-wrap: wrap;
}

.tag {
  padding: 2px 6px;
  border-radius: 3px;
  font-size: 10px;
  font-weight: 700;
}

.tag-sprite {
  background: rgba(56, 189, 248, 0.24);
  color: #7dd3fc;
}

.tag-mock {
  background: rgba(255, 120, 80, 0.25);
  color: #fdba74;
}

.tag-live2d {
  background: rgba(80, 200, 120, 0.25);
  color: #86efac;
}

.tag-unknown {
  background: rgba(100, 116, 139, 0.3);
  color: #94a3b8;
}

.reason {
  color: #64748b;
  font-size: 10px;
}

.grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
}

.grid-5 {
  grid-template-columns: repeat(5, 1fr);
}

.pose-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 2px 8px;
  font-size: 10px;
}

.side-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  font-size: 10px;
  margin-bottom: 5px;
}

.walk-row {
  display: flex;
  gap: 4px;
  margin-top: 4px;
}

.btn-wide {
  flex: 1 1 auto;
}

.scheduler-line {
  font-size: 10px;
  margin-bottom: 4px;
}

.cooldown-list {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.cd-chip {
  padding: 1px 5px;
  border-radius: 3px;
  background: rgba(148, 163, 184, 0.16);
  color: #bae6fd;
  font-size: 9.5px;
}

.btn {
  padding: 4px 5px;
  background: rgba(60, 80, 120, 0.5);
  color: #dfe6f0;
  border: 1px solid transparent;
  border-radius: 3px;
  cursor: pointer;
  font-family: inherit;
  font-size: 10px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: background 0.1s, border-color 0.1s;
}

.btn:hover {
  background: rgba(80, 120, 180, 0.7);
}

.btn.active {
  border-color: #5ba4e5;
  background: rgba(91, 164, 229, 0.35);
  color: #fff;
}

.btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.chk {
  display: flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
  font-size: 10px;
}

.chk input {
  margin: 0;
  cursor: pointer;
}

.history {
  list-style: none;
  padding: 0;
  margin: 0;
  max-height: 100px;
  overflow-y: auto;
}

.history li {
  display: flex;
  gap: 6px;
  font-size: 10px;
  padding: 2px 0;
  border-bottom: 1px dashed rgba(120, 180, 255, 0.1);
}

.history li:last-child {
  border-bottom: none;
}

.history .empty {
  color: #64748b;
  border: none;
  justify-content: center;
}

.mono {
  color: #cbd5e1;
}
</style>

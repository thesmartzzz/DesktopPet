<template>
  <div class="debug-panel" :class="{ collapsed }" data-pet-interactive>
    <div class="header" @click="collapsed = !collapsed">
      <span class="dot" :class="stateClass"></span>
      <span class="title">XXL Debug</span>
      <span class="state-label">{{ currentState }}</span>
      <span class="chevron">{{ collapsed ? '▸' : '▾' }}</span>
    </div>

    <div v-if="!collapsed" class="body">
      <section class="section">
        <div class="section-title">Adapter</div>
        <div class="adapter-line">
          <span class="tag" :class="'tag-' + (adapterKind ?? 'unknown')">{{ adapterKind ?? '...' }}</span>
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
        <div class="section-title">States</div>
        <div class="grid">
          <button
            v-for="s in ALL_STATES"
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
            <input type="checkbox" :checked="accGlasses" @change="toggleAccessory('glasses', $event)" />
            glasses
          </label>
          <label class="chk">
            <input type="checkbox" :checked="accHeadphone" @change="toggleAccessory('headphone', $event)" />
            headphone
          </label>
          <label class="chk">
            <input type="checkbox" :checked="accLaptop" @change="toggleAccessory('laptop', $event)" />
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
import { ref, computed } from 'vue';
import {
  ALL_STATES,
  type PetState,
  type StateChange,
  type PetStateMachine,
} from '../state/pet-state-machine';
import type { SpritePose } from '../anim/pose-controller';
import type { ModelAdapter, ExpressionName, AccessoryName } from '../live2d/model-adapter';

const props = defineProps<{
  currentState: PetState;
  history: StateChange[];
  adapterKind: 'sprite' | 'live2d' | 'mock' | null;
  adapterReason?: string;
  pose?: SpritePose;
  getMachine: () => PetStateMachine | null;
  getAdapter: () => ModelAdapter | null;
}>();

const collapsed = ref(false);
const accGlasses = ref(true);
const accHeadphone = ref(false);
const accLaptop = ref(false);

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
  machine.forceState(s, 'debug');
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

function formatTime(t: number): string {
  const d = new Date(t);
  const pad = (n: number): string => n.toString().padStart(2, '0');
  return `${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
</script>

<style scoped>
.debug-panel {
  position: fixed;
  top: 8px;
  left: 8px;
  min-width: 240px;
  max-width: 300px;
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
  max-height: 480px;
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

.pose-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 2px 8px;
  font-size: 10px;
}

.btn {
  padding: 4px 6px;
  background: rgba(60, 80, 120, 0.5);
  color: #dfe6f0;
  border: 1px solid transparent;
  border-radius: 3px;
  cursor: pointer;
  font-family: inherit;
  font-size: 10px;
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

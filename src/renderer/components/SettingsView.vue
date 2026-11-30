<template>
  <div class="settings-view" @keydown.passive="markUserScroll">
    <header class="header">
      <div class="header-main">
        <div class="title-row">
          <h1>XXL 设置</h1>
          <span class="version">v{{ version }}</span>
        </div>
        <p class="subtitle">所有修改即时生效 · 完全离线运行</p>
      </div>
    </header>

    <Transition name="toast-fade">
      <div v-if="toastMessage" class="toast" role="status">{{ toastMessage }}</div>
    </Transition>

    <div v-if="!config" class="loading">正在读取配置……</div>

    <div v-else class="scroll-shell">
      <div
        ref="scrollBodyRef"
        class="settings-body"
        @scroll.passive="onBodyScroll"
        @wheel.passive="markUserScroll"
      >
        <div ref="scrollContentRef" class="settings-content">
          <!-- 分区 1：基础窗口 -->
          <section class="card">
            <div class="card-header">
              <h2>基础窗口</h2>
            </div>
            <div class="control-list">
              <label class="toggle-row">
                <div class="row-text">
                  <span class="row-title">始终置顶</span>
                  <span class="row-desc">让 XXL 保持在其他常规窗口之上</span>
                </div>
                <input
                  class="switch"
                  type="checkbox"
                  :checked="config.settings.alwaysOnTop"
                  @change="setSettingBool('alwaysOnTop', $event)"
                />
              </label>

              <label class="toggle-row">
                <div class="row-text">
                  <span class="row-title">边缘吸附</span>
                  <span class="row-desc">拖动靠近屏幕边缘时自动贴合对齐</span>
                </div>
                <input
                  class="switch"
                  type="checkbox"
                  :checked="config.settings.edgeSnap"
                  @change="setSettingBool('edgeSnap', $event)"
                />
              </label>

              <label class="toggle-row">
                <div class="row-text">
                  <span class="row-title">贴边缘自动探头隐藏</span>
                  <span class="row-desc">左/右/顶贴边时收起身体，探出约 2/3 个头</span>
                </div>
                <input
                  class="switch"
                  type="checkbox"
                  :checked="config.settings.sideHideOnEdge"
                  @change="setSettingBool('sideHideOnEdge', $event)"
                />
              </label>

              <label class="toggle-row">
                <div class="row-text">
                  <span class="row-title">全屏自动隐藏</span>
                  <span class="row-desc">前台进入全屏视频或游戏时自动隐藏，退出后恢复</span>
                </div>
                <input
                  class="switch"
                  type="checkbox"
                  :checked="config.settings.autoHideFullscreen"
                  @change="setSettingBool('autoHideFullscreen', $event)"
                />
              </label>

              <label class="toggle-row">
                <div class="row-text">
                  <span class="row-title">锁定位置</span>
                  <span class="row-desc">禁止拖拽、行走及侧边/顶部隐藏位移</span>
                </div>
                <input
                  class="switch"
                  type="checkbox"
                  :checked="config.window.locked"
                  @change="onToggleLocked($event)"
                />
              </label>
            </div>
          </section>

          <!-- 分区 2：行为与互动 -->
          <section class="card">
            <div class="card-header">
              <h2>行为与互动</h2>
            </div>
            <div class="control-list">
              <label class="toggle-row">
                <div class="row-text">
                  <span class="row-title">鼠标眼球追踪</span>
                  <span class="row-desc">角色眼神与微倾姿态跟随鼠标方向</span>
                </div>
                <input
                  class="switch"
                  type="checkbox"
                  :checked="config.settings.eyeTracking"
                  @change="setSettingBool('eyeTracking', $event)"
                />
              </label>

              <label class="toggle-row">
                <div class="row-text">
                  <span class="row-title">键盘实时联动</span>
                  <span class="row-desc">本机敲键盘时自动弹出键盘、同步双手敲击并实时显示字母（纯本地不记录）</span>
                </div>
                <input
                  class="switch"
                  type="checkbox"
                  :checked="config.settings.keyboardFollow"
                  @change="setSettingBool('keyboardFollow', $event)"
                />
              </label>

              <label class="toggle-row">
                <div class="row-text">
                  <span class="row-title">自主随机动作</span>
                  <span class="row-desc">空闲时按频率自动散步、听歌、思考、打盹等</span>
                </div>
                <input
                  class="switch"
                  type="checkbox"
                  :checked="config.settings.autoRandomActions"
                  @change="setSettingBool('autoRandomActions', $event)"
                />
              </label>

              <label class="toggle-row">
                <div class="row-text">
                  <span class="row-title">自动屏幕行走</span>
                  <span class="row-desc">允许 XXL 在桌面底部自主漫步巡逻</span>
                </div>
                <input
                  class="switch"
                  type="checkbox"
                  :checked="config.settings.autoWalk"
                  @change="setSettingBool('autoWalk', $event)"
                />
              </label>

              <label class="toggle-row" :class="{ disabled: !config.settings.autoWalk }">
                <div class="row-text">
                  <span class="row-title">允许跨屏行走</span>
                  <span class="row-desc">多显示器环境下可漫步穿越到相邻屏幕</span>
                </div>
                <input
                  class="switch"
                  type="checkbox"
                  :disabled="!config.settings.autoWalk"
                  :checked="config.settings.walkCrossDisplay"
                  @change="setSettingBool('walkCrossDisplay', $event)"
                />
              </label>

              <div class="slider-block">
                <div class="slider-header">
                  <span class="row-title">空闲互动频率</span>
                  <span class="slider-badge">{{ localFrequency }} 档 · {{ frequencyLabel }}</span>
                </div>
                <input
                  class="range"
                  type="range"
                  min="1"
                  max="10"
                  step="1"
                  :value="localFrequency"
                  @input="onFrequencyInput($event)"
                  @change="onFrequencyCommit($event)"
                />
                <div class="range-scale">
                  <span>1 安静</span>
                  <span>5 适中</span>
                  <span>10 活泼</span>
                </div>
              </div>

              <div class="quick-actions-block">
                <div class="slider-header">
                  <span class="row-title">快捷动作触发</span>
                  <span v-if="config.state.paused || config.state.hidden" class="hint-warn">
                    {{ config.state.hidden ? '桌宠已隐藏' : '互动已暂停' }}
                  </span>
                </div>
                <div class="action-grid">
                  <button
                    v-for="item in QUICK_ACTIONS"
                    :key="item.key"
                    type="button"
                    class="action-btn"
                    :class="{
                      active: isQuickActionActive(item.key),
                    }"
                    :disabled="item.requiresUnlocked && config.window.locked"
                    :title="
                      item.requiresUnlocked && config.window.locked ? '请先解锁位置' : item.label
                    "
                    @click="onQuickAction(item.key)"
                  >
                    <span class="action-icon">{{ item.icon }}</span>
                    <span>{{ quickActionLabel(item) }}</span>
                  </button>
                </div>
                <div class="quick-hint">
                  敲键盘已改为本机「键盘实时联动」自动触发，开启上方开关后打字即同步敲击与显示字母。
                </div>
              </div>
            </div>
          </section>

          <!-- 分区 3：外观与声音 -->
          <section class="card">
            <div class="card-header">
              <h2>外观与声音</h2>
            </div>
            <div class="control-list">
              <div class="slider-block">
                <div class="slider-header">
                  <span class="row-title">桌宠大小</span>
                  <div class="slider-right">
                    <span class="slider-badge mono">{{ Math.round(localScale * 100) }}%</span>
                    <button
                      v-if="Math.abs(localScale - 1) > 0.01"
                      type="button"
                      class="mini-btn"
                      @click="resetScaleToDefault"
                    >
                      重置
                    </button>
                  </div>
                </div>
                <input
                  class="range"
                  type="range"
                  min="0.5"
                  max="2.0"
                  step="0.05"
                  :value="localScale"
                  @input="onScaleInput($event)"
                  @change="onScaleCommit($event)"
                />
                <div class="range-scale">
                  <span>50%</span>
                  <span>100%</span>
                  <span>200%</span>
                </div>
              </div>

              <label class="toggle-row">
                <div class="row-text">
                  <span class="row-title">提示音开关</span>
                  <span class="row-desc">开启温润点击与气泡轻量提示音</span>
                </div>
                <input
                  class="switch"
                  type="checkbox"
                  :checked="config.settings.soundEnabled"
                  @change="setSettingBool('soundEnabled', $event)"
                />
              </label>

              <label class="toggle-row">
                <div class="row-text">
                  <span class="row-title">程序内静音</span>
                  <span class="row-desc">与系统托盘「静音」状态同步</span>
                </div>
                <input
                  class="switch"
                  type="checkbox"
                  :checked="config.state.muted"
                  @change="onToggleMute"
                />
              </label>

              <div class="slider-block">
                <div class="slider-header">
                  <span class="row-title">提示音量</span>
                  <div class="slider-right">
                    <span class="slider-badge mono">{{ localVolumePct }}%</span>
                    <button
                      type="button"
                      class="mini-btn primary"
                      :disabled="localVolumePct <= 0"
                      @click="onTestSound"
                    >
                      试听
                    </button>
                  </div>
                </div>
                <input
                  class="range"
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  :value="localVolumePct"
                  @input="onVolumeInput($event)"
                  @change="onVolumeCommit($event)"
                />
                <div v-if="!config.settings.soundEnabled || config.state.muted" class="muted-note">
                  当前提示音处于关闭或静音状态，点击「试听」将按滑块音量预览。
                </div>
              </div>
            </div>
          </section>

          <!-- 分区 4：维护与信息 -->
          <section class="card">
            <div class="card-header">
              <h2>维护与信息</h2>
            </div>

            <div class="maint-actions">
              <button type="button" class="btn-secondary" @click="onResetPosition">
                回到默认位置
              </button>
              <button
                v-if="!confirmReset"
                type="button"
                class="btn-danger-outline"
                @click="confirmReset = true"
              >
                恢复默认设置
              </button>
            </div>

            <div v-if="confirmReset" class="confirm-bar">
              <div class="confirm-text">确定将所有偏好与窗口选项恢复为默认值吗？</div>
              <div class="confirm-btns">
                <button type="button" class="btn-danger" @click="onConfirmResetConfig">
                  确认恢复
                </button>
                <button type="button" class="btn-ghost" @click="confirmReset = false">
                  取消
                </button>
              </div>
            </div>

            <ul class="status-grid">
              <li>
                <span class="s-label">版本</span>
                <span class="s-val mono">v{{ version }}</span>
              </li>
              <li>
                <span class="s-label">显示状态</span>
                <span class="s-val" :class="{ warn: config.state.hidden }">
                  {{ config.state.hidden ? '已隐藏' : '桌面可见' }}
                </span>
              </li>
              <li>
                <span class="s-label">互动状态</span>
                <span class="s-val" :class="{ warn: config.state.paused }">
                  {{ config.state.paused ? '已暂停' : '运行中' }}
                </span>
              </li>
              <li>
                <span class="s-label">探头隐藏</span>
                <span class="s-val">{{ sideHideLabel }}</span>
              </li>
              <li>
                <span class="s-label">显示器 / 坐标</span>
                <span class="s-val mono">
                  #{{ config.window.displayId }} ({{ Math.round(config.window.x) }},
                  {{ Math.round(config.window.y) }})
                </span>
              </li>
              <li>
                <span class="s-label">系统挂起</span>
                <span class="s-val" :class="{ warn: config.state.suspended }">
                  {{ config.state.suspended ? '挂起中' : '正常' }}
                </span>
              </li>
            </ul>
          </section>
        </div>
      </div>

      <!-- Pointer-Capture 自定义滚动条：彻底消除 Windows Chromium 窄滚动条拖拽偏离时自动回弹到顶部的问题 -->
      <div
        v-show="scrollbarVisible"
        ref="trackRef"
        class="custom-scrollbar"
        :class="{ dragging: isDraggingScrollbar }"
        aria-hidden="true"
        @pointerdown.prevent="onTrackPointerDown"
        @wheel.prevent="onScrollbarWheel"
      >
        <div
          ref="thumbRef"
          class="custom-scrollbar-thumb"
          :style="thumbStyle"
          @pointerdown.stop.prevent="onThumbPointerDown"
        ></div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { AppConfig, PetState } from '@shared/types/index.js';
import { useSound } from '../audio/use-sound';

type QuickActionKey = PetState | 'topHang';

interface QuickActionItem {
  key: QuickActionKey;
  label: string;
  icon: string;
  requiresUnlocked?: boolean;
}

const QUICK_ACTIONS: QuickActionItem[] = [
  { key: 'walking', label: '散步', icon: '🐾', requiresUnlocked: true },
  { key: 'sideHiding', label: '侧边探头', icon: '👀', requiresUnlocked: true },
  { key: 'topHang', label: '顶部倒挂', icon: '🙃', requiresUnlocked: true },
  { key: 'listeningMusic', label: '听歌', icon: '🎧' },
  { key: 'sleeping', label: '打盹', icon: '💤' },
  { key: 'stretching', label: '伸懒腰', icon: '🙆' },
  { key: 'thinking', label: '思考', icon: '💡' },
  { key: 'happy', label: '开心', icon: '✦' },
];

const MIN_THUMB_HEIGHT_PX = 36;

const sound = useSound();

const version = ref('?.?.?');
const config = ref<AppConfig | null>(null);
const confirmReset = ref(false);
const toastMessage = ref('');

const localScale = ref(1.0);
const localVolumePct = ref(70);
const localFrequency = ref(5);

// 滚动容器与自定义无回弹滚动条状态
const scrollBodyRef = ref<HTMLElement | null>(null);
const scrollContentRef = ref<HTMLElement | null>(null);
const trackRef = ref<HTMLElement | null>(null);
const thumbRef = ref<HTMLElement | null>(null);
const scrollbarVisible = ref(false);
const thumbHeightPx = ref(48);
const thumbTopPx = ref(0);
const isDraggingScrollbar = ref(false);

let dragPointerId: number | null = null;
let dragCaptureEl: HTMLElement | null = null;
let dragStartClientY = 0;
let dragStartScrollTop = 0;
let lastUserScrollAt = 0;
let lastConfigSnapshot = '';
let resizeObserver: ResizeObserver | null = null;

let draggingScale = false;
let draggingVolume = false;
let draggingFrequency = false;

let scaleTimer: ReturnType<typeof setTimeout> | null = null;
let volumeTimer: ReturnType<typeof setTimeout> | null = null;
let freqTimer: ReturnType<typeof setTimeout> | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let unsubConfig: (() => void) | null = null;

const thumbStyle = computed(() => ({
  height: `${thumbHeightPx.value}px`,
  transform: `translate3d(0, ${thumbTopPx.value}px, 0)`,
}));

const frequencyLabel = computed(() => {
  const f = localFrequency.value;
  if (f <= 2) return '安静陪伴';
  if (f <= 4) return '轻度活跃';
  if (f <= 6) return '适中推荐';
  if (f <= 8) return '比较活泼';
  return '元气高频';
});

const sideHideLabel = computed(() => {
  const side = config.value?.window.sideHidden;
  if (side === 'left') return '左侧探头';
  if (side === 'right') return '右侧探头';
  if (side === 'top') return '顶部倒挂';
  return '未隐藏';
});

function markUserScroll(): void {
  lastUserScrollAt = Date.now();
}

function blurBodyActiveInput(): void {
  const active = document.activeElement;
  if (active instanceof HTMLElement && scrollBodyRef.value?.contains(active)) {
    active.blur();
  }
}

function updateScrollbarMetrics(): void {
  const el = scrollBodyRef.value;
  if (!el) {
    scrollbarVisible.value = false;
    return;
  }
  const scrollHeight = el.scrollHeight;
  const clientHeight = el.clientHeight;
  const maxScroll = Math.max(0, scrollHeight - clientHeight);
  if (maxScroll <= 1 || clientHeight <= 0) {
    scrollbarVisible.value = false;
    thumbTopPx.value = 0;
    return;
  }

  scrollbarVisible.value = true;
  const trackHeight = trackRef.value?.clientHeight || Math.max(1, clientHeight - 12);
  const rawThumb = Math.round((clientHeight / scrollHeight) * trackHeight);
  const nextThumbH = Math.max(MIN_THUMB_HEIGHT_PX, Math.min(trackHeight, rawThumb));
  const maxThumbTop = Math.max(0, trackHeight - nextThumbH);
  const ratio = Math.max(0, Math.min(1, el.scrollTop / maxScroll));

  thumbHeightPx.value = nextThumbH;
  thumbTopPx.value = ratio * maxThumbTop;
}

function onBodyScroll(): void {
  updateScrollbarMetrics();
}

function onScrollbarWheel(e: WheelEvent): void {
  const el = scrollBodyRef.value;
  if (!el) return;
  markUserScroll();
  el.scrollTop += e.deltaY;
  updateScrollbarMetrics();
}

function beginScrollbarDrag(e: PointerEvent, captureEl: HTMLElement | null): void {
  const el = scrollBodyRef.value;
  if (!el) return;

  blurBodyActiveInput();
  markUserScroll();
  isDraggingScrollbar.value = true;
  dragPointerId = e.pointerId;
  dragCaptureEl = captureEl;
  dragStartClientY = e.clientY;
  dragStartScrollTop = el.scrollTop;

  if (captureEl) {
    try {
      captureEl.setPointerCapture(e.pointerId);
    } catch {
      // 合成输入事件无真实 pointer 捕获时静默降级为 window 监听
    }
  }

  window.addEventListener('pointermove', onScrollbarPointerMove);
  window.addEventListener('pointerup', onScrollbarPointerEnd);
  window.addEventListener('pointercancel', onScrollbarPointerEnd);
}

function onThumbPointerDown(e: PointerEvent): void {
  if (e.button !== 0) return;
  beginScrollbarDrag(e, thumbRef.value);
}

function onTrackPointerDown(e: PointerEvent): void {
  if (e.button !== 0) return;
  const el = scrollBodyRef.value;
  const track = trackRef.value;
  if (!el || !track) return;

  updateScrollbarMetrics();
  const rect = track.getBoundingClientRect();
  const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
  const maxThumbTop = Math.max(1, rect.height - thumbHeightPx.value);
  const clickY = e.clientY - rect.top;
  const targetThumbTop = Math.max(0, Math.min(maxThumbTop, clickY - thumbHeightPx.value / 2));

  markUserScroll();
  el.scrollTop = (targetThumbTop / maxThumbTop) * maxScroll;
  updateScrollbarMetrics();

  // 点击轨道后可直接连续拖滑
  beginScrollbarDrag(e, track);
}

function onScrollbarPointerMove(e: PointerEvent): void {
  if (!isDraggingScrollbar.value) return;
  if (dragPointerId !== null && e.pointerId !== dragPointerId) return;
  const el = scrollBodyRef.value;
  if (!el) return;

  // 若鼠标左键在窗口外已松开但丢了 pointerup，停止拖动但不回弹 scrollTop
  if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
    endScrollbarDrag();
    return;
  }

  const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
  const trackHeight = trackRef.value?.clientHeight || Math.max(1, el.clientHeight - 12);
  const maxThumbTop = Math.max(1, trackHeight - thumbHeightPx.value);

  // 严格只使用纵向位移 deltaY，横向偏离任意距离都不会触发回弹！
  const deltaY = e.clientY - dragStartClientY;
  const nextScroll = dragStartScrollTop + (deltaY / maxThumbTop) * maxScroll;

  markUserScroll();
  el.scrollTop = Math.max(0, Math.min(maxScroll, nextScroll));
  updateScrollbarMetrics();
}

function onScrollbarPointerEnd(e: PointerEvent): void {
  if (!isDraggingScrollbar.value) return;
  if (dragPointerId !== null && e.pointerId !== dragPointerId) return;
  endScrollbarDrag();
}

function endScrollbarDrag(): void {
  if (dragCaptureEl && dragPointerId !== null) {
    try {
      if (dragCaptureEl.hasPointerCapture(dragPointerId)) {
        dragCaptureEl.releasePointerCapture(dragPointerId);
      }
    } catch {
      void 0;
    }
  }
  isDraggingScrollbar.value = false;
  dragPointerId = null;
  dragCaptureEl = null;
  window.removeEventListener('pointermove', onScrollbarPointerMove);
  window.removeEventListener('pointerup', onScrollbarPointerEnd);
  window.removeEventListener('pointercancel', onScrollbarPointerEnd);
}

function attachScrollObservers(): void {
  resizeObserver?.disconnect();
  resizeObserver = null;
  if (typeof ResizeObserver === 'undefined') {
    updateScrollbarMetrics();
    return;
  }
  resizeObserver = new ResizeObserver(() => {
    updateScrollbarMetrics();
  });
  if (scrollBodyRef.value) resizeObserver.observe(scrollBodyRef.value);
  if (scrollContentRef.value) resizeObserver.observe(scrollContentRef.value);
  updateScrollbarMetrics();
}

function isQuickActionActive(key: QuickActionKey): boolean {
  const side = config.value?.window.sideHidden ?? null;
  if (key === 'sideHiding') return side === 'left' || side === 'right';
  if (key === 'topHang') return side === 'top';
  return false;
}

function quickActionLabel(item: QuickActionItem): string {
  const side = config.value?.window.sideHidden ?? null;
  if (item.key === 'sideHiding' && (side === 'left' || side === 'right')) {
    return '召回桌面';
  }
  if (item.key === 'topHang' && side === 'top') {
    return '放回桌面';
  }
  return item.label;
}

function showToast(msg: string): void {
  toastMessage.value = msg;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastMessage.value = '';
    toastTimer = null;
  }, 2200);
}

function syncLocals(cfg: AppConfig): void {
  if (!draggingScale) {
    localScale.value = Math.round(cfg.window.scale * 100) / 100;
  }
  if (!draggingVolume) {
    localVolumePct.value = Math.round(cfg.settings.volume * 100);
  }
  if (!draggingFrequency) {
    localFrequency.value = Math.round(cfg.settings.interactionFrequency);
  }
}

/**
 * 接收并应用配置更新：浅序列化去重 + 保护当前 scrollTop 不因后台推送被拉回顶部
 */
function applyIncomingConfig(next: AppConfig): void {
  const serialized = JSON.stringify(next);
  if (serialized === lastConfigSnapshot) return;
  lastConfigSnapshot = serialized;

  const el = scrollBodyRef.value;
  const savedScrollTop = el ? el.scrollTop : 0;
  const hadConfig = config.value !== null;

  config.value = next;
  syncLocals(next);

  void nextTick(() => {
    if (!hadConfig) {
      attachScrollObservers();
      return;
    }
    const body = scrollBodyRef.value;
    if (
      body &&
      savedScrollTop > 0 &&
      !isDraggingScrollbar.value &&
      Date.now() - lastUserScrollAt > 120 &&
      Math.abs(body.scrollTop - savedScrollTop) > 1
    ) {
      body.scrollTop = savedScrollTop;
    }
    updateScrollbarMetrics();
  });
}

async function setSettingBool(
  key:
    | 'alwaysOnTop'
    | 'edgeSnap'
    | 'sideHideOnEdge'
    | 'autoHideFullscreen'
    | 'eyeTracking'
    | 'keyboardFollow'
    | 'autoRandomActions'
    | 'autoWalk'
    | 'walkCrossDisplay'
    | 'soundEnabled',
  ev: Event,
): Promise<void> {
  const el = ev.target as HTMLInputElement;
  try {
    const next = await window.xxl.setConfig({ settings: { [key]: el.checked } });
    applyIncomingConfig(next);
  } catch (err) {
    console.error(`[settings] set ${key} failed:`, err);
    showToast('设置保存失败');
  }
}

async function onToggleLocked(ev: Event): Promise<void> {
  const el = ev.target as HTMLInputElement;
  try {
    const next = await window.xxl.setLocked(el.checked);
    applyIncomingConfig(next);
  } catch (err) {
    console.error('[settings] setLocked failed:', err);
    showToast('切换锁定失败');
  }
}

async function onToggleMute(): Promise<void> {
  try {
    const next = await window.xxl.toggleMute();
    applyIncomingConfig(next);
  } catch (err) {
    console.error('[settings] toggleMute failed:', err);
    showToast('切换静音失败');
  }
}

function onScaleInput(ev: Event): void {
  const val = Number.parseFloat((ev.target as HTMLInputElement).value);
  if (!Number.isFinite(val)) return;
  draggingScale = true;
  localScale.value = Math.round(val * 100) / 100;
  if (scaleTimer) clearTimeout(scaleTimer);
  scaleTimer = setTimeout(() => {
    void applyScale(localScale.value);
  }, 70);
}

async function onScaleCommit(ev: Event): Promise<void> {
  const val = Number.parseFloat((ev.target as HTMLInputElement).value);
  if (scaleTimer) {
    clearTimeout(scaleTimer);
    scaleTimer = null;
  }
  draggingScale = false;
  if (!Number.isFinite(val)) return;
  localScale.value = Math.round(val * 100) / 100;
  await applyScale(localScale.value);
}

async function applyScale(scale: number): Promise<void> {
  const clamped = Math.max(0.5, Math.min(2.0, Math.round(scale * 100) / 100));
  try {
    const next = await window.xxl.setScale(clamped);
    applyIncomingConfig(next);
  } catch (err) {
    console.error('[settings] setScale failed:', err);
  }
}

async function resetScaleToDefault(): Promise<void> {
  localScale.value = 1.0;
  await applyScale(1.0);
  showToast('已恢复默认大小');
}

function onVolumeInput(ev: Event): void {
  const pct = Number.parseInt((ev.target as HTMLInputElement).value, 10);
  if (!Number.isFinite(pct)) return;
  draggingVolume = true;
  localVolumePct.value = Math.max(0, Math.min(100, pct));
  if (volumeTimer) clearTimeout(volumeTimer);
  volumeTimer = setTimeout(() => {
    void applyVolume(localVolumePct.value / 100);
  }, 80);
}

async function onVolumeCommit(ev: Event): Promise<void> {
  const pct = Number.parseInt((ev.target as HTMLInputElement).value, 10);
  if (volumeTimer) {
    clearTimeout(volumeTimer);
    volumeTimer = null;
  }
  draggingVolume = false;
  if (!Number.isFinite(pct)) return;
  localVolumePct.value = Math.max(0, Math.min(100, pct));
  await applyVolume(localVolumePct.value / 100);
}

async function applyVolume(volume: number): Promise<void> {
  const clamped = Math.max(0, Math.min(1, Math.round(volume * 100) / 100));
  try {
    const next = await window.xxl.setConfig({ settings: { volume: clamped } });
    applyIncomingConfig(next);
  } catch (err) {
    console.error('[settings] set volume failed:', err);
  }
}

function onTestSound(): void {
  sound.playTest(localVolumePct.value / 100, 'click');
}

function onFrequencyInput(ev: Event): void {
  const val = Number.parseInt((ev.target as HTMLInputElement).value, 10);
  if (!Number.isFinite(val)) return;
  draggingFrequency = true;
  localFrequency.value = Math.max(1, Math.min(10, val));
  if (freqTimer) clearTimeout(freqTimer);
  freqTimer = setTimeout(() => {
    void applyFrequency(localFrequency.value);
  }, 80);
}

async function onFrequencyCommit(ev: Event): Promise<void> {
  const val = Number.parseInt((ev.target as HTMLInputElement).value, 10);
  if (freqTimer) {
    clearTimeout(freqTimer);
    freqTimer = null;
  }
  draggingFrequency = false;
  if (!Number.isFinite(val)) return;
  localFrequency.value = Math.max(1, Math.min(10, val));
  await applyFrequency(localFrequency.value);
}

async function applyFrequency(freq: number): Promise<void> {
  const clamped = Math.max(1, Math.min(10, Math.round(freq)));
  try {
    const next = await window.xxl.setConfig({ settings: { interactionFrequency: clamped } });
    applyIncomingConfig(next);
  } catch (err) {
    console.error('[settings] set frequency failed:', err);
  }
}

async function onQuickAction(key: QuickActionKey): Promise<void> {
  try {
    if (key === 'topHang') {
      const wasTop = config.value?.window.sideHidden === 'top';
      const res = await window.xxl.setSideHide(
        wasTop ? { action: 'reveal' } : { action: 'enter', side: 'top' },
      );
      const isTopNow = res.mode !== 'none' && res.side === 'top';
      if (wasTop === isTopNow) {
        showToast('当前状态暂无法切换顶部倒挂');
      } else {
        showToast(isTopNow ? '已切换为顶部倒挂探头' : '已从顶部放回桌面');
      }
      return;
    }

    if (key === 'sideHiding') {
      const currentSide = config.value?.window.sideHidden ?? null;
      const wasLateral = currentSide === 'left' || currentSide === 'right';
      const res = await window.xxl.setSideHide(
        wasLateral ? { action: 'reveal' } : { action: 'enter', side: 'left' },
      );
      const isLateralNow = res.mode !== 'none' && (res.side === 'left' || res.side === 'right');
      if (wasLateral === isLateralNow) {
        showToast('当前状态暂无法切换侧边探头');
      } else {
        showToast(isLateralNow ? '已切换为侧边探头隐藏' : '已召回桌宠到桌面');
      }
      return;
    }

    const res = await window.xxl.triggerState(key);
    if (res.ok) {
      const item = QUICK_ACTIONS.find((a) => a.key === key);
      showToast(`已触发：${item?.label ?? key}`);
    } else {
      showToast('当前状态暂无法触发该动作');
    }
  } catch (err) {
    console.error('[settings] quick action failed:', err);
    showToast('触发动作失败');
  }
}

async function onResetPosition(): Promise<void> {
  try {
    const next = await window.xxl.resetPosition();
    applyIncomingConfig(next);
    showToast('已回到默认位置');
  } catch (err) {
    console.error('[settings] resetPosition failed:', err);
    showToast('重置位置失败');
  }
}

async function onConfirmResetConfig(): Promise<void> {
  confirmReset.value = false;
  try {
    const next = await window.xxl.resetConfig({ resetPosition: false });
    applyIncomingConfig(next);
    showToast('已恢复默认设置');
  } catch (err) {
    console.error('[settings] resetConfig failed:', err);
    showToast('恢复默认设置失败');
  }
}

watch(confirmReset, () => {
  void nextTick(updateScrollbarMetrics);
});

onMounted(async () => {
  try {
    version.value = await window.xxl.getVersion();
    const initial = await window.xxl.getConfig();
    applyIncomingConfig(initial);
  } catch (err) {
    console.error('[settings] init failed:', err);
  }

  window.addEventListener('resize', updateScrollbarMetrics);

  unsubConfig = window.xxl.onConfigChanged((next) => {
    applyIncomingConfig(next);
  });
});

onBeforeUnmount(() => {
  endScrollbarDrag();
  resizeObserver?.disconnect();
  resizeObserver = null;
  window.removeEventListener('resize', updateScrollbarMetrics);
  unsubConfig?.();
  unsubConfig = null;
  if (scaleTimer) clearTimeout(scaleTimer);
  if (volumeTimer) clearTimeout(volumeTimer);
  if (freqTimer) clearTimeout(freqTimer);
  if (toastTimer) clearTimeout(toastTimer);
});
</script>

<style scoped>
.settings-view {
  position: relative;
  width: 100%;
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, #101828 0%, #0d1422 100%);
  color: #e2e8f0;
  font-family: 'PingFang SC', 'Microsoft YaHei UI', 'Segoe UI', -apple-system, sans-serif;
  font-size: 13px;
  box-sizing: border-box;
  overflow: hidden;
  user-select: none;
}

.header {
  flex-shrink: 0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding: 16px 20px 12px;
  border-bottom: 1px solid rgba(120, 180, 255, 0.14);
  background: rgba(16, 24, 40, 0.92);
}

.title-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.header h1 {
  margin: 0;
  font-size: 19px;
  font-weight: 700;
  color: #f8fafc;
  letter-spacing: 0.3px;
}

.version {
  font-size: 11px;
  color: #7dd3fc;
  background: rgba(91, 164, 229, 0.16);
  border: 1px solid rgba(125, 211, 252, 0.24);
  padding: 1px 6px;
  border-radius: 999px;
  font-family: 'Consolas', 'Cascadia Code', monospace;
}

.subtitle {
  margin: 4px 0 0;
  font-size: 11px;
  color: #94a3b8;
}

/* 悬浮提示固定定位，绝不撑动 header 高度引起页面回流或滚动跳动 */
.toast {
  position: fixed;
  top: 16px;
  right: 20px;
  z-index: 200;
  padding: 5px 11px;
  border-radius: 999px;
  background: rgba(15, 33, 58, 0.94);
  border: 1px solid rgba(125, 211, 252, 0.48);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
  color: #bae6fd;
  font-size: 11px;
  white-space: nowrap;
  pointer-events: none;
}

.toast-fade-enter-active,
.toast-fade-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}

.toast-fade-enter-from,
.toast-fade-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.loading {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #94a3b8;
}

.scroll-shell {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  overflow: hidden;
}

.settings-body {
  flex: 1 1 auto;
  width: 100%;
  height: 100%;
  padding: 14px 22px 26px 20px;
  box-sizing: border-box;
  overflow-y: auto;
  overflow-x: hidden;
  overflow-anchor: none;
  overscroll-behavior: contain;
  scrollbar-width: none;
}

.settings-body::-webkit-scrollbar {
  display: none;
  width: 0;
  height: 0;
}

.settings-content {
  width: 100%;
}

/* 自定义右侧可抓握滚动条（Pointer Capture，横向偏离零回弹） */
.custom-scrollbar {
  position: absolute;
  top: 6px;
  right: 3px;
  bottom: 6px;
  width: 12px;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.08);
  cursor: pointer;
  z-index: 30;
  touch-action: none;
  transition: background 0.15s ease;
}

.custom-scrollbar:hover,
.custom-scrollbar.dragging {
  background: rgba(148, 163, 184, 0.18);
}

.custom-scrollbar-thumb {
  position: absolute;
  top: 0;
  left: 2px;
  right: 2px;
  border-radius: 999px;
  background: rgba(148, 184, 235, 0.44);
  will-change: transform;
  transition: background 0.15s ease;
}

.custom-scrollbar:hover .custom-scrollbar-thumb,
.custom-scrollbar.dragging .custom-scrollbar-thumb {
  background: rgba(125, 211, 252, 0.82);
}

.card {
  margin-bottom: 14px;
  padding: 13px 14px;
  background: rgba(23, 34, 56, 0.72);
  border: 1px solid rgba(148, 184, 235, 0.14);
  border-radius: 12px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.22);
}

.card:last-child {
  margin-bottom: 0;
}

.card-header {
  margin-bottom: 10px;
}

.card-header h2 {
  margin: 0;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 1.2px;
  color: #7dd3fc;
  text-transform: uppercase;
}

.control-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 7px 8px;
  border-radius: 8px;
  cursor: pointer;
  transition: background 0.14s ease;
}

.toggle-row:hover {
  background: rgba(91, 164, 229, 0.09);
}

.toggle-row.disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.row-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.row-title {
  font-size: 13px;
  font-weight: 500;
  color: #f1f5f9;
}

.row-desc {
  font-size: 11px;
  color: #94a3b8;
  line-height: 1.35;
}

/* 自定义滑动开关 */
.switch {
  appearance: none;
  -webkit-appearance: none;
  width: 36px;
  height: 20px;
  border-radius: 999px;
  background: rgba(100, 116, 139, 0.45);
  border: 1px solid rgba(148, 163, 184, 0.25);
  position: relative;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 0.18s ease, border-color 0.18s ease;
  margin: 0;
}

.switch::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #e2e8f0;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
  transition: transform 0.18s ease, background 0.18s ease;
}

.switch:checked {
  background: #3b82f6;
  border-color: rgba(125, 211, 252, 0.55);
}

.switch:checked::after {
  transform: translateX(16px);
  background: #ffffff;
}

.switch:disabled {
  cursor: not-allowed;
}

/* 滑块区 */
.slider-block {
  padding: 8px 8px 6px;
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.45);
  border: 1px solid rgba(148, 163, 184, 0.1);
}

.slider-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.slider-right {
  display: flex;
  align-items: center;
  gap: 6px;
}

.slider-badge {
  font-size: 11px;
  color: #bae6fd;
  background: rgba(56, 189, 248, 0.14);
  padding: 2px 7px;
  border-radius: 6px;
}

.range {
  width: 100%;
  accent-color: #5ba4e5;
  cursor: pointer;
  margin: 0;
}

.range:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.range-scale {
  display: flex;
  justify-content: space-between;
  margin-top: 4px;
  font-size: 10px;
  color: #64748b;
}

.muted-note {
  margin-top: 6px;
  font-size: 11px;
  color: #fbbf24;
  line-height: 1.4;
}

/* 快捷动作 */
.quick-actions-block {
  padding: 8px;
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.45);
  border: 1px solid rgba(148, 163, 184, 0.1);
}

.hint-warn {
  font-size: 11px;
  color: #fbbf24;
}

.action-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}

.quick-hint {
  margin-top: 7px;
  font-size: 10.5px;
  color: #94a3b8;
  line-height: 1.4;
}

.action-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 7px 6px;
  border-radius: 7px;
  border: 1px solid rgba(148, 184, 235, 0.18);
  background: rgba(30, 48, 82, 0.72);
  color: #e2e8f0;
  font-size: 11.5px;
  font-family: inherit;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease, transform 0.1s ease;
}

.action-btn:hover:not(:disabled) {
  background: rgba(59, 130, 246, 0.34);
  border-color: rgba(125, 211, 252, 0.5);
}

.action-btn:active:not(:disabled) {
  transform: scale(0.97);
}

.action-btn.active {
  background: rgba(99, 102, 241, 0.35);
  border-color: rgba(165, 180, 252, 0.65);
  color: #ffffff;
}

.action-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.action-icon {
  font-size: 12px;
  line-height: 1;
}

/* 按钮 */
.mini-btn {
  padding: 2px 8px;
  font-size: 11px;
  font-family: inherit;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(30, 41, 59, 0.8);
  color: #cbd5e1;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease;
}

.mini-btn:hover:not(:disabled) {
  background: rgba(51, 65, 85, 0.95);
  border-color: rgba(148, 163, 184, 0.5);
}

.mini-btn.primary {
  background: rgba(59, 130, 246, 0.28);
  border-color: rgba(125, 211, 252, 0.45);
  color: #e0f2fe;
}

.mini-btn.primary:hover:not(:disabled) {
  background: rgba(59, 130, 246, 0.45);
}

.mini-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.maint-actions {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
}

.btn-secondary,
.btn-danger-outline,
.btn-danger,
.btn-ghost {
  flex: 1;
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 500;
  font-family: inherit;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease;
}

.btn-secondary {
  background: rgba(51, 76, 118, 0.55);
  border: 1px solid rgba(125, 211, 252, 0.28);
  color: #e2e8f0;
}

.btn-secondary:hover {
  background: rgba(59, 130, 246, 0.34);
  border-color: rgba(125, 211, 252, 0.55);
}

.btn-danger-outline {
  background: rgba(239, 68, 68, 0.1);
  border: 1px solid rgba(248, 113, 113, 0.38);
  color: #fca5a5;
}

.btn-danger-outline:hover {
  background: rgba(239, 68, 68, 0.22);
  border-color: rgba(248, 113, 113, 0.65);
}

.confirm-bar {
  margin-bottom: 12px;
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(127, 29, 29, 0.3);
  border: 1px solid rgba(248, 113, 113, 0.42);
}

.confirm-text {
  font-size: 12px;
  color: #fecaca;
  margin-bottom: 8px;
}

.confirm-btns {
  display: flex;
  gap: 8px;
}

.btn-danger {
  background: #dc2626;
  border: 1px solid #ef4444;
  color: #ffffff;
}

.btn-danger:hover {
  background: #b91c1c;
}

.btn-ghost {
  background: rgba(30, 41, 59, 0.75);
  border: 1px solid rgba(148, 163, 184, 0.3);
  color: #cbd5e1;
}

.btn-ghost:hover {
  background: rgba(51, 65, 85, 0.9);
}

/* 运行状态列表 */
.status-grid {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 6px 8px;
}

.status-grid li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  padding: 5px 8px;
  border-radius: 6px;
  background: rgba(15, 23, 42, 0.52);
  font-size: 11.5px;
}

.s-label {
  color: #94a3b8;
  flex-shrink: 0;
}

.s-val {
  color: #f1f5f9;
  font-weight: 600;
  text-align: right;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.s-val.warn {
  color: #fbbf24;
}

.mono {
  font-family: 'Consolas', 'Cascadia Code', monospace;
}
</style>

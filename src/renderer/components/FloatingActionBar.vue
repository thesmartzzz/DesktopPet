<template>
  <Transition name="fab">
    <div
      v-if="visible"
      class="floating-action-bar"
      :class="barClasses"
      :data-pet-interactive="visible ? '1' : undefined"
      @pointerenter="emit('pointer-enter')"
      @pointerleave="emit('pointer-leave')"
      @pointerdown.stop
      @click.stop
    >
      <!-- 顶部倒挂 / 左右侧藏模式：极简不挡脸召回胶囊 -->
      <template v-if="isTopHidden">
        <button
          type="button"
          class="mini-pill primary"
          title="从屏幕顶部放回桌面"
          @click="emit('side-hide', 'reveal')"
        >
          ↓ 放下来
        </button>
        <button
          type="button"
          class="mini-pill icon-only"
          title="打开设置"
          @click="emit('open-settings')"
        >
          ⚙
        </button>
      </template>

      <template v-else-if="isLateralHidden">
        <button
          type="button"
          class="mini-pill primary"
          title="滑回桌面"
          @click="emit('side-hide', 'reveal')"
        >
          {{ sideHide?.side === 'left' ? '召回 →' : '← 召回' }}
        </button>
      </template>

      <!-- 常规桌宠模式：悬浮在头顶留白区（总高 ≤ 70px，零遮挡角色） -->
      <template v-else>
        <div class="fab-header">
          <div class="state-chip">
            <span class="state-dot" :class="'state-' + currentState"></span>
            <span class="state-name">{{ stateLabel }}</span>
          </div>
          <div class="header-tools">
            <button
              type="button"
              class="tool-btn"
              :class="{ active: pinned }"
              :title="pinned ? '取消固定（移开鼠标自动隐藏）' : '固定悬浮条在头顶'"
              @click="emit('toggle-pin')"
            >
              📌
            </button>
          </div>
        </div>

        <div class="fab-grid">
          <button
            type="button"
            class="act-btn kb-btn"
            :class="{
              active: currentState === 'typing',
              'kb-armed': keyboardFollow && currentState !== 'typing',
              'kb-off': !keyboardFollow,
            }"
            :title="
              keyboardFollow
                ? '键盘实时联动已开启（本机敲键自动弹出键盘并同步显示字母，纯本地不记录；点击关闭）'
                : '键盘实时联动已关闭（点击开启，本机敲键时自动弹出键盘并同步显示字母）'
            "
            @click="emit('toggle-keyboard-follow')"
          >
            <span class="kb-indicator" :class="{ on: keyboardFollow, live: currentState === 'typing' }"></span>
            <span>{{ currentState === 'typing' ? '敲键中' : keyboardFollow ? '键联开' : '键联关' }}</span>
          </button>
          <button
            type="button"
            class="act-btn"
            :class="{ active: walking || currentState === 'walking' }"
            :disabled="locked"
            :title="locked ? '已锁定位置，无法散步' : '切换屏幕散步'"
            @click="emit('toggle-walk')"
          >
            {{ walking || currentState === 'walking' ? '停步' : '散步' }}
          </button>
          <button
            type="button"
            class="act-btn"
            :class="{ active: currentState === 'listeningMusic' }"
            title="戴耳机听歌"
            @click="emit('select-state', 'listeningMusic')"
          >
            听歌
          </button>
          <button
            type="button"
            class="act-btn"
            :class="{ active: currentState === 'thinking' }"
            title="思考问题"
            @click="emit('select-state', 'thinking')"
          >
            思索
          </button>
          <button
            type="button"
            class="act-btn"
            :class="{ active: currentState === 'stretching' }"
            title="伸懒腰"
            @click="emit('select-state', 'stretching')"
          >
            伸腰
          </button>

          <button
            type="button"
            class="act-btn"
            :class="{ active: currentState === 'sleeping' }"
            title="打个小盹"
            @click="emit('select-state', 'sleeping')"
          >
            打盹
          </button>
          <button
            type="button"
            class="act-btn"
            :class="{ active: currentState === 'happy' }"
            title="开心互动"
            @click="emit('select-state', 'happy')"
          >
            开心
          </button>
          <button
            type="button"
            class="act-btn"
            :disabled="locked"
            :title="locked ? '已锁定位置，无法隐藏' : '贴左侧边缘探头'"
            @click="emit('side-hide', 'left')"
          >
            左藏
          </button>
          <button
            type="button"
            class="act-btn"
            :disabled="locked"
            :title="locked ? '已锁定位置，无法倒挂' : '贴顶部边缘倒挂探头'"
            @click="emit('side-hide', 'top')"
          >
            顶挂
          </button>
          <button
            type="button"
            class="act-btn settings-btn"
            title="打开设置窗口"
            @click="emit('open-settings')"
          >
            设置
          </button>
        </div>
      </template>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { PetState, SideHideState } from '@shared/types/index.js';

const STATE_LABELS: Record<PetState, string> = {
  idle: '发呆待机',
  observing: '好奇观察',
  peeking: '左右张望',
  listeningMusic: '听歌中',
  yawning: '打哈欠',
  dragging: '被拎起',
  typing: '敲代码中',
  walking: '桌面散步',
  sideHiding: '探头偷看',
  sleeping: '打盹中',
  thinking: '思考中',
  happy: '超开心',
  stretching: '伸懒腰',
};

const props = withDefaults(
  defineProps<{
    visible: boolean;
    currentState: PetState;
    walking: boolean;
    sideHide: SideHideState | null;
    locked: boolean;
    pinned: boolean;
    keyboardFollow?: boolean;
  }>(),
  {
    keyboardFollow: true,
  },
);

const emit = defineEmits<{
  'select-state': [state: PetState];
  'toggle-walk': [];
  'side-hide': [target: 'left' | 'right' | 'top' | 'reveal'];
  'open-settings': [];
  'toggle-pin': [];
  'toggle-keyboard-follow': [];
  'pointer-enter': [];
  'pointer-leave': [];
}>();

const isTopHidden = computed(
  () => props.sideHide !== null && props.sideHide.mode !== 'none' && props.sideHide.side === 'top',
);

const isLateralHidden = computed(
  () =>
    props.sideHide !== null &&
    props.sideHide.mode !== 'none' &&
    (props.sideHide.side === 'left' || props.sideHide.side === 'right'),
);

const stateLabel = computed(() => STATE_LABELS[props.currentState] ?? props.currentState);

const barClasses = computed(() => {
  if (isTopHidden.value) {
    const clip = props.sideHide?.clipMode === 'css' ? 'clip-css' : 'clip-window';
    return ['mode-compact', 'mode-top-hide', clip];
  }
  if (isLateralHidden.value) {
    const side = props.sideHide?.side === 'right' ? 'side-right' : 'side-left';
    const clip = props.sideHide?.clipMode === 'css' ? 'clip-css' : 'clip-window';
    return ['mode-compact', 'mode-lateral-hide', side, clip];
  }
  return ['mode-full'];
});
</script>

<style scoped>
.floating-action-bar {
  position: absolute;
  z-index: 120;
  box-sizing: border-box;
  background: linear-gradient(180deg, rgba(250, 253, 255, 0.92) 0%, rgba(235, 244, 255, 0.88) 100%);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid rgba(114, 166, 232, 0.42);
  border-radius: 14px;
  box-shadow:
    0 5px 16px rgba(15, 30, 60, 0.2),
    0 1px 2px rgba(15, 30, 60, 0.1),
    inset 0 1px 0 rgba(255, 255, 255, 0.92);
  color: #18263d;
  font-family: 'PingFang SC', 'Microsoft YaHei UI', 'Microsoft YaHei', -apple-system, sans-serif;
  pointer-events: auto;
  user-select: none;
}

/* 常规模式：精准停留在头顶留白区（top: 4px, 总高 ≤ 70px → 底边 ≤ 74px < 发顶 89px） */
.floating-action-bar.mode-full {
  top: 4px;
  left: 50%;
  transform: translateX(-50%);
  width: min(352px, 96%);
  max-width: 96%;
  max-height: 74px;
  padding: 4px 7px 5px;
  overflow: hidden;
}

.fab-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 16px;
  margin-bottom: 3px;
  padding: 0 2px;
}

.state-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.state-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #5ba4e5;
  flex-shrink: 0;
}

.state-dot.state-idle { background: #5ba4e5; }
.state-dot.state-observing { background: #38bdf8; }
.state-dot.state-peeking { background: #8b5cf6; }
.state-dot.state-listeningMusic { background: #ec4899; }
.state-dot.state-yawning { background: #94a3b8; }
.state-dot.state-dragging { background: #f59e0b; }
.state-dot.state-typing { background: #22c55e; }
.state-dot.state-walking { background: #14b8a6; }
.state-dot.state-sideHiding { background: #6366f1; }
.state-dot.state-sleeping { background: #64748b; }
.state-dot.state-thinking { background: #0ea5e9; }
.state-dot.state-happy { background: #eab308; }
.state-dot.state-stretching { background: #f97316; }

.state-name {
  font-size: 10.5px;
  font-weight: 600;
  color: #2c4364;
  letter-spacing: 0.2px;
  white-space: nowrap;
}

.header-tools {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.tool-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 16px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  font-size: 10px;
  line-height: 1;
  cursor: pointer;
  opacity: 0.55;
  transition: opacity 0.14s ease, background 0.14s ease, border-color 0.14s ease;
}

.tool-btn:hover {
  opacity: 0.95;
  background: rgba(91, 164, 229, 0.16);
}

.tool-btn.active {
  opacity: 1;
  background: rgba(59, 130, 246, 0.18);
  border-color: rgba(59, 130, 246, 0.45);
}

.fab-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 3px;
}

.act-btn {
  height: 19px;
  padding: 0 3px;
  border-radius: 7px;
  border: 1px solid rgba(114, 166, 232, 0.28);
  background: rgba(255, 255, 255, 0.78);
  color: #1f3352;
  font-size: 10.5px;
  font-weight: 500;
  font-family: inherit;
  line-height: 17px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
  transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease, transform 0.08s ease;
}

.act-btn:hover:not(:disabled) {
  background: rgba(91, 164, 229, 0.22);
  border-color: rgba(59, 130, 246, 0.52);
  color: #0f2544;
}

.act-btn:active:not(:disabled) {
  transform: scale(0.95);
}

.act-btn.active {
  background: linear-gradient(180deg, #4b94e6 0%, #347ad4 100%);
  border-color: #2b6bc0;
  color: #ffffff;
  font-weight: 600;
}

.act-btn.settings-btn {
  background: rgba(226, 238, 255, 0.85);
  color: #254672;
}

.act-btn.kb-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
}

.act-btn.kb-armed {
  background: rgba(236, 253, 245, 0.9);
  border-color: rgba(34, 197, 94, 0.45);
  color: #166534;
}

.act-btn.kb-off {
  background: rgba(241, 245, 249, 0.72);
  border-color: rgba(148, 163, 184, 0.35);
  color: #64748b;
}

.kb-indicator {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #94a3b8;
  flex-shrink: 0;
}

.kb-indicator.on {
  background: #22c55e;
}

.kb-indicator.live {
  background: #ffffff;
  box-shadow: 0 0 4px rgba(255, 255, 255, 0.9);
}

.act-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

/* 紧凑召回胶囊（顶部倒挂 / 侧边探头时，不挡脸且位于屏幕可见区） */
.floating-action-bar.mode-compact {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 5px;
  border-radius: 999px;
  transform: none;
}

/* 顶部倒挂：贴在倒挂脑袋旁侧空白区，绝不遮挡面部 */
.floating-action-bar.mode-top-hide.clip-window {
  bottom: 8px;
  right: 8px;
  top: auto;
  left: auto;
}

.floating-action-bar.mode-top-hide.clip-css {
  top: 12px;
  right: 8px;
  bottom: auto;
  left: auto;
}

/* 左侧/右侧探头：锚定在可见屏幕内侧顶部 */
.floating-action-bar.mode-lateral-hide.side-left.clip-window,
.floating-action-bar.mode-lateral-hide.side-right.clip-css {
  top: 6px;
  right: 6px;
  left: auto;
}

.floating-action-bar.mode-lateral-hide.side-right.clip-window,
.floating-action-bar.mode-lateral-hide.side-left.clip-css {
  top: 6px;
  left: 6px;
  right: auto;
}

.mini-pill {
  height: 22px;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid rgba(114, 166, 232, 0.36);
  background: rgba(255, 255, 255, 0.88);
  color: #1c3558;
  font-size: 11px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.14s ease, border-color 0.14s ease, transform 0.08s ease;
}

.mini-pill.primary {
  background: linear-gradient(180deg, #4b94e6 0%, #347ad4 100%);
  border-color: #2b6bc0;
  color: #ffffff;
}

.mini-pill:hover {
  filter: brightness(1.05);
}

.mini-pill:active {
  transform: scale(0.95);
}

.mini-pill.icon-only {
  padding: 0 7px;
  font-size: 11.5px;
}

/* 进出场过渡 */
.fab-enter-active {
  transition: transform 0.2s cubic-bezier(0.34, 1.45, 0.64, 1), opacity 0.18s ease;
}

.fab-leave-active {
  transition: transform 0.16s ease, opacity 0.15s ease;
}

.floating-action-bar.mode-full.fab-enter-from,
.floating-action-bar.mode-full.fab-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-6px) scale(0.94);
}

.floating-action-bar.mode-compact.fab-enter-from,
.floating-action-bar.mode-compact.fab-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.92);
}
</style>

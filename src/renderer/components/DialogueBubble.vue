<template>
  <Transition name="bubble">
    <div v-if="visible" class="dialogue-bubble" :class="bubbleClasses">
      <div class="text">{{ text }}</div>
      <div class="tail"></div>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { computed } from 'vue';

export type BubbleAlign = 'center' | 'left-edge' | 'right-edge' | 'top-edge';

const props = withDefaults(
  defineProps<{
    visible: boolean;
    text: string;
    align?: BubbleAlign;
    clipMode?: 'window' | 'css';
  }>(),
  {
    align: 'center',
    clipMode: 'window',
  },
);

const bubbleClasses = computed(() => {
  if (props.align === 'center') return ['align-center'];
  const clip = props.clipMode === 'css' ? 'clip-css' : 'clip-window';
  if (props.align === 'top-edge') {
    return ['align-top-edge', clip];
  }
  return ['align-edge', `align-${props.align}`, clip];
});
</script>

<style scoped>
.dialogue-bubble {
  position: absolute;
  top: 8px;
  z-index: 100;
  padding: 7px 12px;
  background: linear-gradient(180deg, rgba(250, 253, 255, 0.98) 0%, rgba(235, 244, 255, 0.96) 100%);
  color: #18263d;
  border: 1px solid rgba(114, 166, 232, 0.42);
  border-radius: 13px;
  box-shadow:
    0 4px 14px rgba(15, 30, 60, 0.24),
    0 1px 2px rgba(15, 30, 60, 0.12),
    inset 0 1px 0 rgba(255, 255, 255, 0.9);
  font-size: 12px;
  font-weight: 500;
  font-family: 'PingFang SC', 'Microsoft YaHei UI', 'Microsoft YaHei', -apple-system, sans-serif;
  line-height: 1.42;
  min-width: 52px;
  word-break: break-word;
  pointer-events: none;
  user-select: none;
  box-sizing: border-box;
}

.dialogue-bubble.align-center {
  left: 50%;
  transform: translateX(-50%);
  max-width: 82%;
  text-align: center;
}

/*
 * sideHiding 贴靠屏幕左右边缘探头（约 2/3 脑袋）定位：
 * - clipMode === 'window'（默认，外边缘）：主进程把窗口滑出屏外，仅靠屏幕内侧区域可见。
 *   贴左屏边时可见区在窗口右侧 → right 锚定；贴右屏边时可见区在窗口左侧 → left 锚定。
 * - clipMode === 'css'（多屏共享内边缘）：窗口留在当前屏内，角色由 CSS 偏移到贴边一侧。
 *   贴左内边时角色在窗口左侧 → left 锚定；贴右内边时角色在窗口右侧 → right 锚定。
 */
.dialogue-bubble.align-edge {
  top: 10%;
  padding: 6px 10px;
  font-size: 11px;
  line-height: 1.38;
  border-radius: 11px;
  transform: none;
  text-align: left;
}

.dialogue-bubble.align-left-edge.clip-window {
  left: auto;
  right: 4px;
  max-width: clamp(92px, 34%, 184px);
}

.dialogue-bubble.align-right-edge.clip-window {
  left: 4px;
  right: auto;
  max-width: clamp(92px, 34%, 184px);
}

.dialogue-bubble.align-left-edge.clip-css {
  left: 8px;
  right: auto;
  max-width: min(190px, 68%);
}

.dialogue-bubble.align-right-edge.clip-css {
  left: auto;
  right: 8px;
  max-width: min(190px, 68%);
}

/*
 * 顶部倒挂探头（align === 'top-edge'）：
 * - clipMode === 'window'（单屏/外顶边）：窗口仅底部留白区可见，倒挂头居中（x≈122..283），
 *   右侧为召回胶囊（right:8px），因此气泡锚定在左侧留白区（x≈6..120），小尾巴指向右侧倒挂头，
 *   实现「左气泡 / 中倒挂头 / 右胶囊」三者零重叠。
 * - clipMode === 'css'（多屏共享内顶边）：窗口定在顶边，倒挂脑袋经 clipOffsetYPx 上移至窗口顶部，
 *   气泡置于倒挂脑袋下方居中（top: 29%），小尾巴朝上指脑袋。
 */
.dialogue-bubble.align-top-edge {
  padding: 6px 10px;
  font-size: 11px;
  line-height: 1.38;
  border-radius: 11px;
}

.dialogue-bubble.align-top-edge.clip-window {
  top: auto;
  bottom: 8px;
  left: 6px;
  right: auto;
  transform: none;
  max-width: clamp(80px, 28.5%, 148px);
  text-align: left;
}

.dialogue-bubble.align-top-edge.clip-css {
  top: 29%;
  bottom: auto;
  left: 50%;
  right: auto;
  transform: translateX(-50%);
  max-width: 78%;
  font-size: 11.5px;
  text-align: center;
}

.text {
  white-space: pre-wrap;
}

.tail {
  position: absolute;
  bottom: -5px;
  width: 8px;
  height: 8px;
  background: rgba(237, 245, 255, 0.97);
  border-right: 1px solid rgba(114, 166, 232, 0.42);
  border-bottom: 1px solid rgba(114, 166, 232, 0.42);
  transform: rotate(45deg);
  box-shadow: 2px 2px 3px rgba(15, 30, 60, 0.08);
}

.align-center .tail {
  left: 50%;
  margin-left: -4px;
}

.align-top-edge.clip-window .tail {
  top: 50%;
  bottom: auto;
  left: auto;
  right: -5px;
  margin-left: 0;
  margin-top: -4px;
  background: rgba(242, 248, 255, 0.97);
  border-left: none;
  border-bottom: none;
  border-top: 1px solid rgba(114, 166, 232, 0.42);
  border-right: 1px solid rgba(114, 166, 232, 0.42);
  box-shadow: 1px -1px 2px rgba(15, 30, 60, 0.06);
}

.align-top-edge.clip-css .tail {
  top: -5px;
  bottom: auto;
  left: 50%;
  margin-left: -4px;
  background: rgba(249, 252, 255, 0.98);
  border-right: none;
  border-bottom: none;
  border-left: 1px solid rgba(114, 166, 232, 0.42);
  border-top: 1px solid rgba(114, 166, 232, 0.42);
  box-shadow: -1px -1px 2px rgba(15, 30, 60, 0.06);
}

.align-left-edge.clip-window .tail,
.align-left-edge.clip-css .tail {
  left: 16px;
  right: auto;
  margin-left: 0;
}

.align-right-edge.clip-window .tail,
.align-right-edge.clip-css .tail {
  left: auto;
  right: 16px;
  margin-left: 0;
}

.bubble-enter-active {
  transition: transform 0.24s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.2s ease;
}

.bubble-leave-active {
  transition: transform 0.16s ease, opacity 0.15s ease;
}

.dialogue-bubble.align-center.bubble-enter-from,
.dialogue-bubble.align-center.bubble-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-8px) scale(0.86);
}

.dialogue-bubble.align-top-edge.clip-window.bubble-enter-from,
.dialogue-bubble.align-top-edge.clip-window.bubble-leave-to {
  opacity: 0;
  transform: translateX(-6px) scale(0.88);
}

.dialogue-bubble.align-top-edge.clip-css.bubble-enter-from,
.dialogue-bubble.align-top-edge.clip-css.bubble-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(8px) scale(0.86);
}

.dialogue-bubble.align-edge.bubble-enter-from,
.dialogue-bubble.align-edge.bubble-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.88);
}
</style>

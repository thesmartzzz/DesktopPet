<template>
  <Transition name="bubble">
    <div v-if="visible" class="dialogue-bubble">
      <div class="text">{{ text }}</div>
      <div class="tail"></div>
    </div>
  </Transition>
</template>

<script setup lang="ts">
defineProps<{
  visible: boolean;
  text: string;
}>();
</script>

<style scoped>
.dialogue-bubble {
  position: absolute;
  top: 6px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 100;
  padding: 6px 12px;
  background: rgba(240, 246, 255, 0.96);
  color: #1a2438;
  border-radius: 12px;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.35);
  font-size: 12px;
  font-family: 'PingFang SC', 'Microsoft YaHei', -apple-system, sans-serif;
  line-height: 1.4;
  max-width: 85%;
  min-width: 50px;
  word-break: break-word;
  text-align: center;
  pointer-events: none;
  user-select: none;
}

.text {
  white-space: pre-wrap;
}

.tail {
  position: absolute;
  bottom: -4px;
  left: 50%;
  margin-left: -4px;
  width: 8px;
  height: 8px;
  background: rgba(240, 246, 255, 0.96);
  transform: rotate(45deg);
  box-shadow: 2px 2px 3px rgba(0, 0, 0, 0.08);
}

.bubble-enter-active {
  transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.2s ease;
}

.bubble-leave-active {
  transition: transform 0.18s ease, opacity 0.15s ease;
}

.bubble-enter-from,
.bubble-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-8px) scale(0.85);
}
</style>

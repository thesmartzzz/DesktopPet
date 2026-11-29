<template>
  <div class="settings-view">
    <header class="header">
      <h1>XXL 设置</h1>
      <span class="version">v{{ version }}</span>
    </header>

    <section v-if="config" class="section">
      <h2>状态</h2>
      <ul class="status-list">
        <li>
          <span class="label">显示</span>
          <span class="value">{{ config.state.hidden ? '隐藏' : '可见' }}</span>
        </li>
        <li>
          <span class="label">互动</span>
          <span class="value">{{ config.state.paused ? '已暂停' : '进行中' }}</span>
        </li>
        <li>
          <span class="label">静音</span>
          <span class="value">{{ config.state.muted ? '已静音' : '开启' }}</span>
        </li>
        <li>
          <span class="label">位置锁定</span>
          <span class="value">{{ config.window.locked ? '已锁定' : '未锁定' }}</span>
        </li>
        <li>
          <span class="label">系统挂起</span>
          <span class="value">{{ config.state.suspended ? '是' : '否' }}</span>
        </li>
      </ul>
    </section>

    <section v-if="config" class="section">
      <h2>选项</h2>
      <div class="option-list">
        <label class="option">
          <input
            type="checkbox"
            :checked="config.settings.alwaysOnTop"
            @change="setBool('alwaysOnTop', $event)"
          />
          <span>始终置顶</span>
        </label>
        <label class="option">
          <input
            type="checkbox"
            :checked="config.settings.edgeSnap"
            @change="setBool('edgeSnap', $event)"
          />
          <span>边缘吸附</span>
        </label>
        <label class="option">
          <input
            type="checkbox"
            :checked="config.settings.autoHideFullscreen"
            @change="setBool('autoHideFullscreen', $event)"
          />
          <span>全屏应用时自动隐藏</span>
        </label>
        <label class="option">
          <input
            type="checkbox"
            :checked="config.settings.eyeTracking"
            @change="setBool('eyeTracking', $event)"
          />
          <span>鼠标眼球追踪</span>
        </label>
        <label class="option">
          <input
            type="checkbox"
            :checked="config.settings.soundEnabled"
            @change="setBool('soundEnabled', $event)"
          />
          <span>提示音</span>
        </label>
      </div>
    </section>

    <section class="section notice">
      <p>完整设置界面（音量滑块、大小、频率、恢复默认等）在阶段 5.5 完善。</p>
      <p>当前变更实时生效。托盘菜单可完成显示/暂停/静音/锁定切换。</p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue';
import type { AppConfig } from '../../shared/types';

const version = ref('?.?.?');
const config = ref<AppConfig | null>(null);
let unsub: (() => void) | null = null;

async function setBool(key: keyof AppConfig['settings'], ev: Event): Promise<void> {
  const el = ev.target as HTMLInputElement;
  try {
    config.value = await window.xxl.setConfig({ settings: { [key]: el.checked } });
  } catch (err) {
    console.error('[settings] setConfig failed', err);
  }
}

onMounted(async () => {
  version.value = await window.xxl.getVersion();
  config.value = await window.xxl.getConfig();
  unsub = window.xxl.onConfigChanged((next) => {
    config.value = next;
  });
});

onBeforeUnmount(() => {
  unsub?.();
});
</script>

<style scoped>
.settings-view {
  width: 100%;
  height: 100vh;
  padding: 20px 28px;
  color: #dfe6f0;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', sans-serif;
  font-size: 13px;
  box-sizing: border-box;
  overflow-y: auto;
}

.header {
  display: flex;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 20px;
  padding-bottom: 12px;
  border-bottom: 1px solid rgba(120, 180, 255, 0.15);
}

.header h1 {
  margin: 0;
  font-size: 20px;
  color: #f0f6ff;
}

.version {
  font-size: 11px;
  color: #64748b;
  font-family: 'Consolas', monospace;
}

.section {
  margin-bottom: 24px;
}

.section h2 {
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 1.5px;
  color: #64748b;
  margin: 0 0 10px;
  font-weight: 600;
}

.status-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 6px 20px;
}

.status-list li {
  display: flex;
  justify-content: space-between;
  padding: 4px 8px;
  background: rgba(60, 80, 120, 0.25);
  border-radius: 4px;
}

.status-list .label {
  color: #94a3b8;
}

.status-list .value {
  color: #f0f6ff;
  font-weight: 600;
}

.option-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.option {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  padding: 6px 8px;
  border-radius: 4px;
  transition: background 0.1s;
}

.option:hover {
  background: rgba(60, 80, 120, 0.25);
}

.option input {
  cursor: pointer;
  margin: 0;
}

.notice {
  padding: 12px 14px;
  background: rgba(120, 180, 255, 0.08);
  border-left: 3px solid rgba(120, 180, 255, 0.4);
  border-radius: 4px;
  color: #94a3b8;
  font-size: 12px;
  line-height: 1.6;
}

.notice p {
  margin: 0 0 4px;
}

.notice p:last-child {
  margin-bottom: 0;
}
</style>

import type { AppConfig } from '@shared/types/index.js';

export type SoundName =
  | 'click'
  | 'drag-start'
  | 'drag-drop'
  | 'peek'
  | 'pop'
  | 'headphones'
  | 'typing'
  | 'yawn'
  | 'notification';

const SOUND_URLS: Record<SoundName, string> = {
  'click': './sounds/click-soft-warm.ogg',
  'drag-start': './sounds/soundshelfstudio-ui-drag-start-518565.ogg',
  'drag-drop': './sounds/soundshelfstudio-ui-drag-drop-518781.ogg',
  'peek': './sounds/peek.ogg',
  'pop': './sounds/virtual_vibes-minimal-ui-pop-383735.ogg',
  'headphones': './sounds/freesound_community-071829_putting-headphones-on-43125.ogg',
  'typing': './sounds/freesound_community-keyboard-typing-5997.ogg',
  'yawn': './sounds/freesound_community-yawn-42499.ogg',
  'notification': './sounds/universfield-soft-notification-146623.ogg',
};

// 按单音素材响度差异做柔和增益配平，避免 pop / notification 偏亮刺耳
const SOUND_GAIN: Partial<Record<SoundName, number>> = {
  click: 0.85,
  pop: 0.48,
  notification: 0.52,
  typing: 0.8,
};

// 互动提示音防叠播组：click 与紧随其后的 pop / notification 在 350ms 内仅响第一声
const INTERACTIVE_SOUNDS: ReadonlySet<SoundName> = new Set<SoundName>([
  'click',
  'pop',
  'notification',
]);

interface RuntimeState {
  soundEnabled: boolean;
  muted: boolean;
  paused: boolean;
  suspended: boolean;
  hidden: boolean;
  volume: number;
}

const MIN_REPEAT_MS = 120;
const INTERACTIVE_COOLDOWN_MS = 350;
const TEST_MIN_REPEAT_MS = 100;
// 覆盖 8–12s 的 typing 动作完整时长，避免后半段静音；离态时会通过 stop(fadeMs) 立即平滑淡出
const TYPING_MAX_DURATION_MS = 12_500;
const TYPING_FADE_MS = 450;
const FADE_STEP_MS = 20;

interface ActivePlayback {
  audio: HTMLAudioElement;
  name: SoundName;
  volumeGain: number;
  fading: boolean;
  fadeStartTimer?: number;
  fadeInterval?: number;
}

class SoundPlayer {
  private buffers = new Map<SoundName, HTMLAudioElement>();
  private lastPlayedAt = new Map<SoundName, number>();
  private lastInteractiveAt = 0;
  private active: ActivePlayback | null = null;
  private state: RuntimeState = {
    soundEnabled: true,
    muted: false,
    paused: false,
    suspended: false,
    hidden: false,
    volume: 0.7,
  };
  private ready = false;
  private initPromise: Promise<void> | null = null;

  async init(): Promise<void> {
    if (this.ready) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const names = Object.keys(SOUND_URLS) as SoundName[];
      const loaders = names.map(async (name) => {
        try {
          const audio = new Audio(SOUND_URLS[name]);
          audio.preload = 'auto';
          audio.volume = this.state.volume;
          await new Promise<void>((resolve) => {
            const done = (): void => {
              audio.removeEventListener('canplaythrough', done);
              audio.removeEventListener('error', done);
              resolve();
            };
            audio.addEventListener('canplaythrough', done, { once: true });
            audio.addEventListener('error', done, { once: true });
            audio.load();
          });
          this.buffers.set(name, audio);
        } catch (err) {
          console.warn(`[sound] failed to load ${name}:`, err);
        }
      });
      await Promise.all(loaders);
      this.ready = true;
    })();

    try {
      await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }

  syncFromConfig(cfg: AppConfig): void {
    this.state.soundEnabled = cfg.settings.soundEnabled;
    this.state.muted = cfg.state.muted;
    this.state.paused = cfg.state.paused;
    this.state.suspended = cfg.state.suspended;
    this.state.hidden = cfg.state.hidden;
    this.state.volume = clampVolume(cfg.settings.volume);
    for (const audio of this.buffers.values()) {
      audio.volume = this.state.volume;
    }
    if (!this.canPlay()) {
      this.stopActive();
    } else if (this.active && !this.active.fading) {
      this.active.audio.volume = clampVolume(this.state.volume * this.active.volumeGain);
    }
  }

  play(name: SoundName): void {
    if (!this.canPlay()) return;
    const now = Date.now();

    if (INTERACTIVE_SOUNDS.has(name)) {
      if (now - this.lastInteractiveAt < INTERACTIVE_COOLDOWN_MS) return;
      this.lastInteractiveAt = now;
    }

    const last = this.lastPlayedAt.get(name) ?? 0;
    if (now - last < MIN_REPEAT_MS) return;
    this.lastPlayedAt.set(name, now);

    this.startPlayback(name, this.state.volume);
  }

  /**
   * 立即停止当前播放中的音效；传入 fadeMs > 0 时平滑淡出后停音。
   * 适用于离态（typing/listeningMusic/yawning）、暂停、静音、锁屏或全屏隐藏。
   */
  stop(fadeMs = 0): void {
    const playback = this.active;
    if (!playback) return;

    if (!Number.isFinite(fadeMs) || fadeMs <= 0) {
      this.stopActive();
      return;
    }

    if (playback.fadeStartTimer !== undefined) {
      window.clearTimeout(playback.fadeStartTimer);
      playback.fadeStartTimer = undefined;
    }
    if (playback.fadeInterval !== undefined) {
      window.clearInterval(playback.fadeInterval);
      playback.fadeInterval = undefined;
    }

    this.beginFadeOut(playback, fadeMs);
  }

  /**
   * 设置页音量试听：忽略 paused/hidden/suspended 状态门控，默认试播温润点击音。
   */
  playTest(volumeOverride?: number, name: SoundName = 'click'): void {
    const vol = clampVolume(volumeOverride ?? this.state.volume);
    if (vol <= 0) return;

    const now = Date.now();
    const last = this.lastPlayedAt.get(name) ?? 0;
    if (now - last < TEST_MIN_REPEAT_MS) return;
    this.lastPlayedAt.set(name, now);

    if (!this.ready) {
      void this.init().then(() => {
        this.startPlayback(name, vol);
      });
      return;
    }

    this.startPlayback(name, vol);
  }

  private startPlayback(name: SoundName, baseVolume: number): void {
    const template = this.buffers.get(name);
    if (!template) return;

    this.stopActive();

    let clone: HTMLAudioElement;
    try {
      clone = template.cloneNode() as HTMLAudioElement;
    } catch (err) {
      console.warn(`[sound] clone ${name} failed:`, err);
      return;
    }

    const volumeGain = SOUND_GAIN[name] ?? 1;
    clone.volume = clampVolume(baseVolume * volumeGain);
    clone.loop = name === 'typing';

    const playback: ActivePlayback = {
      audio: clone,
      name,
      volumeGain,
      fading: false,
    };
    this.active = playback;

    const onEnded = (): void => {
      if (this.active === playback) {
        this.clearPlaybackTimers(playback);
        this.active = null;
      }
    };
    clone.addEventListener('ended', onEnded, { once: true });
    clone.addEventListener('error', onEnded, { once: true });

    if (name === 'typing') {
      this.scheduleFadeStop(playback, TYPING_MAX_DURATION_MS, TYPING_FADE_MS);
    }

    const promise = clone.play();
    if (promise) {
      promise.catch((err: DOMException) => {
        if (err && err.name !== 'AbortError') {
          console.warn(`[sound] play ${name} rejected:`, err.name || err);
        }
      });
    }
  }

  private clearPlaybackTimers(playback: ActivePlayback): void {
    if (playback.fadeStartTimer !== undefined) {
      window.clearTimeout(playback.fadeStartTimer);
      playback.fadeStartTimer = undefined;
    }
    if (playback.fadeInterval !== undefined) {
      window.clearInterval(playback.fadeInterval);
      playback.fadeInterval = undefined;
    }
  }

  private stopActive(): void {
    const active = this.active;
    if (!active) return;
    this.active = null;
    this.clearPlaybackTimers(active);

    try {
      active.audio.loop = false;
      active.audio.pause();
      active.audio.currentTime = 0;
    } catch {
      void 0;
    }
  }

  private scheduleFadeStop(
    playback: ActivePlayback,
    totalMs: number,
    fadeMs: number,
  ): void {
    const fadeStart = Math.max(0, totalMs - fadeMs);
    playback.fadeStartTimer = window.setTimeout(() => {
      playback.fadeStartTimer = undefined;
      if (this.active !== playback) return;
      this.beginFadeOut(playback, fadeMs);
    }, fadeStart);
  }

  private beginFadeOut(playback: ActivePlayback, fadeMs: number): void {
    if (this.active !== playback) return;
    playback.fading = true;

    const audio = playback.audio;
    const startVol = audio.volume;
    if (startVol <= 0.001) {
      this.stopActive();
      return;
    }

    const steps = Math.max(1, Math.floor(fadeMs / FADE_STEP_MS));
    const stepVol = startVol / steps;
    let i = 0;

    playback.fadeInterval = window.setInterval(() => {
      if (this.active !== playback) {
        this.clearPlaybackTimers(playback);
        return;
      }
      i += 1;
      audio.volume = Math.max(0, startVol - stepVol * i);
      if (i >= steps) {
        this.stopActive();
      }
    }, FADE_STEP_MS);
  }

  private canPlay(): boolean {
    if (!this.ready) return false;
    if (!this.state.soundEnabled) return false;
    if (this.state.muted) return false;
    if (this.state.paused) return false;
    if (this.state.suspended) return false;
    if (this.state.hidden) return false;
    if (this.state.volume <= 0) return false;
    return true;
  }

  destroy(): void {
    this.stopActive();
    for (const audio of this.buffers.values()) {
      audio.pause();
      audio.src = '';
    }
    this.buffers.clear();
    this.lastPlayedAt.clear();
    this.lastInteractiveAt = 0;
    this.ready = false;
    this.initPromise = null;
  }
}

function clampVolume(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

let instance: SoundPlayer | null = null;

export function getSoundPlayer(): SoundPlayer {
  if (!instance) instance = new SoundPlayer();
  return instance;
}

export function destroySoundPlayer(): void {
  instance?.destroy();
  instance = null;
}

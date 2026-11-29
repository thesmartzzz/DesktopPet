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
  'click': './sounds/soundshelfstudio-ui-click-soft-512213.ogg',
  'drag-start': './sounds/soundshelfstudio-ui-drag-start-518565.ogg',
  'drag-drop': './sounds/soundshelfstudio-ui-drag-drop-518781.ogg',
  'peek': './sounds/peek.ogg',
  'pop': './sounds/virtual_vibes-minimal-ui-pop-383735.ogg',
  'headphones': './sounds/freesound_community-071829_putting-headphones-on-43125.ogg',
  'typing': './sounds/freesound_community-keyboard-typing-5997.ogg',
  'yawn': './sounds/freesound_community-yawn-42499.ogg',
  'notification': './sounds/universfield-soft-notification-146623.ogg',
};

interface RuntimeState {
  soundEnabled: boolean;
  muted: boolean;
  paused: boolean;
  suspended: boolean;
  hidden: boolean;
  volume: number;
}

const MIN_REPEAT_MS = 120;
const TYPING_MAX_DURATION_MS = 5000;
const TYPING_FADE_MS = 400;
const FADE_STEP_MS = 20;

interface ActivePlayback {
  audio: HTMLAudioElement;
  name: SoundName;
  fadeStartTimer?: number;
  fadeInterval?: number;
}

class SoundPlayer {
  private buffers = new Map<SoundName, HTMLAudioElement>();
  private lastPlayedAt = new Map<SoundName, number>();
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

  async init(): Promise<void> {
    if (this.ready) return;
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
  }

  syncFromConfig(cfg: AppConfig): void {
    this.state.soundEnabled = cfg.settings.soundEnabled;
    this.state.muted = cfg.state.muted;
    this.state.paused = cfg.state.paused;
    this.state.suspended = cfg.state.suspended;
    this.state.hidden = cfg.state.hidden;
    this.state.volume = Math.max(0, Math.min(1, cfg.settings.volume));
    for (const audio of this.buffers.values()) {
      audio.volume = this.state.volume;
    }
    if (!this.canPlay()) this.stopActive();
  }

  play(name: SoundName): void {
    if (!this.canPlay()) return;
    const now = Date.now();
    const last = this.lastPlayedAt.get(name) ?? 0;
    if (now - last < MIN_REPEAT_MS) return;
    this.lastPlayedAt.set(name, now);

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
    clone.volume = this.state.volume;

    const playback: ActivePlayback = { audio: clone, name };
    this.active = playback;

    const onEnded = (): void => {
      if (this.active === playback) this.active = null;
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

  private stopActive(): void {
    const active = this.active;
    if (!active) return;
    this.active = null;

    if (active.fadeStartTimer !== undefined) {
      window.clearTimeout(active.fadeStartTimer);
    }
    if (active.fadeInterval !== undefined) {
      window.clearInterval(active.fadeInterval);
    }

    try {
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
    const audio = playback.audio;

    playback.fadeStartTimer = window.setTimeout(() => {
      if (this.active !== playback) return;

      const startVol = audio.volume;
      const steps = Math.max(1, Math.floor(fadeMs / FADE_STEP_MS));
      const stepVol = startVol / steps;
      let i = 0;

      playback.fadeInterval = window.setInterval(() => {
        if (this.active !== playback) {
          if (playback.fadeInterval !== undefined) {
            window.clearInterval(playback.fadeInterval);
          }
          return;
        }
        i += 1;
        audio.volume = Math.max(0, startVol - stepVol * i);
        if (i >= steps) {
          if (playback.fadeInterval !== undefined) {
            window.clearInterval(playback.fadeInterval);
          }
          try {
            audio.pause();
            audio.currentTime = 0;
          } catch {
            void 0;
          }
          if (this.active === playback) this.active = null;
        }
      }, FADE_STEP_MS);
    }, fadeStart);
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
    this.ready = false;
  }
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

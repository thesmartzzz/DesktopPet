import { onBeforeUnmount, onMounted } from 'vue';
import type { AppConfig } from '@shared/types/index.js';
import { getSoundPlayer, destroySoundPlayer, type SoundName } from './sound-player';

export interface UseSoundApi {
  play: (name: SoundName) => void;
}

export function useSound(): UseSoundApi {
  const player = getSoundPlayer();
  let unsub: (() => void) | null = null;

  onMounted(async () => {
    try {
      await player.init();
      const cfg: AppConfig = await window.xxl.getConfig();
      player.syncFromConfig(cfg);
    } catch (err) {
      console.warn('[useSound] init failed:', err);
    }

    unsub = window.xxl.onConfigChanged((next) => {
      player.syncFromConfig(next);
    });
  });

  onBeforeUnmount(() => {
    unsub?.();
    unsub = null;
    destroySoundPlayer();
  });

  return {
    play: (name: SoundName) => player.play(name),
  };
}

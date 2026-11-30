import { onBeforeUnmount, onMounted } from 'vue';
import type { AppConfig } from '@shared/types/index.js';
import { getSoundPlayer, destroySoundPlayer, type SoundName } from './sound-player';

export interface UseSoundApi {
  play: (name: SoundName) => void;
  stop: (fadeMs?: number) => void;
  playTest: (volumeOverride?: number, name?: SoundName) => void;
}

let activeConsumers = 0;

export function useSound(): UseSoundApi {
  const player = getSoundPlayer();
  let unsub: (() => void) | null = null;

  onMounted(async () => {
    activeConsumers += 1;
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
    activeConsumers = Math.max(0, activeConsumers - 1);
    if (activeConsumers === 0) {
      destroySoundPlayer();
    }
  });

  return {
    play: (name: SoundName) => player.play(name),
    stop: (fadeMs?: number) => player.stop(fadeMs),
    playTest: (volumeOverride?: number, name: SoundName = 'click') =>
      player.playTest(volumeOverride, name),
  };
}

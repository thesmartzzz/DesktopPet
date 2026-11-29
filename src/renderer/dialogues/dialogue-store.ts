import type { Dialogue, DialogueLibrary } from '@shared/types/dialogue';
import { DialogueLibrarySchema } from '@shared/schemas';

const LIBRARY_URL = './dialogues/dialogues.json';

interface CooldownEntry {
  playedAt: number;
}

export class DialogueStore {
  private dialogues: Dialogue[] = [];
  private cooldowns = new Map<string, CooldownEntry>();
  private loaded = false;
  private lastPickedId: string | null = null;

  async load(): Promise<void> {
    if (this.loaded) return;
    try {
      const res = await fetch(LIBRARY_URL, { cache: 'no-cache' });
      if (!res.ok) {
        console.warn('[dialogue-store] load failed:', res.status);
        this.loaded = true;
        return;
      }
      const json = (await res.json()) as unknown;
      const validated = DialogueLibrarySchema.safeParse(json);
      if (!validated.success) {
        console.warn('[dialogue-store] schema invalid:', validated.error.issues);
        this.loaded = true;
        return;
      }
      const lib: DialogueLibrary = validated.data;
      this.dialogues = lib.dialogues.filter((d) => d.enabled);
      this.loaded = true;
    } catch (err) {
      console.warn('[dialogue-store] fetch error:', err);
      this.loaded = true;
    }
  }

  size(): number {
    return this.dialogues.length;
  }

  pick(currentState: string, now: Date = new Date()): Dialogue | null {
    const candidates = this.dialogues.filter((d) => {
      if (!d.allowedStates.includes(currentState)) return false;
      if (!isWithinTimeRange(d.timeRange, now)) return false;
      if (this.isInCooldown(d, now)) return false;
      if (d.id === this.lastPickedId) return false;
      return true;
    });

    if (candidates.length === 0) return null;

    const totalWeight = candidates.reduce((s, d) => s + d.weight, 0);
    if (totalWeight <= 0) return null;

    let roll = Math.random() * totalWeight;
    for (const d of candidates) {
      roll -= d.weight;
      if (roll <= 0) {
        this.lastPickedId = d.id;
        this.cooldowns.set(d.id, { playedAt: now.getTime() });
        return d;
      }
    }
    const fallback = candidates[candidates.length - 1] ?? null;
    if (fallback) {
      this.lastPickedId = fallback.id;
      this.cooldowns.set(fallback.id, { playedAt: now.getTime() });
    }
    return fallback;
  }

  private isInCooldown(d: Dialogue, now: Date): boolean {
    const entry = this.cooldowns.get(d.id);
    if (!entry) return false;
    const elapsedSec = (now.getTime() - entry.playedAt) / 1000;
    return elapsedSec < d.cooldown;
  }
}

function parseHM(hm: string): number {
  const [h, m] = hm.split(':').map((n) => Number.parseInt(n, 10));
  return (h ?? 0) * 60 + (m ?? 0);
}

function isWithinTimeRange(range: [string, string], now: Date): boolean {
  const startMin = parseHM(range[0]);
  const endMin = parseHM(range[1]);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  if (startMin <= endMin) {
    return nowMin >= startMin && nowMin <= endMin;
  }
  return nowMin >= startMin || nowMin <= endMin;
}

let instance: DialogueStore | null = null;

export function getDialogueStore(): DialogueStore {
  if (!instance) instance = new DialogueStore();
  return instance;
}

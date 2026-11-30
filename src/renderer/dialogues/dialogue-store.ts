import type { Dialogue, DialogueLibrary } from '@shared/types/dialogue';
import type { PetState } from '@shared/types/index.js';
import { DialogueLibrarySchema } from '@shared/schemas';

const LIBRARY_URL = './dialogues/dialogues.json';

interface CooldownEntry {
  playedAt: number;
}

export interface DialoguePickOptions {
  /** 用户主动交互时若该状态台词全在冷却中，允许忽略冷却保底抽取（仍避开上一条） */
  ignoreCooldownIfEmpty?: boolean;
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

  pick(
    currentState: PetState,
    now: Date = new Date(),
    opts: DialoguePickOptions = {},
  ): Dialogue | null {
    const stateMatched = this.dialogues.filter(
      (d) => d.allowedStates.includes(currentState) && isWithinTimeRange(d.timeRange, now),
    );
    if (stateMatched.length === 0) return null;

    let candidates = stateMatched.filter(
      (d) => !this.isInCooldown(d, now) && d.id !== this.lastPickedId,
    );

    if (candidates.length === 0 && opts.ignoreCooldownIfEmpty) {
      candidates = stateMatched.filter((d) => d.id !== this.lastPickedId);
      if (candidates.length === 0) {
        candidates = stateMatched;
      }
    }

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

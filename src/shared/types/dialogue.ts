import type { PetState } from './pet-state.js';

export type DialogueCategory =
  | 'daily'
  | 'coding'
  | 'tired'
  | 'greeting'
  | 'idle'
  | 'interaction'
  | 'system';

export type DialogueSound = 'notification' | null;

export interface Dialogue {
  id: string;
  category: DialogueCategory;
  text: string;
  weight: number;
  cooldown: number;
  timeRange: [string, string];
  allowedStates: PetState[];
  sound: DialogueSound;
  enabled: boolean;
}

export interface DialogueLibrary {
  version: number;
  dialogues: Dialogue[];
}

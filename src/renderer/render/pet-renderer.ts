import type { PetState } from '../state/pet-state-machine';

export type RendererKind = 'sprite' | 'live2d';

export interface PetRenderer {
  init(): Promise<void>;
  setState(state: PetState, opts?: { reason?: string }): void;
  setScale(scale: number): void;
  setFlipX(flip: boolean): void;
  setRotation(degree: number): void;
  setPositionOffset(x: number, y: number): void;
  triggerBlink(): void;
  triggerClickBounce(): void;
  destroy(): void;
}

export interface RendererResult {
  renderer: PetRenderer;
  kind: RendererKind;
  reason?: string;
}

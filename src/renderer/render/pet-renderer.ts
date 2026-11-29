import type { PetState } from '../state/pet-state-machine';
import type { SpritePose } from '../anim/pose-controller';

export type RendererKind = 'sprite' | 'live2d';

export interface PetRenderer {
  init(): Promise<void>;
  setState(state: PetState, opts?: { reason?: string }): void;
  setScale(scale: number): void;
  setFlipX(flip: boolean): void;
  /** 每帧的连续姿态，叠加在当前状态对应的基础精灵图上 */
  setPose(pose: SpritePose): void;
  /** 命中测试：窗口客户区坐标是否落在角色身上。不支持的渲染器不实现 */
  hitTest?(clientX: number, clientY: number): boolean;
  triggerBlink(): void;
  destroy(): void;
}

export interface RendererResult {
  renderer: PetRenderer;
  kind: RendererKind;
  reason?: string;
}

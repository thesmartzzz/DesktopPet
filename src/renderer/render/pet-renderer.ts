import type { PetState, SideHideSide } from '@shared/types/index.js';
import type { SpritePose } from '../anim/pose-controller';
import type { WalkDirection } from './pet-props-svg';

export type RendererKind = 'sprite' | 'live2d';

export interface RendererSideHideOptions {
  side: SideHideSide;
  peeking: boolean;
  clipMode: 'window' | 'css';
  clipOffsetPx: number;
  clipOffsetYPx: number;
}

export interface PetRenderer {
  init(): Promise<void>;
  setState(state: PetState, opts?: { reason?: string }): void;
  setScale(scale: number): void;
  setFlipX(flip: boolean): void;
  /** 每帧的连续姿态，叠加在当前状态对应的基础精灵图上 */
  setPose(pose: SpritePose): void;
  /** 同步侧边/顶部隐藏状态（用于 CSS 裁切模式水平/垂直补偿、悬停笑脸切换与惊喜粒子） */
  setSideHide?(opts: RendererSideHideOptions): void;
  /** 同步行走方向（用于尘埃粒子方向） */
  setWalkDirection?(dir: WalkDirection): void;
  /** 同步多帧行走精灵索引（0~3，与步态节拍对齐） */
  setWalkFrame?(frameIndex: 0 | 1 | 2 | 3): void;
  /** 思考状态尾段亮起小灯泡 */
  setThinkingIdea?(lit: boolean): void;
  /** 调试面板手动覆盖配件显隐（headphone / laptop） */
  setAccessoryOverride?(name: 'headphone' | 'laptop', visible: boolean | undefined): void;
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

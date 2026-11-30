import type { KeyboardInputEvent, PetState, SideHideSide } from '@shared/types/index.js';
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
  /** 设定眼球追踪目标（屏幕归一化 [-1, 1] 视线向量） */
  setEyeTarget?(nx: number, ny: number): void;
  /** 开关眼球追踪（关闭时立即复位并隐藏眼部分层，还原静态原画） */
  setEyeTrackingEnabled?(enabled: boolean): void;
  /** 每帧阻尼推进眼球追踪（在主 rAF 循环内与姿态同步执行） */
  tickEyeTracking?(dt: number): void;
  /** 眼球是否仍在阻尼收敛中（用于决定 rAF 是否保持 60fps） */
  isEyeAnimating?(): boolean;
  /** 实时按键联动：触发键盘对应键帽点亮、双手敲击与字母弹出 */
  triggerKeystroke?(ev: KeyboardInputEvent): void;
  /** 每帧推进实时键盘弹入/收起、敲击弹簧与字母上浮动画 */
  tickTyping?(dt: number, now: number): void;
  /** 键盘、敲击手部或字母气泡是否仍在动画中（供 rAF 维持 60fps） */
  isTypingAnimating?(): boolean;
  /** 同步暂停/挂起/隐藏停帧态（进入停帧时立即收起键盘并清空瞬态气泡与键帽高亮） */
  setPaused?(paused: boolean): void;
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

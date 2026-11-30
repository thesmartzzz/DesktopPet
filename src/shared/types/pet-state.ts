// 跨进程共享的桌宠状态、侧边隐藏与行走移动类型定义

export const PET_STATES = [
  'idle',
  'observing',
  'peeking',
  'listeningMusic',
  'yawning',
  'dragging',
  'typing',
  'walking',
  'sideHiding',
  'sleeping',
  'thinking',
  'happy',
  'stretching',
] as const;

export type PetState = (typeof PET_STATES)[number];

export type FacingDirection = 'left' | 'right' | 'front';

export type SideHideEdge = 'left' | 'right' | 'top';
export type SideHideSide = SideHideEdge | null;
export type SideHideMode = 'none' | 'hidden' | 'peeking';
export type SideHideClipMode = 'window' | 'css';
export type SideHideAction = 'enter' | 'peek' | 'reveal' | 'toggle';

export interface SideHideState {
  side: SideHideSide;
  mode: SideHideMode;
  clipMode: SideHideClipMode;
  clipOffsetPx: number;
  clipOffsetYPx: number;
  animating: boolean;
}

export interface SetSideHidePayload {
  action: SideHideAction;
  side?: SideHideEdge;
  animate?: boolean;
}

export type WalkMoveMode = 'workAreaBottom' | 'free';

export type WindowMoveRejectReason =
  | 'locked'
  | 'dragging'
  | 'paused'
  | 'suspended'
  | 'hidden'
  | 'fullscreen'
  | 'side-hidden'
  | 'throttled'
  | 'destroyed';

export interface WindowMoveStepPayload {
  dx: number;
  dy?: number;
  mode?: WalkMoveMode;
  allowCrossDisplay?: boolean;
}

export interface WindowMoveStepResult {
  ok: boolean;
  reason?: WindowMoveRejectReason;
  x: number;
  y: number;
  displayId: number;
  hitEdge: 'left' | 'right' | 'top' | 'bottom' | null;
  isOuterEdge: boolean;
}

export interface CommitPositionResult {
  x: number;
  y: number;
  displayId: number;
  edge: 'left' | 'right' | 'top' | 'bottom' | null;
}

export interface RectBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WorkAreaInfo {
  displayId: number;
  workArea: RectBounds;
  bounds: RectBounds;
  scaleFactor: number;
  windowBounds: RectBounds;
  innerEdges: {
    left: boolean;
    right: boolean;
    top: boolean;
  };
}

export interface ConfigResetPayload {
  resetPosition?: boolean;
}

export interface KeyboardInputEvent {
  key: string;
  code: string;
  hand: 'left' | 'right';
  row: number;
  colNorm: number;
  ts: number;
}

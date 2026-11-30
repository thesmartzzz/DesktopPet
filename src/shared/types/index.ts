// 跨进程共享类型定义

export * from './pet-state.js';
import type { FacingDirection, PetState, SideHideSide } from './pet-state.js';

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Bounds extends Point, Size {}

export type EdgeSide = 'left' | 'right' | 'top' | 'bottom' | null;

export interface AppConfig {
  version: number;
  window: {
    x: number;
    y: number;
    displayId: number;
    scale: number;
    locked: boolean;
    edge: EdgeSide;
    sideHidden: SideHideSide;
    facing: FacingDirection;
  };
  settings: {
    alwaysOnTop: boolean;
    edgeSnap: boolean;
    autoHideFullscreen: boolean;
    eyeTracking: boolean;
    soundEnabled: boolean;
    volume: number;
    petSize: number;
    interactionFrequency: number;
    autoWalk: boolean;
    sideHideOnEdge: boolean;
    walkCrossDisplay: boolean;
    autoRandomActions: boolean;
    keyboardFollow: boolean;
  };
  state: {
    muted: boolean;
    paused: boolean;
    hidden: boolean;
    suspended: boolean;
    lastNormalState: string;
    lastExitNormal: boolean;
  };
}

export interface PositionPayload {
  x: number;
  y: number;
  displayId: number;
  dragging: boolean;
  edge: EdgeSide;
}

export interface DragStartPayload {
  x: number;
  y: number;
}

export interface DragMovePayload {
  dx: number;
  dy: number;
}

export interface SetLockedPayload {
  locked: boolean;
}

export interface SetScalePayload {
  scale: number;
}

/** 精灵图透明度掩码：下采样后的网格，行优先，1 = 该格内有不透明像素 */
export interface SpriteMask {
  file: string;
  width: number;
  height: number;
  alpha: number[];
}

export interface PowerEvent {
  type: 'lock' | 'unlock' | 'suspend' | 'resume';
}

export interface FullscreenEvent {
  active: boolean;
}

export type TrayAction =
  | 'toggle-visibility'
  | 'toggle-pause'
  | 'toggle-mute'
  | 'toggle-lock'
  | 'toggle-side-hide'
  | 'toggle-keyboard-follow'
  | 'reset-position'
  | 'trigger-state'
  | 'open-settings'
  | 'quit';

export interface TrayActionPayload {
  action: TrayAction;
  state?: PetState;
}

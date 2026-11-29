export type BodyDirection = 'left' | 'right' | 'front';

export type ExpressionName =
  | 'default'
  | 'happy'
  | 'sleepy'
  | 'startled'
  | 'typing'
  | 'dragging';

export type MotionGroup =
  | 'idle'
  | 'observe'
  | 'peekLeft'
  | 'peekRight'
  | 'music'
  | 'yawn'
  | 'dragLoop'
  | 'dragRelease'
  | 'typingLoop'
  | 'typingEnd';

export type AccessoryName = 'glasses' | 'headphone' | 'laptop';

export interface ModelAdapter {
  loadModel(): Promise<void>;
  playMotion(group: MotionGroup, index?: number): Promise<void>;
  setExpression(name: ExpressionName): void;
  setParameter(id: string, value: number): void;
  setAccessoryVisible(name: AccessoryName, visible: boolean): void;
  setEyeTracking(x: number, y: number): void;
  setBodyDirection(direction: BodyDirection): void;
  pause(): void;
  resume(): void;
  destroy(): void;
}

export interface AdapterKind {
  kind: 'mock' | 'live2d';
}

export interface CursorTrackPayload {
  nx: number;
  ny: number;
}

export interface Live2DManifest {
  model: string;
  parameters: Record<string, string>;
  expressions: Record<ExpressionName, string>;
  motions: Record<MotionGroup, string[]>;
  accessories: Record<AccessoryName, { defaultVisible: boolean }>;
}

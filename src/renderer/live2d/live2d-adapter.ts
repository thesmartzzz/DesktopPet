import type {
  ModelAdapter,
  MotionGroup,
  ExpressionName,
  AccessoryName,
  BodyDirection,
} from './model-adapter';

export class Live2DModelAdapter implements ModelAdapter {
  private ready = false;

  constructor(
    _canvas: HTMLCanvasElement,
    _manifestUrl: string,
  ) {
    void _canvas;
    void _manifestUrl;
  }

  async loadModel(): Promise<void> {
    throw new Error(
      '[Live2DModelAdapter] pixi.js + pixi-live2d-display + Cubism Core not integrated yet. Phase 3.5 pending.',
    );
  }

  async playMotion(_group: MotionGroup, _index?: number): Promise<void> {
    if (!this.ready) return;
  }

  setExpression(_name: ExpressionName): void {
    if (!this.ready) return;
  }

  setParameter(_id: string, _value: number): void {
    if (!this.ready) return;
  }

  setAccessoryVisible(_name: AccessoryName, _visible: boolean): void {
    if (!this.ready) return;
  }

  setEyeTracking(_x: number, _y: number): void {
    if (!this.ready) return;
  }

  setBodyDirection(_direction: BodyDirection): void {
    if (!this.ready) return;
  }

  pause(): void {}
  resume(): void {}
  destroy(): void {
    this.ready = false;
  }
}

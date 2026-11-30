import type { PetRenderer, RendererResult } from './pet-renderer';
import { SpriteRenderer } from './sprite-renderer';
import { petRenderConfig } from './config';
import type { ModelAdapter } from '../live2d/model-adapter';
import { createModelAdapter as createLive2DAdapter } from '../live2d/create-adapter';

export interface RendererBundle extends RendererResult {
  adapter: ModelAdapter;
}

export async function createPetRenderer(
  container: HTMLElement,
): Promise<RendererBundle> {
  const mode = petRenderConfig.rendererMode;

  if (mode === 'sprite') {
    try {
      const renderer = new SpriteRenderer({
        root: container,
        onLoadError: (err) => console.error('[sprite-renderer] load error:', err),
      });
      await renderer.init();
      const adapter = createSpriteBridgeAdapter(renderer);
      return { renderer, adapter, kind: 'sprite' };
    } catch (err) {
      console.error('[create-renderer] sprite init failed:', err);
      return await createLive2DBundle(container);
    }
  }

  return await createLive2DBundle(container);
}

async function createLive2DBundle(container: HTMLElement): Promise<RendererBundle> {
  let canvas = container.querySelector('canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 600;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.pointerEvents = 'none';
    container.appendChild(canvas);
  }

  const result = await createLive2DAdapter(canvas);
  const adapter = result.adapter;
  const renderer = wrapAdapterAsRenderer(adapter);
  const reason = result.kind === 'mock'
    ? `live2d fallback to mock${result.reason ? `: ${result.reason}` : ''}`
    : result.reason;
  return {
    renderer,
    adapter,
    kind: 'live2d',
    reason,
  };
}

function wrapAdapterAsRenderer(adapter: ModelAdapter): PetRenderer {
  return {
    async init() {
      void 0;
    },
    setState() {
      void 0;
    },
    setScale() {
      void 0;
    },
    setFlipX() {
      void 0;
    },
    setPose() {
      void 0;
    },
    triggerBlink() {
      void 0;
    },
    destroy() {
      adapter.destroy();
    },
  };
}

/** 精灵模式适配器桥：让 DebugPanel 的配饰开关能直接驱动 SVG 道具显隐 */
function createSpriteBridgeAdapter(renderer: SpriteRenderer): ModelAdapter {
  return {
    async loadModel() {
      void 0;
    },
    async playMotion() {
      void 0;
    },
    setExpression() {
      void 0;
    },
    setParameter() {
      void 0;
    },
    setAccessoryVisible(name, visible) {
      if (name === 'headphone' || name === 'laptop') {
        renderer.setAccessoryOverride(name, visible);
      }
    },
    setEyeTracking() {
      void 0;
    },
    setBodyDirection() {
      void 0;
    },
    pause() {
      void 0;
    },
    resume() {
      void 0;
    },
    destroy() {
      void 0;
    },
  };
}

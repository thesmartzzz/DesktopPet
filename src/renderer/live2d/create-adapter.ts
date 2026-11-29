import type { ModelAdapter, Live2DManifest } from './model-adapter';
import { MockModelAdapter } from './mock-adapter';
import { Live2DModelAdapter } from './live2d-adapter';

const MANIFEST_URL = './live2d/xxl/live2d-manifest.json';

async function tryFetchManifest(): Promise<Live2DManifest | null> {
  try {
    const res = await fetch(MANIFEST_URL, { method: 'GET', cache: 'no-cache' });
    if (!res.ok) return null;
    return (await res.json()) as Live2DManifest;
  } catch {
    return null;
  }
}

async function tryFetchModel(manifest: Live2DManifest): Promise<boolean> {
  try {
    const res = await fetch(`./live2d/xxl/${manifest.model}`, { method: 'HEAD' });
    return res.ok;
  } catch {
    return false;
  }
}

export interface AdapterResult {
  adapter: ModelAdapter;
  kind: 'mock' | 'live2d';
  reason?: string;
}

export async function createModelAdapter(canvas: HTMLCanvasElement): Promise<AdapterResult> {
  const manifest = await tryFetchManifest();
  if (!manifest) {
    const adapter = new MockModelAdapter(canvas);
    await adapter.loadModel();
    return { adapter, kind: 'mock', reason: 'manifest missing' };
  }

  const modelPresent = await tryFetchModel(manifest);
  if (!modelPresent) {
    const adapter = new MockModelAdapter(canvas);
    await adapter.loadModel();
    return { adapter, kind: 'mock', reason: 'model3.json missing' };
  }

  try {
    const adapter = new Live2DModelAdapter(canvas, MANIFEST_URL);
    await adapter.loadModel();
    return { adapter, kind: 'live2d' };
  } catch (err) {
    console.warn('[create-adapter] Live2D failed, falling back to Mock:', err);
    const adapter = new MockModelAdapter(canvas);
    await adapter.loadModel();
    return { adapter, kind: 'mock', reason: `live2d error: ${(err as Error).message}` };
  }
}

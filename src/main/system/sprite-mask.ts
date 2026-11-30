import { nativeImage } from 'electron';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SpriteMask } from '@shared/types/index.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

// 掩码网格宽度：512px 的精灵图约 10px 一格，足够区分角色与透明边
const MASK_WIDTH = 48;
// alpha 低于该值视为透明
const ALPHA_SOLID = 24;

// 与 renderer 的 SPRITE_FILES 保持一致；只允许读取白名单内的精灵图文件
const CORE_SPRITE_FILES = new Set([
  'idle.png',
  'smile.png',
  'click.png',
  'sleep.png',
  'drag.png',
  'blink.png',
]);

const OPTIONAL_SPRITE_FILES = new Set([
  'typing.png',
  'typing_rest.png',
  'typing_l.png',
  'typing_r.png',
  'walk.png',
  'walk_0.png',
  'walk_1.png',
  'walk_2.png',
  'walk_3.png',
  'peek.png',
  'think.png',
  'stretch.png',
  'happy.png',
]);

const SPRITE_FILES = new Set([...CORE_SPRITE_FILES, ...OPTIONAL_SPRITE_FILES]);

const cache = new Map<string, SpriteMask>();

function spritePath(file: string): string {
  const isDev = Boolean(process.env['ELECTRON_RENDERER_URL']);
  if (isDev) {
    return join(process.cwd(), 'src', 'assets', 'sprites', file);
  }
  return join(__dirname, '../renderer/sprites', file);
}

/**
 * 读取精灵图的 alpha 通道并降采样成"最大值池化"网格。
 * 在主进程用 nativeImage 解码，避免渲染进程对 file:// 图片做 getImageData 时的跨源污染限制。
 * 可选帧（如 walk_0~3）若文件暂不存在则静默回退到 idle.png 掩码且不缓存，以便后续按需再读。
 */
export function getSpriteMask(file: string): SpriteMask {
  if (!SPRITE_FILES.has(file)) {
    throw new Error(`Unknown sprite: ${file}`);
  }
  const cached = cache.get(file);
  if (cached) return cached;

  const image = nativeImage.createFromPath(spritePath(file));
  if (image.isEmpty()) {
    if (OPTIONAL_SPRITE_FILES.has(file) && file !== 'idle.png') {
      const fallback = getSpriteMask('idle.png');
      return { ...fallback, file };
    }
    throw new Error(`Sprite not found: ${file}`);
  }
  const { width, height } = image.getSize();
  const bitmap = image.toBitmap(); // BGRA
  const maskHeight = Math.max(1, Math.round((MASK_WIDTH * height) / width));
  const alpha: number[] = new Array<number>(MASK_WIDTH * maskHeight).fill(0);

  for (let cy = 0; cy < maskHeight; cy++) {
    const y0 = Math.floor((cy * height) / maskHeight);
    const y1 = Math.min(height, Math.max(y0 + 1, Math.floor(((cy + 1) * height) / maskHeight)));
    for (let cx = 0; cx < MASK_WIDTH; cx++) {
      const x0 = Math.floor((cx * width) / MASK_WIDTH);
      const x1 = Math.min(width, Math.max(x0 + 1, Math.floor(((cx + 1) * width) / MASK_WIDTH)));
      let max = 0;
      for (let y = y0; y < y1; y++) {
        let i = (y * width + x0) * 4 + 3;
        for (let x = x0; x < x1; x++) {
          if (bitmap[i] > max) max = bitmap[i];
          i += 4;
        }
      }
      alpha[cy * MASK_WIDTH + cx] = max >= ALPHA_SOLID ? 1 : 0;
    }
  }

  const mask: SpriteMask = { file, width: MASK_WIDTH, height: maskHeight, alpha };
  cache.set(file, mask);
  return mask;
}

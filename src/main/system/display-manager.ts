import { screen } from 'electron';
import type { Display } from 'electron';
import type { SideHideClipMode, SideHideEdge, Size } from '@shared/types/index.js';

export interface DisplayInfo {
  id: number;
  bounds: Electron.Rectangle;
  workArea: Electron.Rectangle;
  scaleFactor: number;
  rotation: number;
  primary: boolean;
}

/**
 * 实测 512×512 精灵图不透明内容归一化包围盒（object-fit: contain; object-position: center bottom）
 * 绘制在窗口底部 W×W 正方形内
 */
export const SPRITE_CONTENT_BOUNDS = {
  left: 0.305,
  right: 0.707,
  top: 0.023,
  bottom: 0.93,
} as const;

/**
 * 侧边隐藏（±19° 歪头）与顶部倒挂探头（180° 倒挂）内容锚点（与渲染层 PoseController 精确对齐）
 * - 左右侧：实测 512×512 旋转 ±19° 零窗口截断、左右对称；hidden 0.268≈66.9% 头宽（约 2/3），peeking 0.355≈88.6%
 * - 顶部倒挂：绕底框精灵中心 (0.5W, H-0.5W) 旋转 180°，发顶最低点在 H-0.023W；hidden 0.240≈66.1% 头高（约 2/3，躯干双腿 0px 露馅），peeking 0.325≈89.5%
 */
export const SIDE_HIDE_ANCHORS = {
  leftHeadRightRatio: 0.961,
  rightHeadLeftRatio: 0.039,
  exposeHiddenRatio: 0.268, // 左右静默侧藏：约 107px ≈ 66.9% 头部宽度（2/3）
  exposePeekingRatio: 0.355, // 左右鼠标悬停：约 142px ≈ 88.6% 头部宽度
  exposeTopHiddenRatio: 0.24, // 顶部静默倒挂：约 96px ≈ 66.1% 头部高度（2/3，0px 躯干）
  exposeTopPeekingRatio: 0.325, // 顶部鼠标悬停：约 130px ≈ 89.5% 头部高度（0px 躯干）
  revealInsetPx: 24, // 左右滑回桌面时距屏边缘的安全留白
  topRevealInsetPx: 16, // 顶部滑回桌面时距屏顶的安全留白
} as const;

export interface ContentMargins {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function getContentMargins(size: Size): ContentMargins {
  const drawn = Math.min(size.width, size.height);
  const imgOffsetX = Math.round((size.width - drawn) / 2);
  const imgOffsetY = size.height - drawn;
  return {
    left: imgOffsetX + Math.round(drawn * SPRITE_CONTENT_BOUNDS.left),
    right: imgOffsetX + Math.round(drawn * SPRITE_CONTENT_BOUNDS.right),
    top: imgOffsetY + Math.round(drawn * SPRITE_CONTENT_BOUNDS.top),
    bottom: imgOffsetY + Math.round(drawn * SPRITE_CONTENT_BOUNDS.bottom),
  };
}

export function toInfo(d: Display, primaryId: number): DisplayInfo {
  return {
    id: d.id,
    bounds: d.bounds,
    workArea: d.workArea,
    scaleFactor: d.scaleFactor,
    rotation: d.rotation,
    primary: d.id === primaryId,
  };
}

export function listDisplays(): DisplayInfo[] {
  const primary = screen.getPrimaryDisplay();
  return screen.getAllDisplays().map((d) => toInfo(d, primary.id));
}

export function findDisplayById(id: number): DisplayInfo | undefined {
  return listDisplays().find((d) => d.id === id);
}

export function primaryDisplay(): DisplayInfo {
  const p = screen.getPrimaryDisplay();
  return toInfo(p, p.id);
}

export function nearestDisplayForPoint(x: number, y: number): DisplayInfo {
  const d = screen.getDisplayNearestPoint({ x, y });
  const primary = screen.getPrimaryDisplay();
  return toInfo(d, primary.id);
}

export function nearestDisplayForRect(rect: Electron.Rectangle): DisplayInfo {
  const cx = rect.x + Math.floor(rect.width / 2);
  const cy = rect.y + Math.floor(rect.height / 2);
  return nearestDisplayForPoint(cx, cy);
}

/**
 * 判断指定显示器的左/右/顶边界是否为虚拟桌面外边缘（无相邻显示器拼接）
 */
export function isOuterDisplayEdge(display: DisplayInfo, side: SideHideEdge): boolean {
  const displays = listDisplays();
  for (const other of displays) {
    if (other.id === display.id) continue;

    if (side === 'top') {
      const overlapX =
        Math.min(display.bounds.x + display.bounds.width, other.bounds.x + other.bounds.width) -
        Math.max(display.bounds.x, other.bounds.x);
      if (overlapX <= 40) continue;
      const otherBottom = other.bounds.y + other.bounds.height;
      if (Math.abs(otherBottom - display.bounds.y) <= 16) return false;
      continue;
    }

    const overlapY =
      Math.min(display.bounds.y + display.bounds.height, other.bounds.y + other.bounds.height) -
      Math.max(display.bounds.y, other.bounds.y);
    if (overlapY <= 40) continue;

    if (side === 'left') {
      const otherRight = other.bounds.x + other.bounds.width;
      if (Math.abs(otherRight - display.bounds.x) <= 24) return false;
    } else {
      const dispRight = display.bounds.x + display.bounds.width;
      if (Math.abs(other.bounds.x - dispRight) <= 24) return false;
    }
  }
  return true;
}

/**
 * 查找指定方向紧邻且在纵轴覆盖 referenceY 的相邻显示器（跨屏行走用）
 */
export function findAdjacentDisplay(
  display: DisplayInfo,
  side: 'left' | 'right',
  referenceY: number,
): DisplayInfo | undefined {
  const displays = listDisplays();
  for (const other of displays) {
    if (other.id === display.id) continue;
    const withinY =
      referenceY >= other.workArea.y - 120 &&
      referenceY <= other.workArea.y + other.workArea.height + 120;
    if (!withinY) continue;

    if (side === 'left') {
      const otherRight = other.bounds.x + other.bounds.width;
      if (Math.abs(otherRight - display.bounds.x) <= 24) return other;
    } else {
      const dispRight = display.bounds.x + display.bounds.width;
      if (Math.abs(other.bounds.x - dispRight) <= 24) return other;
    }
  }
  return undefined;
}

/**
 * 按精灵不透明内容区域钳制窗口，确保角色本体完整留在 workArea 可视范围内，
 * 同时允许脚底紧贴任务栏上沿、左右走到屏幕真实边缘。
 */
export function clampVisibleContentToWorkArea(
  rect: Electron.Rectangle,
  workArea: Electron.Rectangle,
): Electron.Rectangle {
  const margins = getContentMargins({ width: rect.width, height: rect.height });
  const minX = workArea.x - margins.left;
  const maxX = workArea.x + workArea.width - margins.right;
  const minY = workArea.y - margins.top;
  const maxY = workArea.y + workArea.height - margins.bottom;

  const x =
    minX <= maxX
      ? Math.max(minX, Math.min(maxX, rect.x))
      : Math.round(workArea.x + (workArea.width - rect.width) / 2);
  const y =
    minY <= maxY
      ? Math.max(minY, Math.min(maxY, rect.y))
      : maxY;

  return {
    x: Math.round(x),
    y: Math.round(y),
    width: rect.width,
    height: rect.height,
  };
}

export function clampRectToWorkArea(
  rect: Electron.Rectangle,
  workArea: Electron.Rectangle,
): Electron.Rectangle {
  return clampVisibleContentToWorkArea(rect, workArea);
}

/** 计算角色脚底刚好踩在 workArea 底边（任务栏上沿）的窗口 Y 坐标 */
export function getWorkAreaGroundY(size: Size, workArea: Electron.Rectangle): number {
  const margins = getContentMargins(size);
  return Math.round(workArea.y + workArea.height - margins.bottom);
}

export interface SideHideGeometry {
  windowRect: Electron.Rectangle;
  clipMode: SideHideClipMode;
  clipOffsetPx: number;
  clipOffsetYPx: number;
  displayId: number;
}

/**
 * 计算侧边（左/右）与顶部倒挂探头的窗口位置与裁切模式（窗口保持完整 W×H，不缩窗）：
 * - 外边缘：直接将窗口移至 targetX / targetY（OS 原生裁切，clipOffsetPx = clipOffsetYPx = 0）
 * - 多屏共享内边缘：窗口贴齐当前屏边界不越界到邻屏，下发 clipOffsetPx / clipOffsetYPx 由渲染层裁切
 */
export function computeSideHideGeometry(
  side: SideHideEdge,
  mode: 'hidden' | 'peeking',
  currentPos: { x: number; y: number },
  size: Size,
  display: DisplayInfo,
): SideHideGeometry {
  const wa = display.workArea;

  if (side === 'top') {
    const xClamped = clampVisibleContentToWorkArea(
      { x: currentPos.x, y: wa.y, width: size.width, height: size.height },
      wa,
    ).x;

    const exposeRatio =
      mode === 'peeking'
        ? SIDE_HIDE_ANCHORS.exposeTopPeekingRatio
        : SIDE_HIDE_ANCHORS.exposeTopHiddenRatio;
    const exposePx = Math.round(size.width * exposeRatio);
    const invertedHairBottom = Math.round(size.height - SPRITE_CONTENT_BOUNDS.top * size.width);
    const targetY = wa.y + exposePx - invertedHairBottom;

    const outer = isOuterDisplayEdge(display, 'top');
    if (outer) {
      return {
        windowRect: {
          x: xClamped,
          y: Math.round(targetY),
          width: size.width,
          height: size.height,
        },
        clipMode: 'window',
        clipOffsetPx: 0,
        clipOffsetYPx: 0,
        displayId: display.id,
      };
    }

    // 多屏共享内顶边缘：窗口定在当前屏顶边，不侵入上方显示器
    const pinnedWindowY = wa.y;
    return {
      windowRect: {
        x: xClamped,
        y: Math.round(pinnedWindowY),
        width: size.width,
        height: size.height,
      },
      clipMode: 'css',
      clipOffsetPx: 0,
      clipOffsetYPx: Math.round(targetY - pinnedWindowY),
      displayId: display.id,
    };
  }

  const yClamped = clampVisibleContentToWorkArea(
    { x: wa.x, y: currentPos.y, width: size.width, height: size.height },
    wa,
  ).y;

  const exposeRatio =
    mode === 'peeking'
      ? SIDE_HIDE_ANCHORS.exposePeekingRatio
      : SIDE_HIDE_ANCHORS.exposeHiddenRatio;
  const exposePx = Math.round(size.width * exposeRatio);

  const targetX =
    side === 'left'
      ? wa.x + exposePx - Math.round(size.width * SIDE_HIDE_ANCHORS.leftHeadRightRatio)
      : wa.x + wa.width - exposePx - Math.round(size.width * SIDE_HIDE_ANCHORS.rightHeadLeftRatio);

  const outer = isOuterDisplayEdge(display, side);
  if (outer) {
    return {
      windowRect: {
        x: Math.round(targetX),
        y: yClamped,
        width: size.width,
        height: size.height,
      },
      clipMode: 'window',
      clipOffsetPx: 0,
      clipOffsetYPx: 0,
      displayId: display.id,
    };
  }

  // 多屏共享内边缘：窗口紧贴屏边，不侵入相邻显示器
  const pinnedWindowX = side === 'left' ? wa.x : wa.x + wa.width - size.width;
  return {
    windowRect: {
      x: Math.round(pinnedWindowX),
      y: yClamped,
      width: size.width,
      height: size.height,
    },
    clipMode: 'css',
    clipOffsetPx: Math.round(targetX - pinnedWindowX),
    clipOffsetYPx: 0,
    displayId: display.id,
  };
}

/** 计算从侧边或顶部隐藏滑回桌面时的安全落点 */
export function computeSideRevealRect(
  side: SideHideEdge,
  currentPos: { x: number; y: number },
  size: Size,
  display: DisplayInfo,
): Electron.Rectangle {
  const wa = display.workArea;
  const margins = getContentMargins(size);
  if (side === 'top') {
    const rawY = wa.y + SIDE_HIDE_ANCHORS.topRevealInsetPx - margins.top;
    return clampVisibleContentToWorkArea(
      { x: Math.round(currentPos.x), y: Math.round(rawY), width: size.width, height: size.height },
      wa,
    );
  }
  const inset = SIDE_HIDE_ANCHORS.revealInsetPx;
  const rawX =
    side === 'left'
      ? wa.x + inset - margins.left
      : wa.x + wa.width - inset - margins.right;
  return clampVisibleContentToWorkArea(
    { x: Math.round(rawX), y: Math.round(currentPos.y), width: size.width, height: size.height },
    wa,
  );
}

export type SnapEdge = 'left' | 'right' | 'top' | 'bottom' | null;

export interface SnapResult {
  rect: Electron.Rectangle;
  edge: SnapEdge;
  displayId: number;
}

/**
 * 基于角色不透明内容边缘的吸附计算：
 * 支持拖到边缘附近或略越过边缘松手时准确识别方向。
 */
export function computeEdgeSnap(
  rect: Electron.Rectangle,
  threshold = 48,
): SnapResult {
  const display = nearestDisplayForRect(rect);
  const wa = display.workArea;
  const margins = getContentMargins({ width: rect.width, height: rect.height });

  const contentLeftX = rect.x + margins.left;
  const contentRightX = rect.x + margins.right;
  const contentTopY = rect.y + margins.top;
  const contentBottomY = rect.y + margins.bottom;

  // 有符号内向距离（<= 0 表示已经抵边或略超边）
  const distLeft = contentLeftX - wa.x;
  const distRight = wa.x + wa.width - contentRightX;
  const distTop = contentTopY - wa.y;
  const distBottom = wa.y + wa.height - contentBottomY;

  const allCandidates: Array<{ edge: Exclude<SnapEdge, null>; dist: number }> = [
    { edge: 'left', dist: distLeft },
    { edge: 'right', dist: distRight },
    { edge: 'top', dist: distTop },
    { edge: 'bottom', dist: distBottom },
  ];
  const candidates = allCandidates.filter((c) => c.dist <= threshold);

  candidates.sort((a, b) => a.dist - b.dist);

  let x = rect.x;
  let y = rect.y;
  let edge: SnapEdge = null;

  const winner = candidates[0];
  if (winner) {
    edge = winner.edge;
    if (edge === 'left') {
      x = wa.x - margins.left;
    } else if (edge === 'right') {
      x = wa.x + wa.width - margins.right;
    } else if (edge === 'top') {
      y = wa.y - margins.top;
    } else {
      y = wa.y + wa.height - margins.bottom;
    }
  }

  const clamped = clampVisibleContentToWorkArea(
    { x, y, width: rect.width, height: rect.height },
    wa,
  );
  return { rect: clamped, edge, displayId: display.id };
}

export function resolveStartupPlacement(
  saved: { x: number; y: number; displayId: number },
  size: { width: number; height: number },
): { rect: Electron.Rectangle; displayId: number } {
  const target =
    findDisplayById(saved.displayId) ??
    nearestDisplayForPoint(saved.x, saved.y);
  const rect: Electron.Rectangle = {
    x: saved.x,
    y: saved.y,
    width: size.width,
    height: size.height,
  };
  const clamped = clampVisibleContentToWorkArea(rect, target.workArea);
  return { rect: clamped, displayId: target.id };
}

export function onDisplaysChanged(handler: () => void): () => void {
  const wrapped = () => handler();
  screen.on('display-added', wrapped);
  screen.on('display-removed', wrapped);
  screen.on('display-metrics-changed', wrapped);
  return () => {
    screen.off('display-added', wrapped);
    screen.off('display-removed', wrapped);
    screen.off('display-metrics-changed', wrapped);
  };
}

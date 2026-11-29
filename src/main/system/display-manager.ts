import { screen } from 'electron';
import type { Display } from 'electron';

export interface DisplayInfo {
  id: number;
  bounds: Electron.Rectangle;
  workArea: Electron.Rectangle;
  scaleFactor: number;
  rotation: number;
  primary: boolean;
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

export function clampRectToWorkArea(
  rect: Electron.Rectangle,
  workArea: Electron.Rectangle,
): Electron.Rectangle {
  const minVisible = 40;
  const maxX = workArea.x + workArea.width - minVisible;
  const minX = workArea.x + minVisible - rect.width;
  const maxY = workArea.y + workArea.height - minVisible;
  const minY = workArea.y + minVisible - rect.height;

  const x = Math.max(minX, Math.min(maxX, rect.x));
  const y = Math.max(minY, Math.min(maxY, rect.y));
  return { x, y, width: rect.width, height: rect.height };
}

export type SnapEdge = 'left' | 'right' | 'top' | 'bottom' | null;

export interface SnapResult {
  rect: Electron.Rectangle;
  edge: SnapEdge;
  displayId: number;
}

export function computeEdgeSnap(
  rect: Electron.Rectangle,
  threshold = 60,
): SnapResult {
  const display = nearestDisplayForRect(rect);
  const wa = display.workArea;

  let x = rect.x;
  let y = rect.y;
  let edge: SnapEdge = null;

  const distLeft = Math.abs(rect.x - wa.x);
  const distRight = Math.abs(wa.x + wa.width - (rect.x + rect.width));
  const distTop = Math.abs(rect.y - wa.y);
  const distBottom = Math.abs(wa.y + wa.height - (rect.y + rect.height));

  const nearest = Math.min(distLeft, distRight, distTop, distBottom);

  if (nearest <= threshold) {
    if (nearest === distLeft) {
      x = wa.x;
      edge = 'left';
    } else if (nearest === distRight) {
      x = wa.x + wa.width - rect.width;
      edge = 'right';
    } else if (nearest === distTop) {
      y = wa.y;
      edge = 'top';
    } else {
      y = wa.y + wa.height - rect.height;
      edge = 'bottom';
    }
  }

  const clamped = clampRectToWorkArea(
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
  const clamped = clampRectToWorkArea(rect, target.workArea);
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

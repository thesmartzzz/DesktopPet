import { onBeforeUnmount, onMounted } from 'vue';

const DRAG_THRESHOLD_PX = 3;

export interface DragBinding {
  onClick?: () => void;
  isLocked?: () => boolean;
  onDragChange?: (dragging: boolean) => void;
}

export function useWindowDrag(
  targetRef: () => HTMLElement | null,
  binding: DragBinding = {},
): void {
  let pointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let dragging = false;
  let rafPending = false;

  const onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    if (binding.isLocked?.()) return;
    const el = targetRef();
    if (!el) return;

    pointerId = e.pointerId;
    startX = e.screenX;
    startY = e.screenY;
    dragging = false;

    el.setPointerCapture(e.pointerId);
    e.preventDefault();
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (pointerId !== e.pointerId) return;
    // 松开事件可能丢失（例如按下后滑出角色、窗口变为鼠标穿透）：
    // 没有按键按着就不该再有待定的按下，否则之后移动会误触发拖动
    if ((e.buttons & 1) === 0) {
      pointerId = null;
      return;
    }
    if (binding.isLocked?.()) return;

    if (!dragging) {
      const dx = Math.abs(e.screenX - startX);
      const dy = Math.abs(e.screenY - startY);
      if (dx < DRAG_THRESHOLD_PX && dy < DRAG_THRESHOLD_PX) return;
      dragging = true;
      binding.onDragChange?.(true);
      window.xxl.dragStart(e.screenX, e.screenY);
    }

    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      if (dragging) {
        window.xxl.dragMove(0, 0);
      }
    });
  };

  const onPointerUp = (e: PointerEvent): void => {
    if (pointerId !== e.pointerId) return;
    const el = targetRef();
    if (el && el.hasPointerCapture(e.pointerId)) {
      el.releasePointerCapture(e.pointerId);
    }
    pointerId = null;

    if (dragging) {
      dragging = false;
      binding.onDragChange?.(false);
      window.xxl.dragEnd();
    } else {
      binding.onClick?.();
    }
  };

  const onPointerCancel = (e: PointerEvent): void => {
    if (pointerId !== e.pointerId) return;
    pointerId = null;
    if (dragging) {
      dragging = false;
      binding.onDragChange?.(false);
      window.xxl.dragEnd();
    }
  };

  onMounted(() => {
    const el = targetRef();
    if (!el) return;
    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', onPointerUp);
    el.addEventListener('pointercancel', onPointerCancel);
  });

  onBeforeUnmount(() => {
    const el = targetRef();
    if (!el) return;
    el.removeEventListener('pointerdown', onPointerDown);
    el.removeEventListener('pointermove', onPointerMove);
    el.removeEventListener('pointerup', onPointerUp);
    el.removeEventListener('pointercancel', onPointerCancel);
  });
}

/** Pan/zoom view state for the ring canvas. */

export type RingView = {
  scale: number;
  focusX: number;
  focusY: number;
};

export function defaultRingView(width: number, height: number): RingView {
  return {
    scale: 1,
    focusX: width / 2,
    focusY: height / 2,
  };
}

export function applyRingViewTransform(
  ctx: CanvasRenderingContext2D,
  view: RingView
): void {
  if (view.scale === 1) return;
  ctx.translate(view.focusX, view.focusY);
  ctx.scale(view.scale, view.scale);
  ctx.translate(-view.focusX, -view.focusY);
}

/** Map screen coords (canvas pixel space) to pre-transform drawing coords. */
export function canvasPointFromScreen(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
  view: RingView
): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  let x = (clientX - rect.left) * scaleX;
  let y = (clientY - rect.top) * scaleY;

  if (view.scale !== 1) {
    x = view.focusX + (x - view.focusX) / view.scale;
    y = view.focusY + (y - view.focusY) / view.scale;
  }
  return { x, y };
}

export function zoomTowardPoint(
  view: RingView,
  x: number,
  y: number,
  factor: number,
  maxScale = 6,
  minScale = 1
): RingView {
  const nextScale = Math.max(minScale, Math.min(maxScale, view.scale * factor));
  return {
    scale: nextScale,
    focusX: x,
    focusY: y,
  };
}

export function zoomToRingPoint(
  x: number,
  y: number,
  targetScale = 3.2
): RingView {
  return {
    scale: targetScale,
    focusX: x,
    focusY: y,
  };
}

export function resetRingView(width: number, height: number): RingView {
  return defaultRingView(width, height);
}

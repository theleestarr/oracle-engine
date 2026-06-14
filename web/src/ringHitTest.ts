import type { OraclePoint, OracleState } from "./oracleTypes";
import type { RingView } from "./ringView";
import { canvasPointFromScreen } from "./ringView";
import { listDivergenceClusters } from "./ringDivergence";
import { radiusAtAngle, spikeAnchorForPoint } from "./ringMath";

function ringBaseRadius(width: number, height: number): number {
  return Math.min(width, height) * 0.34;
}

/** Nearest divergence cluster anchor within hit radius (canvas coords). */
export function hitTestDivergence(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
  state: OracleState,
  view: RingView,
  time: number,
  hitRadius = 48
): OraclePoint | null {
  const { x, y } = canvasPointFromScreen(canvas, clientX, clientY, view);
  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const baseRadius = ringBaseRadius(w, h);
  const clusters = listDivergenceClusters(state);

  let best: { point: OraclePoint; dist: number } | null = null;

  for (const cluster of clusters) {
    const anchor = spikeAnchorForPoint(
      cluster.point,
      state,
      baseRadius,
      time,
      cx,
      cy
    );
    const dist = Math.hypot(x - anchor.x, y - anchor.y);
    if (dist <= hitRadius && (!best || dist < best.dist)) {
      best = { point: cluster.point, dist };
    }
  }

  return best?.point ?? null;
}

/** Zoom focus coords on the ring at a metric's slot angle. */
export function focusPointForAngle(
  angleDeg: number,
  state: OracleState,
  canvas: HTMLCanvasElement,
  time: number
): { x: number; y: number } {
  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const baseRadius = ringBaseRadius(w, h);
  const ringRadius = radiusAtAngle(angleDeg, state, baseRadius, time);
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + Math.cos(rad) * ringRadius,
    y: cy + Math.sin(rad) * ringRadius,
  };
}

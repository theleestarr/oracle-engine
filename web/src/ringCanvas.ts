import type { OracleState } from "./oracleTypes";
import type { RingView } from "./ringView";
import { applyRingViewTransform } from "./ringView";
import { clusterAlertingPoints, radiusAtAngle, shouldShowSpikeLabel } from "./ringMath";
import { drawSpikeLabelCallouts, layoutSpikeLabels } from "./ringLabelLayout";
import { getRingPalette, type RingPalette } from "./theme";

function drawSectorDividers(
  ctx: CanvasRenderingContext2D,
  state: OracleState,
  baseRadius: number,
  cx: number,
  cy: number,
  palette: RingPalette
): void {
  const sectors = state.sectors ?? [];
  if (!sectors.length) return;

  ctx.save();
  ctx.strokeStyle = palette.sectorDivider;
  ctx.lineWidth = 1;
  for (const sector of sectors) {
    if (!sector.enabled) continue;
    const rad = ((sector.angle_start_deg - 90) * Math.PI) / 180;
    const x = cx + Math.cos(rad) * baseRadius * 0.72;
    const y = cy + Math.sin(rad) * baseRadius * 0.72;
    const x2 = cx + Math.cos(rad) * baseRadius * 1.18;
    const y2 = cy + Math.sin(rad) * baseRadius * 1.18;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSpikeLabels(
  ctx: CanvasRenderingContext2D,
  state: OracleState,
  baseRadius: number,
  time: number,
  cx: number,
  cy: number,
  palette: RingPalette
): void {
  const alertThreshold = state.alert_threshold ?? 0.15;
  const alerting = state.points.filter((point) =>
    shouldShowSpikeLabel(point, alertThreshold)
  );
  const labeled = clusterAlertingPoints(alerting, state);

  const placements = layoutSpikeLabels(
    ctx,
    labeled,
    state,
    baseRadius,
    time,
    cx,
    cy
  );

  drawSpikeLabelCallouts(ctx, placements, palette);
}

function drawZoomBadge(
  ctx: CanvasRenderingContext2D,
  view: RingView,
  width: number,
  palette: RingPalette
): void {
  if (view.scale <= 1.01) return;
  ctx.save();
  ctx.fillStyle = palette.zoomBadgeBg;
  ctx.font = "12px monospace";
  ctx.textAlign = "right";
  ctx.textBaseline = "top";
  const text = `${view.scale.toFixed(1)}× · dbl-click reset`;
  const pad = 8;
  const tw = ctx.measureText(text).width;
  ctx.fillRect(width - tw - pad * 2 - 4, pad, tw + pad * 2, 22);
  ctx.fillStyle = palette.zoomBadgeText;
  ctx.fillText(text, width - pad - 4, pad + 5);
  ctx.restore();
}

export function drawOracleRing(
  canvas: HTMLCanvasElement,
  state: OracleState,
  time: number,
  view: RingView
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const palette = getRingPalette();
  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const baseRadius = Math.min(w, h) * 0.34;
  const renderVectors = state.render_vectors || 1080;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = palette.canvasBg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  applyRingViewTransform(ctx, view);

  drawSectorDividers(ctx, state, baseRadius, cx, cy, palette);

  ctx.beginPath();

  for (let i = 0; i <= renderVectors; i++) {
    const angleDeg = (i / renderVectors) * 360;
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    const r = radiusAtAngle(angleDeg, state, baseRadius, time);

    const x = cx + Math.cos(rad) * r;
    const y = cy + Math.sin(rad) * r;

    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }

  ctx.strokeStyle = palette.ringStroke;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  drawSpikeLabels(ctx, state, baseRadius, time, cx, cy, palette);
  ctx.restore();

  drawZoomBadge(ctx, view, w, palette);

  ctx.fillStyle = palette.text;
  ctx.font = "14px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(state.headline, cx, cy - 4);
  const windowLabel = state.window.toUpperCase();
  const subline =
    state.stability == null
      ? `${windowLabel} · NO LIVE METRICS`
      : `${windowLabel} · STABILITY ${(state.stability * 100).toFixed(0)}%`;
  ctx.fillText(subline, cx, cy + 16);
}

import type { OraclePoint, OracleState } from "./oracleTypes";
import {
  formatSpikeLabelText,
  slotAngleDeg,
  spikeAnchorForPoint,
} from "./ringMath";
import type { RingPalette } from "./theme";

export type LabelBox = {
  left: number;
  right: number;
  top: number;
  bottom: number;
};

export type SpikeLabelPlacement = {
  point: OraclePoint;
  text: string;
  alpha: number;
  anchorX: number;
  anchorY: number;
  labelX: number;
  labelY: number;
  angleDeg: number;
  box: LabelBox;
};

const LABEL_FONT = "10px monospace";
const LABEL_HEIGHT = 12;
const LABEL_PAD = 4;
const BASE_LEADER = 28;
const LEADER_STEP = 14;
const ANGLE_NUDGE = 1.2;

function maxLabelAngleDrift(state: OracleState): number {
  return Math.max(4, slotAngleDeg(state) * 8);
}

function measureLabelBox(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number
): LabelBox {
  const width = ctx.measureText(text).width;
  return {
    left: x - width / 2 - LABEL_PAD,
    right: x + width / 2 + LABEL_PAD,
    top: y - LABEL_HEIGHT / 2 - LABEL_PAD,
    bottom: y + LABEL_HEIGHT / 2 + LABEL_PAD,
  };
}

function boxesOverlap(a: LabelBox, b: LabelBox): boolean {
  return !(
    a.right < b.left ||
    a.left > b.right ||
    a.bottom < b.top ||
    a.top > b.bottom
  );
}

function polarToXY(
  cx: number,
  cy: number,
  angleDeg: number,
  radius: number
): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + Math.cos(rad) * radius,
    y: cy + Math.sin(rad) * radius,
  };
}

/** Place labels with radial leader lines; nudge outward/angle to avoid overlap. */
export function layoutSpikeLabels(
  ctx: CanvasRenderingContext2D,
  points: OraclePoint[],
  state: OracleState,
  baseRadius: number,
  time: number,
  cx: number,
  cy: number
): SpikeLabelPlacement[] {
  ctx.font = LABEL_FONT;

  const sorted = [...points].sort((a, b) => a.angle_deg - b.angle_deg);
  const placed: SpikeLabelPlacement[] = [];

  for (const point of sorted) {
    const anchor = spikeAnchorForPoint(point, state, baseRadius, time, cx, cy);
    const text = formatSpikeLabelText(point, state);
    const alpha = 0.35 + point.confidence * 0.65;
    const outward = point.direction !== "inward";
    const slotAngle = point.angle_deg;
    const maxDrift = maxLabelAngleDrift(state);

    let labelAngle = slotAngle;
    let leaderLen = BASE_LEADER;
    let labelX = anchor.x;
    let labelY = anchor.y;
    let box = measureLabelBox(ctx, text, labelX, labelY);

    for (let attempt = 0; attempt < 16; attempt++) {
      const labelRadius =
        anchor.radius + (outward ? leaderLen : -leaderLen);
      const pos = polarToXY(cx, cy, labelAngle, labelRadius);
      labelX = pos.x;
      labelY = pos.y;
      box = measureLabelBox(ctx, text, labelX, labelY);

      const collision = placed.some((other) => boxesOverlap(box, other.box));
      if (!collision) {
        break;
      }

      leaderLen += LEADER_STEP;
      const sign = attempt % 2 === 0 ? 1 : -1;
      const drift = sign * ANGLE_NUDGE * (Math.floor(attempt / 2) + 1);
      labelAngle = Math.max(
        slotAngle - maxDrift,
        Math.min(slotAngle + maxDrift, slotAngle + drift)
      );
    }

    placed.push({
      point,
      text,
      alpha,
      anchorX: anchor.x,
      anchorY: anchor.y,
      labelX,
      labelY,
      angleDeg: slotAngle,
      box,
    });
  }

  return placed;
}

export function drawSpikeLabelCallouts(
  ctx: CanvasRenderingContext2D,
  placements: SpikeLabelPlacement[],
  palette: RingPalette
): void {
  for (const p of placements) {
    ctx.save();
    ctx.globalAlpha = p.alpha;

    ctx.strokeStyle = palette.leaderLine;
    ctx.lineWidth = 0.85;
    ctx.globalAlpha = p.alpha * 0.75;
    ctx.beginPath();
    ctx.moveTo(p.anchorX, p.anchorY);
    ctx.lineTo(p.labelX, p.labelY);
    ctx.stroke();

    ctx.globalAlpha = p.alpha;
    ctx.fillStyle = palette.labelInk;
    ctx.font = LABEL_FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(p.text, p.labelX, p.labelY);

    ctx.restore();
  }
}

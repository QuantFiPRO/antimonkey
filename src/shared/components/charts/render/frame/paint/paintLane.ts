import type { ChartOverlay } from "../../model/types";
import { type Lane, laneY, RSI_OVERSOLD_COLORS, RSI_OVERBOUGHT_COLORS } from "../../model/axes/lanes";

export function isLaneOverlay(overlay: ChartOverlay): boolean {
  if (overlay.sameScale || overlay.behindPrice) return false;
  return overlay.style === "bars" || overlay.lane === true;
}

/** Independent histogram drawn behind the price line, on its own scale. */
export function isBehindPriceOverlay(overlay: ChartOverlay): boolean {
  return overlay.style === "bars" && !overlay.sameScale && overlay.behindPrice === true;
}

/** Opacity suffix for a volume bar by spike tier (0 = normal, 3 = extreme outlier ≥6× trailing avg). */
function laneBarAlpha(hl: number): string {
  return hl >= 3 ? "FF" : hl === 2 ? "D9" : hl === 1 ? "A6" : "59";
}

/**
 * A lane's chrome and series: a hairline above it, optional reference levels,
 * then either bars or a compact oscillator line, and the series name tagged
 * in its top-left corner. Daily series draw a translucent body with a bright
 * cap so the level each bar marks reads against the lane's scale; volume
 * keeps its spike-tier opacity.
 */
export function drawLane(
  ctx: CanvasRenderingContext2D,
  lane: Lane,
  xs: number[],
  barW: number,
  plotLeft: number,
  plotWidth: number,
  S = 1,
) {
  const { overlay } = lane;
  const base = lane.top + lane.height;

  ctx.save();
  ctx.beginPath();
  ctx.rect(plotLeft, lane.top, plotWidth, lane.height);
  ctx.clip();

  ctx.lineWidth = S;
  ctx.setLineDash([]);
  if (overlay.label !== "RSI") {
    ctx.strokeStyle = "rgba(255, 255, 255, 0.07)";
    ctx.beginPath();
    ctx.moveTo(plotLeft, lane.top + 0.5 * S);
    ctx.lineTo(plotLeft + plotWidth, lane.top + 0.5 * S);
    ctx.stroke();
  }

  const refs = overlay.refLines ?? (overlay.refLine != null ? [overlay.refLine] : []);
  for (const ref of refs) {
    const refY = Math.round(laneY(lane, ref)) + 0.5 * S;
    ctx.strokeStyle = overlay.label === "RSI" && (ref === 15 || ref === 85)
      ? (ref === 15 ? RSI_OVERSOLD_COLORS[1] : RSI_OVERBOUGHT_COLORS[1]) + "33"
      : overlay.color + "40";
    ctx.setLineDash([3 * S, 3 * S]);
    ctx.beginPath();
    ctx.moveTo(plotLeft, refY);
    ctx.lineTo(plotLeft + plotWidth, refY);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const data = overlay.data;
  if (overlay.style === "bars") {
    if (overlay.daily) {
      const capH = 1.5 * S;
      ctx.fillStyle = overlay.color + "66";
      for (let i = 0; i < data.length; i++) {
        const h = Math.max(S, base - laneY(lane, data[i].y));
        ctx.fillRect(xs[i] - barW / 2, base - h, barW, h);
      }
      ctx.fillStyle = overlay.color + "E6";
      for (let i = 0; i < data.length; i++) {
        const h = Math.max(S, base - laneY(lane, data[i].y));
        ctx.fillRect(xs[i] - barW / 2, base - h, barW, Math.min(capH, h));
      }
    } else {
      for (let i = 0; i < data.length; i++) {
        const h = Math.max(S, base - laneY(lane, data[i].y));
        ctx.fillStyle = overlay.color + laneBarAlpha(data[i].hl ?? 0);
        ctx.fillRect(xs[i] - barW / 2, base - h, barW, h);
      }
    }
  } else if (data.length >= 2) {
    // Use an unclamped value mapping for gradients so 85 always has the same
    // intensity, even when the visible RSI domain expands to include 100.
    const rsiY = (value: number) => base - (value - lane.min) / (lane.max - lane.min || 1) * lane.height;
    if (overlay.label === "RSI") {
      for (const [threshold, extreme, color] of [[70, 100, RSI_OVERBOUGHT_COLORS[1]], [30, 0, RSI_OVERSOLD_COLORS[1]]] as const) {
        const thresholdY = rsiY(threshold), upper = threshold === 70;
        ctx.save();
        ctx.beginPath();
        ctx.rect(plotLeft, upper ? lane.top : thresholdY, plotWidth,
          upper ? thresholdY - lane.top : base - thresholdY);
        ctx.clip();
        // Closing to the threshold and clipping picks out only actual lobes,
        // including interpolated crossings between observations.
        ctx.beginPath();
        ctx.moveTo(xs[0], thresholdY);
        for (let i = 0; i < data.length; i++) ctx.lineTo(xs[i], laneY(lane, data[i].y));
        ctx.lineTo(xs[data.length - 1], thresholdY);
        ctx.closePath();
        const fill = ctx.createLinearGradient(0, thresholdY, 0, rsiY(extreme));
        fill.addColorStop(0, color + "00");
        fill.addColorStop(0.5, color + "2e");
        fill.addColorStop(1, color + "66");
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.beginPath();
    ctx.moveTo(xs[0], laneY(lane, data[0].y));
    for (let i = 1; i < data.length; i++) ctx.lineTo(xs[i], laneY(lane, data[i].y));
    ctx.strokeStyle = overlay.color;
    if (overlay.label === "RSI") {
      const gradient = ctx.createLinearGradient(0, rsiY(100), 0, rsiY(0));
      for (const [value, color] of [
        [100, RSI_OVERBOUGHT_COLORS[2]], [85, RSI_OVERBOUGHT_COLORS[1]], [70, RSI_OVERBOUGHT_COLORS[0]],
        [70, overlay.color], [30, overlay.color],
        [30, RSI_OVERSOLD_COLORS[0]], [15, RSI_OVERSOLD_COLORS[1]], [0, RSI_OVERSOLD_COLORS[2]],
      ] as const) gradient.addColorStop((100 - value) / 100, color);
      ctx.strokeStyle = gradient;
    }
    ctx.lineWidth = (overlay.lineWidth ?? 1.25) * S;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.setLineDash([]);
    ctx.stroke();
  }

  const name = overlay.axisLabel ?? overlay.label;
  ctx.font = `700 ${9 * S}px 'Segoe UI', system-ui, sans-serif`;
  const nameW = ctx.measureText(name).width;
  if (overlay.label !== "RSI") {
    ctx.fillStyle = "rgba(10, 10, 10, 0.78)";
    ctx.fillRect(plotLeft + 2 * S, lane.top + 3 * S, nameW + 8 * S, 13 * S);
  }
  ctx.fillStyle = overlay.color + "D9";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(name, plotLeft + 6 * S, lane.top + 9.5 * S + 0.5 * S);
  ctx.textBaseline = "alphabetic";
  ctx.restore();
}

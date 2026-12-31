import type { SessionBar } from "../../../../../utils/chart/axis/time/chartXAxis";
import type { ChartOverlay } from "../types";
import { niceScale } from "./axes";
import { drawValueTag } from "../marks/marks";
export const RSI_OVERSOLD_COLORS = ["#17845e", "#34d399", "#64edb9"] as const;
export const RSI_OVERBOUGHT_COLORS = ["#8f0000", "#C80000", "#f01414"] as const;

/** Color is tied to absolute RSI depth, independent of the visible domain. */
function rsiExtremeColor(value: number, upper: boolean): string {
  const depth = Math.max(0, Math.min(30, upper ? value - 70 : 30 - value));
  const colors = upper ? RSI_OVERBOUGHT_COLORS : RSI_OVERSOLD_COLORS;
  const step = depth <= 15 ? 0 : 1, fraction = (depth - step * 15) / 15;
  return "#" + [1, 3, 5].map(offset => {
    const from = parseInt(colors[step].slice(offset, offset + 2), 16);
    const to = parseInt(colors[step + 1].slice(offset, offset + 2), 16);
    return Math.round(from + (to - from) * fraction).toString(16).padStart(2, "0");
  }).join("");
}

/** One bar series' strip under the price plot, and the scale it is drawn on. */
export interface Lane {
  overlay: ChartOverlay;
  top: number;
  height: number;
  min: number;
  max: number;
  ticks: number[];
}

/** Share of the plot height one lane takes, before the per-lane clamp. */
const LANE_SHARE = 0.13;

/**
 * Stack the bar lanes upward from the bottom of the plot, first overlay
 * lowest, and hand back the height that is left for the price. Each lane is
 * scaled on its own: a fixed `domain` when the overlay has one, otherwise zero
 * to the observed peak, with ticks at round values under that peak — so the
 * tallest bar fills its lane rather than stopping at a rounded-up ceiling.
 */
export function layoutLanes(
  laneOverlays: ChartOverlay[],
  plotTop: number,
  plotHeight: number,
  S = 1,
): { priceHeight: number; lanes: Lane[] } {
  if (laneOverlays.length === 0) return { priceHeight: plotHeight, lanes: [] };
  const gap = 8 * S;
  const unit = Math.max(34 * S, Math.min(plotHeight * LANE_SHARE, 72 * S));
  const lanes: Lane[] = [];
  let bottom = plotTop + plotHeight;
  const preferred = laneOverlays.map((overlay) => Math.min(
    unit * (overlay.laneWeight ?? 1),
    overlay.label === "Engagements" ? 165 * S : overlay.lane ? plotHeight * 0.4 : plotHeight,
  ));
  const available = Math.max(34 * S, plotHeight * 0.45 - gap * (laneOverlays.length - 1));
  const scale = Math.min(1, available / preferred.reduce((sum, height) => sum + height, 0));
  for (const [index, overlay] of laneOverlays.entries()) {
    const height = Math.round(preferred[index] * scale);
    let min = 0;
    let max: number;
    let ticks: number[];
    if (overlay.domain) {
      [min, max] = overlay.domain;
      const refs = overlay.refLines ?? (overlay.refLine != null ? [overlay.refLine] : []);
      ticks = refs.length > 0 ? (overlay.label === "RSI" ? refs : [...refs, max]) : [max];
    } else {
      let peak = 0;
      for (const point of overlay.data) {
        if (Number.isFinite(point.y)) peak = Math.max(peak, point.y);
      }
      peak ||= 1;
      max = peak * 1.08;
      const { step } = niceScale(0, peak, 2, overlay.axisTickUnit);
      ticks = [];
      for (let tick = step; tick <= max; tick += step) ticks.push(tick);
      if (ticks.length === 0) ticks = [peak];
    }
    lanes.push({ overlay, top: bottom - height, height, min, max, ticks });
    bottom -= height + (overlay.label === "RSI" ? 2 * S : gap);
  }
  return { priceHeight: Math.max(0, bottom - plotTop), lanes };
}

export function laneY(lane: Lane, value: number): number {
  const span = lane.max - lane.min || 1;
  const ratio = Math.max(0, Math.min(1, (value - lane.min) / span));
  return lane.top + lane.height - ratio * lane.height;
}

/** Histogram bars inside the price plot, rising from the bottom behind the line. */
export function drawBehindPriceBars(
  ctx: CanvasRenderingContext2D,
  overlay: ChartOverlay,
  xs: number[],
  barW: number,
  plotLeft: number,
  plotTop: number,
  plotWidth: number,
  plotHeight: number,
  toOverlayY: (value: number) => number,
  S = 1,
  geometry?: SessionBar[],
) {
  const base = plotTop + plotHeight;
  const data = overlay.data;
  const geometryByIndex = geometry ? new Map(geometry.map(bar => [bar.index, bar])) : null;
  ctx.save();
  ctx.beginPath();
  ctx.rect(plotLeft, plotTop, plotWidth, plotHeight);
  ctx.clip();
  for (let i = 0; i < data.length; i++) {
    const bar = geometryByIndex?.get(i);
    if (geometry && !bar) continue;
    const x = bar?.x ?? xs[i] - barW / 2, width = bar?.width ?? barW;
    const value = overlay.barCap === undefined ? data[i].y : Math.min(data[i].y, overlay.barCap);
    const top = base - (base - toOverlayY(value)) * (overlay.heightShare ?? 1);
    const h = Math.max(S, base - top);
    ctx.fillStyle = overlay.color + (overlay.label === "Volume"
      ? (overlay.barAlphas ?? ["29", "55", "77", "A0"])[Math.min(3, data[i].hl ?? 0)]
      : overlay.label === "Engagements" ? "25" : "35");
    ctx.fillRect(x, base - h, width, h);
    if (overlay.label === "Short vol %") {
      ctx.fillStyle = overlay.color + "A0";
      ctx.fillRect(x, base - h, width, Math.max(S, 1.5 * S));
    }
  }
  ctx.restore();
}

/** A lane's tick labels and latest-value tag, in the right gutter beside it. */
export function drawLaneGutter(
  ctx: CanvasRenderingContext2D,
  lane: Lane,
  gutterX: number,
  S = 1,
) {
  const { overlay } = lane;
  const format = overlay.formatAxisValue ?? overlay.formatValue;
  ctx.font = `${10 * S}px 'Segoe UI', system-ui, sans-serif`;
  ctx.textAlign = "left";
  for (const tick of lane.ticks) {
    const py = laneY(lane, tick);
    ctx.strokeStyle = overlay.color + "40";
    ctx.lineWidth = S;
    ctx.beginPath();
    ctx.moveTo(gutterX, py);
    ctx.lineTo(gutterX + 4 * S, py);
    ctx.stroke();
    ctx.fillStyle = overlay.label === "RSI" ? "#a0a9b8" : "#6f6f6f";
    ctx.fillText(format(tick), gutterX + 7 * S, Math.max(lane.top + 8 * S, py + 3.5 * S));
  }
  if (overlay.lastValueTag && overlay.data.length > 0) {
    const latest = overlay.data[overlay.data.length - 1];
    const tagColor = overlay.label === "RSI" && (latest.y < 30 || latest.y > 70)
      ? rsiExtremeColor(latest.y, latest.y > 70) : overlay.color;
    drawValueTag(
      ctx,
      overlay.formatValue(latest.y),
      gutterX + 2 * S,
      laneY(lane, latest.y),
      tagColor,
      lane.top,
      lane.top + lane.height,
      S,
    );
  }
}

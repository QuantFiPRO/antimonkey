import type { PriceScale } from "../model/axes/axes";
import { drawVerticalChartGrid } from "../../../../utils/chart/display/render/appearance/chartAppearance";
import { dateAxisCandidates,intradayAxisCandidates,layoutAxisLabels } from "../../../../utils/chart/axis/time/chartXAxis";
import type { ExportView,PriceGuide } from "../model/types";
import { nearestIndex } from "../model/marks/marks";
import { drawPriceGuide } from "../model/axes/axes";
import type { PricePoint } from "../../../../utils/chart/axis/price/chartPriceStyle";
import type { CanvasFrameState } from "./frame";

interface PaintFrameAxesOptions {
  view: ExportView | null;
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  hideLabel: boolean | undefined;
  label: string;
  pad: { top: number; right: number; bottom: number; left: number; };
  hideValue: boolean | undefined;
  data: PricePoint[];
  color: string;
  formatValue: (v: number) => string;
  priceAxisOn: boolean;
  gridOn: boolean;
  priceScale: PriceScale;
  toY: (v: number) => number;
  priceAxisOnRight: boolean;
  formatYAxisValue: (v: number, step?: number | undefined) => string;
  ph: number;
  priceGuides: PriceGuide[] | undefined;
  dateAxisOn: boolean | undefined;
  state: CanvasFrameState;
  cw: number;
  useIntradayTimeAxis: boolean;
  marketOpen: number;
  marketClose: number;
  toX: (idxOrTs: number, origX?: number | undefined) => number;
  markers: { x: number; label: string; }[] | undefined;
  ptX: (i: number) => number;
  ch: number;
}

export function paintFrameAxes({
  view, ctx, w, h, hideLabel, label, pad, hideValue, data, color, formatValue, priceAxisOn, gridOn,
  priceScale, toY, priceAxisOnRight, formatYAxisValue, ph, priceGuides, dateAxisOn, state, cw,
  useIntradayTimeAxis, marketOpen, marketClose, toX, markers, ptX, ch,
}: PaintFrameAxesOptions) {
    if (!view) ctx.clearRect(0, 0, w, h);

    if (!hideLabel) {
      ctx.fillStyle = "#666";
      ctx.font = "10px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(label, pad.left, 14);
    }

    if (!hideValue) {
      const lastVal = data[data.length - 1].y;
      ctx.fillStyle = color;
      ctx.font = "bold 12px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(formatValue(lastVal), w - pad.right, 14);
    }

    // Y-axis gridlines and labels: round values only, each centred on its line
    if (priceAxisOn || (view && gridOn)) {
      for (const yVal of priceScale.ticks) {
        const py = toY(yVal);
        if (gridOn) {
          ctx.strokeStyle = "rgba(255, 255, 255, 0.055)";
          ctx.lineWidth = 1;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(pad.left, py);
          ctx.lineTo(w - pad.right, py);
          ctx.stroke();
        }

        if (!priceAxisOn || yVal === 0) continue;
        ctx.fillStyle = "#888";
        ctx.font = "11px 'Segoe UI', system-ui, sans-serif";
        ctx.textAlign = priceAxisOnRight ? "left" : "right";
        ctx.textBaseline = "middle";
        ctx.fillText(formatYAxisValue(yVal, priceScale.step), priceAxisOnRight ? w - pad.right + 8 : pad.left - 8,
          Math.max(pad.top + 7, Math.min(pad.top + ph - 7, py)));
        ctx.textBaseline = "alphabetic";
      }
    }

    for (const guide of priceGuides ?? []) {
      if (!(guide.y > 0)) continue;
      drawPriceGuide(ctx, toY(guide.y), guide.label, pad.left, w - pad.right, guide.color ?? "#9ca3af", 1);
    }

    // One bottom axis: positions always refer to actual price observations.
    if (dateAxisOn || (view && gridOn)) {
      ctx.font = "11px 'Segoe UI', system-ui, sans-serif";
      if (!state.axisCache || state.axisCache.width !== cw) {
        const candidates = useIntradayTimeAxis ? intradayAxisCandidates(marketOpen, marketClose, time => toX(0, time), cw)
          : markers?.length ? markers.map(marker => ({ time: marker.x, x: ptX(nearestIndex(data, marker.x)), label: new Date(marker.x).toLocaleDateString("en-US", { month: "short", year: "2-digit" }) }))
          : dateAxisCandidates(data, ptX, cw);
        state.axisCache = { width: cw, labels: layoutAxisLabels(candidates, pad.left, pad.left + cw, text => ctx.measureText(text).width) };
      }
      for (const tick of state.axisCache.labels) {
        if (gridOn) drawVerticalChartGrid(ctx, tick.x, { x: pad.left, y: pad.top, width: cw, height: ch });
        if (!dateAxisOn) continue;
        ctx.fillStyle = "#888"; ctx.textAlign = "left";
        ctx.fillText(tick.label, tick.left, pad.top + ch + 28);
      }
    }
}

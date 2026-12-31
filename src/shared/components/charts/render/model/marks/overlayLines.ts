import type { ChartOverlay } from "../types";
import { drawValueTag } from "./marks";
import type { OverlayAxisScale } from "../axes/axes";

interface DrawOverlayLinesOptions {
  lineOverlays: ChartOverlay[];
  overlayAxisScale: (overlayItem: ChartOverlay) => OverlayAxisScale | undefined;
  overlayAxisY: (scale: OverlayAxisScale, value: number) => number;
  toY: (v: number) => number;
  overlayPixelX: (overlayItem: ChartOverlay, i: number) => number;
  ctx: CanvasRenderingContext2D;
  pad: { top: number; right: number; bottom: number; left: number; };
  ph: number;
  visibleAxisScales: OverlayAxisScale[];
  w: number;
  priceAxisOnRight: boolean;
  overlayAxisLaneWidth: 56;
}

export function drawOverlayLines({
  lineOverlays, overlayAxisScale, overlayAxisY, toY, overlayPixelX, ctx, pad, ph, visibleAxisScales, w,
  priceAxisOnRight, overlayAxisLaneWidth,
}: DrawOverlayLinesOptions) {
  // ── Line overlays (MA lines, non-bar series — supports multiple) ──
  for (const ov of lineOverlays) {
    const oData = ov.data;
    const axisScale = overlayAxisScale(ov);
    const oPlotY = axisScale
      ? (value: number) => overlayAxisY(axisScale, value)
      : toY;

    const oToPixelX = (i: number) => overlayPixelX(ov, i);

    if (ov.band && ov.band.upper.length === oData.length) {
      ctx.beginPath();
      ctx.moveTo(oToPixelX(0), oPlotY(oData[0].y));
      for (let i = 1; i < oData.length; i++) ctx.lineTo(oToPixelX(i), oPlotY(oData[i].y));
      for (let i = oData.length - 1; i >= 0; i--) ctx.lineTo(oToPixelX(i), oPlotY(ov.band.upper[i]));
      ctx.closePath();
      ctx.fillStyle = ov.band.color;
      ctx.fill();
    }

    // Gradient fill (skip for same-scale to keep chart clean — just draw the line)
    if (!ov.sameScale && ov.showFill !== false) {
      const oGradient = ctx.createLinearGradient(0, pad.top, 0, pad.top + ph);
      oGradient.addColorStop(0, ov.color + "18");
      oGradient.addColorStop(1, ov.color + "03");

      ctx.beginPath();
      ctx.moveTo(oToPixelX(0), oPlotY(oData[0].y));
      for (let i = 1; i < oData.length; i++) ctx.lineTo(oToPixelX(i), oPlotY(oData[i].y));
      ctx.lineTo(oToPixelX(oData.length - 1), pad.top + ph);
      ctx.lineTo(oToPixelX(0), pad.top + ph);
      ctx.closePath();
      ctx.fillStyle = oGradient;
      ctx.fill();
    }

    ctx.beginPath();
    ctx.moveTo(oToPixelX(0), oPlotY(oData[0].y));
    for (let i = 1; i < oData.length; i++) ctx.lineTo(oToPixelX(i), oPlotY(oData[i].y));
    ctx.strokeStyle = ov.color;
    ctx.lineWidth = ov.lineWidth ?? 1.5;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.setLineDash(ov.dashed === false ? [] : ov.dashed || ov.sameScale ? [6, 3] : []);
    ctx.stroke();
    ctx.setLineDash([]);

  }

  // One right-axis lane per independent group. Group members share this exact scale.
  for (let groupIndex = 0; groupIndex < visibleAxisScales.length; groupIndex++) {
    const axisScale = visibleAxisScales[groupIndex];
    const axisX = w - pad.right + (priceAxisOnRight ? 48 : 0) + groupIndex * overlayAxisLaneWidth;
    for (let tickIndex = 0; tickIndex <= axisScale.steps; tickIndex++) {
      const tickValue = axisScale.niceMin + axisScale.step * tickIndex;
      const py = overlayAxisY(axisScale, tickValue);
      ctx.strokeStyle = axisScale.color + "33";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(axisX, py);
      ctx.lineTo(axisX + 4, py);
      ctx.stroke();
      ctx.fillStyle = "#888";
      ctx.font = "11px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(axisScale.formatValue(tickValue), axisX + 8, py + 4);
    }

    if (!axisScale.overlays.every((item) => item.hideAxisTitle)) {
      const axisMidY = pad.top + ph / 2;
      ctx.save();
      ctx.translate(axisX + overlayAxisLaneWidth - 2, axisMidY);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = axisScale.color + "66";
      ctx.font = "bold 9px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(axisScale.label, 0, 0);
      ctx.restore();
    }

    for (const tagged of axisScale.overlays) {
      if (!tagged.lastValueTag || tagged.data.length === 0) continue;
      const latest = tagged.data[tagged.data.length - 1];
      drawValueTag(
        ctx,
        tagged.formatValue(latest.y),
        axisX + 2,
        overlayAxisY(axisScale, latest.y),
        tagged.color,
        pad.top,
        pad.top + ph,
      );
    }
  }
}

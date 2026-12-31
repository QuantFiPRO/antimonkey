import type { RefObject } from "react";
import { hasOhlc, type ChartPriceStyle, type PricePoint } from "../../../../../utils/chart/axis/price/chartPriceStyle";
import { sessionEndpointColor, type AfterHoursRegion } from "../../../../../utils/chart/axis/time/chartSessionColor";
import { tradingSegment, type SessionModel } from "../../../../../utils/market/sessions/tradingSessions";
import { cadenceTooltipRows, type cadenceObservations } from "../../../../views/market/historical/IRCadenceChart";
import type { LineChartProps, HoverInfo, ChartOverlay } from "../types";
import { nearestIndex } from "../marks/marks";
import { setupStudyRows } from "./setupStudyHover";

interface ChartHoverOptions {
  hoverRef: RefObject<HoverInfo | null>;
  data: PricePoint[];
  interactive: boolean | undefined;
  cadencePoint: ReturnType<typeof cadenceObservations>[number]["point"] | null;
  cadenceData: ReturnType<typeof cadenceObservations>;
  toX: (coordinate: number) => number;
  ptX: (index: number) => number;
  toY: (price: number) => number;
  pad: { left: number; top: number };
  cw: number;
  ch: number;
  cadenceTop: number;
  color: string;
  isIntraday: boolean;
  session: SessionModel | null;
  label: string;
  formatValue: LineChartProps["formatValue"];
  priceStyle: ChartPriceStyle;
  allOverlays: ChartOverlay[];
  dailyTooltipTotals: Map<ChartOverlay, Map<string, number>>;
  dataDayKeys: string[];
  dailyIndex: Map<ChartOverlay, Map<string, number>>;
  afterHours: AfterHoursRegion | null;
}

export function drawChartHover(ctx: CanvasRenderingContext2D, {
  hoverRef, data, interactive, cadencePoint, cadenceData, toX, ptX, toY, pad, cw, ch, cadenceTop,
  color, isIntraday, session, label, formatValue, priceStyle, allOverlays, dailyTooltipTotals,
  dataDayKeys, dailyIndex, afterHours,
}: ChartHoverOptions) {
  const hover = hoverRef.current;
  const hoverIndex = hover?.dataIndex ?? -1;
  const pt = hoverIndex >= 0 && hoverIndex < data.length ? data[hoverIndex] : null;
  if (hover && !pt) hoverRef.current = null;
  if (interactive && hover && pt) {
    const px = cadencePoint && hover.cadenceIndex != null ? toX(cadenceData[hover.cadenceIndex].coordinate) : ptX(hoverIndex);
    const py = toY(pt.y);

    // Dim area to the RIGHT of hover
    const dimX = px;
    const dimW = pad.left + cw - dimX;
    if (dimW > 0 && !cadencePoint) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
      ctx.fillRect(dimX, pad.top, dimW, ch);
    }

    // Vertical crosshair
    ctx.strokeStyle = "#ffffff33";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(px, cadencePoint ? cadenceTop + 34 : pad.top);
    ctx.lineTo(px, cadencePoint ? pad.top + ch - 10 : pad.top + ch);
    ctx.stroke();
    ctx.setLineDash([]);

    // After-hours is painted in its own colour (up/down against the regular close), so the
    // dot and swatches take the colour of the stretch the cursor is on.
    const dotColor = sessionEndpointColor(pt.x, color, afterHours);
    if (!cadencePoint) {
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fillStyle = dotColor;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px, py, 8, 0, Math.PI * 2);
      ctx.fillStyle = dotColor + "44";
      ctx.fill();
    }

    // Tooltip — one square panel beside the crosshair: the time on top,
    // then a row per series (swatch, name, value), price first.
    const date = new Date(cadencePoint ? `${cadencePoint.dateKey}T16:00:00Z` : pt.x);
    const dateStr = !cadencePoint && isIntraday
      ? date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true }) + (session ? ` · ${{ premarket: "Premarket", regular: "Regular", afterhours: "After-hours", overnight: "Overnight" }[tradingSegment(pt.x)]}` : "")
      : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

    const rows: { color: string; name: string; value: string }[] = [
      { color: dotColor, name: isIntraday && hasOhlc(pt) && priceStyle !== "candles" ? `${label} close` : label, value: formatValue(pt.y) },
    ];
    if (!cadencePoint && isIntraday && priceStyle !== "candles" && hasOhlc(pt)) rows.push({ color: dotColor, name: "Bar open", value: formatValue(pt.open) });
    if (cadencePoint) { rows.length = 0; rows.push(...cadenceTooltipRows(cadencePoint)); }
    if (!cadencePoint && priceStyle === "candles" && hasOhlc(pt)) {
      for (const [name, value] of [["Open", pt.open], ["High", pt.high], ["Low", pt.low], ["Close", pt.close]] as const) {
        rows.push({ color: dotColor, name, value: formatValue(value) });
      }
    }
    for (const ov of cadencePoint ? [] : allOverlays) {
      if (ov.study) { rows.push(...setupStudyRows(ov.study, pt.x, pt.y, formatValue)); continue; }
      if (ov.hideTooltip) continue;
      if (ov.aggregateTooltipByDay) {
        const value = dailyTooltipTotals.get(ov)?.get(dataDayKeys[hoverIndex]);
        if (value !== undefined) rows.push({ color: ov.color, name: ov.label, value: ov.formatValue(value) });
        continue;
      }
      if (ov.daily) {
        // A daily series answers only for its own session — hovering a
        // quiet Tuesday must not borrow Wednesday's value.
        const dayIdx = dailyIndex.get(ov)?.get(dataDayKeys[hoverIndex]);
        if (dayIdx !== undefined) {
          rows.push({ color: ov.color, name: ov.label, value: ov.formatValue(ov.data[dayIdx].y) });
        }
        continue;
      }
      const bestOIdx = nearestIndex(ov.data, pt.x);
      const bestODist = Math.abs(ov.data[bestOIdx].x - pt.x);
      if (bestODist < 2 * 86400000) {
        rows.push({ color: ov.color, name: ov.label, value: ov.formatValue(ov.data[bestOIdx].y) });
      }
    }

    const tipFont = "11px 'Segoe UI', system-ui, sans-serif";
    const tipValueFont = "600 11px 'Segoe UI', system-ui, sans-serif";
    const tipHeadFont = "10px 'Segoe UI', system-ui, sans-serif";
    const tipPadX = 10, tipPadY = 8, tipHeadH = 16, tipRowH = 17, tipSwatch = 7;
    ctx.font = tipHeadFont;
    const headW = ctx.measureText(dateStr).width;
    ctx.font = tipFont;
    const nameW = Math.max(...rows.map((row) => ctx.measureText(row.name).width));
    ctx.font = tipValueFont;
    const valueW = Math.max(...rows.map((row) => ctx.measureText(row.value).width));
    const tipW = Math.ceil(tipPadX * 2 + Math.max(headW, tipSwatch + 7 + nameW + 20 + valueW));
    const tipH = Math.ceil(tipPadY * 2 + tipHeadH + rows.length * tipRowH - 2);

    let tipX = px + 14;
    if (tipX + tipW > pad.left + cw) tipX = px - 14 - tipW;
    tipX = Math.max(pad.left + 2, tipX);
    // Centred on the cursor, kept inside the plot; the cadence strip keeps its fixed spot.
    const tipY = cadencePoint ? Math.max(pad.top + 6, cadenceTop - tipH + 26)
      : Math.max(pad.top + 6, Math.min(hover.mouseY - tipH / 2, pad.top + ch - tipH - 6));

    ctx.fillStyle = "rgba(12, 12, 12, 0.95)";
    ctx.fillRect(tipX, tipY, tipW, tipH);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 1;
    ctx.strokeRect(tipX + 0.5, tipY + 0.5, tipW - 1, tipH - 1);

    ctx.textAlign = "left";
    ctx.font = tipHeadFont;
    ctx.fillStyle = "#8a8a8a";
    ctx.fillText(dateStr, tipX + tipPadX, tipY + tipPadY + 10);

    rows.forEach((row, rowIndex) => {
      const rowTop = tipY + tipPadY + tipHeadH + rowIndex * tipRowH;
      ctx.fillStyle = row.color;
      ctx.fillRect(tipX + tipPadX, rowTop + 3, tipSwatch, tipSwatch);
      ctx.font = tipFont;
      ctx.fillStyle = "#9a9a9a";
      ctx.textAlign = "left";
      ctx.fillText(row.name, tipX + tipPadX + tipSwatch + 7, rowTop + 10);
      ctx.font = tipValueFont;
      ctx.fillStyle = "#e8e8e8";
      ctx.textAlign = "right";
      ctx.fillText(row.value, tipX + tipW - tipPadX, rowTop + 10);
    });
    ctx.textAlign = "left";
  }
}

import { drawPriceBars, type PricePoint, type ChartPriceStyle } from "../../../../../utils/chart/axis/price/chartPriceStyle";
import { drawPriceArea, type PriceAreaCache } from "../../../../../utils/chart/display/render/appearance/chartAppearance";
import type { ChartDomain, MarketPoint } from "../../../../../utils/chart/display/render/transition/chartTransition";
import { MARKET_DOWN, MARKET_UP } from "../../../../../support/theme/market/marketColors";
import { observationRuns, sessionFractionAt, type SessionModel } from "../../../../../utils/market/sessions/tradingSessions";
import { afterHoursRegion, paintSessionColors, type AfterHoursRegion } from "../../../../../utils/chart/axis/time/chartSessionColor";
import type { RegularClose } from "../../../../../utils/market/sessions/quotes/sessionQuote";
import type { ActiveMarketTransition, ExportView } from "../types";
import { drawMarketLine } from "./marks";
import type { prepareCanvasData } from "../model";

interface DrawPriceSeriesOptions {
  style: "line" | "bars";
  data: PricePoint[];
  cw: number;
  toY: (v: number) => number;
  ctx: CanvasRenderingContext2D;
  pad: { top: number; right: number; bottom: number; left: number; };
  ch: number;
  color: string;
  ptX: (i: number) => number;
  transition: ActiveMarketTransition | null;
  animatedDomain: ChartDomain | null;
  useLog: boolean;
  priceTop: number;
  priceHeight: number;
  priceStyle: ChartPriceStyle;
  plotRect: { x: number; y: number; width: number; height: number; };
  suppressPriceFill: boolean;
  fillIntensity: number;
  sessionNow: number | undefined;
  transitionFade: number;
  session: SessionModel | null;
  runs: ReturnType<typeof prepareCanvasData>["runs"];
  priceAreaCache: PriceAreaCache;
  idxMax: number;
  afterHours: AfterHoursRegion | null;
  toX: (idxOrTs: number, origX?: number | undefined) => number;
  endpointColor: string;
  live: boolean;
  loading: boolean;
  pulseStartedAt: number;
  view: ExportView | null;
  reduceMotion: boolean;
  liveMarkerRef: React.RefObject<HTMLSpanElement | null>;
  transitionProgress: number;
}

export function drawPriceSeries({
  style, data, cw, toY, ctx, pad, ch, color, ptX, transition, animatedDomain, useLog, priceTop,
  priceHeight, priceStyle, plotRect, suppressPriceFill, fillIntensity, sessionNow, transitionFade,
  session, runs, priceAreaCache, idxMax, afterHours, toX, endpointColor, live, loading, pulseStartedAt,
  view, reduceMotion, liveMarkerRef, transitionProgress,
}: DrawPriceSeriesOptions) {
  // ── Main chart fill + line ──
  if (style === "bars") {
    const spacing = data.length > 1 ? cw / (data.length - 1) : cw;
    const barW = Math.max(1, Math.min(spacing * 0.72, 32));
    const baseY = toY(0);
    ctx.save();
    ctx.beginPath();
    ctx.rect(pad.left, pad.top, cw, ch);
    ctx.clip();
    for (let i = 0; i < data.length; i++) {
      const topY = toY(data[i].y);
      const emphasized = (data[i].hl ?? 0) > 0;
      ctx.fillStyle = color + (emphasized ? "F2" : "A8");
      ctx.fillRect(ptX(i) - barW / 2, topY, barW, Math.max(1, baseY - topY));
    }
    ctx.restore();
  } else if (transition && animatedDomain) {
    const animatedXRange = animatedDomain.xMax - animatedDomain.xMin || 1;
    const animatedToX = (marketX: number) =>
      pad.left + ((marketX - animatedDomain.xMin) / animatedXRange) * cw;
    const animatedToY = useLog
      ? (() => {
          const animatedLogMin = Math.log(Math.max(animatedDomain.yMin, 1e-9));
          const animatedLogRange =
            Math.log(Math.max(animatedDomain.yMax, 1e-9)) - animatedLogMin || 1;
          return (value: number) =>
            priceTop + priceHeight
            - ((Math.log(Math.max(value, 1e-9)) - animatedLogMin) / animatedLogRange) * priceHeight;
        })()
      : (value: number) =>
          priceTop + priceHeight
          - ((value - animatedDomain.yMin) / (animatedDomain.yMax - animatedDomain.yMin || 1)) * priceHeight;

    const paintLayer = (points: (PricePoint & MarketPoint)[], layerColor: string, opacity: number, layerRuns?: ReturnType<typeof observationRuns>, layerSession?: SessionModel | null, layerClose?: RegularClose | null) => {
      if (priceStyle === "candles") {
        ctx.save();
        ctx.globalAlpha *= opacity;
        let spacing = cw;
        for (let i = 1; i < points.length; i++) { const gap = animatedToX(points[i].marketX) - animatedToX(points[i - 1].marketX); if (gap > 0) spacing = Math.min(spacing, gap); }
        for (const run of layerRuns ?? [{ from: 0, to: points.length - 1 }]) drawPriceBars(ctx, points.slice(run.from, run.to + 1), index => animatedToX(points[run.from + index].marketX), animatedToY,
          plotRect, 1, spacing);
        ctx.restore();
      } else {
        const base = layerSession && points.length ? points[0].marketX - sessionFractionAt(layerSession, points[0].x) : 0;
        drawMarketLine(ctx, points, animatedToX, animatedToY, layerColor, opacity,
          pad.left, priceTop, cw, priceHeight, priceStyle === "gradient" && !suppressPriceFill, fillIntensity, layerRuns,
          layerSession ? { region: afterHoursRegion(points, layerClose, sessionNow ?? Date.now()), timeToX: time => animatedToX(base + sessionFractionAt(layerSession, time)) } : undefined);
      }
    };
    for (const layer of transition.layers) paintLayer(layer.points, layer.color, layer.opacity * (1 - transitionFade), layer.runs, layer.session, layer.regularClose);
    paintLayer(transition.target, transition.targetColor, transitionFade, session ? runs : undefined, transition.session, transition.regularClose);
  } else if (priceStyle === "candles") {
    let spacing = cw;
    for (let i = 1; i < data.length; i++) { const gap = ptX(i) - ptX(i - 1); if (gap > 0) spacing = Math.min(spacing, gap); }
    if (session) for (const run of runs) {
      ctx.save(); ctx.globalAlpha = session.spans.some(span => span.segment === run.segment && span.active) ? 1 : 0.55;
      drawPriceBars(ctx, data.slice(run.from, run.to + 1), i => ptX(run.from + i), toY, plotRect, 1, spacing);
      ctx.restore();
    } else drawPriceBars(ctx, data, ptX, toY, plotRect);
  } else {
    // ── Standard price path; 1D after-hours has an independent return color ──
    const paintPrice = (paintColor: string) => {
      if (priceStyle === "gradient" && !suppressPriceFill) {
        // Preserve the fill opacity; completed-session shading is applied below.
        drawPriceArea(ctx, data.length, ptX, index => toY(data[index].y), paintColor, plotRect, fillIntensity, session ? runs.filter(run => run.fill) : undefined, priceAreaCache, "settled");
      }

      const priceRuns = session ? runs : [{ from: 0, to: idxMax, segment: "regular" as const, fill: true }];
      for (const run of priceRuns) {
        const active = session?.spans.some(span => span.segment === run.segment && span.active);
        ctx.globalAlpha = !session || active ? 1 : 0.55;
        ctx.beginPath(); ctx.moveTo(ptX(run.from), toY(data[run.from].y));
        for (let i = run.from + 1; i <= run.to; i++) ctx.lineTo(ptX(i), toY(data[i].y));
        if (run.from === run.to) { ctx.arc(ptX(run.from), toY(data[run.from].y), 1.4, 0, Math.PI * 2); ctx.fillStyle = paintColor; ctx.fill(); }
        ctx.strokeStyle = paintColor; ctx.lineWidth = data.length > 100 ? 1.5 : 2;
        ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.setLineDash([]); ctx.stroke();
      }
    };
    paintSessionColors(ctx, color, afterHours, time => toX(0, time), plotRect, paintPrice);
    ctx.globalAlpha = 1;
    // End dot
    const lastPx = ptX(idxMax);
    const lastPy = toY(data[idxMax].y);
    ctx.beginPath();
    ctx.arc(lastPx, lastPy, 3, 0, Math.PI * 2);
    ctx.fillStyle = endpointColor;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(lastPx, lastPy, 6, 0, Math.PI * 2);
    ctx.fillStyle = endpointColor + "44";
    ctx.fill();
    // The live halo shares the endpoint's exact canvas coordinates, including
    // DPR, pane scaling and resize. A DOM overlay can drift from the stroke.
    const pulseProgress = live && !loading ? (performance.now() % 2400) / 2400 : (performance.now() - pulseStartedAt) / 650;
    if (!view && !reduceMotion && pulseProgress >= 0 && pulseProgress < 1) {
      ctx.beginPath();
      ctx.arc(lastPx, lastPy, 7 + pulseProgress * 9, 0, Math.PI * 2);
      ctx.strokeStyle = endpointColor;
      ctx.globalAlpha = (1 - pulseProgress) * 0.22;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  if (!view && liveMarkerRef.current) {
    const marker = liveMarkerRef.current, last = data[idxMax];
    marker.style.color = priceStyle === "candles" ? last.y >= (last.open ?? last.y) ? MARKET_UP : MARKET_DOWN : endpointColor;
    const candleTop = priceStyle === "candles" ? Math.min(toY(last.open ?? last.y), toY(last.y)) : toY(last.y);
    marker.style.left = `${ptX(idxMax)}px`;
    marker.style.top = `${candleTop}px`;
    marker.style.height = priceStyle === "candles" ? `${Math.max(3, Math.abs(toY(last.open ?? last.y) - toY(last.y)))}px` : "6px";
    marker.style.visibility = loading || (transition && transitionProgress < 1) ? "hidden" : "visible";
  }
}

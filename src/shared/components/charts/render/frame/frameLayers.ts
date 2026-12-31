import { sessionShadeStops,type PriceAreaCache } from "../../../../utils/chart/display/render/appearance/chartAppearance";
import type { ChartDomain } from "../../../../utils/chart/display/render/transition/chartTransition";
import { dailyBarGeometry } from "../../../../utils/chart/axis/time/chartXAxis";
import { chartSessionShades,type SessionModel,type TradingSegment } from "../../../../utils/market/sessions/tradingSessions";
import { drawIRCadenceChart,type CadenceObservation,type IRCadenceView } from "../../../views/market/historical/IRCadenceChart";
import type { ChartOverlay,ActiveMarketTransition,ExportView,HoverInfo } from "../model/types";
import {
drawLogoWatermark,
drawWatermark,
nearestIndex,
interpolatedIndex,
type CycleReturn,
computeCycleReturns,
drawCycleMarkers,
cycleReturnTint,
sessionWidthPx,
} from "../model/marks/marks";
import { drawBehindPriceBars, drawLaneGutter, type Lane } from "../model/axes/lanes";
import { isLaneOverlay, isBehindPriceOverlay, drawLane } from "./paint/paintLane";
import type { OverlayAxisScale } from "../model/axes/axes";
import { drawPriceSeries } from "../model/marks/priceSeries";
import { drawOverlayLines } from "../model/marks/overlayLines";
import { drawSetupStudies } from "../model/marks/setupStudies";
import type { PricePoint,ChartPriceStyle } from "../../../../utils/chart/axis/price/chartPriceStyle";
import type { AfterHoursRegion } from "../../../../utils/chart/axis/time/chartSessionColor";

/** Black over completed sessions, easing out where it meets the live session. */
const SESSION_SHADE_ALPHA = 0.14;
const SESSION_SHADE_FEATHER = 32;

interface PaintFrameLayersOptions {
  useIntradayTimeAxis: boolean;
  session: SessionModel | null;
  pad: { top: number; right: number; bottom: number; left: number; };
  sessionOverlayCoordinates: Map<ChartOverlay, number[]>;
  cw: number;
  toX: (idxOrTs: number, origX?: number | undefined) => number;
  useMarketSpacing: boolean;
  marketOverlayCoordinates: Map<ChartOverlay, number[]>;
  useIndexSpacing: boolean;
  data: PricePoint[];
  regularOpen: number;
  showOpenBoundary: boolean | null;
  ctx: CanvasRenderingContext2D;
  ph: number;
  markers: { x: number; label: string; }[] | undefined;
  idxMax: number;
  ptX: (i: number) => number;
  ch: number;
  rangeLabel: string | undefined;
  label: string;
  useLog: boolean;
  view: ExportView | null;
  watermarkLabel: string | undefined;
  watermarkImage: string | undefined;
  watermarkAsset: HTMLCanvasElement | null;
  watermarkColor: string | undefined;
  allOverlays: ChartOverlay[];
  needsDayKeys: boolean;
  marketData: { marketX: number; sessionFraction: number; sessionKey: string; weekend: boolean; x: number; y: number; hl?: number | undefined; open?: number | undefined; high?: number | undefined; low?: number | undefined; close?: number | undefined; }[];
  sessionPointCounts: Map<string, number>;
  sessionCount: number;
  overlayAxisScale: (overlayItem: ChartOverlay) => OverlayAxisScale | undefined;
  overlayAxisY: (scale: OverlayAxisScale, value: number) => number;
  overlayDayKeys: Map<ChartOverlay, string[]>;
  lanes: Lane[];
  style: "line" | "bars";
  toY: (v: number) => number;
  color: string;
  transition: ActiveMarketTransition | null;
  animatedDomain: ChartDomain | null;
  priceTop: number;
  priceHeight: number;
  priceStyle: ChartPriceStyle;
  plotRect: { x: number; y: number; width: number; height: number; };
  fillIntensity: number;
  sessionNow: number | undefined;
  transitionFade: number;
  runs: { from: number; to: number; segment: TradingSegment; fill: boolean; }[];
  priceAreaCache: PriceAreaCache;
  afterHours: AfterHoursRegion | null;
  endpointColor: string;
  live: boolean;
  loading: boolean;
  pulseStartedAt: number;
  reduceMotion: boolean;
  liveMarkerRef: React.RefObject<HTMLSpanElement | null>;
  transitionProgress: number;
  visibleAxisScales: OverlayAxisScale[];
  w: number;
  priceAxisOnRight: boolean;
  overlayAxisLaneWidth: 56;
  hoverRef: React.RefObject<HoverInfo | null>;
  cadenceData: CadenceObservation[];
  cadence: IRCadenceView | undefined;
  cadenceTop: number;
  cadenceHeight: number;
}

export function paintFrameLayers({
  useIntradayTimeAxis, session, pad, sessionOverlayCoordinates, cw, toX, useMarketSpacing,
  marketOverlayCoordinates, useIndexSpacing, data, regularOpen, showOpenBoundary, ctx, ph, markers,
  idxMax, ptX, ch, rangeLabel, label, useLog, view, watermarkLabel, watermarkImage, watermarkAsset,
  watermarkColor, allOverlays, needsDayKeys, marketData, sessionPointCounts, sessionCount,
  overlayAxisScale, overlayAxisY, overlayDayKeys, lanes, style, toY, color, transition, animatedDomain,
  priceTop, priceHeight, priceStyle, plotRect, fillIntensity, sessionNow, transitionFade, runs,
  priceAreaCache, afterHours, endpointColor, live, loading, pulseStartedAt, reduceMotion, liveMarkerRef,
  transitionProgress, visibleAxisScales, w, priceAxisOnRight, overlayAxisLaneWidth, hoverRef,
  cadenceData, cadence, cadenceTop, cadenceHeight,
}: PaintFrameLayersOptions) {
    // Helper: pixel X for an overlay point (shared by bar + line overlays)
    const overlayPixelX = (overlayItem: ChartOverlay, i: number) => {
      const oData = overlayItem.data;
      if (useIntradayTimeAxis) return session ? pad.left + sessionOverlayCoordinates.get(overlayItem)![i] * cw : toX(0, oData[i].x);
      if (useMarketSpacing) {
        return toX(marketOverlayCoordinates.get(overlayItem)?.[i] ?? 0);
      }
      if (useIndexSpacing) return toX(interpolatedIndex(data, oData[i].x));
      return toX(0, oData[i].x);
    };

    if (session) for (const [i, span] of session.spans.entries()) {
      const left = toX(0, span.start);
      // Premarket's clock windows only change widths; a rule belongs to a change of session.
      if (span.start > session.start && span.segment !== session.spans[i - 1]?.segment && (span.start !== regularOpen || showOpenBoundary)) { ctx.strokeStyle = "rgba(255,255,255,0.10)"; ctx.lineWidth = 1; ctx.setLineDash([2, 5]);
        ctx.beginPath(); ctx.moveTo(left, 0); ctx.lineTo(left, pad.top + ch + pad.bottom); ctx.stroke(); ctx.setLineDash([]); }
    }
    // ── OPEX cycle markers — behind watermark, bars, and price line ──
    let cycleReturns: (CycleReturn | null)[] = [];
    if (markers && markers.length > 0) {
      const mIdxs = markers.map((m) => nearestIndex(data, m.x));
      cycleReturns = computeCycleReturns(data, [0, ...mIdxs, idxMax]);
      const mPxs = markers.map((m, i) => ({
        px: useIntradayTimeAxis
          ? toX(0, m.x)
          : useIndexSpacing || useMarketSpacing
            ? ptX(mIdxs[i])
            : toX(0, m.x),
        label: m.label,
        returnPct: cycleReturns[i + 1]?.pct,
      }));
      drawCycleMarkers(ctx, mPxs, pad.left, pad.top, cw, ch, 1, cycleReturns.map((cycle) => (cycle ? cycleReturnTint(cycle.pct) : null)));
    }

    // ── Watermark — behind bars and price line ──
    const defaultWatermark = rangeLabel ? `${label} ${rangeLabel}${useLog ? " LOG" : ""}` : "";
    const watermarkText = view
      ? view.watermark ? watermarkLabel || defaultWatermark : ""
      : watermarkLabel !== undefined ? watermarkLabel : defaultWatermark;
    if (watermarkText) {
      if (watermarkImage) drawLogoWatermark(ctx, watermarkAsset, pad.left, pad.top, cw, ph);
      else drawWatermark(
        ctx,
        watermarkText,
        pad.left,
        pad.top,
        cw,
        ph,
        42,
        watermarkColor,
      );
    }

    const lineOverlays = allOverlays.filter((o) => !o.study && !isLaneOverlay(o) && o.style !== "bars");
    const suppressPriceFill = allOverlays.some(o => !!o.study || isBehindPriceOverlay(o));

    // ── Bar lanes, each on its own strip under the price ──
    const sessionBounds = new Map<string, [number, number]>();
    if (needsDayKeys) for (let i = 0; i < marketData.length; i++) {
      const p = marketData[i];
      if (!sessionBounds.has(p.sessionKey)) {
        const base = Math.round(p.marketX - p.sessionFraction);
        const single = sessionPointCounts.get(p.sessionKey) === 1;
        sessionBounds.set(p.sessionKey, single ? [toX(p.marketX - 0.5), toX(p.marketX + 0.5)] : [toX(base), toX(base + 1)]);
      }
    }
    const dayPx = sessionWidthPx(data, cw, useIndexSpacing || useMarketSpacing, sessionCount);
    for (const ov of allOverlays.filter(isBehindPriceOverlay)) {
      const axisScale = overlayAxisScale(ov);
      if (!axisScale) continue;
      const oData = ov.data;
      const xs = oData.map((_, i) => overlayPixelX(ov, i));
      const spacing = oData.length > 1 ? cw / (oData.length - 1) : cw;
      const barW = ov.daily
        ? Math.max(1, Math.min(dayPx * 0.62, 18))
        : Math.max(1, Math.min(spacing * 0.6, 14));
      drawBehindPriceBars(
        ctx,
        ov,
        xs,
        barW,
        pad.left,
        pad.top,
        cw,
        ph,
        (value) => overlayAxisY(axisScale, value),
        1,
        ov.daily ? dailyBarGeometry(oData.map(p => p.x), sessionBounds, ov.label === "Short vol %" ? 0.94 : 0.65, overlayDayKeys.get(ov)) : undefined,
      );
    }
    for (const lane of lanes) {
      const oData = lane.overlay.data;
      const xs = oData.map((_, i) => overlayPixelX(lane.overlay, i));
      const spacing = oData.length > 1 ? cw / (oData.length - 1) : cw;
      const barW = lane.overlay.daily
        ? Math.max(1, Math.min(dayPx * 0.62, 18))
        : Math.max(1, Math.min(spacing * 0.6, 14));
      drawLane(ctx, lane, xs, barW, pad.left, cw);
    }

    drawSetupStudies({ ctx, overlays: allOverlays, pixelX: overlayPixelX, toY, plot: plotRect, foreground: false, opacity: transitionFade });
    drawPriceSeries({
      style, data, cw, toY, ctx, pad, ch, color, ptX, transition, animatedDomain, useLog, priceTop,
      priceHeight, priceStyle, plotRect, suppressPriceFill, fillIntensity, sessionNow, transitionFade,
      session, runs, priceAreaCache, idxMax, afterHours, toX, endpointColor, live, loading,
      pulseStartedAt, view, reduceMotion, liveMarkerRef, transitionProgress,
    });

    drawOverlayLines({
      lineOverlays, overlayAxisScale, overlayAxisY, toY, overlayPixelX, ctx, pad, ph, visibleAxisScales,
      w, priceAxisOnRight, overlayAxisLaneWidth,
    });

    drawSetupStudies({ ctx, overlays: allOverlays, pixelX: overlayPixelX, toY, plot: plotRect, foreground: true, opacity: transitionFade });
    const cadencePoint = hoverRef.current?.cadenceIndex == null ? null : cadenceData[hoverRef.current.cadenceIndex]?.point ?? null;
    if (cadence) drawIRCadenceChart(ctx, cadence, cadenceData,
      { left: pad.left, right: pad.left + cw, top: cadenceTop, height: cadenceHeight }, coordinate => toX(coordinate), view ? null : cadencePoint);

    // Black composited over the completed session actually darkens the line,
    // fill and bars. A white rectangle behind them brightened the background.
    if (session) {
      const base = transition?.target[0] ? Math.round(transition.target[0].marketX - transition.target[0].sessionFraction) : 0;
      const shadeX = animatedDomain ? (fraction: number) => pad.left + (base + fraction - animatedDomain.xMin) / (animatedDomain.xMax - animatedDomain.xMin || 1) * cw
        : (fraction: number) => pad.left + fraction * cw;
      ctx.save(); ctx.beginPath(); ctx.rect(pad.left, pad.top, cw, ch); ctx.clip();
      for (const range of chartSessionShades(session, sessionNow ?? Date.now())) {
        const left = shadeX(range.from), right = shadeX(range.to), width = right - left;
        if (width <= 0) continue;
        // Flat black, easing (smootherstep, not a linear ramp) to nothing at an edge
        // shared with the live session so the open has neither a step nor a Mach band.
        const feather = Math.min(SESSION_SHADE_FEATHER, width / 2) / width;
        const shade = ctx.createLinearGradient(left, 0, right, 0);
        for (const [at, stop] of sessionShadeStops(SESSION_SHADE_ALPHA, feather, range.featherFrom, range.featherTo)) shade.addColorStop(at, stop);
        ctx.fillStyle = shade;
        ctx.fillRect(left, pad.top, width, ch);
      }
      ctx.restore();
    }
    for (const lane of lanes) drawLaneGutter(ctx, lane, w - pad.right + 4);

  return {
    cadencePoint,
  };
}

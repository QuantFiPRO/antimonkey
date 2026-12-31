import type { RefObject } from "react";
import { canRenderPriceSeries } from "../../../../../utils/chart/axis/price/chartPriceStyle";
import { createPriceAreaCache } from "../../../../../utils/chart/display/render/appearance/chartAppearance";
import { IR_CADENCE_HEIGHT } from "../../../../views/market/historical/IRCadenceChart";
import type { HoverInfo, SettledMarketFrame, ActiveMarketTransition, ExportPainter, LineChartProps } from "../../model/types";
import { nearestCoordinateIndex, nearestIndex } from "../../model/marks/marks";
import { prepareCanvasData } from "../../model/model";
import { createCanvasPainter, type CanvasFrameState } from "../frame";

export type CanvasOptions = Pick<LineChartProps,
  "data" | "color" | "label" | "formatValue" | "canvasRef" | "hideValue" | "hideLabel" | "showDateAxis" |
  "transitionKey" | "interactive" | "overlay" | "overlays" | "priceGuides" | "yDomain" | "noYAxis" |
  "logScale" | "rangeLabel" | "watermarkLabel" | "watermarkColor" | "watermarkImage" |
  "yAxisTickUnit" | "yAxisStepCount" |
  "markers" | "annotationBridge" | "cadence" | "sessionNow" | "regularClose"
> & Required<Pick<LineChartProps,
  "style" | "priceStyle" | "xScaleMode" | "showGridLines" | "live" | "yAxisSide" | "edgeToEdge" |
  "fillIntensity" | "loading" | "observationIntervalMs"
>> & {
  formatYAxisValue: NonNullable<LineChartProps["formatAxisValue"]>;
  watermarkAsset: HTMLCanvasElement | null;
  hoverRef: RefObject<HoverInfo | null>;
  liveMarkerRef: RefObject<HTMLSpanElement | null>;
  cadenceActionRef: RefObject<HTMLButtonElement | null>;
  onPlotInsetsRef: RefObject<LineChartProps["onPlotInsets"]>;
  lastInsetsRef: RefObject<{ left: number; right: number } | null>;
  settledMarketFrameRef: RefObject<SettledMarketFrame | null>;
  activeMarketTransitionRef: RefObject<ActiveMarketTransition | null>;
  lastPulsePointRef: RefObject<string>;
  exportPainterRef: RefObject<ExportPainter | null>;
};

export function mountLineChartCanvas(options: CanvasOptions) {
  const {
    data, color, style, priceStyle, canvasRef, xScaleMode, interactive, overlay, overlays,
    priceGuides, yDomain, logScale, rangeLabel, watermarkLabel, yAxisTickUnit, yAxisStepCount, loading,
    cadence, sessionNow, regularClose, observationIntervalMs, hoverRef, activeMarketTransitionRef,
    lastPulsePointRef, exportPainterRef,
  } = options;
  const canvas = canvasRef.current;
  hoverRef.current = null;
  if (!canvas || !canRenderPriceSeries(data, priceStyle)) return;

  const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  // When showDateAxis, index mode eliminates every gap. Market mode retains
  // intraday cadence while closed nights and weekends consume no x units.
  const useMarketSpacing = xScaleMode === "market";
  const useIndexSpacing = xScaleMode === "index";
  const latestPoint = data[data.length - 1];
  const pulseKey = `${latestPoint.x}:${latestPoint.y}`;
  const pulseStartedAt = loading || lastPulsePointRef.current === pulseKey ? -Infinity : performance.now();
  lastPulsePointRef.current = pulseKey;
  const model = prepareCanvasData({
    rangeLabel, data, sessionNow, priceStyle, observationIntervalMs, regularClose, color, cadence,
    useIndexSpacing, useMarketSpacing, overlays, overlay, priceGuides, yDomain, style, logScale,
    yAxisStepCount, yAxisTickUnit,
  });
  const {
    sessionTime, cadenceData, marketOpen, marketClose, useIntradayTimeAxis, marketData,
  } = model;
  const state: CanvasFrameState = {
    reduceMotion: motionQuery?.matches ?? false,
    transitionPrepared: false,
    activeTransition: activeMarketTransitionRef.current,
    transitionFrame: 0,
    axisCache: null,
    layoutCache: {
      w: 0, h: 0,
      pad: { top: 0, right: 0, bottom: 0, left: 0 },
      cw: 0, ch: 0,
      dataLen: data.length,
      useIntradayTimeAxis,
      useTimeXAxis: false,
      useMarketXAxis: useMarketSpacing,
      marketOpen,
      marketClose,
      xMin: 0,
      xMax: 0,
    },
  };

  // Data, domains and session runs are fixed for this effect. Only pane size
  // and output resolution can change the settled fill; hover reuses its mask.
  const priceAreaCache = createPriceAreaCache();
  const draw = () => {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = rect.width || 400;
    const h = rect.height || 200;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paint(ctx, w, h, null);
  };
  const paint = createCanvasPainter(options, model, state, draw, pulseStartedAt, priceAreaCache);

  const onMotionPreferenceChange = (event: MediaQueryListEvent) => {
    state.reduceMotion = event.matches;
    if (!state.reduceMotion) { draw(); return; }
    state.activeTransition = null;
    activeMarketTransitionRef.current = null;
    cancelAnimationFrame(state.transitionFrame);
    draw();
  };
  motionQuery?.addEventListener("change", onMotionPreferenceChange);
  draw();
  exportPainterRef.current = {
    size: () => {
      const rect = canvas.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    },
    paint,
  };

  // Redraw once the watermark font loads — first paint may have used the fallback font
  let disposed = false;
  const hasWatermark = watermarkLabel !== undefined ? watermarkLabel.length > 0 : !!rangeLabel;
  if (hasWatermark && document.fonts && !document.fonts.check("16px 'Black Ops One'")) {
    document.fonts.load("16px 'Black Ops One'").then(() => { if (!disposed) draw(); }).catch(() => {});
  }

  // ── Mouse interaction ──
  let animFrame = 0;
  const onMouseMove = (e: MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const {
      pad,
      cw,
      ch,
      dataLen,
      useIntradayTimeAxis: intra,
      useTimeXAxis,
      useMarketXAxis,
      marketOpen: mOpen,
      marketClose: mClose,
      xMin,
      xMax,
    } = state.layoutCache;

    let closest = 0;

    if (intra && mClose > mOpen) {
      // For intraday time-axis: map mouse X to timestamp, find nearest data point
      const ratio = (mx - pad.left) / cw;
      const mouseTs = sessionTime ? sessionTime.fromDomain(ratio) : mOpen + ratio * (mClose - mOpen);
      closest = nearestIndex(data, mouseTs);
    } else if (useMarketXAxis && xMax > xMin) {
      const ratio = (mx - pad.left) / cw;
      const mouseMarketX = xMin + ratio * (xMax - xMin);
      closest = nearestCoordinateIndex(marketData, mouseMarketX, point => point.marketX);
    } else if (useTimeXAxis && xMax > xMin) {
      const ratio = (mx - pad.left) / cw;
      const mouseTs = xMin + ratio * (xMax - xMin);
      closest = nearestIndex(data, mouseTs);
    } else {
      // Index-based
      const ratio = (mx - pad.left) / cw;
      const floatIdx = ratio * (dataLen - 1);
      closest = Math.max(0, Math.min(dataLen - 1, Math.round(floatIdx)));
    }

    if (mx >= pad.left && mx <= pad.left + cw && my >= pad.top && my <= pad.top + ch) {
      let cadenceIndex: number | undefined;
      if (cadence && cadenceData.length && my >= pad.top + ch - Math.min(IR_CADENCE_HEIGHT, ch * 0.38)) {
        const coordinate = xMin + (mx - pad.left) / cw * (xMax - xMin);
        cadenceIndex = nearestCoordinateIndex(cadenceData, coordinate, point => point.coordinate);
      }
      hoverRef.current = { mouseX: mx, mouseY: my, dataIndex: closest, cadenceIndex };
    } else {
      hoverRef.current = null;
    }

    cancelAnimationFrame(animFrame);
    animFrame = requestAnimationFrame(draw);
  };

  const onMouseLeave = () => {
    hoverRef.current = null;
    cancelAnimationFrame(animFrame);
    animFrame = requestAnimationFrame(draw);
  };

  const onClick = (event: MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    const top = state.layoutCache.pad.top + state.layoutCache.ch - Math.min(IR_CADENCE_HEIGHT, state.layoutCache.ch * 0.38);
    if (cadence?.onTitleClick && event.clientY - rect.top >= top && event.clientY - rect.top <= top + 26
      && event.clientX - rect.left >= state.layoutCache.pad.left && event.clientX - rect.left <= state.layoutCache.pad.left + 92) cadence.onTitleClick();
  };
  if (cadence?.onTitleClick) canvas.addEventListener("click", onClick);
  if (interactive) {
    canvas.addEventListener("mousemove", onMouseMove);
    canvas.addEventListener("mouseleave", onMouseLeave);
  }

  const observer = new ResizeObserver(() => draw());
  if (canvas.parentElement) observer.observe(canvas.parentElement);

  return () => {
    disposed = true;
    priceAreaCache.clear();
    canvas.removeEventListener("click", onClick);
    exportPainterRef.current = null;
    observer.disconnect();
    cancelAnimationFrame(animFrame);
    cancelAnimationFrame(state.transitionFrame);
    motionQuery?.removeEventListener("change", onMotionPreferenceChange);
    if (interactive) {
      canvas.removeEventListener("mousemove", onMouseMove);
      canvas.removeEventListener("mouseleave", onMouseLeave);
    }
  };
}

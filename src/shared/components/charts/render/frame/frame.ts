import type { CanvasFrameState } from "./frameState";
import { paintFrameLayers } from "./frameLayers";
import { paintFrameAxes } from "./frameAxes";
import { chartPlotPadding,drawPriceAxisDivider,effectivePriceAxisSide,PRICE_MARKER_VERTICAL_INSET,type PriceAreaCache } from "../../../../utils/chart/display/render/appearance/chartAppearance";
import { easeRangeCrossFade,easeRangeTransition,interpolateDomain,type ChartDomain } from "../../../../utils/chart/display/render/transition/chartTransition";
import { coordinateFrame,indexTimeMapping,linearTimeMapping,marketTimeMapping } from "../../../../support/editing/annotations/geometry/coordinates";
import { type SessionModel } from "../../../../utils/market/sessions/tradingSessions";
import { IR_CADENCE_HEIGHT } from "../../../views/market/historical/IRCadenceChart";
import type { ChartOverlay,ExportFrame,ExportView } from "../model/types";
import { layoutLanes } from "../model/axes/lanes";
import { type OverlayAxisScale } from "../model/axes/axes";
import { drawChartHover } from "../model/axes/hover";
import { prepareChartTransition } from "../model/transition";
import type { CanvasOptions } from "./paint/canvas";
import type { prepareCanvasData } from "../model/model";
export type { CanvasFrameState } from "./frameState";





export function createCanvasPainter(
  options: CanvasOptions,
  model: ReturnType<typeof prepareCanvasData>,
  state: CanvasFrameState,
  draw: () => void,
  pulseStartedAt: number,
  priceAreaCache: PriceAreaCache,
) {
  const {
    showGridLines, showDateAxis, noYAxis, yAxisSide: requestedYAxisSide, hideLabel, edgeToEdge, cadence, cadenceActionRef,
    lastInsetsRef, onPlotInsetsRef, transitionKey, activeMarketTransitionRef, settledMarketFrameRef,
    data, regularClose, color, xScaleMode, annotationBridge, label, hideValue, formatValue,
    formatYAxisValue, priceGuides, markers, rangeLabel, watermarkLabel, watermarkImage, watermarkAsset,
    watermarkColor, style, priceStyle, fillIntensity, sessionNow, live, loading, liveMarkerRef,
    hoverRef, interactive,
  } = options;
  const {
    laneOverlays, visibleAxisScales, priceScale, marketDomain, seriesRuns, sessionCoordinates, session,
    isIntraday, useIntradayTimeAxis, marketOpen, marketClose, sessionTime, marketData, sessionMapping,
    sessionFractions, overlayAxisGroupByOverlay, overlayAxisScaleByKey, sessionOverlayCoordinates,
    marketOverlayCoordinates, regularOpen, showOpenBoundary, allOverlays, needsDayKeys,
    sessionPointCounts, sessionCount, overlayDayKeys, runs, afterHours, endpointColor, cadenceData,
    dailyTooltipTotals, dataDayKeys, dailyIndex,
  } = model;
  const yAxisSide = effectivePriceAxisSide(requestedYAxisSide ?? "left", visibleAxisScales.length);
  const useMarketSpacing = options.xScaleMode === "market";
  const useIndexSpacing = options.xScaleMode === "index";

  /**
   * One painter for the screen and the export. With a `view` it paints the
   * settled chart onto an export canvas: no clearing, hover, transition,
   * pulse or published frames, and its own grid, watermark and axis choices.
   */
  return (ctx: CanvasRenderingContext2D, w: number, h: number, view: ExportView | null): ExportFrame | null => {
    const { reduceMotion } = state;
    // Repaints and exports can inherit the last price stroke's rounded caps
    // or dashes. Start every frame with the same canvas state so session
    // guides and their composited pixels match a fresh live canvas.
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;
    ctx.lineCap = "butt";
    ctx.lineJoin = "miter";
    ctx.lineDashOffset = 0;
    ctx.setLineDash([]);
    const gridOn = view ? view.grid : showGridLines;
    const dateAxisOn = view?.dateAxis ?? showDateAxis;
    const priceAxisOn = view?.priceAxis ?? !noYAxis;
    const overlayAxisLaneWidth = 56;
    const priceAxisOnRight = priceAxisOn && yAxisSide === "right";
    const pad = chartPlotPadding({ hideLabel, showDateAxis: dateAxisOn, noYAxis: !priceAxisOn, yAxisSide, edgeToEdge,
      hasLaneAxis: laneOverlays.length > 0, overlayAxisCount: visibleAxisScales.length });
    const cw = w - pad.left - pad.right;
    const ch = h - pad.top - pad.bottom;
    if (cw <= 0 || ch <= 0) return null;
    const cadenceHeight = cadence ? Math.min(IR_CADENCE_HEIGHT, ch * 0.38) : 0;
    const cadenceTop = pad.top + ch - cadenceHeight;
    if (!view && cadenceActionRef.current) {
      cadenceActionRef.current.style.top = `${cadenceTop}px`;
      cadenceActionRef.current.style.left = `${pad.left}px`;
    }
    // The price keeps what the bar lanes leave; ph is its height.
    const { priceHeight: ph, lanes } = layoutLanes(laneOverlays, pad.top, ch - cadenceHeight - (cadence ? 8 : 0));

    const lastInsets = lastInsetsRef.current;
    if (!view && (!lastInsets || lastInsets.left !== pad.left || lastInsets.right !== pad.right)) {
      lastInsetsRef.current = { left: pad.left, right: pad.right };
      onPlotInsetsRef.current?.({ left: pad.left, right: pad.right });
    }

    const { yMin, yMax, useLog, logMin, logRange } = priceScale;
    const yRange = yMax - yMin || 1;
    const targetMarketDomain = marketDomain ? { ...marketDomain, yMin, yMax } : null;

    if (!view && !state.transitionPrepared) {
      state.transitionPrepared = true;
      state.activeTransition = prepareChartTransition({
        targetMarketDomain, useMarketSpacing, transitionKey, reduceMotion,
        activeMarketTransitionRef, settledMarketFrameRef, seriesRuns, sessionCoordinates, data,
        session, isIntraday, regularClose, color,
      });
    }

    // An export always paints the settled chart, never a frame mid-transition.
    const transition = view ? null : state.activeTransition;
    let transitionProgress = 1;
    /** Layer opacity hand-over: eased at both ends, so a red/green change never snaps in. */
    let transitionFade = 1;
    let animatedDomain: ChartDomain | null = null;
    if (transition) {
      const rawProgress = Math.min(
        1,
        (performance.now() - transition.startedAt) / transition.duration,
      );
      transitionProgress = easeRangeTransition(rawProgress);
      transitionFade = easeRangeCrossFade(rawProgress);
      animatedDomain = interpolateDomain(
        transition.from,
        transition.to,
        transitionProgress,
      );
      // An interrupted transition re-captures its layers at their painted opacities.
      transition.progress = transitionFade;
      transition.currentDomain = animatedDomain;
    }

    if (!view) state.layoutCache = {
      w,
      h,
      pad,
      cw,
      ch,
      dataLen: data.length,
      useIntradayTimeAxis,
      useTimeXAxis: !!showDateAxis && xScaleMode === "time" && !useIntradayTimeAxis,
      useMarketXAxis: useMarketSpacing,
      marketOpen,
      marketClose,
      xMin: marketDomain?.xMin ?? data[0].x,
      xMax: marketDomain?.xMax ?? data[data.length - 1].x,
    };

    const idxMax = data.length - 1;

    // ── X-axis mapping ──
    // 1D: reversible session display time, with a compact premarket allocation.
    // Multi-day with showDateAxis: index-based (eliminates weekend gaps)
    // Other: timestamp-based
    let toX: (idxOrTs: number, origX?: number) => number;

    if (useIntradayTimeAxis) {
      const marketDuration = marketClose - marketOpen;
      toX = (_idx: number, origX?: number) => {
        const ts = origX ?? _idx;
        const ratio = sessionTime ? sessionTime.toDomain(ts) : (ts - marketOpen) / marketDuration;
        return pad.left + ratio * cw;
      };
    } else if (useMarketSpacing && marketDomain) {
      const xRange = marketDomain.xMax - marketDomain.xMin || 1;
      toX = (marketX: number) =>
        pad.left + ((marketX - marketDomain.xMin) / xRange) * cw;
    } else if (useIndexSpacing) {
      toX = (idx: number) => pad.left + (idx / Math.max(1, idxMax)) * cw;
    } else {
      const xMin = data[0].x;
      const xRange = data[idxMax].x - xMin || 1;
      toX = (_: number, origX?: number) => pad.left + (((origX ?? _) - xMin) / xRange) * cw;
    }

    // Price endpoints have halo space vertically; independent Volume geometry is untouched.
    const priceInset = PRICE_MARKER_VERTICAL_INSET;
    // RSI already has a lane spacer; don't add the price pane's empty
    // bottom marker margin between its baseline and the oscillator.
    const priceBottomInset = lanes[lanes.length - 1]?.overlay.label === "RSI" ? 0 : priceInset;
    const priceTop = pad.top + priceInset, priceHeight = Math.max(1, ph - priceInset - priceBottomInset);
    const toY = useLog
      ? (v: number) => priceTop + priceHeight - ((Math.log(Math.max(v, 1e-9)) - logMin) / logRange) * priceHeight
      : (v: number) => priceTop + priceHeight - ((v - yMin) / yRange) * priceHeight;

    const settledTime = () => useIntradayTimeAxis ? sessionTime ?? linearTimeMapping() : useMarketSpacing ? marketTimeMapping(marketData) : useIndexSpacing ? indexTimeMapping(data) : linearTimeMapping();
    const settledDomain: ChartDomain = {
      xMin: useIntradayTimeAxis ? sessionTime ? 0 : marketOpen : marketDomain?.xMin ?? (useIndexSpacing ? 0 : data[0].x),
      xMax: useIntradayTimeAxis ? sessionTime ? 1 : marketClose : marketDomain?.xMax ?? (useIndexSpacing ? idxMax : data[idxMax].x),
      yMin,
      yMax,
    };
    const plotRect = { x: pad.left, y: priceTop, width: cw, height: priceHeight };
    if (!view && annotationBridge && cw > 0 && ph > 0) {
      const time = transition && animatedDomain
        ? (transition.annotationTime ??= marketTimeMapping([...transition.layers.flatMap(layer => layer.points), ...transition.target],
            new Map([...transition.layers.map(layer => layer.session), transition.session].filter((model): model is SessionModel => !!model)
              .map(model => [model.key, { open: model.start, close: model.end, fraction: sessionMapping(model) }]))))
        : settledTime();
      annotationBridge.publish(coordinateFrame(w, h, plotRect, animatedDomain ?? settledDomain, time, useLog));
    }

    // Helper: get pixel X for a data point by index
    const ptX = (i: number) => useIntradayTimeAxis
      ? session ? pad.left + sessionFractions[i] * cw : toX(0, data[i].x)
      : useMarketSpacing
        ? toX(marketData[i].marketX)
        : toX(useIndexSpacing ? i : data[i].x);
    const overlayAxisScale = (overlayItem: ChartOverlay) => {
      const group = overlayAxisGroupByOverlay.get(overlayItem);
      return group ? overlayAxisScaleByKey.get(group.key) : undefined;
    };
    const overlayAxisY = (scale: OverlayAxisScale, value: number) => {
      const scaleRange = scale.niceMax - scale.niceMin || 1;
      return pad.top + ph - ((value - scale.niceMin) / scaleRange) * ph;
    };

    paintFrameAxes({
      view, ctx, w, h, hideLabel, label, pad, hideValue, data, color, formatValue, priceAxisOn, gridOn,
      priceScale, toY, priceAxisOnRight, formatYAxisValue, ph, priceGuides, dateAxisOn, state, cw,
      useIntradayTimeAxis, marketOpen, marketClose, toX, markers, ptX, ch,
    });

    const {
      cadencePoint,
    } = paintFrameLayers({
      useIntradayTimeAxis, session, pad, sessionOverlayCoordinates, cw, toX, useMarketSpacing,
      marketOverlayCoordinates, useIndexSpacing, data, regularOpen, showOpenBoundary, ctx, ph, markers,
      idxMax, ptX, ch, rangeLabel, label, useLog, view, watermarkLabel, watermarkImage, watermarkAsset,
      watermarkColor, allOverlays, needsDayKeys, marketData, sessionPointCounts, sessionCount,
      overlayAxisScale, overlayAxisY, overlayDayKeys, lanes, style, toY, color, transition,
      animatedDomain, priceTop, priceHeight, priceStyle, plotRect, fillIntensity, sessionNow,
      transitionFade, runs, priceAreaCache, afterHours, endpointColor, live, loading, pulseStartedAt,
      reduceMotion, liveMarkerRef, transitionProgress, visibleAxisScales, w, priceAxisOnRight,
      overlayAxisLaneWidth, hoverRef, cadenceData, cadence, cadenceTop, cadenceHeight,
    });
    if (priceAxisOn) drawPriceAxisDivider(ctx, priceAxisOnRight ? w - pad.right : pad.left, h);
    if (view) return { plot: plotRect, domain: settledDomain, time: settledTime(), useLog };

    drawChartHover(ctx, {
      hoverRef, data, interactive, cadencePoint, cadenceData, toX, ptX, toY, pad, cw, ch,
      cadenceTop, color, isIntraday, session, label, formatValue, priceStyle, allOverlays,
      dailyTooltipTotals, dataDayKeys, dailyIndex, afterHours,
    });

    const transitioning = !!state.activeTransition && transitionProgress < 1 && !reduceMotion;
    if (transitioning) {
      cancelAnimationFrame(state.transitionFrame);
      state.transitionFrame = requestAnimationFrame(draw);
    } else if (targetMarketDomain && transitionKey) {
      state.activeTransition = null;
      activeMarketTransitionRef.current = null;
      settledMarketFrameRef.current = {
        key: transitionKey,
        data: data.map((point) => ({ ...point })),
        domain: targetMarketDomain,
        color,
        session,
        regularClose,
      };
    }
    if (!transitioning && !reduceMotion && ((live && !loading && priceStyle !== "candles") || performance.now() - pulseStartedAt < 650)) {
      cancelAnimationFrame(state.transitionFrame);
      state.transitionFrame = requestAnimationFrame(draw);
    }
    return null;
  };
}

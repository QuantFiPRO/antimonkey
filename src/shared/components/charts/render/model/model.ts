import { priceScaleValues, type PricePoint, type ChartPriceStyle } from "../../../../utils/chart/axis/price/chartPriceStyle";
import { buildMarketCoordinates, domainOf, fullMarketSessionDomain, marketCoordinateAt, type MarketPoint } from "../../../../utils/chart/display/render/transition/chartTransition";
import type { TimeMapping } from "../../../../support/editing/annotations/geometry/coordinates";
import {
  buildSessionModel,
  observationRuns,
  pricePathRuns,
  sessionFractionAt,
  sessionTimeAt,
  sessionSchedule,
  type SessionModel,
} from "../../../../utils/market/sessions/tradingSessions";
import { afterHoursRegion, sessionEndpointColor } from "../../../../utils/chart/axis/time/chartSessionColor";
import type { RegularClose } from "../../../../utils/market/sessions/quotes/sessionQuote";
import { cadenceObservations, type IRCadenceView } from "../../../views/market/historical/IRCadenceChart";
import type { ChartOverlay, PriceGuide } from "./types";
import { getTradingDayBounds, etDayKey } from "./marks/marks";
import { isLaneOverlay } from "../frame/paint/paintLane";
import { resolveOverlayAxisGroups, resolveOverlayAxisScales, resolvePriceScale } from "./axes/axes";

interface PrepareCanvasDataOptions {
  rangeLabel: string | undefined;
  data: PricePoint[];
  sessionNow: number | undefined;
  priceStyle: ChartPriceStyle;
  observationIntervalMs: number;
  regularClose: RegularClose | null | undefined;
  color: string;
  cadence: IRCadenceView | undefined;
  useIndexSpacing: boolean;
  useMarketSpacing: boolean;
  overlays: ChartOverlay[] | undefined;
  overlay: ChartOverlay | null | undefined;
  priceGuides: PriceGuide[] | undefined;
  yDomain: [number, number] | undefined;
  style: "line" | "bars";
  logScale: boolean | undefined;
  yAxisStepCount: number | undefined;
  yAxisTickUnit: number | undefined;
}

export function prepareCanvasData({
  rangeLabel, data, sessionNow, priceStyle, observationIntervalMs, regularClose, color, cadence,
  useIndexSpacing, useMarketSpacing, overlays, overlay, priceGuides, yDomain, style, logScale,
  yAxisStepCount, yAxisTickUnit,
}: PrepareCanvasDataOptions) {
  // Detect intraday mode
  const isIntraday = rangeLabel === "1D" || data.every(p => etDayKey(p.x) === etDayKey(data[0].x));

  const session = rangeLabel === "1D" ? buildSessionModel(data, sessionNow ?? Date.now()) : null;
  const seriesRuns = (points: readonly { x: number }[]) => priceStyle === "candles"
    ? observationRuns(points, observationIntervalMs, true) : pricePathRuns(points, observationIntervalMs, rangeLabel === "1D" && priceStyle === "gradient");
  const runs = session ? seriesRuns(data) : [];
  const showOpenBoundary = session && (sessionNow ?? Date.now()) >= sessionSchedule(session.key).close;
  const regularOpen = session ? sessionSchedule(session.key).open : 0;
  const afterHours = session ? afterHoursRegion(data, regularClose, sessionNow ?? Date.now()) : null;
  const endpointColor = sessionEndpointColor(data[data.length - 1].x, color, afterHours);
  const sessionFractions = session ? data.map(p => sessionFractionAt(session, p.x)) : [];
  const sessionMapping = (model: SessionModel): TimeMapping => ({
    toDomain: time => sessionFractionAt(model, time), fromDomain: fraction => sessionTimeAt(model, fraction),
  });
  const sessionTime = session ? sessionMapping(session) : null;
  const cadenceData = cadence ? cadenceObservations(cadence, data) : [];
  // The 1D domain expands only for genuinely observed extended sessions.
  let marketOpen = 0;
  let marketClose = 0;
  if (isIntraday && (useIndexSpacing || useMarketSpacing)) {
    const bounds = session ? { open: session.start, close: session.end } : getTradingDayBounds(data[0].x);
    marketOpen = bounds.open;
    marketClose = bounds.close;
  }
  const useIntradayTimeAxis = isIntraday
    && (useIndexSpacing || useMarketSpacing)
    && marketClose > marketOpen;

  // Merge legacy single overlay + new overlays array. A lane's bar series
  // draws from a single observation (one post day in a week); a line needs two.
  const allOverlays: ChartOverlay[] = [
    ...(overlays || []),
    ...(overlay && !overlays?.some(o => o.label === overlay.label) ? [overlay] : []),
  ].filter(o => o.data.length >= (o.style === "bars" || o.study ? 1 : 2));
  const sessionCoordinates = <T extends MarketPoint>(points: T[], model?: SessionModel | null, inUnion = false): T[] => {
    if (!model) return points;
    const anchor = points.find(p => p.sessionKey === model.key);
    const last = points[points.length - 1];
    const base = anchor ? Math.round(anchor.marketX - anchor.sessionFraction)
      : inUnion && last ? last.weekend ? Math.floor(last.marketX) : Math.round(last.marketX - last.sessionFraction) + 1 : 0;
    return points.map(p => p.x >= model.start && p.x <= model.end ? { ...p, sessionKey: model.key, weekend: false,
      sessionFraction: sessionFractionAt(model, p.x),
      marketX: base + sessionFractionAt(model, p.x) } : p);
  };
  const marketData = useMarketSpacing ? session
    ? data.map((p, i) => ({ ...p, marketX: sessionFractions[i],
      sessionFraction: sessionFractions[i], sessionKey: session.key, weekend: false }))
    : buildMarketCoordinates(data) : [];
  const marketDomain = useMarketSpacing
    ? isIntraday
      ? fullMarketSessionDomain(marketData)
      : domainOf(marketData)
    : null;
  const marketOverlayCoordinates = new Map(
    useMarketSpacing
      ? allOverlays.map((item) => [
          item,
          item.data.map((point) => marketCoordinateAt(marketData, point.x)),
        ] as const)
      : [],
  );
  const sessionOverlayCoordinates = new Map(session ? allOverlays.map(item =>
    [item, item.data.map(point => sessionFractionAt(session, point.x))] as const) : []);
  const laneOverlays = allOverlays.filter(isLaneOverlay);
  const {
    groups: overlayAxisGroups,
    groupByOverlay: overlayAxisGroupByOverlay,
  } = resolveOverlayAxisGroups(allOverlays.filter((o) => !isLaneOverlay(o)));
  const overlayAxisScales = resolveOverlayAxisScales(overlayAxisGroups);
  const visibleAxisScales = overlayAxisScales.filter(scale => !scale.overlays.every(o => o.compactScale));
  const overlayAxisScaleByKey = new Map(overlayAxisScales.map((scale) => [scale.key, scale]));

  // Session keys are resolved once here rather than per frame: the hover
  // redraw runs on every mouse move, and hourly 2Y data is ~3,500 bars.
  const needsDayKeys = allOverlays.some((o) => o.daily || o.aggregateTooltipByDay);
  const dataDayKeys = needsDayKeys ? data.map((point) => etDayKey(point.x)) : [];
  const sessionCount = needsDayKeys ? new Set(dataDayKeys).size : 0;
  const sessionPointCounts = new Map<string, number>();
  if (needsDayKeys) for (const key of dataDayKeys) sessionPointCounts.set(key, (sessionPointCounts.get(key) ?? 0) + 1);
  const dailyIndex = new Map<ChartOverlay, Map<string, number>>();
  const overlayDayKeys = new Map<ChartOverlay, string[]>();
  const dailyTooltipTotals = new Map<ChartOverlay, Map<string, number>>();
  for (const ov of allOverlays) {
    if (ov.aggregateTooltipByDay) {
      const totals = new Map<string, number>();
      for (const point of ov.data) {
        const key = etDayKey(point.x);
        totals.set(key, (totals.get(key) ?? 0) + point.y);
      }
      dailyTooltipTotals.set(ov, totals);
    }
    if (!ov.daily) continue;
    const keys = ov.data.map(point => etDayKey(point.x));
    overlayDayKeys.set(ov, keys);
    dailyIndex.set(ov, new Map(keys.map((key, index) => [key, index])));
  }

  const yVals = priceScaleValues(data, priceStyle);
  for (const guide of priceGuides ?? []) {
    if (guide.y > 0) yVals.push(guide.y);
  }
  for (const ov of allOverlays) {
    if (ov.sameScale && !ov.study) ov.data.forEach(d => yVals.push(d.y));
  }
  const priceScale = resolvePriceScale(yVals, {
    yDomain,
    style,
    logScale,
    tickTarget: yAxisStepCount,
    tickUnit: yAxisTickUnit,
  });


  return {
    isIntraday, session, seriesRuns, runs, showOpenBoundary, regularOpen, afterHours, endpointColor,
    sessionFractions, sessionMapping, sessionTime, cadenceData, marketOpen, marketClose,
    useIntradayTimeAxis, allOverlays, sessionCoordinates, marketData, marketDomain,
    marketOverlayCoordinates, sessionOverlayCoordinates, laneOverlays, overlayAxisGroupByOverlay,
    visibleAxisScales, overlayAxisScaleByKey, needsDayKeys, dataDayKeys, sessionCount,
    sessionPointCounts, dailyIndex, overlayDayKeys, dailyTooltipTotals, priceScale,
  };
}

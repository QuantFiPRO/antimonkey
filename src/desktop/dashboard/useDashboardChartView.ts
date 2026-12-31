import { opexMarkersBetween } from "@/shared/utils/chart/indicators/opexMarkers";
import { sessionQuote } from "../../shared/utils/market/sessions/quotes/sessionQuote";
import { useCallback, useMemo } from "react";
import type { QuoteData, KeyStats } from "../../shared/support/model/types";
import type { DailyPrice, ShortInterestPoint, TimeRange } from "../api/markets/market/influxdb";
import type { TwitterPost } from "../api/twitter/twitter";
import { pricePointsForStyle, appendFreshQuote, type ChartPriceStyle } from "../../shared/utils/chart/axis/price/chartPriceStyle";
import type { CalendarMode } from "../../shared/components/views/calendar/grid/mode/calendarMode";
import type { IRCadenceView } from "../../shared/components/views/market/historical/IRCadenceChart";
import { buildIRCadenceSeries } from "../../shared/utils/market/sessions/ir/irCadence";
import { dateKeyOf, shiftKey } from "../../shared/utils/features/twitter/analytics/twitterAnalytics";
import type { ChartSnapshot, SelectedChartWindow } from "../../shared/utils/chart/series/chartSeries";
import { dailyBarsFromEpoch } from "../../shared/utils/market/historical/historical";
import { sidebarEarnings } from "../../shared/utils/market/sessions/quotes/sidebarMarket";
import { useDashboardOverlays } from "./market/overlays/useDashboardOverlays";

interface UseDashboardChartViewOptions {
  quote: QuoteData | null;
  chartSnapshot: ChartSnapshot;
  chartClock: number;
  selectedChartWindow: SelectedChartWindow;
  chartPriceStyle: ChartPriceStyle;
  chartRange: TimeRange;
  irCadencePosts: TwitterPost[];
  irCadencePrices: DailyPrice[];
  irCadenceOn: boolean;
  irCadenceLoading: boolean;
  irCadenceError: string | null;
  handleCalendarModeChange: (mode: CalendarMode) => void;
  setActiveNav: React.Dispatch<React.SetStateAction<string>>;
  chart1DReady: boolean;
  chartOverlayTypes: Set<string>;
  shortVolume: ShortInterestPoint[];
  engOn: boolean;
  maAvailable: boolean;
  intradayRefsAvailable: boolean;
  shortVolAvailable: boolean;
  activeOscillators: { rsi: boolean; bb: boolean; };
  opexAvailable: boolean;
  keyStats: KeyStats | null;
}

export function useDashboardChartView({
  quote, chartSnapshot, chartClock, selectedChartWindow, chartPriceStyle, chartRange, irCadencePosts,
  irCadencePrices, irCadenceOn, irCadenceLoading, irCadenceError, handleCalendarModeChange,
  setActiveNav, chart1DReady, chartOverlayTypes, shortVolume, engOn, maAvailable, intradayRefsAvailable,
  shortVolAvailable, activeOscillators, opexAvailable, keyStats,
}: UseDashboardChartViewOptions) {
  const isPositive = quote ? quote.change >= 0 : true;
  const displayQuote = useMemo(() => sessionQuote(quote, chartSnapshot.tiers, chartClock), [quote, chartSnapshot, chartClock]);
  const priceChartPoints = useMemo(() => {
    const points = pricePointsForStyle(selectedChartWindow.bars, chartPriceStyle, chartRange);
    return chartPriceStyle === "candles" ? points : appendFreshQuote(points, quote, chartClock, chartRange === "1D");
  }, [chartRange, selectedChartWindow.bars, quote, chartPriceStyle, chartClock]);

  const irCadenceSeries = useMemo(
    () => buildIRCadenceSeries(irCadencePosts, irCadencePrices),
    [irCadencePosts, irCadencePrices],
  );
  const irCadenceRange = useMemo(() => {
    const currentDay = dateKeyOf(new Date());
    // A one-day intraday price view has no useful calendar span. Keep the IR
    // pane meaningful by showing the most recent seven calendar days there.
    if (chartRange === "1D") return { startKey: shiftKey(currentDay, -6), endKey: currentDay };
    const toUtcDateKey = (timestamp: number) => new Date(timestamp).toISOString().slice(0, 10);
    const first = priceChartPoints[0];
    const last = priceChartPoints[priceChartPoints.length - 1];
    return first && last
      ? { startKey: toUtcDateKey(first.x), endKey: toUtcDateKey(last.x) }
      : { startKey: shiftKey(currentDay, -6), endKey: currentDay };
  }, [chartRange, priceChartPoints]);

  const cadenceView = useMemo<IRCadenceView | undefined>(() => irCadenceOn ? ({
    points: irCadenceSeries, ...irCadenceRange, loading: irCadenceLoading, error: irCadenceError,
    onTitleClick: () => { handleCalendarModeChange("NYSE_UAMY"); setActiveNav("calendar"); },
  }) : undefined, [irCadenceOn, irCadenceSeries, irCadenceRange, irCadenceLoading, irCadenceError, handleCalendarModeChange]);

  // 1D shows the latest sourced session return; the price path keeps its
  // regular-day color independently. Longer ranges retain range performance.
  const chartChangePercent = useMemo((): number | null => {
    const last = priceChartPoints[priceChartPoints.length - 1];
    if (chartRange !== "1D") {
      if (priceChartPoints.length >= 2 && priceChartPoints[0].y > 0) {
        return ((last.y - priceChartPoints[0].y) / priceChartPoints[0].y) * 100;
      }
      return quote?.changePercent ?? null;
    }
    return quote || chart1DReady ? displayQuote.changePercent : null;
  }, [chartRange, priceChartPoints, quote, displayQuote, chart1DReady]);
  const chartHeaderPrice = quote || chart1DReady ? displayQuote.price
    ?? (priceChartPoints.length >= 2 ? priceChartPoints[priceChartPoints.length - 1].y : undefined) : undefined;
  const chartIsPositive = chartChangePercent != null ? chartChangePercent >= 0 : isPositive;
  const chartPriceIsPositive = chartRange === "1D" && displayQuote.regularChangePercent != null ? displayQuote.regularChangePercent >= 0 : chartIsPositive;
  const chartExportQuote = useMemo(
    () => ({ price: chartHeaderPrice ?? null, changePercent: chartChangePercent }),
    [chartHeaderPrice, chartChangePercent],
  );

  const chartOverlays = useDashboardOverlays({
    fiveMinuteCandles: chartRange === "1D" && chartPriceStyle === "candles",
    chartOverlayTypes, priceChartPoints, selectedChartWindow, chartRange, chartSnapshot,
    irCadencePosts, shortVolume, engOn, maAvailable, intradayRefsAvailable, shortVolAvailable,
    activeOscillators,
  });

  const opexMarkers = useMemo(() => {
    if (!chartOverlayTypes.has("opex") || !opexAvailable || priceChartPoints.length < 2) return [];
    return opexMarkersBetween(priceChartPoints[0].x, priceChartPoints[priceChartPoints.length - 1].x);
  }, [chartOverlayTypes, opexAvailable, priceChartPoints]);

  const formatPriceShort = useCallback((v: number) => `$${v.toFixed(2)}`, []);
  // Keyed on the daily tier alone: minute refreshes keep its reference, so they
  // no longer re-format ~6.7k daily bars every poll.
  const dailyTier = chartSnapshot.tiers["1d"];
  const historicalSeedBars = useMemo(() => dailyBarsFromEpoch(dailyTier), [dailyTier]);
  const earningsDisplay = sidebarEarnings(keyStats?.nextEarningsDate ?? null);

  return {
    isPositive, displayQuote, priceChartPoints, cadenceView, chartChangePercent, chartHeaderPrice,
    chartIsPositive, chartPriceIsPositive, chartExportQuote, chartOverlays, opexMarkers,
    formatPriceShort, historicalSeedBars, earningsDisplay,
  };
}

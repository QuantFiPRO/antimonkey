import { TICKER } from "./publicDashboardOptions";
import { opexRangeAvailable } from "../../../shared/utils/chart/display/studyAvailability";
import { renderPublicDashboard } from "./PublicDashboardView";
import { usePublicChartOverlays } from "./usePublicChartOverlays";
import { useChartPriceStyle } from "../../../shared/utils/chart/axis/price/useChartPriceStyle";
import { sessionQuote } from "../../../shared/utils/market/sessions/quotes/sessionQuote";
import { useCallback,useEffect,useMemo,useRef,useState } from "react";
import { DEFAULT_CHART_FILL_INTENSITY,type ChartYAxisSide } from "../../../shared/utils/chart/display/render/appearance/chartAppearance";
import { pricePointsForStyle } from "../../../shared/utils/chart/axis/price/chartPriceStyle";
import { usePageData } from "../../../shared/support/pageData/PageDataContext";
import type { TimeRange } from "../../../shared/support/model/types";
import { emptyChartSnapshot,mergeChartSnapshots,selectChartWindow,type ChartSnapshot } from "../../../shared/utils/chart/series/chartSeries";
import { usePublicMarket } from "../market/PublicMarketContext";
import { activeIndicators,indicatorAvailability } from "../../../shared/utils/chart/indicators/moving/indicatorAvailability";
import { tradingDateKey } from "../../../shared/utils/market/sessions/tradingSessions";
import {
snapshotAsOf
} from "./publicDashboardModel";

/** LOG only appears on ranges long enough for a log axis to matter. */
const LOG_RANGES: TimeRange[] = ["1Y", "2Y", "3Y", "5Y", "10Y", "15Y", "MAX"];

/** undefined while loading, null when the snapshot is unavailable. */
export type SnapshotState = ChartSnapshot | null | undefined;

export function PublicDashboard(): React.JSX.Element {
  const [sessionClock, setSessionClock] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setSessionClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const { chartSnapshot: loadChartSnapshot } = usePageData();
  const { data: market } = usePublicMarket();
  const [seed, setSnapshot] = useState<SnapshotState>(undefined);
  const snapshot = useMemo(() => market ? mergeChartSnapshots(seed ?? emptyChartSnapshot(TICKER, 0), {
    ...emptyChartSnapshot(TICKER, market.fetchedAt), tiers: market.tiers,
    observedOneMinuteSessions: [...new Set(market.tiers["1m"].map(bar => tradingDateKey(bar.time)))],
  }) : seed, [seed, market]);
  const [chartRange, setChartRange] = useState<TimeRange>("1D");
  const [chartPriceStyle, setChartPriceStyle] = useChartPriceStyle();
  const [chartOverlayTypes, setChartOverlayTypes] = useState<Set<string>>(new Set());
  const [chartLogScale, setChartLogScale] = useState(false);
  const logAvailable = LOG_RANGES.includes(chartRange);
  const logOn = chartLogScale && logAvailable;
  const [showChartGrid, setShowChartGrid] = useState(false);
  const [showChartWatermark, setShowChartWatermark] = useState(true);
  const [chartYAxisSide, setChartYAxisSide] = useState<ChartYAxisSide>("right");
  const [chartFillIntensity, setChartFillIntensity] = useState(DEFAULT_CHART_FILL_INTENSITY);
  const [chartInsets, setChartInsets] = useState<{ left: number; right: number } | null>(null);
  const priceChartRef = useRef<HTMLCanvasElement | null>(null);
  const chartExportRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadChartSnapshot(TICKER).then(
      (value) => { if (!cancelled) setSnapshot(value); },
      (error) => {
        console.error("[dashboard] chart snapshot unavailable:", error);
        if (!cancelled) setSnapshot(null);
      },
    );
    return () => { cancelled = true; };
  }, [loadChartSnapshot]);

  const toggleOverlay = useCallback((id: string) => {
    setChartOverlayTypes((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const asOf = useMemo(() => market?.fetchedAt ?? (snapshot ? snapshotAsOf(snapshot) : 0), [snapshot, market]);
  const selectedChartWindow = useMemo(
    () => (snapshot
      ? selectChartWindow(snapshot, chartRange, asOf)
      : { resolution: "1d" as const, bars: [], stale: false }),
    [snapshot, chartRange, asOf],
  );
  const quote = market?.quote ?? null;
  const displayQuote = useMemo(() => sessionQuote(quote, snapshot?.tiers, asOf), [quote, snapshot, asOf]);

  const indicators = indicatorAvailability(selectedChartWindow.bars.length);
  const activeOscillators = activeIndicators(chartOverlayTypes, selectedChartWindow.bars.length);

  // A hidden or disabled series keeps its toggle state, so it comes back when
  // the user returns to a range that can show it.
  const maAvailable = chartRange !== "1D";
  const intradayRefsAvailable = chartRange === "1D";
  const opexAvailable = opexRangeAvailable(chartRange);

  const priceChartPoints = useMemo(
    () => pricePointsForStyle(selectedChartWindow.bars, chartPriceStyle, chartRange),
    [selectedChartWindow.bars, chartPriceStyle, chartRange],
  );

  // 1D colour follows the session change; longer ranges use range performance.
  const chartIsPositive = useMemo(() => {
    if (chartRange === "1D" && displayQuote.regularChangePercent != null) return displayQuote.regularChangePercent >= 0;
    if (priceChartPoints.length < 2) return true;
    return priceChartPoints[priceChartPoints.length - 1].y >= priceChartPoints[0].y;
  }, [chartRange, displayQuote, priceChartPoints]);

  const headerChangePercent = useMemo(() => {
    if (chartRange === "1D") return displayQuote.changePercent;
    if (priceChartPoints.length < 2) return null;
    const first = priceChartPoints[0].y;
    return ((priceChartPoints[priceChartPoints.length - 1].y - first) / first) * 100;
  }, [chartRange, displayQuote, priceChartPoints]);

  const {
    chartOverlays, opexMarkers,
  } = usePublicChartOverlays({
    fiveMinuteCandles: chartRange === "1D" && chartPriceStyle === "candles",
    snapshot, selectedChartWindow, maAvailable, priceChartPoints, chartOverlayTypes, chartRange,
    intradayRefsAvailable, activeOscillators, opexAvailable,
  });

  return renderPublicDashboard({
    chartInsets, chartYAxisSide, headerChangePercent, displayQuote, chartRange, chartPriceStyle,
    setChartPriceStyle, showChartWatermark, setShowChartWatermark, showChartGrid, setShowChartGrid,
    setChartYAxisSide, chartFillIntensity, setChartFillIntensity, chartLogScale, setChartLogScale,
    logAvailable, chartOverlayTypes, toggleOverlay, intradayRefsAvailable, indicators, maAvailable,
    opexAvailable, priceChartPoints, chartExportRef, setChartRange, snapshot, selectedChartWindow,
    chartOverlays, logOn, chartIsPositive, priceChartRef, setChartInsets, market, sessionClock, asOf,
    opexMarkers,
  });
}

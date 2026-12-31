import { useDashboardPolling } from "./market/useDashboardPolling";
import { opexRangeAvailable } from "../../shared/utils/chart/display/studyAvailability";
import { useDashboardChartRefresh } from "./market/useDashboardChartRefresh";
import { useChartPriceStyle } from "../../shared/utils/chart/axis/price/useChartPriceStyle";
import { useState,useEffect,useCallback,useRef,useMemo } from "react";
import type { QuoteData,KeyStats,LeadershipRecord } from "../../shared/support/model/types";
import { isMarketOpen } from "../../shared/utils/ui/formatters";
import { fetchShortInterest,type ShortInterestPoint,type TimeRange } from "../api/markets/market/influxdb";
import { dailyPricesFromBars } from "./market/dashboardDailyData";
import {
withStoredOneDaySession
} from "../api/markets/charts/chartSeriesCache";
import {
DEFAULT_TWITTER_ACCOUNT,
fetchNewTwitterPosts,onTwitterDone,
type TwitterAccount,
type TwitterPost,
type TwitterSyncSummary
} from "../api/twitter/twitter";
import { DEFAULT_CHART_FILL_INTENSITY,type ChartYAxisSide } from "../../shared/utils/chart/display/render/appearance/chartAppearance";
import { AnnotationController } from "../../shared/support/editing/annotations/tools/controller";
import type { CalendarMode } from "../../shared/components/views/calendar/grid/mode/calendarMode";
import { activeTradingSegment,type TradingSegment } from "../../shared/utils/market/sessions/tradingSessions";
import { selectChartWindow,type ChartResolution,type ChartSnapshot } from "../../shared/utils/chart/series/chartSeries";
import { oneDayChartReady } from "../../shared/utils/chart/display/render/transition/chartReadiness";
import { activeIndicators,indicatorAvailability } from "../../shared/utils/chart/indicators/moving/indicatorAvailability";
import { averageSidebarVolume } from "../../shared/utils/market/sessions/quotes/sidebarMarket";
import { useDashboardChartView } from "./useDashboardChartView";
import { desktopIntegrations } from "../api/integrations";

/** A log axis only earns its place once a range spans enough of a move; shorter ranges hide LOG. */
const LOG_RANGES: TimeRange[] = ["1Y", "2Y", "3Y", "5Y", "10Y", "15Y", "MAX"];

interface UseDesktopDashboardOptions {
  chartSeed: ChartSnapshot;
  handleCalendarModeChange: (mode: CalendarMode) => void;
  setActiveNav: React.Dispatch<React.SetStateAction<string>>;
}

export function useDesktopDashboard({
  chartSeed, handleCalendarModeChange, setActiveNav,
}: UseDesktopDashboardOptions) {
  const ticker = "UAMY";
  const annotations = useMemo(() => new AnnotationController(ticker), [ticker]);
  const [quote, setQuote] = useState<QuoteData | null>(null);
  const [marketOpen, setMarketOpen] = useState(() => isMarketOpen());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isTwitterRefreshing, setIsTwitterRefreshing] = useState(false);
  const [twitterRefreshToast, setTwitterRefreshToast] = useState<{ message: string; error: boolean } | null>(null);
  const [twitterRefreshVersion, setTwitterRefreshVersion] = useState(0);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [keyStats, setKeyStats] = useState<KeyStats | null>(null);
  const [leadership, setLeadership] = useState<LeadershipRecord[]>([]);
  const [leadershipLoading, setLeadershipLoading] = useState(true);
  const [chartRange, setChartRange] = useState<TimeRange>("1D");
  const [chartPriceStyle, setChartPriceStyle] = useChartPriceStyle();
  const [chartClock, setChartClock] = useState(() => Date.now());
  // The stored 1D session rides on the seed from the first render, so a
  // current session paints before IndexedDB or the network answer.
  const [initialChartSnapshot] = useState(() => withStoredOneDaySession(chartSeed, ticker));
  const [chartSnapshot, setChartSnapshot] = useState<ChartSnapshot>(initialChartSnapshot);
  const [chartOneDayRefreshed, setChartOneDayRefreshed] = useState(false);
  const [, setChartRefreshErrors] = useState<Partial<Record<ChartResolution, string>>>({});
  const [chartOverlayTypes, setChartOverlayTypes] = useState<Set<string>>(new Set());
  const [chartLogScale, setChartLogScale] = useState(false);
  const [showChartGrid, setShowChartGrid] = useState(false);
  const [showChartWatermark, setShowChartWatermark] = useState(true);
  const [chartYAxisSide, setChartYAxisSide] = useState<ChartYAxisSide>("right");
  const [chartFillIntensity, setChartFillIntensity] = useState(DEFAULT_CHART_FILL_INTENSITY);
  const [shortVolume, setShortVolume] = useState<ShortInterestPoint[]>([]);
  const [showIrCadence, setShowIrCadence] = useState(false);
  const [chartInsets, setChartInsets] = useState<{ left: number; right: number } | null>(null);
  const [irCadencePosts, setIrCadencePosts] = useState<TwitterPost[]>([]);
  const [irCadenceLoading, setIrCadenceLoading] = useState(false);
  const [irCadenceError, setIrCadenceError] = useState<string | null>(null);
  const [irCadenceDataVersion, setIrCadenceDataVersion] = useState(0);
  const selectedChartWindow = useMemo(
    () => selectChartWindow(chartSnapshot, chartRange, chartClock),
    [chartSnapshot, chartRange, chartClock],
  );
  const chart1DReady = chartRange !== "1D" || oneDayChartReady(selectedChartWindow, chartClock, chartOneDayRefreshed);
  const avgVolume5D = averageSidebarVolume(chartSnapshot.tiers["1d"], 5, chartClock);
  const avgVolume30D = averageSidebarVolume(chartSnapshot.tiers["1d"], 30, chartClock);
  const avgVolume90D = averageSidebarVolume(chartSnapshot.tiers["1d"], 90, chartClock);
  const indicators = indicatorAvailability(selectedChartWindow.bars.length);
  const activeOscillators = activeIndicators(chartOverlayTypes, selectedChartWindow.bars.length);

  // What the toolbar offers on the current range. A hidden or disabled series
  // keeps its toggle state, so it comes back when the user returns to a range
  // that can show it.
  // ENG/IR cadence need the X store and SHORT % needs InfluxDB (.env); otherwise they are not offered.
  const { twitter: twitterConfigured, influx: influxConfigured } = desktopIntegrations();
  const engAvailable = twitterConfigured && chartRange !== "1D" && chartRange !== "1W";
  const maAvailable = chartRange !== "1D";
  const intradayRefsAvailable = chartRange === "1D";
  const irCadenceAvailable = twitterConfigured && chartRange !== "1D" && chartRange !== "1W";
  const opexAvailable = opexRangeAvailable(chartRange);
  const shortVolAvailable = influxConfigured && chartRange !== "1D" && chartRange !== "1W";
  const irCadenceOn = showIrCadence && irCadenceAvailable;
  const dailyTier = chartSnapshot.tiers["1d"];
  const wantsDailyPrices = irCadenceOn || chartOverlayTypes.has("eng");
  const irCadencePrices = useMemo(
    () => wantsDailyPrices ? dailyPricesFromBars(dailyTier, Date.now()) : [],
    [wantsDailyPrices, dailyTier],
  );
  const logAvailable = LOG_RANGES.includes(chartRange);
  const logOn = chartLogScale && logAvailable;
  const engOn = chartOverlayTypes.has("eng") && engAvailable;

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const chartPollingPhaseRef = useRef<TradingSegment | null>(activeTradingSegment(Date.now()));
  const chartSnapshotRef = useRef<ChartSnapshot>(initialChartSnapshot);
  // Resolves once the IndexedDB snapshot has been merged in; nothing is saved
  // over it before then.
  const chartHydrationRef = useRef<Promise<void>>(Promise.resolve());
  const chartRefreshAttemptRef = useRef<Partial<Record<ChartResolution, number>>>({});
  const chartRefreshBatchRef = useRef<(
    resolutions: readonly ChartResolution[],
    isCancelled: () => boolean,
  ) => Promise<void>>(async () => {});
  const twitterRefreshPendingRef = useRef(false);
  const twitterRefreshAccountRef = useRef<TwitterAccount>(DEFAULT_TWITTER_ACCOUNT);
  const twitterToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const priceChartRef = useRef<HTMLCanvasElement | null>(null);
  const chartExportRef = useRef<(() => void) | null>(null);

  const {
    doFetch, chartRefreshCoordinator,
  } = useDashboardChartRefresh({
    setIsRefreshing, setFetchError, setQuote, chartRefreshAttemptRef, chartSnapshotRef, ticker,
    setChartSnapshot, setChartOneDayRefreshed, setChartRefreshErrors, chartHydrationRef,
    chartRefreshBatchRef,
  });

  const showTwitterRefreshToast = useCallback((message: string, error = false) => {
    if (twitterToastTimerRef.current) clearTimeout(twitterToastTimerRef.current);
    setTwitterRefreshToast({ message, error });
    twitterToastTimerRef.current = setTimeout(() => {
      setTwitterRefreshToast(null);
      twitterToastTimerRef.current = null;
    }, 3200);
  }, []);

  const finishTwitterRefresh = useCallback((summary: TwitterSyncSummary) => {
    if (!twitterRefreshPendingRef.current || summary.account.toLowerCase() !== twitterRefreshAccountRef.current.toLowerCase()) return;
    twitterRefreshPendingRef.current = false;
    setIsTwitterRefreshing(false);
    setTwitterRefreshVersion((version) => version + 1);
    if (summary.outcome === "ok") {
      const added = Math.max(summary.posts_new, summary.imported_posts);
      showTwitterRefreshToast(
        added > 0
          ? `Added ${added} new @${summary.account} ${added === 1 ? "post" : "posts"}.`
          : `@${summary.account} is already up to date.`,
      );
    } else {
      showTwitterRefreshToast(summary.error ?? "Post refresh failed", true);
    }
  }, [showTwitterRefreshToast]);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | null = null;
    onTwitterDone((summary) => {
      finishTwitterRefresh(summary);
      if (summary.account.toLowerCase() === "nyse_uamy") setIrCadenceDataVersion((version) => version + 1);
    }).then((stop) => {
      if (active) unlisten = stop;
      else stop();
    }, (error) => console.error("[twitter] refresh listener failed:", error));
    return () => {
      active = false;
      unlisten?.();
      if (twitterToastTimerRef.current) clearTimeout(twitterToastTimerRef.current);
    };
  }, [finishTwitterRefresh]);

  useEffect(() => {
    if (!chartOverlayTypes.has("shortvol") || !influxConfigured) return;
    let cancelled = false;
    fetchShortInterest(ticker, chartRange)
      .then((points) => {
        if (!cancelled) setShortVolume(points);
      })
      .catch((error) => {
        console.error("[dashboard] short volume unavailable:", error);
        if (!cancelled) setShortVolume([]);
      });
    return () => { cancelled = true; };
  }, [chartOverlayTypes, ticker, chartRange, influxConfigured]);

  // The dashboard indicator always reads the UAMY IR account explicitly, even
  // if the Twitter page is currently viewing another tracked account. Both calls
  // reuse existing local/app data paths; neither starts an X sync.
  useDashboardPolling({
    irCadenceOn, engOn, setIrCadenceLoading, setIrCadenceError, ticker, setIrCadencePosts,
    irCadenceDataVersion, setLeadership, setLeadershipLoading,
    setChartOneDayRefreshed, chartRefreshCoordinator, chartHydrationRef, chartSnapshotRef,
    setChartSnapshot, setKeyStats, doFetch, intervalRef, setMarketOpen, chartRefreshAttemptRef,
    chartPollingPhaseRef, setChartClock,
  });

  const toggleOverlay = useCallback((id: string) => {
    setChartOverlayTypes((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  // The Twitter calendar's manual "fetch new posts". Market data needs no
  // manual refresh: the quote and chart poll on their own (see above).
  const handleFetchNewPosts = useCallback((account: TwitterAccount) => {
    if (twitterRefreshPendingRef.current) return;
    twitterRefreshPendingRef.current = true;
    twitterRefreshAccountRef.current = account;
    setIsTwitterRefreshing(true);
    void fetchNewTwitterPosts(account).then(finishTwitterRefresh).catch((error) => {
      if (!twitterRefreshPendingRef.current) return;
      twitterRefreshPendingRef.current = false;
      setIsTwitterRefreshing(false);
      showTwitterRefreshToast(String(error), true);
    });
  }, [finishTwitterRefresh, showTwitterRefreshToast]);

  const {
    isPositive, displayQuote, priceChartPoints, cadenceView, chartChangePercent, chartHeaderPrice,
    chartIsPositive, chartPriceIsPositive, chartExportQuote, chartOverlays, opexMarkers,
    formatPriceShort, historicalSeedBars, earningsDisplay,
  } = useDashboardChartView({
    quote, chartSnapshot, chartClock, selectedChartWindow, chartPriceStyle, chartRange, irCadencePosts,
    irCadencePrices, irCadenceOn, irCadenceLoading, irCadenceError, handleCalendarModeChange,
    setActiveNav, chart1DReady, chartOverlayTypes, shortVolume, engOn, maAvailable,
    intradayRefsAvailable, shortVolAvailable, activeOscillators, opexAvailable, keyStats,
  });

  return {
    ticker, annotations, quote, marketOpen, isRefreshing, isTwitterRefreshing, twitterRefreshToast,
    twitterRefreshVersion, fetchError, keyStats, leadership, setLeadership, leadershipLoading,
    chartRange, setChartRange, chartPriceStyle, setChartPriceStyle, chartClock, chartOverlayTypes,
    chartLogScale, setChartLogScale, showChartGrid, setShowChartGrid, showChartWatermark,
    setShowChartWatermark, chartYAxisSide, setChartYAxisSide, chartFillIntensity, setChartFillIntensity,
    showIrCadence, setShowIrCadence, chartInsets, setChartInsets, selectedChartWindow, chart1DReady,
    avgVolume5D, avgVolume30D, avgVolume90D, indicators, engAvailable, maAvailable,
    intradayRefsAvailable, irCadenceAvailable, opexAvailable, shortVolAvailable, logAvailable, logOn,
    priceChartRef, chartExportRef, toggleOverlay, handleFetchNewPosts, isPositive, displayQuote,
    priceChartPoints, cadenceView, chartChangePercent, chartHeaderPrice, chartIsPositive,
    chartPriceIsPositive, chartExportQuote, chartOverlays, opexMarkers, formatPriceShort,
    historicalSeedBars, earningsDisplay,
  };
}

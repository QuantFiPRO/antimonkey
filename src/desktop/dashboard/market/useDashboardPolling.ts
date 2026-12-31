import { useEffect } from "react";
import type { KeyStats,LeadershipRecord } from "../../../shared/support/model/types";
import { POLL_INTERVAL_MS } from "../../shell/navigation/constants";
import { isMarketOpen } from "../../../shared/utils/ui/formatters";
import { fetchKeyStats } from "../../api/markets/market/yahoo/yahoo";
import { fetchLeadership } from "../../api/pocketbase/pocketbase";
import { chartRefreshResolutionsDue,chartPollingResolutions,loadChartSnapshot } from "../../api/markets/charts/chartSeriesCache";
import { fetchTwitterPosts,type TwitterPost } from "../../api/twitter/twitter";
import { activeTradingSegment,tradingSegment,type TradingSegment } from "../../../shared/utils/market/sessions/tradingSessions";
import { CHART_RESOLUTIONS,mergeChartSnapshots,type ChartResolution,type ChartSnapshot } from "../../../shared/utils/chart/series/chartSeries";
import type { ChartRefreshCoordinator } from "../../api/markets/charts/chartSnapshotRefresh";

interface UseDashboardPollingOptions {
  irCadenceOn: boolean;
  engOn: boolean;
  setIrCadenceLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setIrCadenceError: React.Dispatch<React.SetStateAction<string | null>>;
  ticker: "UAMY";
  setIrCadencePosts: React.Dispatch<React.SetStateAction<TwitterPost[]>>;
  irCadenceDataVersion: number;
  setLeadership: React.Dispatch<React.SetStateAction<LeadershipRecord[]>>;
  setLeadershipLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setChartOneDayRefreshed: React.Dispatch<React.SetStateAction<boolean>>;
  chartRefreshCoordinator: ChartRefreshCoordinator;
  chartHydrationRef: React.RefObject<Promise<void>>;
  chartSnapshotRef: React.RefObject<ChartSnapshot>;
  setChartSnapshot: React.Dispatch<React.SetStateAction<ChartSnapshot>>;
  setKeyStats: React.Dispatch<React.SetStateAction<KeyStats | null>>;
  doFetch: (sym: string) => Promise<void>;
  intervalRef: React.RefObject<ReturnType<typeof setInterval> | null>;
  setMarketOpen: React.Dispatch<React.SetStateAction<boolean>>;
  chartRefreshAttemptRef: React.RefObject<Partial<Record<ChartResolution, number>>>;
  chartPollingPhaseRef: React.RefObject<TradingSegment | null>;
  setChartClock: React.Dispatch<React.SetStateAction<number>>;
}

export function useDashboardPolling({
  irCadenceOn, engOn, setIrCadenceLoading, setIrCadenceError, ticker, setIrCadencePosts,
  irCadenceDataVersion, setLeadership, setLeadershipLoading,
  setChartOneDayRefreshed, chartRefreshCoordinator, chartHydrationRef, chartSnapshotRef,
  setChartSnapshot, setKeyStats, doFetch, intervalRef, setMarketOpen, chartRefreshAttemptRef,
  chartPollingPhaseRef, setChartClock,
}: UseDashboardPollingOptions) {
  useEffect(() => {
    if (!irCadenceOn && !engOn) return;
    let cancelled = false;
    setIrCadenceLoading(true);
    setIrCadenceError(null);
    // Prices come from the chart's local daily tier; only posts are read here.
    fetchTwitterPosts("NYSE_UAMY")
      .then((posts) => {
        if (!cancelled) setIrCadencePosts(posts);
      })
      .catch((error) => {
        if (!cancelled) setIrCadenceError(String(error));
      })
      .finally(() => {
        if (!cancelled) setIrCadenceLoading(false);
      });
    return () => { cancelled = true; };
  }, [irCadenceOn, engOn, irCadenceDataVersion, ticker]);

  useEffect(() => {
    let cancelled = false;
    void fetchLeadership()
      .then(records => { if (!cancelled) setLeadership(records); })
      .catch(error => console.error("[Dashboard] leadership unavailable:", error))
      .finally(() => { if (!cancelled) setLeadershipLoading(false); });
    return () => { cancelled = true; };
  }, []);

  // The 1D chart waits on nothing but the 1-minute tier, so that refresh goes
  // out first and alone while IndexedDB hydrates; the long tiers (two years of
  // hourly bars, the full daily history) follow behind it. Until the 1-minute
  // tier lands, the chart paints only a cached session that is provably current.
  useEffect(() => {
    let cancelled = false;
    setChartOneDayRefreshed(false);
    void chartRefreshCoordinator.request(["1m"]);
    void chartRefreshCoordinator.request(CHART_RESOLUTIONS);
    chartHydrationRef.current = (async () => {
      try {
        const persisted = await loadChartSnapshot(ticker);
        if (cancelled || persisted?.symbol !== ticker) return;
        const next = mergeChartSnapshots(chartSnapshotRef.current, persisted);
        chartSnapshotRef.current = next;
        setChartSnapshot(next);
      } catch (error) {
        console.error("[dashboard] chart cache unavailable:", error);
      }
    })();
    return () => { cancelled = true; };
  }, [ticker, chartRefreshCoordinator]);

  useEffect(() => {
    fetchKeyStats(ticker).then(setKeyStats);
  }, [ticker]);

  useEffect(() => {
    doFetch(ticker);

    intervalRef.current = setInterval(() => {
      const open = isMarketOpen();
      setMarketOpen(open);
      const phase = activeTradingSegment(Date.now(), chartSnapshotRef.current.tiers["1m"].some(bar => tradingSegment(bar.time) === "overnight"));
      if (phase !== null) {
        doFetch(ticker);
        const now = Date.now();
        const resolutions = chartPollingResolutions(chartRefreshResolutionsDue(chartRefreshAttemptRef.current, now), phase, chartPollingPhaseRef.current);
        void chartRefreshCoordinator.request(resolutions);
      }
      chartPollingPhaseRef.current = phase;
    }, POLL_INTERVAL_MS);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [ticker, doFetch, chartRefreshCoordinator]);

  useEffect(() => {
    const statusInterval = setInterval(() => {
      setMarketOpen(isMarketOpen());
      setChartClock(Date.now());
    }, 30_000);
    return () => clearInterval(statusInterval);
  }, []);

  return {

  };
}

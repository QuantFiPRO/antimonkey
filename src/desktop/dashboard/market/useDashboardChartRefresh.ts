import { useEffect,useCallback,useMemo } from "react";
import type { QuoteData } from "../../../shared/support/model/types";
import { fetchQuoteData } from "../../api/markets/market/yahoo/yahoo";
import {
acceptChartRefreshSnapshot,
createChartRefreshCoordinator,
defaultChartRefreshFetchers,
refreshChartSnapshot,
saveChartSnapshot,
saveOneDaySession,
} from "../../api/markets/charts/chartSeriesCache";
import { tradingDateKey } from "../../../shared/utils/market/sessions/tradingSessions";
import { offlineQuoteLabel } from "./dashboardDailyData";
import { selectChartWindow,type ChartResolution,type ChartSnapshot } from "../../../shared/utils/chart/series/chartSeries";

interface UseDashboardChartRefreshOptions {
  setIsRefreshing: React.Dispatch<React.SetStateAction<boolean>>;
  setFetchError: React.Dispatch<React.SetStateAction<string | null>>;
  setQuote: React.Dispatch<React.SetStateAction<QuoteData | null>>;
  chartRefreshAttemptRef: React.RefObject<Partial<Record<ChartResolution, number>>>;
  chartSnapshotRef: React.RefObject<ChartSnapshot>;
  ticker: "UAMY";
  setChartSnapshot: React.Dispatch<React.SetStateAction<ChartSnapshot>>;
  setChartOneDayRefreshed: React.Dispatch<React.SetStateAction<boolean>>;
  setChartRefreshErrors: React.Dispatch<React.SetStateAction<Partial<Record<ChartResolution, string>>>>;
  chartHydrationRef: React.RefObject<Promise<void>>;
  chartRefreshBatchRef: React.RefObject<(resolutions: readonly ChartResolution[], isCancelled: () => boolean) => Promise<void>>;
}

export function useDashboardChartRefresh({
  setIsRefreshing, setFetchError, setQuote, chartRefreshAttemptRef, chartSnapshotRef, ticker,
  setChartSnapshot, setChartOneDayRefreshed, setChartRefreshErrors, chartHydrationRef,
  chartRefreshBatchRef,
}: UseDashboardChartRefreshOptions) {
  const doFetch = useCallback(async (sym: string) => {
    setIsRefreshing(true);
    setFetchError(null);
    try {
      const data = await fetchQuoteData(sym);
      if (data) {
        setQuote(data);
        setFetchError(null);
      } else {
        // The provider is unreachable: say how old the local data is rather
        // than leave a previous quote looking live.
        setFetchError(offlineQuoteLabel(chartSnapshotRef.current, Date.now()));
      }
    } catch (e) {
      console.error("doFetch error:", e);
      setFetchError(offlineQuoteLabel(chartSnapshotRef.current, Date.now()));
    }
    setIsRefreshing(false);
  }, []);

  const runChartRefreshBatch = useCallback(async (
    selected: readonly ChartResolution[],
    isCancelled: () => boolean,
  ) => {
    const now = Date.now();
    for (const resolution of selected) {
      chartRefreshAttemptRef.current[resolution] = now;
    }

    const base = chartSnapshotRef.current;
    try {
      const result = await refreshChartSnapshot(
        base,
        ticker,
        defaultChartRefreshFetchers,
        now,
        selected,
      );
      if (isCancelled()) return;

      const next = acceptChartRefreshSnapshot(
        chartSnapshotRef.current,
        result.snapshot,
        Date.now(),
      );
      const errors: Partial<Record<ChartResolution, string>> = {};
      for (const [resolution, error] of Object.entries(result.errors)) {
        errors[resolution as ChartResolution] = error?.message;
      }

      chartSnapshotRef.current = next;
      setChartSnapshot(next);
      if (result.refreshed.includes("1m")) setChartOneDayRefreshed(true);
      setChartRefreshErrors((current) => {
        const merged = { ...current };
        for (const resolution of selected) delete merged[resolution];
        return { ...merged, ...errors };
      });

      await chartHydrationRef.current;
      if (!isCancelled()) {
        const session = selectChartWindow(chartSnapshotRef.current, "1D", Date.now());
        saveOneDaySession(ticker, session, !!session.bars.length && (chartSnapshotRef.current.observedOneMinuteSessions ?? []).includes(tradingDateKey(session.bars[session.bars.length - 1].time)));
        await saveChartSnapshot(chartSnapshotRef.current);
      }
    } catch (error) {
      if (!isCancelled()) {
        console.error("[dashboard] chart refresh unavailable:", error);
      }
    }
  }, [ticker]);
  chartRefreshBatchRef.current = runChartRefreshBatch;

  const chartRefreshCoordinator = useMemo(
    () => createChartRefreshCoordinator(
      (resolutions, isCancelled) =>
        chartRefreshBatchRef.current(resolutions, isCancelled),
    ),
    [],
  );

  useEffect(() => {
    chartRefreshCoordinator.resume();
    return () => chartRefreshCoordinator.cancel();
  }, [chartRefreshCoordinator]);

  return {
    doFetch, chartRefreshCoordinator,
  };
}

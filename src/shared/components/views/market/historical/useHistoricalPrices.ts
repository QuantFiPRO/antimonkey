import { useEffect } from "react";
import { toSessionDate,type DailyBar,type SplitEvent } from "../../../../utils/market/historical/historical";
import type { PageData } from "../../../../support/pageData/contract";
import type { HistoricalBackfill } from "../../../../utils/market/historical/series/historicalMarketCap";

interface UseHistoricalPricesOptions {
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  data: PageData;
  symbol: string;
  setStoredBars: React.Dispatch<React.SetStateAction<DailyBar[]>>;
  setLiveBars: React.Dispatch<React.SetStateAction<DailyBar[]>>;
  setSplits: React.Dispatch<React.SetStateAction<SplitEvent[]>>;
  setBackfill: React.Dispatch<React.SetStateAction<HistoricalBackfill | null>>;
  setLoading: React.Dispatch<React.SetStateAction<boolean>>;
  seedBars: DailyBar[] | undefined;
}

export function useHistoricalPrices({
  setError, data, symbol, setStoredBars, setLiveBars, setSplits, setBackfill, setLoading, seedBars,
}: UseHistoricalPricesOptions) {
  useEffect(() => {
    let cancelled = false;
    setError(null);

    Promise.all([
      data.dailyHistory(symbol),
      data.recentDailyBars(symbol),
      data.splitEvents(symbol),
      // Expected fallback: without the persisted backfill every cap is computed from the share history instead.
      (data.historicalBackfill?.(symbol) ?? Promise.resolve(null)).catch((err: unknown) => {
        console.error("[Historical] backfill load error:", err);
        return null;
      }),
    ])
      .then(([stored, live, splitEvents, persisted]) => {
        if (cancelled) return;
        const toBars = (
          points: { time: string; open: number; high: number; low: number; close: number; volume: number }[]
        ): DailyBar[] =>
          points.map((p) => ({
            date: toSessionDate(p.time),
            open: p.open,
            high: p.high,
            low: p.low,
            close: p.close,
            volume: p.volume,
          }));

        const nextStored = toBars(stored);
        const nextLive = toBars(live);
        if (nextStored.length > 0) setStoredBars(nextStored);
        if (nextLive.length > 0) setLiveBars(nextLive);
        setSplits(splitEvents);
        setBackfill(persisted);
        setLoading(false);
        if (nextStored.length === 0 && nextLive.length === 0 && (seedBars?.length ?? 0) === 0) {
          setError("No price history available from InfluxDB or Yahoo.");
        }
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("[Historical] load error:", err);
        setLoading(false);
        if ((seedBars?.length ?? 0) === 0) setError("Failed to load price history.");
      });

    return () => {
      cancelled = true;
    };
  }, [symbol, data, seedBars?.length]);
}

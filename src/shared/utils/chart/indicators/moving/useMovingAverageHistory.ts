import { useMemo } from "react";
import type { ChartSnapshot, SelectedChartWindow } from "../../series/chartSeriesTiers";
import { extendForMovingAverage, MA_WARMUP_BARS, type SeriesPoint } from "./movingAverages";

export function useMovingAverageHistory(
  snapshot: ChartSnapshot | null | undefined,
  window: SelectedChartWindow,
  visible: SeriesPoint[],
  available: boolean,
) {
  const daily = useMemo(
    () => snapshot?.tiers["1d"].map(bar => ({ x: bar.time, y: bar.close })) ?? [],
    [snapshot],
  );
  const base = useMemo(() => {
    const first = window.bars[0]?.time;
    if (!available || visible.length < 2) return [];
    const lookback = snapshot && first !== undefined ? snapshot.tiers[window.resolution]
      .filter(bar => bar.time < first)
      .slice(-MA_WARMUP_BARS)
      .map(bar => ({ x: bar.time, y: bar.close })) : [];
    return extendForMovingAverage(visible, lookback, daily);
  }, [snapshot, window, visible, available, daily]);
  return { daily, base };
}

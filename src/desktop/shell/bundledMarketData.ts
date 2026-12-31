/**
 * Daily prices without InfluxDB: the bundled UAMY history (daily bars since
 * 2000) with whatever the Dashboard has since cached from Yahoo on top. Like the
 * web build's feed these bars are already split-adjusted, so callers must apply
 * no split events to them.
 */
import { loadChartSnapshot } from "../api/markets/charts/chartSeriesCache";
import { loadBundledChartSeed } from "../dashboard/market/chartSeed";
import type { DailyPrice, OHLCVPoint } from "../../shared/support/model/types";
import type { ChartSnapshot } from "../../shared/utils/chart/series/chartSeries";
import { toSessionDate } from "../../shared/utils/market/historical/historical";

const newestDaily = (snapshot: ChartSnapshot | null) => snapshot?.tiers["1d"].at(-1)?.time ?? -Infinity;

async function bestSnapshot(symbol: string): Promise<ChartSnapshot | null> {
  const [cached, seed] = await Promise.all([
    loadChartSnapshot(symbol).catch(() => null),
    symbol === "UAMY" ? loadBundledChartSeed().catch(() => null) : Promise.resolve(null),
  ]);
  const usable = [cached, seed].filter((snapshot): snapshot is ChartSnapshot => snapshot?.symbol === symbol && snapshot.tiers["1d"].length > 0);
  return usable.sort((a, b) => newestDaily(b) - newestDaily(a))[0] ?? null;
}

export async function bundledDailyHistory(symbol: string): Promise<OHLCVPoint[]> {
  const snapshot = await bestSnapshot(symbol);
  return (snapshot?.tiers["1d"] ?? []).map(bar => ({
    time: new Date(bar.time).toISOString(), open: bar.open, high: bar.high, low: bar.low, close: bar.close, volume: bar.volume,
  }));
}

export async function bundledDailyPrices(symbol: string): Promise<DailyPrice[]> {
  const bars = await bundledDailyHistory(symbol);
  return bars.map((bar, index) => ({
    date: toSessionDate(bar.time),
    close: bar.close,
    pctChange: index > 0 && bars[index - 1].close > 0 ? (bar.close / bars[index - 1].close - 1) * 100 : 0,
  }));
}

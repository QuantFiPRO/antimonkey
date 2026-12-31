import type { ChartBar, ChartResolution } from "../../series/chartSeriesTiers";
import { etSessionKey } from "../moving/movingAverages";
import { sessionSchedule } from "../../../market/sessions/tradingSessions";
import { ema, mean, slope } from "./studyMath";

export const STUDY_INTERVAL: Record<ChartResolution, number> = { "1m": 60_000, "5m": 300_000, "15m": 900_000, "1h": 3_600_000, "1d": 86_400_000 };
export function barCloseTime(bar: ChartBar, resolution: ChartResolution): number {
  if (resolution === "1d") return sessionSchedule(etSessionKey(bar.time)).close;
  return bar.time + STUDY_INTERVAL[resolution];
}
/** Reject malformed observations rather than manufacture prices/volume. */
export function validBars(bars: readonly ChartBar[]): ChartBar[] {
  return bars.filter(bar => [bar.time, bar.open, bar.high, bar.low, bar.close, bar.volume].every(Number.isFinite)
    && bar.low > 0 && bar.high >= Math.max(bar.open, bar.close) && bar.low <= Math.min(bar.open, bar.close)
    && bar.volume >= 0).sort((a, b) => a.time - b.time)
    .filter((bar, i, list) => i === list.length - 1 || bar.time !== list[i + 1].time);
}
export function aggregateFiveMinutes(bars: readonly ChartBar[]): ChartBar[] {
  const result: ChartBar[] = [];
  for (const bar of bars) {
    const time = Math.floor(bar.time / 300_000) * 300_000, last = result[result.length - 1];
    if (last?.time === time) {
      last.high = Math.max(last.high, bar.high); last.low = Math.min(last.low, bar.low);
      last.close = bar.close; last.volume += bar.volume;
    } else result.push({ ...bar, time });
  }
  return result;
}
export type Regime = "MARKUP" | "DISTRIBUTION" | "ACCUMULATION" | "MARKDOWN" | "CHOP";
export function regimeAt(bars: readonly ChartBar[], i: number): Regime {
  if (i < 39) return "CHOP";
  const window = bars.slice(i - 39, i + 1), bar = bars[i];
  const priceSlope = slope(window.map(b => b.close)), volSlope = slope(window.map(b => b.volume));
  const range = (b: ChartBar) => (b.high - b.low) / b.low;
  const contracting = range(bar) < mean(window.map(range)) * 0.7;
  if (priceSlope > 0 && volSlope > 0) return "MARKUP";
  if (priceSlope > 0 && volSlope <= 0 && !contracting) return "DISTRIBUTION";
  if (priceSlope <= 0 && contracting) return "ACCUMULATION";
  if (priceSlope < 0 && volSlope > 0) return "MARKDOWN";
  return "CHOP";
}
function trendSeries(bars: readonly ChartBar[]) {
  const closes = bars.map(bar => bar.close), fast = ema(closes, 8), mid = ema(closes, 21), slow = ema(closes, 55);
  return bars.map((_, i) => fast[i] > mid[i] && mid[i] > slow[i] ? 1 : fast[i] < mid[i] && mid[i] < slow[i] ? -1 : 0);
}
function weeklyBars(daily: readonly ChartBar[]) {
  const result: ChartBar[] = [];
  for (const bar of daily) {
    const key = etSessionKey(bar.time), day = new Date(key).getUTCDay();
    const monday = Date.parse(key) - ((day + 6) % 7) * 86_400_000;
    const last = result[result.length - 1];
    if (last?.time === monday) {
      last.high = Math.max(last.high, bar.high); last.low = Math.min(last.low, bar.low);
      last.close = bar.close; last.volume += bar.volume;
    } else result.push({ ...bar, time: monday });
  }
  return result;
}
/** Intraday samples use completed daily observations, never repeated daily values in a local regression. */
export function sniperContexts(bars: readonly ChartBar[], dailyInput: readonly ChartBar[], resolution: ChartResolution, now: number) {
  const daily = validBars(dailyInput).filter(bar => barCloseTime(bar, "1d") <= now);
  const weekly = weeklyBars(daily), dailyTrend = trendSeries(daily), weekTrend = trendSeries(weekly);
  const means = daily.map((_, i) => i >= 199 ? mean(daily.slice(i - 199, i + 1).map(bar => bar.close)) : NaN);
  const regimes = daily.map((_, i) => regimeAt(daily, i));
  let d = -1, w = -1;
  return bars.map(bar => {
    const at = resolution === "1d" ? barCloseTime(bar, resolution) : bar.time;
    while (d + 1 < daily.length && barCloseTime(daily[d + 1], "1d") <= at) d++;
    // A week becomes available at the following Monday; incomplete weeks never leak backwards.
    while (w + 1 < weekly.length && weekly[w + 1].time + 7 * 86_400_000 <= at) w++;
    return { sma200: means[d] ?? NaN, regime: regimes[d] ?? "CHOP" as Regime,
      trend: resolution === "1d" ? weekTrend[w] ?? 0 : dailyTrend[d] ?? 0 };
  });
}

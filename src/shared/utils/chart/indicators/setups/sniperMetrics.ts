import type { ChartBar } from "../../series/chartSeriesTiers";
import { atr, deviation, ema, mean, rsi, sma } from "./studyMath";

export function sniperMetrics(bars: readonly ChartBar[]) {
  const closes = bars.map(bar => bar.close), volumes = bars.map(bar => bar.volume);
  const fast = ema(closes, 8), mid = ema(closes, 21), slow = ema(closes, 55);
  const strength = rsi(bars), ranges = atr(bars), vol5 = sma(volumes, 5), vol20 = sma(volumes, 20);
  const basis = sma(closes, 20);
  const widths = closes.map((_, i) => i >= 19 ? 4 * deviation(closes.slice(i - 19, i + 1)) / basis[i] : NaN);
  // Ignore unavailable warm-up values rather than letting NaN poison the running sum.
  const widthMeans = widths.map((_, i) => i >= 68 ? mean(widths.slice(i - 49, i + 1)) : NaN);
  const macdFast = ema(closes, 12), macdSlow = ema(closes, 26);
  const macd = closes.map((_, i) => macdFast[i] - macdSlow[i]);
  const signal = [...Array<number>(25).fill(NaN), ...ema(macd.slice(25), 9)];
  let obv = 0;
  const obvs = bars.map((bar, i) => {
    obv += i === 0 ? 0 : Math.sign(bar.close - bars[i - 1].close) * bar.volume;
    return obv;
  });
  const obvAverage = ema(obvs, 20);
  const flow = bars.map(bar => bar.high > bar.low ? (2 * bar.close - bar.low - bar.high) / (bar.high - bar.low) * bar.volume : 0);
  const flowAverage = sma(flow, 20);
  return bars.map((bar, i) => ({
    fast: fast[i], mid: mid[i], slow: slow[i], rsi: strength[i], atr: ranges[i],
    trend: fast[i] > mid[i] && mid[i] > slow[i] ? 1 as const : fast[i] < mid[i] && mid[i] < slow[i] ? -1 as const : 0 as const,
    relVol: bar.volume / Math.max(vol5[i], vol20[i] * 0.7, 1),
    volDry: vol20[i] > 0 && vol5[i] / vol20[i] < 0.65,
    position: bar.high > bar.low ? (bar.close - bar.low) / (bar.high - bar.low) : 0.5,
    basis: basis[i], lower: basis[i] * (1 - widths[i] / 2),
    squeeze: widths[i] < widthMeans[i] * 0.7,
    macd: macd[i] - signal[i], obvUp: obvs[i] > obvAverage[i],
    cmf: vol20[i] > 0 ? flowAverage[i] / vol20[i] : 0,
  }));
}
export type SniperMetric = ReturnType<typeof sniperMetrics>[number];

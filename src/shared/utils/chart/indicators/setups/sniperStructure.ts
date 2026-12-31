import type { ChartBar } from "../../series/chartSeriesTiers";
import type { SniperMetric } from "./sniperMetrics";
import { pivot } from "./studyMath";

/** Structure state expires, and divergence contributes only when a new pivot is confirmed. */
export function sniperStructure(bars: readonly ChartBar[], metrics: readonly SniperMetric[]) {
  let bullBlock: { low: number; high: number; at: number } | undefined;
  let bearBlock: typeof bullBlock;
  let lastLow = -1, lastHigh = -1;
  return bars.map((bar, i) => {
    const m = metrics[i], origin = bars[i - 5];
    if (origin && Math.abs(bars[i - 1].close - origin.close) >= m.atr * 2) {
      const leg = bars.slice(i - 4, i);
      if (origin.close < origin.open && leg.every(b => b.close > b.open)) bullBlock = { low: origin.low, high: origin.open, at: i - 5 };
      if (origin.close > origin.open && leg.every(b => b.close < b.open)) bearBlock = { low: origin.open, high: origin.high, at: i - 5 };
    }
    if (bullBlock && (bar.close < bullBlock.low || i - bullBlock.at >= 200)) bullBlock = undefined;
    if (bearBlock && (bar.close > bearBlock.high || i - bearBlock.at >= 200)) bearBlock = undefined;
    let bullDiv = 0, bearDiv = 0;
    const p = i - 5;
    if (pivot(bars, p, 5, 5, "low")) {
      if (lastLow >= 0 && p - lastLow < 60 && bars[p].low < bars[lastLow].low) {
        bullDiv = metrics[p].rsi > metrics[lastLow].rsi ? 1 : metrics[p].macd > metrics[lastLow].macd ? 0.5 : 0;
      }
      lastLow = p;
    }
    if (pivot(bars, p, 5, 5, "high")) {
      if (lastHigh >= 0 && p - lastHigh < 60 && bars[p].high > bars[lastHigh].high) {
        bearDiv = metrics[p].rsi < metrics[lastHigh].rsi ? 1.5 : metrics[p].macd < metrics[lastHigh].macd ? 0.5 : 0;
      }
      lastHigh = p;
    }
    return { bullDiv, bearDiv,
      bullOB: !!bullBlock && bar.low <= bullBlock.high + m.atr * 0.25 && bar.close >= bullBlock.low,
      bearOB: !!bearBlock && bar.high >= bearBlock.low - m.atr * 0.25 && bar.close <= bearBlock.high };
  });
}

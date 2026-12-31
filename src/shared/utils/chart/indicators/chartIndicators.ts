import type { ChartBar } from "../series/chartSeries";
import type { SeriesPoint } from "./moving/movingAverages";

/**
 * Wilder RSI over the closes already on the chart. The first value is emitted
 * once `period` changes exist (period + 1 bars).
 */
export function relativeStrengthIndex(bars: ChartBar[], period = 14): SeriesPoint[] {
  if (bars.length < period + 1) return [];
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const change = bars[i].close - bars[i - 1].close;
    if (change >= 0) avgGain += change;
    else avgLoss -= change;
  }
  avgGain /= period;
  avgLoss /= period;

  const out: SeriesPoint[] = [];
  const push = (x: number, gain: number, loss: number) => {
    if (loss === 0) out.push({ x, y: 100 });
    else if (gain === 0) out.push({ x, y: 0 });
    else out.push({ x, y: 100 - 100 / (1 + gain / loss) });
  };
  push(bars[period].time, avgGain, avgLoss);
  for (let i = period + 1; i < bars.length; i++) {
    const change = bars[i].close - bars[i - 1].close;
    avgGain = (avgGain * (period - 1) + Math.max(change, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-change, 0)) / period;
    push(bars[i].time, avgGain, avgLoss);
  }
  return out;
}

/**
 * Bollinger Bands from the visible bars: `period`-bar SMA of close ± `stdevs`
 * population standard deviations. No cloud — callers draw the three lines.
 */
export function bollingerBands(
  bars: ChartBar[],
  period = 20,
  stdevs = 2,
): { basis: SeriesPoint[]; upper: SeriesPoint[]; lower: SeriesPoint[] } {
  const basis: SeriesPoint[] = [];
  const upper: SeriesPoint[] = [];
  const lower: SeriesPoint[] = [];
  if (bars.length < period) return { basis, upper, lower };

  let sum = 0;
  for (let i = 0; i < bars.length; i++) {
    sum += bars[i].close;
    if (i >= period) sum -= bars[i - period].close;
    if (i < period - 1) continue;
    const mean = sum / period;
    let variance = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const delta = bars[j].close - mean;
      variance += delta * delta;
    }
    const sd = Math.sqrt(variance / period);
    const x = bars[i].time;
    basis.push({ x, y: mean });
    upper.push({ x, y: mean + stdevs * sd });
    lower.push({ x, y: mean - stdevs * sd });
  }
  return { basis, upper, lower };
}

/** Cumulative session VWAP from visible intraday bars (typical price times volume). */
export function sessionVwap(bars: readonly ChartBar[]): SeriesPoint[] {
  let priceVolume = 0;
  let volume = 0;
  const data: SeriesPoint[] = [];
  for (const bar of bars) {
    if (!(bar.volume > 0)) continue;
    priceVolume += (bar.high + bar.low + bar.close) / 3 * bar.volume;
    volume += bar.volume;
    data.push({ x: bar.time, y: priceVolume / volume });
  }
  return data;
}

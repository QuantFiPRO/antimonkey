// SPDX-License-Identifier: MPL-2.0
// Inspired by fikira / @USAC_BULL's Pine cup-and-handle study.
// Montana Magnum Edition: range-relative, price-fitted, recent setups only.
import type { ChartBar } from "../../series/chartSeriesTiers";

export interface CupHandlePattern {
  bars: ChartBar[];
  left: number;
  bottom: number;
  right: number;
  handleLow: number;
  end: number;
  breakout: number | null;
  rim: number;
  depth: number;
  score: number;
}

/** Bound the search cost while retaining each bucket's actual OHLC extremes. */
function patternBars(input: readonly ChartBar[]): ChartBar[] {
  const size = Math.ceil(input.length / 600);
  if (size <= 1) return [...input];
  const bars: ChartBar[] = [];
  for (let i = 0; i < input.length; i += size) {
    const chunk = input.slice(i, i + size);
    bars.push({ ...chunk[0], high: Math.max(...chunk.map(b => b.high)),
      low: Math.min(...chunk.map(b => b.low)), close: chunk[chunk.length - 1].close,
      volume: chunk.reduce((sum, b) => sum + b.volume, 0) });
  }
  // The terminal timestamp always represents the latest observation.
  bars[bars.length - 1].time = input[input.length - 1].time;
  return bars;
}

export function bowlPrice(index: number, left: number, bottom: number, right: number,
  leftPrice: number, low: number, rightPrice: number): number {
  const start = index <= bottom;
  const distance = start ? bottom - left : right - bottom;
  const t = distance > 0 ? (index - bottom) / distance : 0;
  return low + ((start ? leftPrice : rightPrice) - low) * t * t;
}

function cupAt(bars: ChartBar[], left: number, right: number): CupHandlePattern | null {
  const width = right - left;
  let bottom = left;
  for (let i = left + 1; i < right; i++) if (bars[i].low < bars[bottom].low) bottom = i;
  const leftRim = bars[left].high, rightRim = bars[right].high;
  const rim = Math.max(leftRim, rightRim), depth = Math.min(leftRim, rightRim) - bars[bottom].low;
  const position = (bottom - left) / width;
  if (depth < rim * .06 || depth > rim * .55 || position < .25 || position > .75
    || Math.abs(leftRim - rightRim) > depth * .25) return null;

  let error = 0, outliers = 0, baseBars = 0, rimBreaks = 0;
  for (let i = left; i <= right; i++) {
    const mid = (bars[i].high + bars[i].low) / 2;
    const expected = bowlPrice(i, left, bottom, right, leftRim, bars[bottom].low, rightRim);
    const deviation = Math.abs(mid - expected) / depth;
    error += deviation;
    if (deviation > .35) outliers++;
    if (mid < bars[bottom].low + depth * .25) baseBars++;
    if (bars[i].close > rim + depth * .04) rimBreaks++;
  }
  const fit = error / (width + 1);
  // A rounded base must spend time near its low; a sharp V fails this gate.
  if (fit > .18 || outliers > width * .2 || baseBars < width * .28 || rimBreaks > width * .05) return null;

  const minHandle = Math.max(4, Math.ceil(width * .05));
  const maxHandle = Math.floor(width * .5);
  let handleLow = right, breakout: number | null = null;
  let end = bars.length - 1;
  for (let i = right + 1; i < bars.length; i++) {
    if (i - right > maxHandle) return null;
    if (bars[i].low < bars[handleLow].low) handleLow = i;
    if (rim - bars[handleLow].low > depth * .5) return null;
    if (bars[i].close > rim + depth * .04) {
      if (i - right < minHandle || handleLow === right || rim - bars[handleLow].low < depth * .06) return null;
      breakout = i;
      end = i - 1;
      break;
    }
  }
  if (end - right < minHandle || handleLow <= right || handleLow >= end
    || rim - bars[handleLow].low < depth * .06) return null;
  if (bars[end].close - bars[handleLow].low < (rim - bars[handleLow].low) * .2) return null;
  if (breakout !== null) {
    // An old or failed breakout must not leave a permanent cup on the chart.
    if (bars.length - 1 - breakout > Math.max(3, width * .15)) return null;
    for (let i = breakout; i < bars.length; i++) if (bars[i].close < rim - depth * .5) return null;
  }
  const freshness = 1 - (bars.length - 1 - end) / bars.length;
  const score = (1 - fit / .18) * .5 + width / bars.length * .35 + freshness * .15;
  return { bars, left, bottom, right, handleLow, end, breakout, rim, depth, score };
}

/** Uses only bars supplied by the selected range, never hidden future history.
 * Widths are fractions of that range, rather than fixed 1h/4h bar counts.
 * This is a shape heuristic, not a probability or a validated trading signal.
 */
export function detectCupHandle(input: readonly ChartBar[]): CupHandlePattern | null {
  if (input.length < 48 || input.some((b, i) =>
    ![b.time, b.open, b.high, b.low, b.close].every(Number.isFinite) || b.low <= 0
    || b.low > Math.min(b.open, b.close) || b.high < Math.max(b.open, b.close)
    || (i > 0 && b.time <= input[i - 1].time))) return null;
  const bars = patternBars(input), count = bars.length;
  const radius = Math.max(2, Math.floor(count / 100));
  const pivots: number[] = [];
  for (let i = 0; i < count - radius; i++) {
    let peak = true;
    for (let j = Math.max(0, i - radius); j <= i + radius; j++) {
      if (bars[j].high > bars[i].high || (j < i && bars[j].high === bars[i].high)) { peak = false; break; }
    }
    if (peak) pivots.push(i);
  }
  const minWidth = Math.max(32, Math.floor(count * .22)), maxWidth = Math.floor(count * .8);
  let best: CupHandlePattern | null = null;
  for (const right of pivots) {
    if (right < count * .6 || count - 1 - right < 5) continue;
    for (const left of pivots) {
      const width = right - left;
      if (width < minWidth || width > maxWidth) continue;
      const match = cupAt(bars, left, right);
      if (match && (!best || match.score > best.score)) best = match;
    }
  }
  return best;
}

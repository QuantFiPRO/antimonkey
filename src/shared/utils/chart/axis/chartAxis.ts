/**
 * The dashboard's left price axis: a domain that hugs the data with a small
 * margin, and tick labels only on round values (1, 2 or 5 × 10ⁿ) inside it.
 * Snapping the domain itself out to the next round tick left a band of empty
 * plot above and below the line; here the ticks fit the data, not the reverse.
 */
export interface PriceAxis {
  min: number;
  max: number;
  ticks: number[];
  /** Smallest gap between neighbouring ticks; decides how many decimals a label needs. */
  step: number;
}

const NICE_MULTIPLES = [1, 2, 5];

/** Strip float noise so 0.1 × 3 labels as 0.3. */
const clean = (value: number) => Number(value.toPrecision(12));

function ticksBetween(min: number, max: number, step: number): number[] {
  const ticks: number[] = [];
  for (let index = Math.ceil(min / step - 1e-9); index * step <= max + step * 1e-9; index++) {
    ticks.push(clean(index * step));
  }
  return ticks;
}

/** Round linear ticks inside [min, max], as close to `target` of them as a 1-2-5 step allows. */
export function roundTicks(min: number, max: number, target = 5, maxTicks = 7, minStep = 0): { ticks: number[]; step: number } {
  const span = max - min;
  if (!(span > 0) || !Number.isFinite(span)) return { ticks: [clean(min)], step: 1 };
  let best: { ticks: number[]; step: number } | null = null;
  const startExponent = Math.floor(Math.log10(span / Math.max(target, 1))) - 1;
  for (let exponent = startExponent; exponent <= startExponent + 3; exponent++) {
    for (const multiple of NICE_MULTIPLES) {
      const step = clean(multiple * 10 ** exponent);
      if (step < minStep) continue;
      const ticks = ticksBetween(min, max, step);
      if (ticks.length < 2 || ticks.length > maxTicks) continue;
      if (!best || Math.abs(ticks.length - target) < Math.abs(best.ticks.length - target)) best = { ticks, step };
    }
  }
  if (best) return best;
  const step = minStep > 0 ? minStep : clean(10 ** Math.ceil(Math.log10(span)));
  const ticks = ticksBetween(min, max, step);
  return { ticks: ticks.length > 0 ? ticks : [clean(min)], step };
}

export function linearPriceAxis(dataMin: number, dataMax: number, options: { target?: number; maxTicks?: number; padding?: number; minStep?: number } = {}): PriceAxis {
  const { target = 5, maxTicks = 7, padding = 0.06, minStep = 0 } = options;
  let low = dataMin;
  let high = dataMax;
  if (!(high > low)) {
    const bump = Math.abs(high) * 0.02 || 1;
    low -= bump;
    high += bump;
  }
  const margin = (high - low) * padding;
  // A price never goes negative, so neither does its axis.
  const min = low >= 0 ? Math.max(0, low - margin) : low - margin;
  const max = high + margin;
  const { ticks, step } = roundTicks(min, max, target, maxTicks, minStep);
  return { min, max, ticks, step };
}

/**
 * Log scale over [min, max]: decade ticks with their 2s and 5s, thinned to
 * fit, falling back to round linear ticks when the span is too narrow for
 * more than a couple of decade marks.
 */
export function logPriceAxis(min: number, max: number, target = 5, maxTicks = 8): PriceAxis {
  for (const multiples of [[1, 2, 5], [1, 5], [1]]) {
    const ticks: number[] = [];
    for (let exponent = Math.floor(Math.log10(min)); 10 ** exponent <= max; exponent++) {
      for (const multiple of multiples) {
        const tick = clean(multiple * 10 ** exponent);
        if (tick >= min && tick <= max) ticks.push(tick);
      }
    }
    if (ticks.length >= 3 && ticks.length <= maxTicks) {
      return { min, max, ticks, step: Math.min(...ticks.slice(1).map((tick, index) => clean(tick - ticks[index]))) };
    }
    if (ticks.length < 3) break;
  }
  const { ticks, step } = roundTicks(min, max, target, maxTicks);
  return { min, max, ticks, step };
}

/** "$20" when every tick is a whole dollar, cents otherwise, more only for sub-cent steps. */
export function formatPriceTick(value: number, step = 0.01): string {
  const decimals = step >= 1 - 1e-9 ? 0 : step >= 0.01 - 1e-9 ? 2 : Math.min(6, Math.ceil(-Math.log10(step)));
  return `$${value.toFixed(decimals)}`;
}

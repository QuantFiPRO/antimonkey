import type { ChartBar } from "../../series/chartSeriesTiers";

export function mean(values: readonly number[]): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}
export function deviation(values: readonly number[]): number {
  const average = mean(values);
  return Math.sqrt(mean(values.map(value => (value - average) ** 2)));
}
export function sma(values: readonly number[], period: number): number[] {
  let sum = 0;
  return values.map((value, i) => {
    sum += value;
    if (i >= period) sum -= values[i - period];
    return i >= period - 1 ? sum / period : NaN;
  });
}
export function ema(values: readonly number[], period: number): number[] {
  let current = NaN;
  const seed = sma(values, period);
  return values.map((value, i) => {
    current = Number.isFinite(current) ? current + 2 / (period + 1) * (value - current) : seed[i];
    return current;
  });
}
export function wilder(values: readonly number[], period: number): number[] {
  let current = NaN;
  const seed = sma(values, period);
  return values.map((value, i) => {
    current = Number.isFinite(current) ? (current * (period - 1) + value) / period : seed[i];
    return current;
  });
}
export function atr(bars: readonly ChartBar[], period = 14): number[] {
  return wilder(bars.map((bar, i) => Math.max(bar.high - bar.low,
    Math.abs(bar.high - (bars[i - 1]?.close ?? bar.close)),
    Math.abs(bar.low - (bars[i - 1]?.close ?? bar.close)))), period);
}
export function rsi(bars: readonly ChartBar[], period = 14): number[] {
  const changes = bars.slice(1).map((bar, i) => bar.close - bars[i].close);
  const gains = wilder(changes.map(change => Math.max(0, change)), period);
  const losses = wilder(changes.map(change => Math.max(0, -change)), period);
  return [NaN, ...gains.map((gain, i) => gain === 0 && losses[i] === 0 ? 50
    : losses[i] === 0 ? 100 : 100 - 100 / (1 + gain / losses[i]))];
}
export function slope(values: readonly number[]): number {
  const center = (values.length - 1) / 2, average = mean(values);
  let numerator = 0, denominator = 0;
  values.forEach((value, i) => { numerator += (i - center) * (value - average); denominator += (i - center) ** 2; });
  return denominator ? numerator / denominator : 0;
}
/** Right-side bars confirm a pivot; tied highs/lows select only the latest one. */
export function pivot(bars: readonly ChartBar[], index: number, left: number, right: number, side: "high" | "low"): boolean {
  if (index < left || index + right >= bars.length) return false;
  const value = bars[index][side], direction = side === "high" ? 1 : -1;
  for (let i = index - left; i <= index + right; i++) {
    if (i === index) continue;
    if (direction * (bars[i][side] - value) > 0 || (i > index && bars[i][side] === value)) return false;
  }
  return true;
}

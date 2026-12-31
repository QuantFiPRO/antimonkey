/** Pure axis and lookup maths for the Antimony chart. */

export interface TimeRange { from: number; to: number }

export const RANGE_PRESETS = [
  { id: "2y", label: "2Y", years: 2 },
  { id: "5y", label: "5Y", years: 5 },
  { id: "10y", label: "10Y", years: 10 },
  { id: "25y", label: "25Y", years: 25 },
  { id: "50y", label: "50Y", years: 50 },
  { id: "all", label: "All", years: null },
] as const;

export type RangePresetId = (typeof RANGE_PRESETS)[number]["id"];

const YEAR_MS = 365.2425 * 86_400_000;

/** A preset's window, ending at the newest observation. */
export function presetRange(id: RangePresetId, first: number, last: number): TimeRange {
  const preset = RANGE_PRESETS.find((candidate) => candidate.id === id);
  const end = last + YEAR_MS / 24;
  if (!preset?.years) return { from: first - YEAR_MS / 2, to: end };
  return { from: Math.max(first - YEAR_MS / 2, end - preset.years * YEAR_MS), to: end };
}

/** 1-2-5 steps per decade; plain decades when the span is wide; nice linear steps when narrow. */
export function logTicks(min: number, max: number): number[] {
  if (!(min > 0) || !(max > min)) return [];
  if (max / min < 3) return linearTicks(min, max, 5);
  const steps = Math.log10(max / min) > 2.2 ? [1] : [1, 2, 5];
  const ticks: number[] = [];
  for (let decade = Math.floor(Math.log10(min)); decade <= Math.ceil(Math.log10(max)); decade++) {
    for (const step of steps) {
      const value = step * 10 ** decade;
      if (value >= min && value <= max) ticks.push(value);
    }
  }
  return ticks;
}

export function linearTicks(min: number, max: number, count: number): number[] {
  if (!(max > min)) return [];
  const raw = (max - min) / Math.max(1, count);
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((candidate) => candidate * magnitude >= raw) ?? 10) * magnitude;
  const ticks: number[] = [];
  for (let value = Math.ceil(min / step) * step; value <= max + step * 1e-9; value += step) ticks.push(Math.round(value * 1e6) / 1e6);
  return ticks;
}

export interface TimeTick { time: number; label: string; major: boolean }

/** Year ticks at least `minGap` px apart; quarters when the window is under three years. */
export function timeTicks(range: TimeRange, width: number, minGap = 64): TimeTick[] {
  const spanYears = (range.to - range.from) / YEAR_MS;
  const fromYear = new Date(range.from).getUTCFullYear();
  const toYear = new Date(range.to).getUTCFullYear();
  if (spanYears < 3) {
    const ticks: TimeTick[] = [];
    const quarterPx = (width / spanYears) / 4;
    const every = quarterPx >= minGap ? 1 : quarterPx * 2 >= minGap ? 2 : 4;
    for (let year = fromYear; year <= toYear; year++) {
      for (let quarter = 0; quarter < 4; quarter += every) {
        const time = Date.UTC(year, quarter * 3, 1);
        if (time >= range.from && time <= range.to) ticks.push({ time, label: quarter === 0 ? String(year) : ["", "Apr", "Jul", "Oct"][quarter], major: quarter === 0 });
      }
    }
    return ticks;
  }
  const pxPerYear = width / spanYears;
  const step = [1, 2, 5, 10, 20, 25, 50].find((candidate) => candidate * pxPerYear >= minGap) ?? 100;
  const ticks: TimeTick[] = [];
  for (let year = Math.ceil(fromYear / step) * step; year <= toYear; year += step) {
    const time = Date.UTC(year, 0, 1);
    if (time >= range.from && time <= range.to) ticks.push({ time, label: String(year), major: year % (step * 2) === 0 || step >= 10 });
  }
  return ticks;
}

/** Index of the item whose `time` is closest to `time` (items sorted ascending), or -1. */
export function nearestIndex(items: readonly { time: number }[], time: number): number {
  if (items.length === 0) return -1;
  let low = 0, high = items.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (items[mid].time < time) low = mid; else high = mid;
  }
  return Math.abs(items[low].time - time) <= Math.abs(items[high].time - time) ? low : high;
}

/** Min and max of values inside the window, padded on a log or linear scale. */
export function valueDomain(values: number[], log: boolean): [number, number] {
  if (values.length === 0) return log ? [100, 100_000] : [0, 1];
  let min = Math.min(...values), max = Math.max(...values);
  if (min === max) { min *= 0.8; max *= 1.25; }
  if (log) return [min / (max / min) ** 0.06, max * (max / min) ** 0.08];
  const pad = (max - min) * 0.08;
  return [Math.max(0, min - pad), max + pad];
}

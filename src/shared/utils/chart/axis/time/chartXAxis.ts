import { etDateKey } from "../../../market/options/flow/optionsFlow";

export interface AxisTick { time: number; x: number; label: string }
export interface AxisLabel extends AxisTick { left: number; width: number }
export const AXIS_TEXT_INSET = 6;
/** Keep measured text inside both edges, then reject collisions. Endpoints get priority. */
export function layoutAxisLabels(ticks: readonly AxisTick[], left: number, right: number, measure: (text: string) => number): AxisLabel[] {
  const inset = Math.min(AXIS_TEXT_INSET, Math.max(0, (right - left) / 4));
  const seen = new Set<string>();
  const candidates = ticks.filter(t => { if (seen.has(t.label)) return false; seen.add(t.label); return true; }).map(t => {
    const width = measure(t.label);
    return { ...t, width, left: Math.max(left + inset, Math.min(right - inset - width, t.x - width / 2)) };
  }).filter(t => t.width <= right - left - inset * 2);
  const chosen: AxisLabel[] = [];
  const priority = candidates.length > 1 ? [candidates[candidates.length - 1], candidates[0], ...candidates.slice(1, -1)] : candidates;
  for (const tick of priority) if (chosen.every(other => tick.left + tick.width + 10 <= other.left || tick.left >= other.left + other.width + 10)) chosen.push(tick);
  return chosen.sort((a, b) => a.x - b.x);
}
function labels(timeZone?: string) {
  const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { ...options, timeZone });
  return { day: format({ month: "short", day: "numeric" }), month: format({ month: "short", year: "2-digit" }),
    year: format({ month: "short", year: "numeric" }), time: format({ hour: "numeric", minute: "2-digit" }),
    dateKey: new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }) };
}
export function dateAxisCandidates(points: readonly { x: number }[], coordinate: (index: number) => number, width: number, timeZone?: string): AxisTick[] {
  if (!points.length) return [];
  const { day, month, year, time: timeLabel, dateKey } = labels(timeZone);
  const days = (points[points.length - 1].x - points[0].x) / 86_400_000;
  const intraday = dateKey.format(points[0].x) === dateKey.format(points[points.length - 1].x);
  const formatter = intraday ? timeLabel : days <= 180 ? day : days <= 730 ? month : year;
  const steps = Math.min(8, Math.max(1, Math.floor(width / 90)));
  const ticks = new Map<string, AxisTick>();
  for (let i = 0; i <= steps; i++) {
    const index = Math.round(i / steps * (points.length - 1)), time = points[index].x;
    const key = intraday ? String(time) : dateKey.format(time);
    ticks.set(key, { time, x: coordinate(index), label: formatter.format(time) });
  }
  return [...ticks.values()];
}
export function intradayAxisCandidates(start: number, end: number, toX: (time: number) => number, width: number, timeZone?: string): AxisTick[] {
  const { day, time: timeLabel, dateKey } = labels(timeZone);
  const steps = Math.max(1, Math.floor(width / 90));
  const interval = Math.max(30 * 60_000, Math.ceil((end - start) / steps / (30 * 60_000)) * 30 * 60_000);
  const times = [start];
  for (let time = Math.ceil(start / interval) * interval; time < end; time += interval) if (time > start) times.push(time);
  times.push(end);
  const overnight = dateKey.format(start) !== dateKey.format(end);
  return times.map(time => ({ time, x: toX(time), label: `${overnight ? day.format(time) + " " : ""}${timeLabel.format(time)}` }));
}
export interface SessionBar { x: number; width: number; index: number }
/** Bounds come from ALL price sessions, so missing indicator days never make neighbouring bars wider. */
export function dailyBarGeometry(times: readonly number[], sessionBounds: ReadonlyMap<string, [number, number]>, fill = 0.94, keys?: readonly string[]): SessionBar[] {
  return times.flatMap((time, index) => {
    const bounds = sessionBounds.get(keys?.[index] ?? etDateKey(time));
    if (!bounds) return [];
    const [left, right] = bounds, slot = Math.max(0, right - left);
    const width = Math.max(0, slot - Math.min(1, slot * (1 - fill)));
    return [{ x: left + (slot - width) / 2, width, index }];
  });
}

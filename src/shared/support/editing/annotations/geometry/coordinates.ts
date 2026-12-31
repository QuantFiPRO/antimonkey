import type { MarketPoint, ChartDomain } from "../../../../utils/chart/display/render/transition/chartTransition";
import type { Anchor, Bounds, CoordinateFrame, Pixel } from "./types";
import { regularCloseMinute } from "../../../../utils/market/sessions/tradingSessions";

/** Regular-session length, shortened on exchange half days (1 PM close). */
const sessionMs = (key: string) => (regularCloseMinute(key) - 570) * 60_000;
const DAY = 86_400_000;
const zone = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function partsAt(time: number) {
  const parts = zone.formatToParts(new Date(time));
  const part = (key: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === key)!.value;
  return { key: `${part("year")}-${part("month")}-${part("day")}`, hour: +part("hour"), minute: +part("minute") };
}
/** Noon is safely away from DST changes; resolve that date's ET offset once. */
export function sessionOpen(key: string): number {
  const noon = Date.parse(`${key}T12:00:00Z`);
  const et = partsAt(noon);
  return Date.parse(`${key}T09:30:00Z`) + (12 * 60 - et.hour * 60 - et.minute) * 60_000;
}
function businessDistance(from: string, to: string) {
  let a = Date.parse(from), b = Date.parse(to), sign = 1;
  if (a > b) { [a, b] = [b, a]; sign = -1; }
  const days = Math.round((b - a) / DAY), weeks = Math.floor(days / 7);
  let count = weeks * 5;
  for (let i = weeks * 7 + 1; i <= days; i++) {
    const day = new Date(a + i * DAY).getUTCDay();
    if (day !== 0 && day !== 6) count++;
  }
  return count * sign;
}
export interface TimeMapping { toDomain(time: number): number; fromDomain(value: number): number }
const marketCache = new WeakMap<readonly MarketPoint[], TimeMapping>();
/** Session-aware inverse: never interpolate a Friday-to-Monday wall-clock gap. */
export function marketTimeMapping(points: readonly MarketPoint[], spans?: ReadonlyMap<string, { open: number; close: number; fraction?: TimeMapping }>): TimeMapping {
  const cached = spans ? null : marketCache.get(points);
  if (cached) return cached;
  const sessions = new Map<string, { key: string; base: number; open: number; duration: number; fraction?: TimeMapping }>();
  for (const p of points) if (!p.weekend && !sessions.has(p.sessionKey)) {
    const span = spans?.get(p.sessionKey);
    sessions.set(p.sessionKey, { key: p.sessionKey, base: Math.round(p.marketX - p.sessionFraction), open: span?.open ?? sessionOpen(p.sessionKey), duration: span ? span.close - span.open : sessionMs(p.sessionKey), fraction: span?.fraction });
  }
  const ordered = [...sessions.values()].sort((a, b) => a.base - b.base);
  const byBase = new Map(ordered.map(session => [session.base, session]));
  if (!ordered.length) return { toDomain: t => t, fromDomain: x => x };
  const first = ordered[0], last = ordered[ordered.length - 1];
  const mapping: TimeMapping = {
    toDomain(time) {
      // Fast binary lookup also preserves sub-minute pointer precision.
      let lo = 0, hi = ordered.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (ordered[mid].open <= time) lo = mid + 1; else hi = mid; }
      const session = ordered[Math.max(0, lo - 1)];
      if (time >= session.open && time <= session.open + session.duration) return session.base + (session.fraction?.toDomain(time) ?? (time - session.open) / session.duration);
      const { key } = partsAt(time);
      const represented = sessions.get(key);
      if (represented) return represented.base + Math.max(0, Math.min(1, represented.fraction?.toDomain(time) ?? (time - represented.open) / represented.duration));
      // Off-range drawings must stay offscreen, not pile up on the first/last bar.
      if (key < first.key || key > last.key) {
        const edge = key < first.key ? first : last;
        return edge.base + businessDistance(edge.key, key) + Math.max(0, Math.min(1, (time - sessionOpen(key)) / sessionMs(key)));
      }
      return ordered[Math.min(lo, ordered.length - 1)].base;
    },
    fromDomain(value) {
      if (value === last.base + 1) return last.open + last.duration;
      const base = Math.floor(value), fraction = value - base;
      const represented = byBase.get(base);
      if (represented) return represented.fraction?.fromDomain(fraction) ?? represented.open + fraction * represented.duration;
      const edge = base < first.base ? first : last;
      let date = Date.parse(edge.key), remaining = Math.abs(base - edge.base);
      const direction = base < edge.base ? -1 : 1;
      while (remaining > 0) {
        date += DAY * direction;
        const weekday = new Date(date).getUTCDay();
        if (weekday !== 0 && weekday !== 6) remaining--;
      }
      const key = new Date(date).toISOString().slice(0, 10);
      return sessionOpen(key) + fraction * sessionMs(key);
    },
  };
  if (!spans) marketCache.set(points, mapping);
  return mapping;
}
const LINEAR_TIME: TimeMapping = { toDomain: t => t, fromDomain: x => x };
export function linearTimeMapping(): TimeMapping { return LINEAR_TIME; }
const indexCache = new WeakMap<readonly { x: number }[], TimeMapping>();
export function indexTimeMapping(data: readonly { x: number }[]): TimeMapping {
  const cached = indexCache.get(data); if (cached) return cached;
  const mapping: TimeMapping = {
    toDomain(time) {
      let lo = 0, hi = data.length - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (data[mid].x < time) lo = mid + 1; else hi = mid; }
      const right = Math.max(1, lo), left = right - 1;
      return left + (time - data[left].x) / (data[right].x - data[left].x || 1);
    },
    fromDomain(index) {
      const left = Math.max(0, Math.min(data.length - 2, Math.floor(index)));
      return data[left].x + (index - left) * (data[left + 1].x - data[left].x);
    },
  };
  indexCache.set(data, mapping); return mapping;
}
const mappingIds = new WeakMap<TimeMapping, number>();
let nextMappingId = 1;
export function coordinateFrame(width: number, height: number, plot: Bounds, domain: ChartDomain, time: TimeMapping, log: boolean): CoordinateFrame {
  const ymin = log ? Math.log(Math.max(domain.yMin, 1e-9)) : domain.yMin;
  const yrange = (log ? Math.log(Math.max(domain.yMax, 1e-9)) : domain.yMax) - ymin || 1;
  const xrange = domain.xMax - domain.xMin || 1;
  if (!mappingIds.has(time)) mappingIds.set(time, nextMappingId++);
  return {
    key: [width, height, plot.x, plot.y, plot.width, plot.height, domain.xMin, domain.xMax, domain.yMin, domain.yMax, log, mappingIds.get(time)].join(":"),
    width, height, plot,
    project: (p: Anchor): Pixel => ({ x: plot.x + (time.toDomain(p.time) - domain.xMin) / xrange * plot.width,
      y: plot.y + plot.height - ((log ? Math.log(Math.max(p.price, 1e-9)) : p.price) - ymin) / yrange * plot.height }),
    unproject: (p: Pixel): Anchor => ({ time: time.fromDomain(domain.xMin + (p.x - plot.x) / plot.width * xrange),
      price: log ? Math.exp(ymin + (1 - (p.y - plot.y) / plot.height) * yrange) : ymin + (1 - (p.y - plot.y) / plot.height) * yrange }),
  };
}
/** Chart publishes frames directly; it never subscribes to annotation pointer state. */
export class CoordinateBridge {
  current: CoordinateFrame | null = null;
  private listeners = new Set<() => void>();
  publish = (frame: CoordinateFrame) => {
    const changed = this.current?.key !== frame.key;
    this.current = frame;
    if (changed) this.listeners.forEach(fn => fn());
  };
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
}
export function inside(point: Pixel, box: Bounds) { return point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height; }
export function constrainPoint(start: Pixel, end: Pixel, square: boolean): Pixel {
  const dx = end.x - start.x, dy = end.y - start.y;
  if (square) { const size = Math.max(Math.abs(dx), Math.abs(dy)); return { x: start.x + Math.sign(dx || 1) * size, y: start.y + Math.sign(dy || 1) * size }; }
  const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI / 4, length = Math.hypot(dx, dy);
  return { x: start.x + Math.cos(angle) * length, y: start.y + Math.sin(angle) * length };
}

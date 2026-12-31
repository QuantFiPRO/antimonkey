import { MARKET_DOWN, MARKET_UP } from "../../../../support/theme/market/marketColors";
import type { RegularClose } from "../../../market/sessions/quotes/sessionQuote";
import { easternClock, sessionSchedule } from "../../../market/sessions/tradingSessions";

export interface AfterHoursRegion { from: number; to: number; color: string }
export function afterHoursRegion(points: readonly { x: number; y: number }[], close: RegularClose | null | undefined, now: number): AfterHoursRegion | null {
  if (!close || !Number.isFinite(close.price) || !(close.price > 0) || !Number.isFinite(close.time) || now < close.time) return null;
  const schedule = sessionSchedule(easternClock(close.time).key);
  if (close.time !== schedule.close) return null;
  const last = points.reduce<typeof points[number] | null>((latest, point) =>
    point.x >= close.time && point.x < schedule.post && point.x <= now && Number.isFinite(point.y)
      && (!latest || point.x > latest.x) ? point : latest, null);
  return last ? { from: close.time, to: schedule.post, color: last.y >= close.price ? MARKET_UP : MARKET_DOWN } : null;
}

export function sessionEndpointColor(time: number, color: string, region: AfterHoursRegion | null) {
  return region && time >= region.from && time < region.to ? region.color : color;
}

/** Reuse the exact existing painter under disjoint horizontal clips. Snap only
 * clip ownership to device columns: neither price vertices nor timestamps move,
 * and a boundary column cannot accumulate two translucent gradient passes. */
export function paintSessionColors(ctx: CanvasRenderingContext2D, color: string, region: AfterHoursRegion | null,
  timeToX: (time: number) => number, plot: { x: number; y: number; width: number; height: number }, paint: (color: string) => void) {
  if (!region || region.color === color) { paint(color); return; }
  const transform = ctx.getTransform(), scale = Math.hypot(transform.a, transform.b) || 1, offset = transform.e || 0;
  const right = plot.x + plot.width;
  const boundary = (time: number) => Math.max(plot.x, Math.min(right, (Math.round(timeToX(time) * scale + offset) - offset) / scale));
  const start = boundary(region.from), end = boundary(region.to);
  for (const [left, to, tint] of [[plot.x, start, color], [start, end, region.color], [end, right, color]] as const) {
    if (to <= left) continue;
    ctx.save(); ctx.beginPath(); ctx.rect(left, plot.y, to - left, plot.height); ctx.clip();
    paint(tint); ctx.restore();
  }
}

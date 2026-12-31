import { MARKET_DOWN,MARKET_UP } from "../../../../../support/theme/market/marketColors";
import { sessionSchedule } from "../../../../../utils/market/sessions/tradingSessions";

const ET_DAY_FORMAT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The ET session date a timestamp falls on, as a YYYY-MM-DD key. */
export function etDayKey(ms: number): string {
  return ET_DAY_FORMAT.format(new Date(ms));
}

function countSessions(data: { x: number }[]): number {
  const days = new Set<string>();
  for (const point of data) days.add(etDayKey(point.x));
  return days.size;
}

/**
 * Pixel width of one trading session at the chart's current x mapping — the
 * width a daily bar gets, so a daily series drawn over hourly or 5-minute
 * price bars neither shrinks to a hairline nor spreads across its neighbours.
 */
export function sessionWidthPx(
  data: { x: number }[],
  plotWidth: number,
  useIndexSpacing: boolean,
  sessions = countSessions(data),
): number {
  if (data.length < 2) return plotWidth;
  if (useIndexSpacing) return plotWidth / Math.max(1, sessions);
  const span = data[data.length - 1].x - data[0].x || 1;
  return (plotWidth * 86_400_000) / span;
}

/**
 * The latest value of an overlay, tagged on its right-axis lane at the height
 * it plots at. Opaque underneath so the tick label it lands on never shows
 * through. S scales it for the 4K export.
 */
export function drawValueTag(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  minY: number,
  maxY: number,
  S = 1,
) {
  const h = 16 * S;
  const padX = 5 * S;
  ctx.save();
  ctx.font = `700 ${10 * S}px 'Segoe UI', system-ui, sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width + padX * 2);
  const top = Math.max(minY, Math.min(maxY - h, y - h / 2));
  ctx.fillStyle = "#0b0b0b";
  ctx.fillRect(x, top, w, h);
  ctx.fillStyle = color + "38";
  ctx.fillRect(x, top, w, h);
  ctx.strokeStyle = color + "B3";
  ctx.lineWidth = S;
  ctx.strokeRect(x + S / 2, top + S / 2, w - S, h - S);
  ctx.fillStyle = "#f2f2f2";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + padX, top + h / 2 + 0.5 * S);
  ctx.restore();
}

/** Draw OPEX cycle markers: alternating shading between cycles, a dashed vertical line at each
 *  3rd Friday, and a month label followed by that cycle's return.
 *  S scales fonts/dashes for the 4K export. */
export function drawCycleMarkers(
  ctx: CanvasRenderingContext2D,
  mPxs: { px: number; label: string; returnPct?: number }[],
  padLeft: number,
  padTop: number,
  cw: number,
  ch: number,
  S = 1,
  regionFills?: (string | null)[],
) {
  const inView = mPxs.filter((m) => m.px >= padLeft - 1 && m.px <= padLeft + cw + 1);
  if (inView.length === 0) return;

  // Shade the bands between consecutive markers (and the chart edges): observed-return tints
  // when provided, else alternating purple to separate cycles.
  const bounds = [padLeft, ...inView.map((m) => m.px), padLeft + cw];
  for (let i = 0; i < bounds.length - 1; i++) {
    const fill = regionFills ? regionFills[i] ?? null : i % 2 === 1 ? "rgba(168, 85, 247, 0.055)" : null;
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fillRect(bounds[i], padTop, bounds[i + 1] - bounds[i], ch);
    }
  }

  const avgSpacing = cw / (inView.length + 1);
  ctx.lineWidth = S;
  for (const m of inView) {
    ctx.strokeStyle = "rgba(168, 85, 247, 0.4)";
    ctx.setLineDash([5 * S, 4 * S]);
    ctx.beginPath();
    ctx.moveTo(m.px, padTop);
    ctx.lineTo(m.px, padTop + ch);
    ctx.stroke();
    ctx.setLineDash([]);
    if (avgSpacing >= 30 * S) {
      ctx.fillStyle = "rgba(168, 85, 247, 0.75)";
      ctx.font = `600 ${9 * S}px 'Segoe UI', system-ui, sans-serif`;
      ctx.textAlign = "left";
      ctx.fillText(m.label, m.px + 4 * S, padTop + 11 * S);
      if (m.returnPct != null && Number.isFinite(m.returnPct)) {
        const monthWidth = ctx.measureText(m.label).width;
        ctx.fillStyle = cycleReturnColor(m.returnPct);
        ctx.font = `700 ${9 * S}px 'Segoe UI', system-ui, sans-serif`;
        const returnLabel = `${m.returnPct >= 0 ? "+" : ""}${m.returnPct.toFixed(1)}%`;
        ctx.fillText(returnLabel, m.px + 7 * S + monthWidth, padTop + 11 * S);
      }
    }
  }
}

export interface CycleReturn {
  pct: number;
}

/** Observed price return for each region between consecutive OPEX bounds. */
export function computeCycleReturns(
  data: { x: number; y: number }[],
  boundIdxs: number[],
): (CycleReturn | null)[] {
  const res: (CycleReturn | null)[] = [];
  for (let i = 0; i < boundIdxs.length - 1; i++) {
    const a = boundIdxs[i], b = boundIdxs[i + 1];
    const start = data[a]?.y;
    const end = data[b]?.y;
    if (b <= a || !Number.isFinite(start) || !Number.isFinite(end) || start <= 0) {
      res.push(null);
      continue;
    }
    res.push({ pct: ((end - start) / start) * 100 });
  }
  return res;
}

/** Cycle return classification: up ≥ +2.5%, down ≤ −2.5%, flat between. */
function cycleReturnColor(pct: number): string {
  return pct >= 2.5 ? MARKET_UP : pct <= -2.5 ? MARKET_DOWN : "#facc15";
}

export function cycleReturnTint(pct: number): string {
  return pct >= 2.5
    ? "rgba(52, 211, 153, 0.05)"
    : pct <= -2.5
      ? "rgba(200, 0, 0, 0.055)"
      : "rgba(250, 204, 21, 0.03)";
}

/** Binary search over x-sorted points: index of the point nearest to ts */
export function nearestIndex(pts: { x: number }[], ts: number): number {
  return nearestCoordinateIndex(pts, ts, point => point.x);
}

export function nearestCoordinateIndex<T>(points: readonly T[], target: number, coordinate: (point: T) => number): number {
  let lo = 0, hi = points.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (coordinate(points[mid]) < target) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(coordinate(points[lo - 1]) - target) <= Math.abs(coordinate(points[lo]) - target)) return lo - 1;
  return lo;
}

/** Fractional position of ts between neighboring x-sorted primary points.
 *  Keeps dense overlays smooth while the primary series retains index spacing. */
export function interpolatedIndex(pts: { x: number }[], ts: number): number {
  if (pts.length < 2 || ts <= pts[0].x) return 0;
  const lastIndex = pts.length - 1;
  if (ts >= pts[lastIndex].x) return lastIndex;

  let lo = 1, hi = lastIndex;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].x < ts) lo = mid + 1;
    else hi = mid;
  }

  const right = lo;
  const left = right - 1;
  const span = pts[right].x - pts[left].x;
  if (span <= 0) return left;
  return left + (ts - pts[left].x) / span;
}

/** Get market open (9:30 AM ET) and close (4:00 PM ET) timestamps for a given date */
export function getTradingDayBounds(timestampMs: number): { open: number; close: number } {
  const schedule = sessionSchedule(etDayKey(timestampMs));
  return { open: schedule.open, close: schedule.close };
}

export { drawLogoWatermark, drawWatermark, drawIntradayTimeAxis, drawMarketLine } from "../../frame/paint/paintPriceMarks";

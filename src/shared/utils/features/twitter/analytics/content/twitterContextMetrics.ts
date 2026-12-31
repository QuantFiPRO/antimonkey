import type { DailyPrice } from "../../../../../../desktop/api/markets/market/influxdb";
import { type Totals,type DayStats,sumDays } from "../../calendar/twitterDayMetrics";
import { shiftKey,daysInRange,keysBetween } from "../../calendar/twitterDateWindows";

// ─── windows, deltas, KPIs ───────────────────────────────────────────────────

export interface WindowSummary extends Totals {
  startKey: string;
  endKey: string;
}

/** The n calendar days ending on endKey (inclusive). */
export function windowSummary(dayMap: Map<string, DayStats>, endKey: string, nDays: number): WindowSummary {
  const startKey = shiftKey(endKey, -(nDays - 1));
  return { ...sumDays(daysInRange(dayMap, startKey, endKey)), startKey, endKey };
}

/** Percent change; null when there is no baseline. */
export function deltaPct(cur: number | null | undefined, prev: number | null | undefined): number | null {
  if (cur === null || cur === undefined || prev === null || prev === undefined || prev === 0) return null;
  return ((cur - prev) / prev) * 100;
}

export interface KpiSet {
  posts: number;
  impressions: number;
  engagements: number;
  er: number | null;
  avgImpressionsPerPost: number | null;
  current: WindowSummary;
  previous: WindowSummary;
  deltas: {
    posts: number | null;
    impressions: number | null;
    engagements: number | null;
    /** Percentage-point difference in engagement rate. */
    erPts: number | null;
    avgImpressions: number | null;
  };
}

export function kpis30(dayMap: Map<string, DayStats>, todayKey: string): KpiSet {
  const current = windowSummary(dayMap, todayKey, 30);
  const previous = windowSummary(dayMap, shiftKey(todayKey, -30), 30);
  const avg = current.posts > 0 ? current.impressions / current.posts : null;
  const prevAvg = previous.posts > 0 ? previous.impressions / previous.posts : null;
  return {
    posts: current.posts,
    impressions: current.impressions,
    engagements: current.engagements,
    er: current.er,
    avgImpressionsPerPost: avg,
    current,
    previous,
    deltas: {
      posts: deltaPct(current.posts, previous.posts),
      impressions: deltaPct(current.impressions, previous.impressions),
      engagements: deltaPct(current.engagements, previous.engagements),
      erPts: current.er !== null && previous.er !== null ? (current.er - previous.er) * 100 : null,
      avgImpressions: deltaPct(avg, prevAvg),
    },
  };
}

// ─── trailing context ────────────────────────────────────────────────────────

export interface TrailingAverages {
  activeDays: number;
  likes: number;
  impressions: number;
  engagements: number;
  /** Pooled rate over the window (total engagements / total impressions). */
  er: number | null;
}

/** Per-active-day averages over the n days BEFORE dateKey (exclusive). Null
 *  with fewer than three active days, which is too thin to call an average. */
export function trailingAverages(dayMap: Map<string, DayStats>, dateKey: string, n = 30): TrailingAverages | null {
  const days = daysInRange(dayMap, shiftKey(dateKey, -n), shiftKey(dateKey, -1));
  if (days.length < 3) return null;
  const t = sumDays(days);
  return {
    activeDays: t.activeDays,
    likes: t.likes / t.activeDays,
    impressions: t.impressions / t.activeDays,
    engagements: t.engagements / t.activeDays,
    er: t.er,
  };
}

/** Mean-rank percentile (0–100) of v among values; null for an empty set. */
export function percentileRank(values: number[], v: number): number | null {
  if (values.length === 0) return null;
  let below = 0;
  let ties = 0;
  for (const x of values) {
    if (x < v) below++;
    else if (x === v) ties++;
  }
  return Math.round(((below + ties / 2) / values.length) * 100);
}

export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export interface DayContext {
  activeDays: number;
  postingVolume: number;
  likes: number;
  views: number;
  /** Percentile of |UAMY move| among the window's trading days; null without a price. */
  uamyMove: number | null;
  tradingDays: number;
}

/** Where the day sits among the active days of the trailing n-day window
 *  (inclusive of the day). Null until at least five active days exist. */
export function dayContext(dayMap: Map<string, DayStats>, prices: Map<string, DailyPrice>, dateKey: string, n = 30): DayContext | null {
  const day = dayMap.get(dateKey);
  if (!day || day.count === 0) return null;
  const startKey = shiftKey(dateKey, -(n - 1));
  const days = daysInRange(dayMap, startKey, dateKey);
  if (days.length < 5) return null;
  const moves: number[] = [];
  for (const key of keysBetween(startKey, dateKey)) {
    const p = prices.get(key);
    if (p) moves.push(Math.abs(p.pctChange));
  }
  const own = prices.get(dateKey);
  return {
    activeDays: days.length,
    postingVolume: percentileRank(days.map((d) => d.count), day.count) ?? 0,
    likes: percentileRank(days.map((d) => d.likes), day.likes) ?? 0,
    views: percentileRank(days.map((d) => d.impressions), day.impressions) ?? 0,
    uamyMove: own && moves.length >= 5 ? percentileRank(moves, Math.abs(own.pctChange)) : null,
    tradingDays: moves.length,
  };
}

import type { TwitterPost } from "../../../../../../desktop/api/twitter/twitter";
import { postKind } from "../../calendar/twitterDate";
import { postMetrics,engagementRate,type DayStats,daysInRange,shiftKey,sumDays,deltaPct } from "../../twitterMetrics";

// ─── content types ───────────────────────────────────────────────────────────

export type ContentType = "image" | "video" | "article" | "text" | "quote";
const CONTENT_TYPES: ContentType[] = ["image", "video", "article", "text", "quote"];
const CONTENT_TYPE_LABELS: Record<ContentType, string> = {
  image: "Image",
  video: "Video",
  article: "Article",
  text: "Text / link",
  quote: "Quote",
};

export function contentType(p: TwitterPost): ContentType {
  switch (postKind(p)) {
    case "article":
      return "article";
    case "video":
    case "gif":
      return "video";
    case "photo":
      return "image";
    case "quote":
      return "quote";
    default:
      return "text";
  }
}

export interface ContentRow {
  type: ContentType;
  label: string;
  count: number;
  share: number;
  avgImpressions: number | null;
  avgEr: number | null;
}

export function contentBreakdown(posts: TwitterPost[]): ContentRow[] {
  const acc = new Map<ContentType, { count: number; impressions: number; engagements: number }>();
  for (const t of CONTENT_TYPES) acc.set(t, { count: 0, impressions: 0, engagements: 0 });
  for (const p of posts) {
    const m = postMetrics(p);
    const a = acc.get(contentType(p))!;
    a.count++;
    a.impressions += m.impressions;
    a.engagements += m.engagements;
  }
  const total = posts.length;
  return CONTENT_TYPES.map((type) => {
    const a = acc.get(type)!;
    return {
      type,
      label: CONTENT_TYPE_LABELS[type],
      count: a.count,
      share: total > 0 ? a.count / total : 0,
      avgImpressions: a.count > 0 ? a.impressions / a.count : null,
      avgEr: a.count > 0 ? engagementRate(a.engagements, a.impressions) : null,
    };
  });
}

// ─── cadence ─────────────────────────────────────────────────────────────────

export interface Cadence {
  postsPerWeek: number;
  activeDaysPerWeek: number;
  /** Consecutive active days ending today (or yesterday when today is still empty). */
  streak: number;
  weeks: number;
}

export function cadence(dayMap: Map<string, DayStats>, todayKey: string, weeks = 4): Cadence {
  const days = daysInRange(dayMap, shiftKey(todayKey, -(weeks * 7 - 1)), todayKey);
  const posts = days.reduce((n, d) => n + d.count, 0);
  let streak = 0;
  let cursor = dayMap.get(todayKey)?.count ? todayKey : shiftKey(todayKey, -1);
  while ((dayMap.get(cursor)?.count ?? 0) > 0) {
    streak++;
    cursor = shiftKey(cursor, -1);
  }
  return { postsPerWeek: posts / weeks, activeDaysPerWeek: days.length / weeks, streak, weeks };
}

// ─── bangers (top 5%) ────────────────────────────────────────────────────────

export interface BangerThresholds {
  impressions: number;
  er: number;
  n: number;
}

const BANGER_MIN_POSTS = 20;
const BANGER_MIN_DAYS = 20;

/** Value at the given fraction of a sorted-ascending copy (nearest rank). */
function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[idx];
}

export function bangerThresholds(posts: TwitterPost[]): BangerThresholds | null {
  if (posts.length < BANGER_MIN_POSTS) return null;
  const ms = posts.map(postMetrics);
  const ers = ms.map((m) => m.er).filter((x): x is number => x !== null);
  return {
    impressions: quantile(ms.map((m) => m.impressions), 0.95),
    er: ers.length > 0 ? quantile(ers, 0.95) : Number.POSITIVE_INFINITY,
    n: posts.length,
  };
}

export function isBangerPost(p: TwitterPost, th: BangerThresholds | null): boolean {
  if (!th) return false;
  const m = postMetrics(p);
  if (m.impressions <= 0) return false;
  return m.impressions >= th.impressions || (m.er !== null && m.er >= th.er);
}

export function dayBangerThresholds(days: DayStats[]): BangerThresholds | null {
  const active = days.filter((d) => d.count > 0);
  if (active.length < BANGER_MIN_DAYS) return null;
  const ers = active.map((d) => d.er).filter((x): x is number => x !== null);
  return {
    impressions: quantile(active.map((d) => d.impressions), 0.95),
    er: ers.length > 0 ? quantile(ers, 0.95) : Number.POSITIVE_INFINITY,
    n: active.length,
  };
}

export function isBangerDay(day: DayStats, th: BangerThresholds | null): boolean {
  if (!th || day.count === 0 || day.impressions <= 0) return false;
  return day.impressions >= th.impressions || (day.er !== null && day.er >= th.er);
}

// ─── months ──────────────────────────────────────────────────────────────────

export interface MonthDays {
  year: number;
  /** 0-indexed */
  month: number;
  days: DayStats[];
}

export interface Momentum {
  metric: "Engagement" | "Views";
  pct: number;
  /** Short name of the month compared against, e.g. "Aug". */
  vsLabel: string;
  /** True when both months were cut to the same day-of-month span. */
  aligned: boolean;
  /** Day-of-month the aligned comparison stops at. */
  throughDay: number | null;
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function dayOfMonth(key: string): number {
  return Number(key.slice(8, 10));
}

/** One subtle comparison per month header: engagements when both months have
 *  any, else views, else nothing. A month still in progress is compared with the
 *  same day span of the previous month so the number is not mechanically low. */
export function monthMomentum(cur: MonthDays, prev: MonthDays, todayKey: string): Momentum | null {
  const [ty, tm] = todayKey.split("-").map(Number);
  const inProgress = cur.year === ty && cur.month === tm - 1;
  const throughDay = inProgress ? dayOfMonth(todayKey) : null;
  const cut = (days: DayStats[]) => (throughDay === null ? days : days.filter((d) => dayOfMonth(d.dateKey) <= throughDay));
  const a = sumDays(cut(cur.days));
  const b = sumDays(cut(prev.days));
  const vsLabel = SHORT_MONTHS[prev.month];
  const base = { vsLabel, aligned: inProgress, throughDay };
  if (a.engagements > 0 && b.engagements > 0) return { metric: "Engagement", pct: deltaPct(a.engagements, b.engagements)!, ...base };
  if (a.impressions > 0 && b.impressions > 0) return { metric: "Views", pct: deltaPct(a.impressions, b.impressions)!, ...base };
  return null;
}

// ─── on this day ─────────────────────────────────────────────────────────────

export interface OnThisDayHit {
  dateKey: string;
  year: number;
  stats: DayStats;
  best: TwitterPost;
}

/** Same month/day in earlier years, most recent year first. */
export function onThisDay(dayMap: Map<string, DayStats>, dateKey: string): OnThisDayHit[] {
  const suffix = dateKey.slice(4);
  const year = Number(dateKey.slice(0, 4));
  const hits: OnThisDayHit[] = [];
  for (const [key, stats] of dayMap) {
    if (!key.endsWith(suffix) || stats.count === 0 || !stats.best) continue;
    const y = Number(key.slice(0, 4));
    if (y < year) hits.push({ dateKey: key, year: y, stats, best: stats.best });
  }
  return hits.sort((a, b) => b.year - a.year);
}

export { type ChartPoint, chartSeries, formatCompact, formatPct, formatSignedPct, formatPts, snippet, postSnippet } from "../exports/twitterChartAnalytics";

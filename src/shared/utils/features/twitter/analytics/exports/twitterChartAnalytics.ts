import type { TwitterPost,TwitterSnapshot } from "../../../../../../desktop/api/twitter/twitter";
import { localDateKey,previewText } from "../../calendar/twitterDate";
import { type DayStats,shiftKey,keysBetween } from "../../twitterMetrics";

// ─── chart series ────────────────────────────────────────────────────────────

export interface ChartPoint {
  dateKey: string;
  posts: number;
  impressions: number;
  engagements: number;
  er: number | null;
  /** Average posts/day over the trailing 7 days (this day included). */
  cadence7: number;
  /** Last recorded follower count that day; null when no snapshot was taken. */
  followers: number | null;
  following: number | null;
}

/**
 * An account launch can include a one-time batch of old announcements. It is
 * still real post data (and remains in the daily totals), but it does not
 * describe the account's ongoing publishing cadence. Only omit an obvious
 * first-day catalog seed: at least 12 posts and at least twice every later
 * single-day total. This is deliberately narrow so ordinary busy days remain
 * part of the rolling average.
 */
function initialCadenceSeedKey(dayMap: Map<string, DayStats>): string | null {
  const activeDays = [...dayMap.values()]
    .filter((day) => day.count > 0)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  const first = activeDays[0];
  if (!first || first.count < 12) return null;
  const laterPeak = Math.max(0, ...activeDays.slice(1).map((day) => day.count));
  return first.count >= laterPeak * 2 ? first.dateKey : null;
}

export function chartSeries(dayMap: Map<string, DayStats>, snapshots: TwitterSnapshot[], startKey: string, endKey: string): ChartPoint[] {
  const followersByDay = new Map<string, { followers: number | null; following: number | null }>();
  for (const s of snapshots) {
    const key = s.date_key ?? localDateKey(s.taken_at);
    if (!key) continue;
    // Snapshots arrive oldest first, so the last write wins = latest of the day.
    followersByDay.set(key, { followers: s.follower_count, following: s.following_count });
  }
  const points: ChartPoint[] = [];
  const cadenceSeedKey = initialCadenceSeedKey(dayMap);
  for (const key of keysBetween(startKey, endKey)) {
    const day = dayMap.get(key);
    let trailing = 0;
    for (let i = 0; i < 7; i++) {
      const trailingKey = shiftKey(key, -i);
      // Keep the launch batch visible as posts, but do not let it distort the
      // first week of the cadence signal.
      if (trailingKey !== cadenceSeedKey) trailing += dayMap.get(trailingKey)?.count ?? 0;
    }
    const snap = followersByDay.get(key);
    points.push({
      dateKey: key,
      posts: day?.count ?? 0,
      impressions: day?.impressions ?? 0,
      engagements: day?.engagements ?? 0,
      er: day?.er ?? null,
      cadence7: trailing / 7,
      followers: snap?.followers ?? null,
      following: snap?.following ?? null,
    });
  }
  return points;
}

// ─── formatting ──────────────────────────────────────────────────────────────

/** 428 · 1.2K · 18.4K · 822K · 1.24M · 12.4M */
export function formatCompact(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "N/A";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2)}M`;
  if (abs >= 100_000) return `${sign}${Math.round(abs / 1_000)}K`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}K`;
  return `${sign}${Math.round(abs)}`;
}

/** Fraction -> "3.10%"; null -> "—". */
export function formatPct(fraction: number | null | undefined, digits = 2): string {
  if (fraction === null || fraction === undefined || !Number.isFinite(fraction)) return "N/A";
  return `${(fraction * 100).toFixed(digits)}%`;
}

/** Percent value -> "+18.6%" / "-7.0%". */
export function formatSignedPct(pct: number | null | undefined, digits = 1): string {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return "N/A";
  const sign = pct > 0 ? "+" : pct < 0 ? "-" : "";
  return `${sign}${Math.abs(pct).toFixed(digits)}%`;
}

/** Percentage points -> "+0.8 pts". */
export function formatPts(pts: number | null | undefined): string {
  if (pts === null || pts === undefined || !Number.isFinite(pts)) return "N/A";
  const sign = pts > 0 ? "+" : pts < 0 ? "-" : "";
  return `${sign}${Math.abs(pts).toFixed(1)} pts`;
}

/** Cuts at a word boundary and appends an ellipsis. */
export function snippet(text: string, max = 80): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.5 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export function postSnippet(p: TwitterPost, max = 80): string {
  const text = p.post_type === "article" && p.article_title ? p.article_title : previewText(p);
  return snippet(text || (p.quoted?.author_username ? `Quoted @${p.quoted.author_username}` : ""), max);
}

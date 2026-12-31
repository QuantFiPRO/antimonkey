import type { TwitterPost } from "../../../../../desktop/api/twitter/twitter";
import { localDateKey } from "./twitterDate";

// ─── per-post ────────────────────────────────────────────────────────────────

export interface PostMetrics {
  impressions: number;
  likes: number;
  reposts: number;
  replies: number;
  quotes: number;
  bookmarks: number;
  /** likes + reposts + replies + quotes + bookmarks */
  engagements: number;
  /** engagements / impressions as a fraction; null when there are no impressions */
  er: number | null;
}

/** Engagement rate as a fraction (0.031 = 3.10%); null without impressions. */
export function engagementRate(engagements: number, impressions: number): number | null {
  if (!(impressions > 0)) return null;
  return engagements / impressions;
}

export function postMetrics(p: Pick<TwitterPost, "metrics">): PostMetrics {
  const m = p.metrics ?? {};
  const impressions = m.impression_count ?? 0;
  const likes = m.like_count ?? 0;
  const reposts = m.retweet_count ?? 0;
  const replies = m.reply_count ?? 0;
  const quotes = m.quote_count ?? 0;
  const bookmarks = m.bookmark_count ?? 0;
  const engagements = likes + reposts + replies + quotes + bookmarks;
  return { impressions, likes, reposts, replies, quotes, bookmarks, engagements, er: engagementRate(engagements, impressions) };
}

// ─── per-day ─────────────────────────────────────────────────────────────────

export interface DayStats {
  dateKey: string;
  /** Chronological within the day. */
  posts: TwitterPost[];
  count: number;
  impressions: number;
  likes: number;
  reposts: number;
  replies: number;
  quotes: number;
  bookmarks: number;
  engagements: number;
  er: number | null;
  /** Most engagements (ties: most impressions). */
  best: TwitterPost | null;
  /** Fewest engagements (ties: fewest impressions). */
  worst: TwitterPost | null;
  /** Highest engagement rate among posts with impressions. */
  bestEr: TwitterPost | null;
}

function rankKey(p: TwitterPost): [number, number] {
  const m = postMetrics(p);
  return [m.engagements, m.impressions];
}

function cmpRank(a: [number, number], b: [number, number]): number {
  return a[0] - b[0] || a[1] - b[1];
}

function dayStatsFor(dateKey: string, posts: TwitterPost[]): DayStats {
  const sorted = [...posts].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const day: DayStats = {
    dateKey,
    posts: sorted,
    count: sorted.length,
    impressions: 0,
    likes: 0,
    reposts: 0,
    replies: 0,
    quotes: 0,
    bookmarks: 0,
    engagements: 0,
    er: null,
    best: null,
    worst: null,
    bestEr: null,
  };
  let bestEr = -1;
  for (const p of sorted) {
    const m = postMetrics(p);
    day.impressions += m.impressions;
    day.likes += m.likes;
    day.reposts += m.reposts;
    day.replies += m.replies;
    day.quotes += m.quotes;
    day.bookmarks += m.bookmarks;
    day.engagements += m.engagements;
    if (!day.best || cmpRank(rankKey(p), rankKey(day.best)) > 0) day.best = p;
    if (!day.worst || cmpRank(rankKey(p), rankKey(day.worst)) < 0) day.worst = p;
    if (m.er !== null && m.er > bestEr) {
      bestEr = m.er;
      day.bestEr = p;
    }
  }
  day.er = engagementRate(day.engagements, day.impressions);
  return day;
}

/** Buckets posts by local publish day. */
export function buildDayStats(posts: TwitterPost[]): Map<string, DayStats> {
  const byDay = new Map<string, TwitterPost[]>();
  for (const p of posts) {
    const key = localDateKey(p.created_at);
    if (!key) continue;
    const arr = byDay.get(key) ?? [];
    arr.push(p);
    byDay.set(key, arr);
  }
  const out = new Map<string, DayStats>();
  for (const key of [...byDay.keys()].sort()) out.set(key, dayStatsFor(key, byDay.get(key)!));
  return out;
}

export interface Totals {
  posts: number;
  activeDays: number;
  impressions: number;
  likes: number;
  reposts: number;
  replies: number;
  quotes: number;
  bookmarks: number;
  engagements: number;
  er: number | null;
}

export function sumDays(days: DayStats[]): Totals {
  const t: Totals = { posts: 0, activeDays: 0, impressions: 0, likes: 0, reposts: 0, replies: 0, quotes: 0, bookmarks: 0, engagements: 0, er: null };
  for (const d of days) {
    if (d.count === 0) continue;
    t.posts += d.count;
    t.activeDays += 1;
    t.impressions += d.impressions;
    t.likes += d.likes;
    t.reposts += d.reposts;
    t.replies += d.replies;
    t.quotes += d.quotes;
    t.bookmarks += d.bookmarks;
    t.engagements += d.engagements;
  }
  t.er = engagementRate(t.engagements, t.impressions);
  return t;
}

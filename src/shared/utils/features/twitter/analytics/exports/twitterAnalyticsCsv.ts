import type { DailyPrice } from "../../../../../../desktop/api/markets/market/influxdb";
import type { TwitterAccount, TwitterPost, TwitterSnapshot } from "../../../../../../desktop/api/twitter/twitter";
import { buildDayStats, postMetrics } from "../twitterAnalytics";
import { localDateKey } from "../../calendar/twitterDate";

const COLUMNS = [
  "account", "date", "row_type", "post_id", "post_created_at", "post_url", "post_type", "language",
  "text", "article_title", "article_url", "link_url", "quoted_post_id", "has_media", "media_count", "media_types",
  "impressions", "likes", "reposts", "replies", "quotes", "bookmarks", "engagements", "engagement_rate",
  "day_posts", "day_impressions", "day_likes", "day_reposts", "day_replies", "day_quotes", "day_bookmarks",
  "day_engagements", "day_engagement_rate", "uamy_close", "uamy_pct_change", "followers", "following",
  "account_post_count", "listed_count", "follower_source", "follower_snapshot_at",
] as const;

type CsvRow = Record<(typeof COLUMNS)[number], string | number | boolean | null | undefined>;

function escapeCsv(value: CsvRow[(typeof COLUMNS)[number]]): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** One analysis-ready table spanning every stored post, price session and
 * follower snapshot. Dates without posts still get a market/snapshot row. */
export function buildTwitterAnalyticsCsv({
  account,
  posts,
  prices,
  snapshots,
}: {
  account: TwitterAccount;
  posts: TwitterPost[];
  prices: Map<string, DailyPrice>;
  snapshots: TwitterSnapshot[];
}): string {
  const postsByDay = new Map<string, TwitterPost[]>();
  for (const post of posts) {
    const key = localDateKey(post.created_at);
    const day = postsByDay.get(key) ?? [];
    day.push(post);
    postsByDay.set(key, day);
  }
  for (const day of postsByDay.values()) day.sort((a, b) => a.created_at.localeCompare(b.created_at));

  const snapshotsByDay = new Map<string, TwitterSnapshot>();
  for (const snapshot of snapshots) {
    const key = snapshot.date_key ?? localDateKey(snapshot.taken_at);
    const current = snapshotsByDay.get(key);
    if (!current || current.taken_at <= snapshot.taken_at) snapshotsByDay.set(key, snapshot);
  }

  const dayStats = buildDayStats(posts);
  const dates = [...new Set([...postsByDay.keys(), ...prices.keys(), ...snapshotsByDay.keys()])].sort();
  const rows: CsvRow[] = [];
  for (const date of dates) {
    const datePosts = postsByDay.get(date) ?? [];
    const day = dayStats.get(date);
    const price = prices.get(date);
    const snapshot = snapshotsByDay.get(date);
    const rowPosts: Array<TwitterPost | null> = datePosts.length > 0 ? datePosts : [null];
    for (const post of rowPosts) {
      const metrics = post ? postMetrics(post) : null;
      rows.push({
        account,
        date,
        row_type: post ? "post" : price && snapshot ? "market_and_follower" : price ? "market" : "follower",
        post_id: post?.id,
        post_created_at: post?.created_at,
        post_url: post?.url,
        post_type: post?.post_type,
        language: post?.lang,
        text: post?.full_text ?? post?.text,
        article_title: post?.article_title,
        article_url: post?.article_url,
        link_url: post?.link_url,
        quoted_post_id: post?.quoted_post_id,
        has_media: post?.has_media,
        media_count: post?.media.length,
        media_types: post ? [...new Set(post.media.map((media) => media.type))].join("|") : null,
        impressions: metrics?.impressions,
        likes: metrics?.likes,
        reposts: metrics?.reposts,
        replies: metrics?.replies,
        quotes: metrics?.quotes,
        bookmarks: metrics?.bookmarks,
        engagements: metrics?.engagements,
        engagement_rate: metrics?.er,
        day_posts: day?.count ?? 0,
        day_impressions: day?.impressions ?? 0,
        day_likes: day?.likes ?? 0,
        day_reposts: day?.reposts ?? 0,
        day_replies: day?.replies ?? 0,
        day_quotes: day?.quotes ?? 0,
        day_bookmarks: day?.bookmarks ?? 0,
        day_engagements: day?.engagements ?? 0,
        day_engagement_rate: day?.er,
        uamy_close: price?.close,
        uamy_pct_change: price?.pctChange,
        followers: snapshot?.follower_count,
        following: snapshot?.following_count,
        account_post_count: snapshot?.tweet_count,
        listed_count: snapshot?.listed_count,
        follower_source: snapshot?.source,
        follower_snapshot_at: snapshot?.taken_at,
      });
    }
  }

  return [
    COLUMNS.join(","),
    ...rows.map((row) => COLUMNS.map((column) => escapeCsv(row[column])).join(",")),
  ].join("\r\n");
}


export type TwitterPostType = "post" | "quote" | "article" | "reply" | "retweet" | "superseded";

export interface TwitterMedia {
  media_key: string;
  post_id: string;
  position: number;
  type: "photo" | "video" | "animated_gif" | string;
  url: string | null;
  preview_image_url: string | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  alt_text: string | null;
  best_video_url: string | null;
  best_video_content_type: string | null;
  /** Filename inside `TwitterStatus.cache_dir`, when the media was cached locally. */
  cached_file: string | null;
}

export interface TwitterMetrics {
  like_count?: number;
  retweet_count?: number;
  reply_count?: number;
  quote_count?: number;
  impression_count?: number;
  bookmark_count?: number;
}

export interface TwitterQuoted {
  id: string | null;
  text: string | null;
  created_at: string | null;
  author_id: string;
  author_username: string | null;
  author_name: string | null;
}

export interface TwitterUrlEntity {
  start?: number;
  end?: number;
  url: string;
  expanded_url?: string;
  display_url?: string;
  unwound_url?: string;
  media_key?: string;
  title?: string;
  description?: string;
}

export interface TwitterEntities {
  urls?: TwitterUrlEntity[];
  hashtags?: { tag: string }[];
  mentions?: { username: string }[];
  cashtags?: { tag: string }[];
}

export interface TwitterPost {
  id: string;
  text: string;
  full_text: string | null;
  created_at: string;
  post_type: TwitterPostType;
  conversation_id: string | null;
  url: string;
  has_media: boolean;
  media: TwitterMedia[];
  quoted_post_id: string | null;
  quoted: TwitterQuoted | null;
  entities: TwitterEntities | null;
  link_url: string | null;
  link_display: string | null;
  link_title: string | null;
  link_description: string | null;
  link_image_url: string | null;
  article_title: string | null;
  article_url: string | null;
  metrics: TwitterMetrics | null;
  lang: string | null;
  deleted: boolean;
  first_synced_at: string;
  last_updated_at: string;
}

export interface TwitterProgress {
  account: string;
  running: boolean;
  phase: string;
  message: string;
  pages: number;
  posts_read: number;
  posts_new: number;
  /** Unix seconds while parked on a rate-limit reset. */
  waiting_until: number | null;
  trigger: string;
  started_at: string | null;
}

export interface TwitterCounts {
  posts: number;
  replies: number;
  retweets: number;
  /** Earlier versions of edited posts (recent search returns them; hidden). */
  superseded: number;
  media: number;
  media_cached: number;
  oldest_post_at: string | null;
  newest_post_at: string | null;
}

export interface TwitterStatus {
  configured: boolean;
  has_credentials: boolean;
  credential_sources: string[];
  /** Selected account, in X's canonical casing once looked up. */
  username: string;
  user_id: string | null;
  display_name: string | null;
  profile_image_url: string | null;
  profile_description: string | null;
  profile_created_at: string | null;
  followers_count: number | null;
  following_count: number | null;
  tweet_count: number | null;
  listed_count: number | null;
  /** When the profile counts were last read from X. */
  profile_snapshot_at: string | null;
  snapshot_count: number;
  schema_version: number;
  metrics_refresh_enabled: boolean;
  /** Fedora nightly collector (collector/README.md). */
  collector_configured: boolean;
  collector_target: string | null;
  collector_last_run_at: string | null;
  collector_last_outcome: string | null;
  collector_last_import_at: string | null;
  collector_last_error: string | null;
  /** Configured collector whose last run is > 30 h old or never seen. */
  collector_stale: boolean;
  collector_run_age_secs: number | null;
  imports_total: number;
  counts: TwitterCounts;
  backfill_status: string;
  backfill_pages: number;
  backfill_complete: boolean;
  backfill_started_at: string | null;
  backfill_completed_at: string | null;
  backfill_note: string | null;
  last_sync_started_at: string | null;
  last_sync_finished_at: string | null;
  last_success_at: string | null;
  last_trigger: string | null;
  last_outcome: string | null;
  last_error: string | null;
  last_new_posts: number;
  last_updated_posts: number;
  rate_limit_limit: number | null;
  rate_limit_remaining: number | null;
  rate_limit_reset_at: number | null;
  api_calls_total: number;
  posts_read_total: number;
  fields_unsupported: string[];
  media_cache_enabled: boolean;
  cache_dir: string;
  db_path: string;
  stale: boolean;
  progress: TwitterProgress;
}

export interface TwitterSyncSummary {
  account: string;
  trigger: string;
  outcome: string;
  error: string | null;
  api_calls: number;
  posts_read: number;
  posts_new: number;
  posts_updated: number;
  metrics_refreshed: number;
  profile_snapshot: boolean;
  imported_files: number;
  imported_posts: number;
  media_new: number;
  media_cached: number;
  pages: number;
  backfill_complete: boolean;
  rate_limit_reset_at: number | null;
  waited_secs: number;
  started_at: string;
  finished_at: string;
}

/** One row of follower history, written by each sync that looked the profile up. */
export interface TwitterSnapshot {
  taken_at: string;
  /** Provider-owned day for bucketed history; null for point-in-time X reads. */
  date_key: string | null;
  source: string;
  follower_count: number | null;
  following_count: number | null;
  tweet_count: number | null;
  listed_count: number | null;
}

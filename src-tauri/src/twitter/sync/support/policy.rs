/// Startup auto-sync fires only when the last success is older than this.
pub const STALE_AFTER_SECS: i64 = 6 * 3600;
/// Cross-process guard so a scheduled headless run and the app never sync at once.
pub const LEASE_SECS: i64 = 15 * 60;
/// Longest single rate-limit wait we will sit through inside one run.
pub const MAX_WAIT_SECS: i64 = 16 * 60;
/// Bounded so one run can never park forever; the cursor persists, so the next
/// run simply continues.
pub const MAX_WAITS_PER_RUN: u32 = 8;
/// Backfill keeps replies (they are filtered locally) because `exclude=replies`
/// caps the timeline at the most recent 800 posts instead of 3,200.
pub const DEFAULT_BACKFILL_EXCLUDE: &str = "retweets";
/// Incremental sync is about new originals only, so replies are excluded at the
/// API and never billed.
pub const INCREMENTAL_EXCLUDE: &str = "replies,retweets";
pub const MEDIA_CACHE_PER_RUN: i64 = 250;
/// The one account this page represents. Not editable in the UI; the stored
/// data is this account's history.
/// A profile lookup (one cheap call) is folded into a sync run at most this
/// often; it is what feeds the follower history.
pub const PROFILE_SNAPSHOT_MIN_SECS: i64 = 3600;
/// Bounded metrics refresh: originals between these ages get one
/// `GET /2/tweets?ids=` re-read per run (≤ 100 ids, so ≤ 1 call), and only when
/// their stored metrics are older than `METRICS_REFRESH_INTERVAL_HOURS`. Posts
/// captured by the 6-hourly auto-sync would otherwise keep their first-hour
/// numbers forever, which would make every analytics figure wrong.
pub const METRICS_REFRESH_MIN_AGE_HOURS: i64 = 6;
pub const METRICS_REFRESH_MAX_AGE_DAYS: i64 = 4;
pub const METRICS_REFRESH_INTERVAL_HOURS: i64 = 24;
pub const METRICS_REFRESH_MAX_IDS: i64 = 100;
/// A targeted repair never walks more than this many pages of one window.
pub const REPAIR_MAX_PAGES: u32 = 5;
/// A Fedora collector run older than this is reported as stale (warning +
/// manual "Emergency X Sync"). The desktop never falls back to X on its own
/// while a collector is configured: two cursors would buy the same posts twice.
pub const COLLECTOR_FRESH_SECS: i64 = 30 * 3600;
/// Two imports closer together than this are pointless (startup flow + run).
pub const IMPORT_DEBOUNCE_SECS: i64 = 60;

// sync-state keys
pub const K_USERNAME: &str = "username";
pub const K_USER_ID: &str = "user_id";
pub const K_USER_ID_FOR: &str = "user_id_for";
pub const K_DISPLAY_NAME: &str = "display_name";
pub const K_PROFILE_IMAGE: &str = "profile_image_url";
pub const K_NEWEST_ID: &str = "newest_id";
pub const K_OLDEST_ID: &str = "oldest_id";
pub const K_INCR_NEXT_TOKEN: &str = "incr_next_token";
pub const K_INCR_CANDIDATE: &str = "incr_candidate_newest_id";
pub const K_BACKFILL_STATUS: &str = "backfill_status";
pub const K_BACKFILL_UNTIL: &str = "backfill_until_id";
pub const K_BACKFILL_PAGES: &str = "backfill_pages";
pub const K_BACKFILL_STARTED: &str = "backfill_started_at";
pub const K_BACKFILL_COMPLETED: &str = "backfill_completed_at";
pub const K_BACKFILL_NOTE: &str = "backfill_note";
pub const K_BACKFILL_EXCLUDE: &str = "backfill_exclude";
pub const K_LAST_STARTED: &str = "last_sync_started_at";
pub const K_LAST_FINISHED: &str = "last_sync_finished_at";
pub const K_LAST_SUCCESS: &str = "last_success_at";
pub const K_LAST_TRIGGER: &str = "last_trigger";
pub const K_LAST_OUTCOME: &str = "last_outcome";
pub const K_LAST_ERROR: &str = "last_error";
pub const K_LAST_NEW: &str = "last_new_posts";
pub const K_LAST_UPDATED: &str = "last_updated_posts";
pub const K_RATE_LIMIT: &str = "rate_limit_limit";
pub const K_RATE_REMAINING: &str = "rate_limit_remaining";
pub const K_RATE_RESET: &str = "rate_limit_reset_at";
pub const K_API_CALLS_TOTAL: &str = "api_calls_total";
pub const K_POSTS_READ_TOTAL: &str = "posts_read_total";
pub const K_FIELDS_UNSUPPORTED: &str = "fields_unsupported";
pub const K_MEDIA_CACHE: &str = "media_cache_enabled";
pub const K_LEASE: &str = "sync_lease_until";
pub const K_PROFILE_DESCRIPTION: &str = "profile_description";
pub const K_PROFILE_FOLLOWERS: &str = "profile_followers";
pub const K_PROFILE_FOLLOWING: &str = "profile_following";
pub const K_PROFILE_TWEETS: &str = "profile_tweet_count";
pub const K_PROFILE_LISTED: &str = "profile_listed";
pub const K_PROFILE_CREATED: &str = "profile_created_at";
pub const K_PROFILE_SNAPSHOT_AT: &str = "profile_snapshot_at";
/// "0" disables the bounded recent-metrics refresh (see the constants above).
pub const K_METRICS_REFRESH: &str = "metrics_refresh_enabled";
pub const K_COLLECTOR_TARGET: &str = "collector_target";
pub const K_COLLECTOR_LAST_IMPORT: &str = "collector_last_import_at";
pub const K_COLLECTOR_LAST_RUN: &str = "collector_last_run_at";
pub const K_COLLECTOR_LAST_OUTCOME: &str = "collector_last_outcome";
pub const K_COLLECTOR_LAST_ERROR: &str = "collector_last_error";

use super::super::{collector, db, sync, Core, Progress};
use serde::Serialize;

#[derive(Clone, Debug, Serialize)]
pub struct TwitterStatus {
    /// Credentials present and a username set: syncing can happen.
    pub configured: bool,
    pub has_credentials: bool,
    pub credential_sources: Vec<String>,
    /// Selected supported account, in X's canonical casing once looked up.
    pub username: String,
    pub user_id: Option<String>,
    pub display_name: Option<String>,
    pub profile_image_url: Option<String>,
    pub profile_description: Option<String>,
    pub profile_created_at: Option<String>,
    pub followers_count: Option<i64>,
    pub following_count: Option<i64>,
    pub tweet_count: Option<i64>,
    pub listed_count: Option<i64>,
    /// When the profile counts above were last read from X.
    pub profile_snapshot_at: Option<String>,
    pub snapshot_count: i64,
    pub schema_version: i64,
    pub metrics_refresh_enabled: bool,
    /// Fedora collector (see collector/README.md): configured target and the
    /// freshness of its last run / our last pull.
    pub collector_configured: bool,
    pub collector_target: Option<String>,
    pub collector_last_run_at: Option<String>,
    pub collector_last_outcome: Option<String>,
    pub collector_last_import_at: Option<String>,
    pub collector_last_error: Option<String>,
    /// Configured collector whose last run is older than 30 h (or unseen):
    /// the UI warns and offers Emergency X Sync; nothing automatic happens.
    pub collector_stale: bool,
    pub collector_run_age_secs: Option<i64>,
    pub imports_total: i64,
    pub counts: db::Counts,
    pub backfill_status: String,
    pub backfill_pages: i64,
    pub backfill_complete: bool,
    pub backfill_started_at: Option<String>,
    pub backfill_completed_at: Option<String>,
    pub backfill_note: Option<String>,
    pub last_sync_started_at: Option<String>,
    pub last_sync_finished_at: Option<String>,
    pub last_success_at: Option<String>,
    pub last_trigger: Option<String>,
    pub last_outcome: Option<String>,
    pub last_error: Option<String>,
    pub last_new_posts: i64,
    pub last_updated_posts: i64,
    pub rate_limit_limit: Option<i64>,
    pub rate_limit_remaining: Option<i64>,
    pub rate_limit_reset_at: Option<i64>,
    pub api_calls_total: i64,
    pub posts_read_total: i64,
    pub fields_unsupported: Vec<String>,
    pub media_cache_enabled: bool,
    pub cache_dir: String,
    pub db_path: String,
    pub stale: bool,
    pub progress: Progress,
}

fn opt_i64(v: Option<String>) -> Option<i64> {
    v.and_then(|s| s.parse::<i64>().ok())
}

pub fn build_status(core: &Core) -> Result<TwitterStatus, String> {
    let creds = core.creds();
    let g = |k: &str| core.with_db(|c| db::get_state(c, k)).ok().flatten();
    let counts = core.with_db(db::counts)?;
    let username = g(sync::K_USERNAME)
        .filter(|u| u.eq_ignore_ascii_case(&core.account_username))
        .unwrap_or_else(|| core.account_username.clone());
    let snapshot_count = core.with_db(|c| c.query_row("SELECT COUNT(*) FROM twitter_account_snapshots", [], |r| r.get::<_, i64>(0)))?;
    let schema_version = core.with_db(|c| c.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0)))?;
    let collector = collector::Source::for_account(&creds, &core.account_username);
    let imports_total = core.with_db(|c| c.query_row("SELECT COUNT(*) FROM twitter_imports", [], |r| r.get::<_, i64>(0)))?;
    let backfill_status = g(sync::K_BACKFILL_STATUS).unwrap_or_else(|| "pending".into());
    let last_success_at = g(sync::K_LAST_SUCCESS);
    let stale = match last_success_at.as_deref().and_then(|s| chrono::DateTime::parse_from_rfc3339(s).ok()) {
        Some(t) => chrono::Utc::now().timestamp() - t.timestamp() >= sync::STALE_AFTER_SECS,
        None => true,
    };
    Ok(TwitterStatus {
        configured: creds.usable(),
        has_credentials: creds.usable(),
        credential_sources: creds.sources.clone(),
        username,
        user_id: g(sync::K_USER_ID),
        display_name: g(sync::K_DISPLAY_NAME),
        profile_image_url: g(sync::K_PROFILE_IMAGE),
        profile_description: g(sync::K_PROFILE_DESCRIPTION),
        profile_created_at: g(sync::K_PROFILE_CREATED),
        followers_count: opt_i64(g(sync::K_PROFILE_FOLLOWERS)),
        following_count: opt_i64(g(sync::K_PROFILE_FOLLOWING)),
        tweet_count: opt_i64(g(sync::K_PROFILE_TWEETS)),
        listed_count: opt_i64(g(sync::K_PROFILE_LISTED)),
        profile_snapshot_at: g(sync::K_PROFILE_SNAPSHOT_AT),
        snapshot_count,
        schema_version,
        metrics_refresh_enabled: g(sync::K_METRICS_REFRESH).map(|v| v != "0").unwrap_or(true),
        collector_configured: collector.is_some(),
        collector_target: collector.as_ref().map(|s| s.label()),
        collector_last_run_at: g(sync::K_COLLECTOR_LAST_RUN),
        collector_last_outcome: g(sync::K_COLLECTOR_LAST_OUTCOME),
        collector_last_import_at: g(sync::K_COLLECTOR_LAST_IMPORT),
        collector_last_error: g(sync::K_COLLECTOR_LAST_ERROR),
        collector_stale: collector.is_some() && sync::collector_is_stale(core),
        collector_run_age_secs: sync::collector_run_age_secs(core),
        imports_total,
        counts,
        backfill_complete: backfill_status == "complete",
        backfill_status,
        backfill_pages: opt_i64(g(sync::K_BACKFILL_PAGES)).unwrap_or(0),
        backfill_started_at: g(sync::K_BACKFILL_STARTED),
        backfill_completed_at: g(sync::K_BACKFILL_COMPLETED),
        backfill_note: g(sync::K_BACKFILL_NOTE),
        last_sync_started_at: g(sync::K_LAST_STARTED),
        last_sync_finished_at: g(sync::K_LAST_FINISHED),
        last_success_at,
        last_trigger: g(sync::K_LAST_TRIGGER),
        last_outcome: g(sync::K_LAST_OUTCOME),
        last_error: g(sync::K_LAST_ERROR),
        last_new_posts: opt_i64(g(sync::K_LAST_NEW)).unwrap_or(0),
        last_updated_posts: opt_i64(g(sync::K_LAST_UPDATED)).unwrap_or(0),
        rate_limit_limit: opt_i64(g(sync::K_RATE_LIMIT)),
        rate_limit_remaining: opt_i64(g(sync::K_RATE_REMAINING)),
        rate_limit_reset_at: opt_i64(g(sync::K_RATE_RESET)),
        api_calls_total: opt_i64(g(sync::K_API_CALLS_TOTAL)).unwrap_or(0),
        posts_read_total: opt_i64(g(sync::K_POSTS_READ_TOTAL)).unwrap_or(0),
        fields_unsupported: g(sync::K_FIELDS_UNSUPPORTED)
            .map(|s| s.split(',').map(|x| x.trim().to_string()).filter(|x| !x.is_empty()).collect())
            .unwrap_or_default(),
        media_cache_enabled: g(sync::K_MEDIA_CACHE).map(|v| v != "0").unwrap_or(true),
        cache_dir: core.cache_dir.to_string_lossy().to_string(),
        db_path: core.db_path.to_string_lossy().to_string(),
        stale,
        progress: core.progress(),
    })
}

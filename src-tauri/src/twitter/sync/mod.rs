//! The sync engine. One entry point (`run`) used by the manual button, the
//! startup check and the headless `--twitter-sync` flag, so a scheduled task
//! later is just another caller.
//!
//! Cost rules baked in here:
//! * every successful page is persisted before the next request, so an
//!   interruption never re-buys a page;
//! * the backfill cursor is the lowest stored id (`until_id`), so resuming never
//!   re-reads what is already on disk;
//! * incremental sync only ever asks for ids newer than the newest one we hold
//!   (`since_id`) and excludes replies at the API, so nothing paid-for is
//!   requested twice;
//! * a 429 waits for the reset (bounded) instead of retrying blind, and hard
//!   errors (401/403/usage cap) stop the run immediately and stay recorded so the
//!   startup check does not repeat a failing paid call every launch.

use super::api::{
    BASE_TWEET_FIELDS,
    OPTIONAL_TWEET_FIELDS,
    RateInfo,
    TimelineParams,
    XClient,
    XError,
    unsupported_field,
};
use super::{Core, classify, db, ids};
use chrono::{SecondsFormat, Utc};
use serde::Serialize;
use serde_json::Value;
use std::sync::atomic::Ordering;
use std::time::Duration;

mod collector_flow;
use self::collector_flow::{auto_sync_decision, auto_sync_inputs, import_recent};
pub use self::collector_flow::{
    collector_is_stale,
    collector_run_age_secs,
    import_collector_now,
    startup_flow,
};

#[path = "support/maintenance.rs"]
mod maintenance;
#[path = "support/repair.rs"]
mod repair;
pub use repair::{repair_window, RepairSource};
mod run;
use self::run::run_claimed;
pub use self::maintenance::{
    apply_lookup,
    profile_snapshot_due,
    record_profile,
    record_profile_at,
    refresh_post,
};

pub fn auto_sync_reason(core: &Core) -> Option<String> {
    auto_sync_decision(&auto_sync_inputs(core))
}

#[path = "support/policy.rs"]
mod policy;
pub use policy::*;

#[derive(Clone, Debug)]
pub struct SyncOptions {
    pub trigger: String,
    /// Cap on timeline pages this run may fetch (test hook and safety valve).
    pub max_pages: Option<u32>,
    pub max_results: u32,
    pub allow_wait: bool,
    /// Page-header refreshes only want posts newer than the persisted cursor.
    /// They must never continue the historical backfill or re-read old metrics.
    pub latest_posts_only: bool,
}

impl Default for SyncOptions {
    fn default() -> Self {
        Self {
            trigger: "manual".into(),
            max_pages: None,
            max_results: 100,
            allow_wait: true,
            latest_posts_only: false,
        }
    }
}

impl SyncOptions {
    pub fn latest_posts(trigger: impl Into<String>) -> Self {
        Self {
            trigger: trigger.into(),
            latest_posts_only: true,
            ..Self::default()
        }
    }
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct SyncSummary {
    pub account: String,
    pub trigger: String,
    pub outcome: String,
    pub error: Option<String>,
    pub api_calls: i64,
    pub posts_read: i64,
    pub posts_new: i64,
    pub posts_updated: i64,
    /// Originals re-read by the bounded recent-metrics refresh this run.
    pub metrics_refreshed: i64,
    pub profile_snapshot: bool,
    /// Fedora collector deltas pulled at the start of this run.
    pub imported_files: i64,
    pub imported_posts: i64,
    pub media_new: i64,
    pub media_cached: i64,
    pub pages: i64,
    pub backfill_complete: bool,
    pub rate_limit_reset_at: Option<i64>,
    pub waited_secs: i64,
    pub started_at: String,
    pub finished_at: String,
}

#[derive(Default)]
struct Counters {
    api_calls: i64,
    posts_read: i64,
    posts_new: i64,
    posts_updated: i64,
    metrics_refreshed: i64,
    profile_snapshot: bool,
    imported_files: i64,
    imported_posts: i64,
    media_new: i64,
    media_cached: i64,
    pages: i64,
    waits: u32,
    waited_secs: i64,
}

/// Releases the in-process flag and the cross-process lease however the run ends.
struct RunGuard<'a>(&'a Core);

impl Drop for RunGuard<'_> {
    fn drop(&mut self) {
        self.0.running.store(false, Ordering::SeqCst);
        let _ = self.0.with_db(|c| db::del_state(c, K_LEASE));
        self.0.set_progress(|p| {
            p.running = false;
            p.phase = "idle".into();
            p.waiting_until = None;
        });
    }
}

pub fn try_claim(core: &Core) -> bool {
    core.running.compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst).is_ok()
}

/// Fire-and-forget: claims the run synchronously (so the caller's next status
/// read already shows `running`) and finishes on the async runtime.
pub fn start(core: Core, opts: SyncOptions) -> bool {
    if !try_claim(&core) {
        return false;
    }
    core.set_progress(|p| {
        p.running = true;
        p.phase = "starting".into();
        p.message = "Starting sync".into();
        p.trigger = opts.trigger.clone();
        p.pages = 0;
        p.posts_read = 0;
        p.posts_new = 0;
        p.waiting_until = None;
        p.started_at = Some(db::now_iso());
    });
    tauri::async_runtime::spawn(async move {
        let _ = run_claimed(&core, opts).await;
    });
    true
}

pub async fn run(core: &Core, opts: SyncOptions) -> SyncSummary {
    if !try_claim(core) {
        return SyncSummary {
            account: core.account_username.clone(),
            trigger: opts.trigger,
            outcome: "already_running".into(),
            error: Some("A sync is already running".into()),
            ..Default::default()
        };
    }
    run_claimed(core, opts).await
}

fn now_epoch() -> i64 {
    Utc::now().timestamp()
}

#[path = "support/requests.rs"]
mod requests;
use requests::*;

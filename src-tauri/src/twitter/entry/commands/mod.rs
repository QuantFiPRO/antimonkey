//! Tauri IPC surface for the Twitter page. Everything returns rows or status;
//! no credential ever crosses to the webview.

use super::{db, lunar, sync, TwitterState};
use tauri::State;

mod status;
pub use status::{build_status, TwitterStatus};


#[tauri::command]
pub fn twitter_get_status(state: State<'_, TwitterState>, account: Option<String>) -> Result<TwitterStatus, String> {
    let core = state.core(account.as_deref())?;
    build_status(&core)
}

#[tauri::command]
pub fn twitter_list_posts(state: State<'_, TwitterState>, account: Option<String>) -> Result<Vec<db::PostDto>, String> {
    let core = state.core(account.as_deref())?;
    let cache_dir = core.cache_dir.clone();
    core.with_db(|c| db::list_calendar_posts(c, Some(&cache_dir)))
}

/// Starts a sync in the background and returns immediately; progress arrives on
/// the `twitter:progress` / `twitter:done` events and via `twitter_get_status`.
#[tauri::command]
pub fn twitter_sync(state: State<'_, TwitterState>, trigger: Option<String>, account: Option<String>) -> Result<TwitterStatus, String> {
    let core = state.core(account.as_deref())?;
    let opts = sync::SyncOptions { trigger: trigger.unwrap_or_else(|| "manual".into()), ..Default::default() };
    let started = sync::start(core.clone(), opts);
    if !started {
        core.log("sync requested while another run is active; ignored");
    }
    build_status(&core)
}

/// Completes the page-header refresh and returns its summary. Collector-backed
/// accounts import their deltas (no X call); other accounts run the bounded,
/// posts-only incremental X path. Both paths emit `twitter:done`.
#[tauri::command]
pub async fn twitter_fetch_new_posts(
    state: State<'_, TwitterState>,
    account: Option<String>,
) -> Result<sync::SyncSummary, String> {
    let core = state.core(account.as_deref())?;
    // Collect on Fedora first when we can, so a click returns posts made since
    // the nightly run rather than only what that run already wrote.
    if let Ok(plan) = super::collector::RemoteRun::plan(&core.creds(), &core.account_username) {
        return Ok(collect_then_import(&core, plan, "page_refresh").await);
    }
    if super::collector::Source::for_account(&core.creds(), &core.account_username).is_some() {
        return Ok(sync::import_collector_now(&core, "page_refresh").await);
    }
    Ok(sync::run(&core, sync::SyncOptions::latest_posts("page_refresh")).await)
}

/// The page's stale-data hook: pulls collector deltas in the background, then
/// runs the same gate as the startup check. Returns immediately; the UI hears
/// about results through `twitter:done`.
#[tauri::command]
pub fn twitter_auto_sync(state: State<'_, TwitterState>, account: Option<String>) -> Result<Option<TwitterStatus>, String> {
    let core = state.core(account.as_deref())?;
    if core.running.load(std::sync::atomic::Ordering::SeqCst) {
        return Ok(None);
    }
    let flow_core = core.clone();
    tauri::async_runtime::spawn(async move { sync::startup_flow(flow_core, "stale").await });
    Ok(Some(build_status(&core)?))
}

/// Pull the Fedora collector's deltas now (SSH only, no X call). Blocks for the
/// few seconds the transfer takes.
#[tauri::command]
pub async fn twitter_import_deltas(state: State<'_, TwitterState>, account: Option<String>) -> Result<super::collector::ImportSummary, String> {
    let core = state.core(account.as_deref())?;
    let source = super::collector::Source::for_account(&core.creds(), &core.account_username)
        .ok_or_else(|| "No collector configured: set X_COLLECTOR_SSH and X_COLLECTOR_DIR in .env".to_string())?;
    if core.running.load(std::sync::atomic::Ordering::SeqCst) {
        return Err("A sync is running; try again when it finishes".into());
    }
    let core2 = core.clone();
    let summary = tauri::async_runtime::spawn_blocking(move || super::collector::import_all(&core2, &source))
        .await
        .map_err(|e| e.to_string())?;
    core.log(&format!("manual import: {}", summary.describe()));
    Ok(summary)
}

/// Ask Fedora to collect now, then import what it wrote. This is the only paid
/// path that keeps the collector's single cursor authoritative: the run happens
/// there, so tonight's 02:30 job simply finds nothing new. One X timeline read
/// plus one profile read, the same cost as any nightly run.
///
/// A failed run stops here rather than importing: the delta files on Fedora are
/// unchanged by a failure, so an import could only report the same nothing.
async fn collect_then_import(
    core: &super::Core,
    plan: super::collector::RemoteRun,
    trigger: &str,
) -> sync::SyncSummary {
    let started_at = db::now_iso();
    let failure = match tauri::async_runtime::spawn_blocking(move || super::collector::run_remote(&plan)).await {
        Ok(Ok((super::collector::RunOutcome::Ok, detail))) => {
            core.log(&format!("{trigger} collect: {detail}"));
            None
        }
        Ok(Ok((failed, detail))) => {
            core.log(&format!("{trigger} collect failed: {detail}"));
            failed.message()
        }
        Ok(Err(error)) => {
            core.log(&format!("{trigger} collect could not reach Fedora: {error}"));
            Some("Could not reach the collector on Fedora. Your existing calendar is unchanged.".into())
        }
        Err(error) => {
            core.log(&format!("{trigger} collect task failed: {error}"));
            Some("The collect task failed. Your existing calendar is unchanged.".into())
        }
    };

    let Some(error) = failure else {
        // The delta is durable before the collector advances its cursor, so
        // importing now can only be a no-op or a win.
        return sync::import_collector_now(core, trigger).await;
    };

    let summary = sync::SyncSummary {
        account: core.account_username.clone(),
        trigger: trigger.to_string(),
        outcome: "collect_error".into(),
        error: Some(error),
        started_at,
        finished_at: db::now_iso(),
        ..Default::default()
    };
    core.emit("twitter:done", serde_json::to_value(&summary).unwrap_or(serde_json::Value::Null));
    summary
}

/// Explicit "Collect now". Same work the header refresh does for a
/// collector-backed account, exposed on its own for callers that want it
/// unconditionally.
#[tauri::command]
pub async fn twitter_collect_now(state: State<'_, TwitterState>, account: Option<String>) -> Result<sync::SyncSummary, String> {
    let core = state.core(account.as_deref())?;
    if core.running.load(std::sync::atomic::Ordering::SeqCst) {
        return Err("A refresh is already running; try again when it finishes".into());
    }
    let plan = super::collector::RemoteRun::plan(&core.creds(), &core.account_username)?;
    Ok(collect_then_import(&core, plan, "collect_now").await)
}

/// Follower/following history, oldest first. The first call with a configured
/// LunarCrush key performs one idempotent all-history backfill; subsequent
/// calls are local-only while Fedora/X continues adding current snapshots.
#[tauri::command]
pub async fn twitter_list_snapshots(state: State<'_, TwitterState>, account: Option<String>) -> Result<Vec<db::SnapshotDto>, String> {
    let core = state.core(account.as_deref())?;
    if lunar::claim_refresh(&core, false) {
        if let Err(e) = lunar::refresh_claimed(&core).await {
            // Existing X snapshots remain useful; a provider outage should not
            // blank the analytics modal. The error is persisted in sync state.
            core.log(&format!("follower-history backfill skipped after error: {e}"));
        }
    }
    core.with_db(db::list_snapshots)
}

/// One paid lookup for a single post: refreshes metrics/text and detects deletion.
#[tauri::command]
pub async fn twitter_refresh_post(state: State<'_, TwitterState>, id: String, account: Option<String>) -> Result<db::PostDto, String> {
    let core = state.core(account.as_deref())?;
    sync::refresh_post(&core, &id).await
}

#[tauri::command]
pub fn twitter_set_media_cache(state: State<'_, TwitterState>, enabled: bool, account: Option<String>) -> Result<TwitterStatus, String> {
    let core = state.core(account.as_deref())?;
    core.with_db(|c| db::set_state(c, sync::K_MEDIA_CACHE, if enabled { "1" } else { "0" }))?;
    build_status(&core)
}

/// Opens a post, article or link in the default browser. http(s) only.
#[tauri::command]
pub fn twitter_open_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return Err("Only http(s) links can be opened".into());
    }
    tauri_plugin_opener::open_url(trimmed, None::<&str>).map_err(|e| e.to_string())
}

use super::{
    COLLECTOR_FRESH_SECS,
    IMPORT_DEBOUNCE_SECS,
    K_BACKFILL_STATUS,
    K_COLLECTOR_LAST_IMPORT,
    K_COLLECTOR_LAST_RUN,
    K_LAST_OUTCOME,
    K_LAST_SUCCESS,
    RunGuard,
    STALE_AFTER_SECS,
    SyncOptions,
    SyncSummary,
    auto_sync_reason,
    get,
    now_epoch,
    run,
    try_claim,
};
use super::super::{Core, collector, db};
use serde_json::Value;
use std::sync::atomic::Ordering;

/// User-requested page refresh for an account backed by the Fedora collector.
/// This is deliberately separate from X sync: it pulls the idempotent delta
/// files, always emits a completion event (including zero-new-post runs), and
/// therefore gives the webview one reliable point at which to reload its rows.
pub async fn import_collector_now(core: &Core, trigger: &str) -> SyncSummary {
    let Some(source) = collector::Source::for_account(&core.creds(), &core.account_username) else {
        return SyncSummary {
            account: core.account_username.clone(),
            trigger: trigger.to_string(),
            outcome: "not_configured".into(),
            error: Some("No collector is configured for this account".into()),
            ..Default::default()
        };
    };
    if !try_claim(core) {
        return SyncSummary {
            account: core.account_username.clone(),
            trigger: trigger.to_string(),
            outcome: "already_running".into(),
            error: Some("A post refresh is already running".into()),
            ..Default::default()
        };
    }

    let _guard = RunGuard(core);
    let started_at = db::now_iso();
    core.set_progress(|p| {
        p.running = true;
        p.phase = "collector".into();
        p.message = "Fetching new collector posts".into();
        p.trigger = trigger.to_string();
        p.pages = 0;
        p.posts_read = 0;
        p.posts_new = 0;
        p.waiting_until = None;
        p.started_at = Some(started_at.clone());
    });

    let core2 = core.clone();
    let result = tauri::async_runtime::spawn_blocking(move || collector::import_all(&core2, &source)).await;
    let finished_at = db::now_iso();
    let summary = match result {
        Ok(import) => {
            core.log(&format!("{trigger} collector import: {}", import.describe()));
            core.set_progress(|p| {
                p.posts_read = import.posts_read;
                p.posts_new = import.posts_new;
            });
            SyncSummary {
                account: core.account_username.clone(),
                trigger: trigger.to_string(),
                outcome: if import.ok() { "ok".into() } else { "import_error".into() },
                error: (!import.ok()).then(|| "New posts could not be fetched right now. Your existing calendar is unchanged.".into()),
                posts_read: import.posts_read,
                posts_new: import.posts_new,
                posts_updated: import.posts_updated,
                imported_files: import.files_imported,
                imported_posts: import.posts_new,
                media_new: import.media_new,
                backfill_complete: get(core, K_BACKFILL_STATUS).as_deref() == Some("complete"),
                started_at,
                finished_at,
                ..Default::default()
            }
        }
        Err(error) => SyncSummary {
            account: core.account_username.clone(),
            trigger: trigger.to_string(),
            outcome: "import_error".into(),
            error: Some(format!("Collector refresh task failed: {error}")),
            started_at,
            finished_at,
            ..Default::default()
        },
    };
    core.emit("twitter:done", serde_json::to_value(&summary).unwrap_or(Value::Null));
    summary
}

/// Everything the automatic-sync gate looks at, so the rule is testable.
#[derive(Clone, Debug, Default)]
pub struct AutoSyncInputs {
    pub credentials_usable: bool,
    pub running: bool,
    pub last_outcome: Option<String>,
    pub backfill_complete: bool,
    /// Seconds since the last successful desktop sync; `None` = never.
    pub last_success_age_secs: Option<i64>,
    pub collector_configured: bool,
}

/// Why the startup check should (or should not) sync. `None` means stay quiet.
/// With a Fedora collector configured the answer is always quiet: the nightly
/// job owns the paid cursor and a stale collector is surfaced as a warning with
/// a manual Emergency X Sync, never as an automatic call.
pub fn auto_sync_decision(i: &AutoSyncInputs) -> Option<String> {
    if !i.credentials_usable || i.running {
        return None;
    }
    // A failing paid call must not be repeated on every launch; those need a
    // manual Sync after the cause is fixed.
    if let Some(outcome) = &i.last_outcome {
        if matches!(outcome.as_str(), "auth_error" | "forbidden" | "usage_cap" | "not_found" | "not_configured" | "bad_request") {
            return None;
        }
    }
    if i.collector_configured {
        return None;
    }
    if !i.backfill_complete {
        return Some("historical backfill incomplete".into());
    }
    match i.last_success_age_secs {
        None => Some("never synced".into()),
        Some(age) if age >= STALE_AFTER_SECS => Some(format!("last sync {}h ago", age / 3600)),
        Some(_) => None,
    }
}

pub fn auto_sync_inputs(core: &Core) -> AutoSyncInputs {
    let creds = core.creds();
    AutoSyncInputs {
        credentials_usable: creds.usable(),
        running: core.running.load(Ordering::SeqCst),
        last_outcome: get(core, K_LAST_OUTCOME),
        backfill_complete: get(core, K_BACKFILL_STATUS).map(|s| s == "complete").unwrap_or(false),
        last_success_age_secs: get(core, K_LAST_SUCCESS)
            .and_then(|s| chrono::DateTime::parse_from_rfc3339(&s).ok())
            .map(|t| now_epoch() - t.timestamp()),
        collector_configured: collector::Source::for_account(&creds, &core.account_username).is_some(),
    }
}

/// Seconds since the Fedora collector last finished a run, per the manifest we
/// last pulled; `None` when we have never seen one.
pub fn collector_run_age_secs(core: &Core) -> Option<i64> {
    get(core, K_COLLECTOR_LAST_RUN)
        .and_then(|s| chrono::DateTime::parse_from_rfc3339(&s).ok())
        .map(|t| now_epoch() - t.timestamp())
}

/// True when a configured collector has not run within `COLLECTOR_FRESH_SECS`
/// (or has never been seen). The UI shows a warning and offers the manual
/// Emergency X Sync; nothing automatic happens.
pub fn collector_is_stale(core: &Core) -> bool {
    match collector_run_age_secs(core) {
        None => true,
        Some(age) => age >= COLLECTOR_FRESH_SECS,
    }
}

#[cfg(test)]
mod gate_tests;

/// True when a collector import finished less than `IMPORT_DEBOUNCE_SECS` ago.
pub(super) fn import_recent(core: &Core) -> bool {
    get(core, K_COLLECTOR_LAST_IMPORT)
        .and_then(|s| chrono::DateTime::parse_from_rfc3339(&s).ok())
        .map(|t| now_epoch() - t.timestamp() < IMPORT_DEBOUNCE_SECS)
        .unwrap_or(false)
}

/// What the app does at startup and when the page finds the store stale: pull
/// the collector's deltas (free), tell the UI to reload, then sync only if the
/// gate still says so. Never blocks the caller.
pub async fn startup_flow(core: Core, trigger: &str) {
    if let Some(source) = collector::Source::for_account(&core.creds(), &core.account_username) {
        if !import_recent(&core) && !core.running.load(Ordering::SeqCst) {
            let core2 = core.clone();
            match tauri::async_runtime::spawn_blocking(move || collector::import_all(&core2, &source)).await {
                Ok(summary) => {
                    core.log(&format!("{trigger} import: {}", summary.describe()));
                    if summary.files_imported > 0 {
                        core.emit(
                            "twitter:done",
                            serde_json::to_value(SyncSummary {
                                account: core.account_username.clone(),
                                trigger: "import".into(),
                                outcome: if summary.ok() { "ok".into() } else { "import_error".into() },
                                error: if summary.ok() { None } else { Some(summary.errors.join(" | ")) },
                                imported_files: summary.files_imported,
                                imported_posts: summary.posts_new,
                                posts_new: summary.posts_new,
                                posts_read: summary.posts_read,
                                started_at: db::now_iso(),
                                finished_at: db::now_iso(),
                                ..Default::default()
                            })
                            .unwrap_or(Value::Null),
                        );
                    }
                }
                Err(e) => core.log(&format!("{trigger} import task failed: {e}")),
            }
        }
    }
    match auto_sync_reason(&core) {
        Some(reason) => {
            core.log(&format!("{trigger} sync: {reason}"));
            let opts = SyncOptions { trigger: trigger.to_string(), ..Default::default() };
            let _ = run(&core, opts).await;
        }
        None => core.log(&format!("{trigger} sync: not needed")),
    }
}

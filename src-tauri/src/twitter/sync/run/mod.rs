use super::{
    Counters,
    DEFAULT_BACKFILL_EXCLUDE,
    INCREMENTAL_EXCLUDE,
    K_API_CALLS_TOTAL,
    K_BACKFILL_COMPLETED,
    K_BACKFILL_EXCLUDE,
    K_BACKFILL_NOTE,
    K_BACKFILL_PAGES,
    K_BACKFILL_STARTED,
    K_BACKFILL_STATUS,
    K_BACKFILL_UNTIL,
    K_INCR_CANDIDATE,
    K_INCR_NEXT_TOKEN,
    K_LAST_ERROR,
    K_LAST_FINISHED,
    K_LAST_NEW,
    K_LAST_OUTCOME,
    K_LAST_STARTED,
    K_LAST_SUCCESS,
    K_LAST_TRIGGER,
    K_LAST_UPDATED,
    K_LEASE,
    K_MEDIA_CACHE,
    K_METRICS_REFRESH,
    K_NEWEST_ID,
    K_OLDEST_ID,
    K_POSTS_READ_TOTAL,
    K_RATE_RESET,
    K_USERNAME,
    K_USER_ID,
    K_USER_ID_FOR,
    MEDIA_CACHE_PER_RUN,
    METRICS_REFRESH_INTERVAL_HOURS,
    METRICS_REFRESH_MAX_AGE_DAYS,
    METRICS_REFRESH_MAX_IDS,
    METRICS_REFRESH_MIN_AGE_HOURS,
    RunGuard,
    SyncOptions,
    SyncSummary,
    apply_lookup,
    bearer,
    del,
    fetch_page,
    get,
    import_recent,
    incremental_fallback_start,
    meta_next_token,
    meta_result_count,
    now_epoch,
    persist_page,
    profile_snapshot_due,
    record_profile,
    record_rate,
    refresh_lease,
    set,
    tweet_fields,
};
use super::super::{collector, db, ids, media_cache, Core};
use super::super::api::{XError, XClient, TimelineParams};
use chrono::{SecondsFormat, Utc};
use serde_json::Value;

mod report;
mod timeline;
use report::finish;
use timeline::TimelineRun;

pub(super) async fn run_claimed(core: &Core, opts: SyncOptions) -> SyncSummary {
    let _guard = RunGuard(core);
    let started_at = db::now_iso();
    let mut c = Counters::default();
    core.set_progress(|p| {
        p.running = true;
        p.phase = "starting".into();
        p.message = "Starting sync".into();
        p.trigger = opts.trigger.clone();
        p.started_at = Some(started_at.clone());
    });
    core.log(&format!("sync start (trigger={})", opts.trigger));

    let creds = core.creds();
    if !creds.usable() {
        return finish(core, None, &opts, &started_at, "not_configured",
            Some("X_API_BEARER_TOKEN (or consumer key/secret) is missing from .env".into()), &c, None, false);
    }

    // Each account has an isolated store; the stored value keeps X's canonical
    // casing once the profile has been looked up.
    let username = get(core, K_USERNAME)
        .filter(|u| u.eq_ignore_ascii_case(&core.account_username))
        .unwrap_or_else(|| core.account_username.clone());
    set(core, K_USERNAME, &username);

    // Cross-process lease (a scheduled headless run vs the app).
    if let Some(lease) = get(core, K_LEASE).and_then(|v| v.parse::<i64>().ok()) {
        if lease > now_epoch() {
            return finish(core, None, &opts, &started_at, "already_running",
                Some("Another Antimonkey process is syncing right now".into()), &c, None, false);
        }
    }
    refresh_lease(core);

    let run_id = core.with_db(|db| db::start_run(db, &opts.trigger)).ok();
    set(core, K_LAST_STARTED, &started_at);
    set(core, K_LAST_TRIGGER, &opts.trigger);

    // ── phase 0: pull the Fedora collector's deltas (SSH, free) so the
    // incremental cursor below never re-buys what the nightly job already read.
    if let Some(source) = collector::Source::for_account(&creds, &core.account_username) {
        if !import_recent(core) {
            core.set_progress(|p| {
                p.phase = "import".into();
                p.message = "Pulling collector deltas".into();
            });
            let core2 = core.clone();
            let src = source.clone();
            let summary = match tauri::async_runtime::spawn_blocking(move || collector::import_all(&core2, &src)).await {
                Ok(s) => s,
                Err(e) => {
                    core.log(&format!("collector import panicked: {e}"));
                    collector::ImportSummary { errors: vec![format!("import task failed: {e}")], ..Default::default() }
                }
            };
            c.imported_files = summary.files_imported;
            c.imported_posts = summary.posts_new;
            core.log(&format!("collector import: {}", summary.describe()));
        }
    }

    let token = match bearer(core, false).await {
        Ok(t) => t,
        Err(e) => return finish(core, run_id, &opts, &started_at, e.kind(), Some(e.message()), &c, None, false),
    };
    let mut client = match XClient::new(token) {
        Ok(cl) => cl,
        Err(e) => return finish(core, run_id, &opts, &started_at, e.kind(), Some(e.message()), &c, None, false),
    };

    // ── account lookup: once to learn the id, then at most hourly so every
    // sync also records a follower/following snapshot (the follower history). ──
    let uname_key = username.trim().trim_start_matches('@').to_lowercase();
    let mut user_id = match (get(core, K_USER_ID), get(core, K_USER_ID_FOR)) {
        (Some(id), Some(for_u)) if for_u == uname_key && !id.is_empty() => Some(id),
        _ => None,
    };
    if user_id.is_none() || (!opts.latest_posts_only && profile_snapshot_due(core)) {
        core.set_progress(|p| {
            p.phase = "lookup".into();
            p.message = format!("Looking up @{}", username.trim_start_matches('@'));
        });
        c.api_calls += 1;
        let looked = match client.lookup_user(&username).await {
            Ok(v) => Ok(v),
            Err(XError::Auth(msg)) if creds.has_consumer_pair() => {
                core.log(&format!("bearer rejected on lookup ({msg}); minting a fresh one"));
                match bearer(core, true).await.and_then(|t| XClient::new(t)) {
                    Ok(cl) => {
                        client = cl;
                        c.api_calls += 1;
                        client.lookup_user(&username).await
                    }
                    Err(e) => Err(e),
                }
            }
            Err(e) => Err(e),
        };
        match looked {
            Ok((info, rate)) => {
                record_rate(core, &rate);
                record_profile(core, &info, &uname_key);
                c.profile_snapshot = true;
                core.log(&format!(
                    "resolved @{} -> user id {} (followers={}, following={}, posts={})",
                    info.username,
                    info.id,
                    info.followers_count.unwrap_or(-1),
                    info.following_count.unwrap_or(-1),
                    info.tweet_count.unwrap_or(-1)
                ));
                user_id = Some(info.id);
            }
            Err(e) => {
                if let XError::RateLimited { reset_at, .. } = &e {
                    if let Some(t) = reset_at {
                        set(core, K_RATE_RESET, &t.to_string());
                    }
                }
                if user_id.is_some() && !matches!(e, XError::Auth(_) | XError::Forbidden(_) | XError::UsageCap(_)) {
                    // The id is known; a failed snapshot must not cost the sync.
                    core.log(&format!("profile snapshot skipped: {e}"));
                } else {
                    return finish(core, run_id, &opts, &started_at, e.kind(), Some(e.message()), &c, None, false);
                }
            }
        }
    }
    let user_id = user_id.unwrap_or_default();
    let username = get(core, K_USERNAME).unwrap_or(username);
    let fields = tweet_fields(core);

    let timeline = TimelineRun {
        core,
        opts: &opts,
        started_at: &started_at,
        run_id,
        username: &username,
        user_id: &user_id,
        fields: &fields,
        client: &mut client,
        counters: &mut c,
    };
    if let Err(summary) = timeline.sync().await {
        return summary;
    }

    // ── phase 3: optional local media cache (CDN fetches, never billed) ──
    let cache_on = get(core, K_MEDIA_CACHE).map(|v| v != "0").unwrap_or(true);
    if cache_on {
        core.set_progress(|p| {
            p.phase = "media".into();
            p.message = "Caching media locally".into();
        });
        let (ok, failed) = media_cache::cache_pending(core, MEDIA_CACHE_PER_RUN).await;
        c.media_cached = ok;
        if failed > 0 {
            core.log(&format!("media cache: {ok} stored, {failed} failed (will retry next sync)"));
        }
    }

    let complete = get(core, K_BACKFILL_STATUS).map(|s| s == "complete").unwrap_or(false);
    finish(core, run_id, &opts, &started_at, "ok", None, &c, None, complete)
}

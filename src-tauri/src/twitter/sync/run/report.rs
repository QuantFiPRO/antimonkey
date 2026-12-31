use super::*;

#[allow(clippy::too_many_arguments)]
pub(super) fn finish(
    core: &Core,
    run_id: Option<i64>,
    opts: &SyncOptions,
    started_at: &str,
    outcome: &str,
    error: Option<String>,
    c: &Counters,
    rate_limit_reset_at: Option<i64>,
    backfill_complete: bool,
) -> SyncSummary {
    let finished_at = db::now_iso();
    let summary = SyncSummary {
        account: core.account_username.clone(),
        trigger: opts.trigger.clone(),
        outcome: outcome.to_string(),
        error: error.clone(),
        api_calls: c.api_calls,
        posts_read: c.posts_read,
        posts_new: c.posts_new,
        posts_updated: c.posts_updated,
        metrics_refreshed: c.metrics_refreshed,
        profile_snapshot: c.profile_snapshot,
        imported_files: c.imported_files,
        imported_posts: c.imported_posts,
        media_new: c.media_new,
        media_cached: c.media_cached,
        pages: c.pages,
        backfill_complete,
        rate_limit_reset_at,
        waited_secs: c.waited_secs,
        started_at: started_at.to_string(),
        finished_at: finished_at.clone(),
    };
    let _ = core.with_db(|db| {
        if let Some(id) = run_id {
            db::finish_run(db, id, outcome, error.as_deref(), c.api_calls, c.posts_read, c.posts_new, c.posts_updated, c.media_new, c.pages, None)?;
        }
        if outcome != "already_running" {
            db::set_state(db, K_LAST_OUTCOME, outcome)?;
            match &error {
                Some(e) => db::set_state(db, K_LAST_ERROR, e)?,
                None => db::del_state(db, K_LAST_ERROR)?,
            }
            db::set_state(db, K_LAST_FINISHED, &finished_at)?;
            db::set_state(db, K_LAST_NEW, &c.posts_new.to_string())?;
            db::set_state(db, K_LAST_UPDATED, &c.posts_updated.to_string())?;
            db::bump_state_i64(db, K_API_CALLS_TOTAL, c.api_calls)?;
            db::bump_state_i64(db, K_POSTS_READ_TOTAL, c.posts_read)?;
            if outcome == "ok" {
                db::set_state(db, K_LAST_SUCCESS, &finished_at)?;
            }
        }
        Ok(())
    });
    core.log(&format!(
        "sync end: outcome={} calls={} pages={} read={} new={} updated={} media_new={} cached={}{}",
        outcome, c.api_calls, c.pages, c.posts_read, c.posts_new, c.posts_updated, c.media_new, c.media_cached,
        error.as_ref().map(|e| format!(" error={e}")).unwrap_or_default()
    ));
    core.emit("twitter:done", serde_json::to_value(&summary).unwrap_or(Value::Null));
    summary
}

use super::{
    Counters,
    DEFAULT_BACKFILL_EXCLUDE,
    K_API_CALLS_TOTAL,
    K_POSTS_READ_TOTAL,
    K_USERNAME,
    K_USER_ID,
    REPAIR_MAX_PAGES,
    RunGuard,
    SyncSummary,
    bearer,
    get,
    meta_next_token,
    meta_result_count,
    persist_page,
    record_rate,
    refresh_lease,
    try_claim,
    tweet_fields,
};
use super::super::api::{SearchParams, TimelineParams, XClient};
use super::super::{db, Core};
use serde_json::Value;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RepairSource {
    /// `GET /2/users/:id/tweets` with `start_time`/`end_time`.
    Timeline,
    /// `GET /2/tweets/search/recent` with `from:<account> -is:retweet` (7-day window).
    Search,
}

impl RepairSource {
    pub fn parse(s: &str) -> Option<Self> {
        match s.trim().to_lowercase().as_str() {
            "timeline" => Some(Self::Timeline),
            "search" => Some(Self::Search),
            _ => None,
        }
    }
    pub fn label(self) -> &'static str {
        match self {
            Self::Timeline => "timeline",
            Self::Search => "search",
        }
    }
}

/// Targeted gap repair: re-reads ONE time window and upserts whatever X returns.
/// Never touches the incremental/backfill cursors, never marks anything deleted,
/// bounded to `REPAIR_MAX_PAGES` requests. Logged as its own run row.
pub async fn repair_window(core: &Core, start: &str, end: &str, source: RepairSource) -> SyncSummary {
    let trigger = format!("repair:{}", source.label());
    let started_at = db::now_iso();
    let mut c = Counters::default();
    let mut summary = SyncSummary {
        account: core.account_username.clone(),
        trigger: trigger.clone(),
        started_at: started_at.clone(),
        ..Default::default()
    };
    if chrono::DateTime::parse_from_rfc3339(start).is_err() || chrono::DateTime::parse_from_rfc3339(end).is_err() {
        summary.outcome = "bad_request".into();
        summary.error = Some("start/end must be RFC 3339 timestamps, e.g. 2026-09-03T00:00:00Z".into());
        summary.finished_at = db::now_iso();
        return summary;
    }
    if !try_claim(core) {
        summary.outcome = "already_running".into();
        summary.error = Some("A sync is already running".into());
        summary.finished_at = db::now_iso();
        return summary;
    }
    let _guard = RunGuard(core);
    core.log(&format!("repair start ({trigger}) window {start} .. {end}"));
    let run_id = core.with_db(|db| db::start_run(db, &trigger)).ok();
    let done = |core: &Core, outcome: &str, error: Option<String>, c: &Counters| -> SyncSummary {
        let finished_at = db::now_iso();
        let notes = format!("window {start} .. {end}");
        let _ = core.with_db(|db| {
            if let Some(id) = run_id {
                db::finish_run(db, id, outcome, error.as_deref(), c.api_calls, c.posts_read, c.posts_new, c.posts_updated, c.media_new, c.pages, Some(&notes))?;
            }
            db::bump_state_i64(db, K_API_CALLS_TOTAL, c.api_calls)?;
            db::bump_state_i64(db, K_POSTS_READ_TOTAL, c.posts_read)
        });
        core.log(&format!(
            "repair end: outcome={outcome} calls={} pages={} read={} new={} updated={}{}",
            c.api_calls, c.pages, c.posts_read, c.posts_new, c.posts_updated,
            error.as_ref().map(|e| format!(" error={e}")).unwrap_or_default()
        ));
        SyncSummary {
            account: core.account_username.clone(),
            trigger: trigger.clone(),
            outcome: outcome.to_string(),
            error,
            api_calls: c.api_calls,
            posts_read: c.posts_read,
            posts_new: c.posts_new,
            posts_updated: c.posts_updated,
            media_new: c.media_new,
            pages: c.pages,
            started_at: started_at.clone(),
            finished_at,
            ..Default::default()
        }
    };

    let creds = core.creds();
    if !creds.usable() {
        return done(core, "not_configured", Some("X_API_BEARER_TOKEN (or consumer key/secret) is missing from .env".into()), &c);
    }
    let username = get(core, K_USERNAME).unwrap_or_else(|| core.account_username.clone());
    let user_id = match get(core, K_USER_ID).filter(|s| !s.is_empty()) {
        Some(id) => id,
        None => return done(core, "not_configured", Some("Account id unknown; run a normal sync first".into()), &c),
    };
    let token = match bearer(core, false).await {
        Ok(t) => t,
        Err(e) => return done(core, e.kind(), Some(e.message()), &c),
    };
    let client = match XClient::new(token) {
        Ok(cl) => cl,
        Err(e) => return done(core, e.kind(), Some(e.message()), &c),
    };
    let fields = tweet_fields(core);
    let mut next: Option<String> = None;
    let mut page_no = 0u32;
    loop {
        if page_no >= REPAIR_MAX_PAGES {
            core.log(&format!("repair paused by page cap ({page_no})"));
            break;
        }
        refresh_lease(core);
        c.api_calls += 1;
        let res = match source {
            RepairSource::Timeline => {
                let params = TimelineParams {
                    max_results: 100,
                    exclude: DEFAULT_BACKFILL_EXCLUDE.into(),
                    since_id: None,
                    until_id: None,
                    pagination_token: next.clone(),
                    start_time: Some(start.to_string()),
                    end_time: Some(end.to_string()),
                    tweet_fields: fields.clone(),
                };
                client.user_tweets(&user_id, &params).await
            }
            RepairSource::Search => {
                let params = SearchParams {
                    query: format!("from:{} -is:retweet", username.trim_start_matches('@')),
                    max_results: 100,
                    start_time: Some(start.to_string()),
                    end_time: Some(end.to_string()),
                    next_token: next.clone(),
                    tweet_fields: fields.clone(),
                };
                client.search_recent(&params).await
            }
        };
        let res = match res {
            Ok(r) => r,
            Err(e) => return done(core, e.kind(), Some(e.message()), &c),
        };
        record_rate(core, &res.rate);
        page_no += 1;
        let count = meta_result_count(&res.json);
        if let Err(e) = persist_page(core, &res.json, &username, &mut c) {
            return done(core, "db_error", Some(e), &c);
        }
        let ids_on_page: Vec<String> = res
            .json
            .get("data")
            .and_then(Value::as_array)
            .map(|a| a.iter().filter_map(|t| t.get("id").and_then(Value::as_str).map(|s| s.to_string())).collect())
            .unwrap_or_default();
        core.log(&format!("repair page {page_no}: {count} posts {:?}", ids_on_page));
        match meta_next_token(&res.json) {
            Some(t) if count > 0 => next = Some(t),
            _ => break,
        }
    }
    done(core, "ok", None, &c)
}

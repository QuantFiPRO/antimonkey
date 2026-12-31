use super::*;

pub(super) struct TimelineRun<'a> {
    pub core: &'a Core,
    pub opts: &'a SyncOptions,
    pub started_at: &'a str,
    pub run_id: Option<i64>,
    pub username: &'a str,
    pub user_id: &'a str,
    pub fields: &'a [String],
    pub client: &'a mut XClient,
    pub counters: &'a mut Counters,
}

enum PageError {
    Request(XError),
    Storage(String),
}

struct TimelinePage {
    max: Option<String>,
    min: Option<String>,
    next: Option<String>,
    count: i64,
    parsed: i64,
}

async fn load_page(
    core: &Core,
    client: &mut XClient,
    user_id: &str,
    params: &mut TimelineParams,
    counters: &mut Counters,
    opts: &SyncOptions,
    username: &str,
) -> Result<TimelinePage, PageError> {
    let response = fetch_page(core, client, user_id, params, counters, opts).await.map_err(PageError::Request)?;
    let (max, min, parsed) = persist_page(core, &response.json, username, counters).map_err(PageError::Storage)?;
    Ok(TimelinePage {
        max,
        min,
        parsed,
        next: meta_next_token(&response.json),
        count: meta_result_count(&response.json),
    })
}

impl TimelineRun<'_> {
    pub(super) async fn sync(self) -> Result<(), SyncSummary> {
        let Self { core, opts, started_at, run_id, username, user_id, fields, client, counters: c } = self;

        // ── phase 1: incremental (only ids newer than the newest we hold) ──
        let newest = get(core, K_NEWEST_ID).filter(|s| !s.is_empty());
        if newest.is_some() || opts.latest_posts_only {
            core.set_progress(|p| {
                p.phase = "incremental".into();
                p.message = "Checking for new posts".into();
            });
            let start_time = if newest.is_none() {
                Some(incremental_fallback_start(core))
            } else {
                None
            };
            let mut params = TimelineParams {
                max_results: opts.max_results,
                exclude: INCREMENTAL_EXCLUDE.into(),
                since_id: newest.clone(),
                until_id: None,
                pagination_token: newest.as_ref().and_then(|_| get(core, K_INCR_NEXT_TOKEN)),
                start_time,
                end_time: None,
                tweet_fields: fields.to_vec(),
            };
            let mut candidate = newest.as_ref().and_then(|_| get(core, K_INCR_CANDIDATE));
            let mut page_no = 0u32;
            let interrupted = loop {
                if opts.max_pages.map(|m| page_no >= m).unwrap_or(false) {
                    break None;
                }
                let TimelinePage { max: page_max, count, next, .. } = match load_page(core, client, user_id, &mut params, c, opts, username).await {
                    Ok(page) => page,
                    Err(PageError::Request(error)) => break Some(error),
                    Err(PageError::Storage(error)) => {
                        return Err(finish(core, run_id, opts, started_at, "db_error", Some(error), c, None, false));
                    }
                };
                page_no += 1;
                core.set_progress(|p| {
                    p.pages = c.pages;
                    p.posts_read = c.posts_read;
                    p.posts_new = c.posts_new;
                    p.message = format!("Checking for new posts (page {page_no})");
                });
                if let Some(m) = page_max {
                    candidate = match candidate {
                        Some(cur) if ids::id_gt(&cur, &m) => Some(cur),
                        _ => Some(m),
                    };
                }
                match next {
                    Some(t) if count > 0 => {
                        set(core, K_INCR_NEXT_TOKEN, &t);
                        if let Some(cand) = &candidate {
                            set(core, K_INCR_CANDIDATE, cand);
                        }
                        params.pagination_token = Some(t);
                    }
                    _ => {
                        if let Some(cand) = &candidate {
                            if newest
                                .as_deref()
                                .map(|current| ids::id_gt(cand, current))
                                .unwrap_or(true)
                            {
                                set(core, K_NEWEST_ID, cand);
                            }
                        }
                        del(core, K_INCR_NEXT_TOKEN);
                        del(core, K_INCR_CANDIDATE);
                        break None;
                    }
                }
            };
            if let Some(e) = interrupted {
                let reset = if let XError::RateLimited { reset_at, .. } = &e { *reset_at } else { None };
                return Err(finish(core, run_id, opts, started_at, e.kind(), Some(e.message()), c, reset, false));
            }
        }

        // ── phase 1b: bounded metrics refresh for recent originals (≤ 1 call) ──
        if !opts.latest_posts_only
            && get(core, K_METRICS_REFRESH)
                .map(|v| v != "0")
                .unwrap_or(true)
        {
            let now = Utc::now();
            let stamp = |t: chrono::DateTime<Utc>| t.to_rfc3339_opts(SecondsFormat::Millis, true);
            let created_after = stamp(now - chrono::Duration::days(METRICS_REFRESH_MAX_AGE_DAYS));
            let created_before = stamp(now - chrono::Duration::hours(METRICS_REFRESH_MIN_AGE_HOURS));
            let updated_before = stamp(now - chrono::Duration::hours(METRICS_REFRESH_INTERVAL_HOURS));
            let ids_to_refresh = core
                .with_db(|c| db::originals_needing_metrics(c, &created_after, &created_before, &updated_before, METRICS_REFRESH_MAX_IDS))
                .unwrap_or_default();
            if !ids_to_refresh.is_empty() {
                core.set_progress(|p| {
                    p.phase = "metrics".into();
                    p.message = format!("Refreshing metrics for {} recent posts", ids_to_refresh.len());
                });
                refresh_lease(core);
                c.api_calls += 1;
                match client.lookup_tweets(&ids_to_refresh, fields).await {
                    Ok(res) => {
                        record_rate(core, &res.rate);
                        match apply_lookup(core, &res.json, username, &ids_to_refresh) {
                            Ok((updated, deleted)) => {
                                c.metrics_refreshed = updated;
                                c.posts_updated += updated;
                                core.log(&format!("metrics refresh: {updated} posts re-read, {deleted} found deleted"));
                            }
                            Err(e) => core.log(&format!("metrics refresh: store error {e}")),
                        }
                    }
                    Err(e @ (XError::Auth(_) | XError::Forbidden(_) | XError::UsageCap(_))) => {
                        return Err(finish(core, run_id, opts, started_at, e.kind(), Some(e.message()), c, None, false));
                    }
                    Err(e) => core.log(&format!("metrics refresh skipped: {e}")),
                }
            }
        }

        // ── phase 2: historical backfill (older than the oldest we hold) ──
        let backfill_status = get(core, K_BACKFILL_STATUS).unwrap_or_else(|| "pending".into());
        if !opts.latest_posts_only && backfill_status != "complete" {
            if get(core, K_BACKFILL_STARTED).is_none() {
                set(core, K_BACKFILL_STARTED, &db::now_iso());
            }
            set(core, K_BACKFILL_STATUS, "running");
            let until = get(core, K_BACKFILL_UNTIL)
                .filter(|s| !s.is_empty())
                .or_else(|| core.with_db(db::min_post_id).ok().flatten());
            let exclude = get(core, K_BACKFILL_EXCLUDE).unwrap_or_else(|| DEFAULT_BACKFILL_EXCLUDE.into());
            let mut params = TimelineParams {
                max_results: opts.max_results,
                exclude,
                since_id: None,
                until_id: until,
                pagination_token: None,
                start_time: None,
                end_time: None,
                tweet_fields: fields.to_vec(),
            };
            let mut page_no = 0u32;
            let interrupted = loop {
                if opts.max_pages.map(|m| page_no >= m).unwrap_or(false) {
                    core.log(&format!("backfill paused by page cap ({})", page_no));
                    break None;
                }
                core.set_progress(|p| {
                    p.phase = "backfill".into();
                    p.message = format!("Backfilling history (page {}, {} posts so far)", page_no + 1, c.posts_read);
                });
                let TimelinePage { max: page_max, min: page_min, count, next, parsed: n } = match load_page(core, client, user_id, &mut params, c, opts, username).await {
                    Ok(page) => page,
                    Err(PageError::Request(error)) => break Some(error),
                    Err(PageError::Storage(error)) => {
                        return Err(finish(core, run_id, opts, started_at, "db_error", Some(error), c, None, false));
                    }
                };
                page_no += 1;
                let _ = core.with_db(|db| db::bump_state_i64(db, K_BACKFILL_PAGES, 1));
                core.set_progress(|p| {
                    p.pages = c.pages;
                    p.posts_read = c.posts_read;
                    p.posts_new = c.posts_new;
                });
                if n == 0 || count == 0 {
                    set(core, K_BACKFILL_STATUS, "complete");
                    set(core, K_BACKFILL_COMPLETED, &db::now_iso());
                    set(core, K_BACKFILL_NOTE, "X returned no older posts");
                    core.log("backfill complete: empty page");
                    break None;
                }
                if let Some(m) = &page_max {
                    let newest_now = get(core, K_NEWEST_ID);
                    if newest_now.as_deref().map(|cur| ids::id_gt(m, cur)).unwrap_or(true) {
                        set(core, K_NEWEST_ID, m);
                    }
                }
                if let Some(m) = &page_min {
                    set(core, K_BACKFILL_UNTIL, m);
                    set(core, K_OLDEST_ID, m);
                    params.until_id = Some(m.clone());
                }
                if next.is_none() {
                    set(core, K_BACKFILL_STATUS, "complete");
                    set(core, K_BACKFILL_COMPLETED, &db::now_iso());
                    set(core, K_BACKFILL_NOTE, "reached the oldest post X exposes for this account");
                    core.log("backfill complete: no next_token");
                    break None;
                }
            };
            if let Some(e) = interrupted {
                let reset = if let XError::RateLimited { reset_at, .. } = &e { *reset_at } else { None };
                return Err(finish(core, run_id, opts, started_at, e.kind(), Some(e.message()), c, reset, false));
            }
        }

        Ok(())
    }
}

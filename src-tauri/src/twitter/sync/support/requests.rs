use super::*;

pub(super) fn tweet_fields(core: &Core) -> Vec<String> {
    let unsupported: Vec<String> = core
        .with_db(|c| db::get_state(c, K_FIELDS_UNSUPPORTED))
        .ok()
        .flatten()
        .map(|s| s.split(',').map(|x| x.trim().to_string()).filter(|x| !x.is_empty()).collect())
        .unwrap_or_default();
    BASE_TWEET_FIELDS
        .iter()
        .chain(OPTIONAL_TWEET_FIELDS.iter())
        .map(|s| s.to_string())
        .filter(|f| !unsupported.contains(f))
        .collect()
}

pub(super) fn remember_unsupported(core: &Core, field: &str) {
    let _ = core.with_db(|c| {
        let mut cur: Vec<String> = db::get_state(c, K_FIELDS_UNSUPPORTED)?
            .map(|s| s.split(',').map(|x| x.trim().to_string()).filter(|x| !x.is_empty()).collect())
            .unwrap_or_default();
        if !cur.iter().any(|f| f == field) {
            cur.push(field.to_string());
        }
        db::set_state(c, K_FIELDS_UNSUPPORTED, &cur.join(","))
    });
}

pub(super) fn record_rate(core: &Core, rate: &RateInfo) {
    let _ = core.with_db(|c| {
        if let Some(l) = rate.limit {
            db::set_state(c, K_RATE_LIMIT, &l.to_string())?;
        }
        if let Some(r) = rate.remaining {
            db::set_state(c, K_RATE_REMAINING, &r.to_string())?;
        }
        if let Some(t) = rate.reset_at {
            db::set_state(c, K_RATE_RESET, &t.to_string())?;
        }
        Ok(())
    });
}

pub(super) fn refresh_lease(core: &Core) {
    let _ = core.with_db(|c| db::set_state(c, K_LEASE, &(now_epoch() + LEASE_SECS).to_string()));
}

/// Resolve a bearer token: the cached one, then `X_API_BEARER_TOKEN`, then a
/// fresh app-only token minted from the consumer pair.
pub(super) async fn bearer(core: &Core, force_mint: bool) -> Result<String, XError> {
    if !force_mint {
        if let Some(b) = core.bearer_cache.lock().ok().and_then(|g| g.clone()) {
            return Ok(b);
        }
    }
    let creds = core.creds();
    if !force_mint && creds.has_bearer() {
        return Ok(creds.bearer_token);
    }
    if creds.has_consumer_pair() {
        core.log("minting app-only bearer token from consumer key/secret");
        let token = XClient::mint_bearer(&creds.consumer_key, &creds.consumer_secret).await?;
        if let Ok(mut g) = core.bearer_cache.lock() {
            *g = Some(token.clone());
        }
        return Ok(token);
    }
    Err(XError::NotConfigured("No X_API_BEARER_TOKEN and no consumer key/secret to mint one".into()))
}

/// One timeline request with the retry ladder: unsupported optional field ->
/// drop it and retry; stale bearer -> mint once and retry; 429 -> wait for the
/// reset when allowed. Everything else surfaces to the caller.
pub(super) async fn fetch_page(
    core: &Core,
    client: &mut XClient,
    user_id: &str,
    params: &mut TimelineParams,
    c: &mut Counters,
    opts: &SyncOptions,
) -> Result<super::super::api::ApiResponse, XError> {
    let mut minted = false;
    loop {
        refresh_lease(core);
        c.api_calls += 1;
        match client.user_tweets(user_id, params).await {
            Ok(res) => {
                record_rate(core, &res.rate);
                return Ok(res);
            }
            Err(XError::BadRequest(msg)) => {
                if let Some(field) = unsupported_field(&msg, OPTIONAL_TWEET_FIELDS) {
                    if params.tweet_fields.iter().any(|f| *f == field) {
                        core.log(&format!("tweet.fields `{field}` not supported on this tier; dropping it"));
                        params.tweet_fields.retain(|f| *f != field);
                        remember_unsupported(core, &field);
                        continue;
                    }
                }
                return Err(XError::BadRequest(msg));
            }
            Err(XError::Auth(msg)) => {
                let creds = core.creds();
                if !minted && creds.has_consumer_pair() {
                    minted = true;
                    core.log(&format!("bearer rejected ({msg}); minting a fresh one"));
                    let token = bearer(core, true).await?;
                    *client = XClient::new(token)?;
                    continue;
                }
                return Err(XError::Auth(msg));
            }
            Err(XError::RateLimited { reset_at, message }) => {
                if let Some(t) = reset_at {
                    let _ = core.with_db(|db| db::set_state(db, K_RATE_RESET, &t.to_string()));
                }
                let wait = reset_at.map(|t| t - now_epoch() + 2).unwrap_or(15 * 60 + 2).max(5);
                if opts.allow_wait && c.waits < MAX_WAITS_PER_RUN && wait <= MAX_WAIT_SECS {
                    c.waits += 1;
                    c.waited_secs += wait;
                    let until = now_epoch() + wait;
                    core.log(&format!("rate limited; waiting {wait}s for the window to reset"));
                    core.set_progress(|p| {
                        p.phase = "waiting".into();
                        p.message = "Rate limited, waiting for the X window to reset".into();
                        p.waiting_until = Some(until);
                    });
                    tokio_sleep(Duration::from_secs(wait as u64)).await;
                    core.set_progress(|p| p.waiting_until = None);
                    continue;
                }
                return Err(XError::RateLimited { reset_at, message });
            }
            Err(e) => return Err(e),
        }
    }
}

async fn tokio_sleep(d: Duration) {
    // tauri re-exports tokio; sleeping there keeps us on the app's runtime.
    tokio::time::sleep(d).await;
}

/// Writes one page atomically. Returns (max id, min id, count) for the cursors.
pub(super) fn persist_page(core: &Core, json: &Value, username: &str, c: &mut Counters) -> Result<(Option<String>, Option<String>, i64), String> {
    let rows = classify::parse_page(json, username);
    let count = rows.len() as i64;
    let post_ids = || rows.iter().map(|(post, _)| post.id.as_str());
    let max = ids::max_id(post_ids());
    let min = ids::min_id(post_ids());
    let writes = core.with_db(|conn| {
        let tx = conn.unchecked_transaction()?;
        let writes = db::upsert_page(&tx, &rows)?;
        tx.commit()?;
        Ok(writes)
    })?;
    c.posts_new += writes.posts_new;
    c.posts_updated += writes.posts_updated;
    c.media_new += writes.media_new;
    c.posts_read += count;
    c.pages += 1;
    Ok((max, min, count))
}

pub(super) fn meta_next_token(json: &Value) -> Option<String> {
    json.pointer("/meta/next_token").and_then(Value::as_str).map(|s| s.to_string())
}

pub(super) fn meta_result_count(json: &Value) -> i64 {
    json.pointer("/meta/result_count").and_then(Value::as_i64).unwrap_or_else(|| {
        json.get("data").and_then(Value::as_array).map(|a| a.len() as i64).unwrap_or(0)
    })
}

pub(super) fn get(core: &Core, key: &str) -> Option<String> {
    core.with_db(|c| db::get_state(c, key)).ok().flatten()
}

pub(super) fn set(core: &Core, key: &str, value: &str) {
    let _ = core.with_db(|c| db::set_state(c, key, value));
}

pub(super) fn del(core: &Core, key: &str) {
    let _ = core.with_db(|c| db::del_state(c, key));
}

/// A fresh store has no exact post-id cursor yet. Keep a page refresh bounded to
/// the last successfully fetched UTC day; if it has never fetched, use today.
pub(super) fn incremental_fallback_start(core: &Core) -> String {
    let date = get(core, K_LAST_SUCCESS)
        .and_then(|s| chrono::DateTime::parse_from_rfc3339(&s).ok())
        .map(|t| t.with_timezone(&Utc).date_naive())
        .unwrap_or_else(|| Utc::now().date_naive());
    date.and_hms_opt(0, 0, 0)
        .expect("midnight is always valid")
        .and_utc()
        .to_rfc3339_opts(SecondsFormat::Secs, true)
}

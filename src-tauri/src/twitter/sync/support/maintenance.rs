use super::{
    K_API_CALLS_TOTAL,
    K_DISPLAY_NAME,
    K_POSTS_READ_TOTAL,
    K_PROFILE_CREATED,
    K_PROFILE_DESCRIPTION,
    K_PROFILE_FOLLOWERS,
    K_PROFILE_FOLLOWING,
    K_PROFILE_IMAGE,
    K_PROFILE_LISTED,
    K_PROFILE_SNAPSHOT_AT,
    K_PROFILE_TWEETS,
    K_USERNAME,
    K_USER_ID,
    K_USER_ID_FOR,
    PROFILE_SNAPSHOT_MIN_SECS,
    bearer,
    get,
    now_epoch,
    record_rate,
    tweet_fields,
};
use super::super::api::{UserInfo, XClient};
use super::super::{classify, db, Core};
use serde_json::Value;
use std::sync::atomic::Ordering;

/// One-post refresh (metrics, edits, deletion) via GET /2/tweets?ids=. One paid
/// call, explicitly user-triggered from the detail view.
pub async fn refresh_post(core: &Core, id: &str) -> Result<db::PostDto, String> {
    if core.running.load(Ordering::SeqCst) {
        return Err("A sync is running; try again when it finishes".into());
    }
    let username = get(core, K_USERNAME).unwrap_or_else(|| core.account_username.clone());
    let token = bearer(core, false).await.map_err(|e| e.message())?;
    let client = XClient::new(token).map_err(|e| e.message())?;
    let fields = tweet_fields(core);
    let res = client.lookup_tweets(&[id.to_string()], &fields).await.map_err(|e| e.message())?;
    record_rate(core, &res.rate);
    let _ = core.with_db(|db| db::bump_state_i64(db, K_API_CALLS_TOTAL, 1));
    let (updated, deleted) = apply_lookup(core, &res.json, &username, &[id.to_string()])?;
    if updated == 0 && deleted == 0 {
        return Err("X returned no data for this post (it may be protected or unavailable)".into());
    }
    let cache_dir = core.cache_dir.clone();
    core.with_db(|conn| db::get_post(conn, id, Some(&cache_dir)))?
        .ok_or_else(|| "Post not found locally".to_string())
}

/// True when the newest X profile lookup is older than
/// `PROFILE_SNAPSHOT_MIN_SECS` (or there is none). Provider backfill rows must
/// never suppress the ongoing exact X snapshots.
pub fn profile_snapshot_due(core: &Core) -> bool {
    match get(core, K_PROFILE_SNAPSHOT_AT).and_then(|s| chrono::DateTime::parse_from_rfc3339(&s).ok()) {
        Some(t) => now_epoch() - t.timestamp() >= PROFILE_SNAPSHOT_MIN_SECS,
        None => true,
    }
}

/// Persists a profile lookup: the state keys the status/analytics header reads
/// plus one row of follower history. The raw `data` object rides along.
pub fn record_profile(core: &Core, info: &UserInfo, uname_key: &str) {
    let taken_at = db::now_iso();
    let _ = core.with_db(|c| record_profile_at(c, info, uname_key, &taken_at));
}

/// Same, on an explicit connection/transaction and with the snapshot's own
/// timestamp (the collector's deltas carry when Fedora read the profile).
pub fn record_profile_at(c: &rusqlite::Connection, info: &UserInfo, uname_key: &str, taken_at: &str) -> rusqlite::Result<()> {
    let taken_at = taken_at.to_string();
    {
        db::set_state(c, K_USER_ID, &info.id)?;
        db::set_state(c, K_USER_ID_FOR, uname_key)?;
        db::set_state(c, K_USERNAME, &info.username)?;
        db::set_state(c, K_DISPLAY_NAME, &info.name)?;
        if let Some(p) = &info.profile_image_url {
            db::set_state(c, K_PROFILE_IMAGE, p)?;
        }
        if let Some(d) = &info.description {
            db::set_state(c, K_PROFILE_DESCRIPTION, d)?;
        }
        if let Some(v) = info.followers_count {
            db::set_state(c, K_PROFILE_FOLLOWERS, &v.to_string())?;
        }
        if let Some(v) = info.following_count {
            db::set_state(c, K_PROFILE_FOLLOWING, &v.to_string())?;
        }
        if let Some(v) = info.tweet_count {
            db::set_state(c, K_PROFILE_TWEETS, &v.to_string())?;
        }
        if let Some(v) = info.listed_count {
            db::set_state(c, K_PROFILE_LISTED, &v.to_string())?;
        }
        if let Some(cr) = info.raw.get("created_at").and_then(Value::as_str) {
            db::set_state(c, K_PROFILE_CREATED, cr)?;
        }
        db::set_state(c, K_PROFILE_SNAPSHOT_AT, &taken_at)?;
        db::insert_snapshot(
            c,
            &info.id,
            &db::SnapshotDto {
                taken_at: taken_at.clone(),
                source: "x".into(),
                follower_count: info.followers_count,
                following_count: info.following_count,
                tweet_count: info.tweet_count,
                listed_count: info.listed_count,
                ..Default::default()
            },
            &info.raw.to_string(),
        )
    }
}

/// Applies a `GET /2/tweets?ids=` response: upserts every returned post (fresh
/// metrics, edits) and marks the ids X reports as "Not Found" deleted. Returns
/// (posts upserted, posts marked deleted).
pub fn apply_lookup(core: &Core, json: &Value, username: &str, asked: &[String]) -> Result<(i64, i64), String> {
    let rows = classify::parse_page(json, username);
    let mut deleted = 0i64;
    let not_found: Vec<String> = json
        .get("errors")
        .and_then(Value::as_array)
        .map(|errs| {
            errs.iter()
                .filter(|e| e.get("title").and_then(Value::as_str).map(|t| t.contains("Not Found")).unwrap_or(false))
                .filter_map(|e| e.get("resource_id").and_then(Value::as_str).map(|s| s.to_string()))
                .filter(|id| asked.iter().any(|a| a == id))
                .collect()
        })
        .unwrap_or_default();
    core.with_db(|conn| {
        let tx = conn.unchecked_transaction()?;
        for (post, media) in &rows {
            db::upsert_post(&tx, post)?;
            for m in media {
                db::upsert_media(&tx, m)?;
            }
        }
        for id in &not_found {
            db::mark_post_deleted(&tx, id)?;
            deleted += 1;
        }
        tx.commit()
    })?;
    for id in &not_found {
        core.log(&format!("post {id} is gone on X; marked deleted"));
    }
    let _ = core.with_db(|db| db::bump_state_i64(db, K_POSTS_READ_TOTAL, rows.len() as i64));
    Ok((rows.len() as i64, deleted))
}

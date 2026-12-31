//! SQLite store for the Twitter page. Owned entirely by Antimonkey; lives in the
//! Tauri app-data dir. Every write is an idempotent upsert keyed by X post/media id,
//! so re-reading a page can never duplicate or erase anything.

use chrono::{SecondsFormat, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::path::Path;

/// Post types stored in `twitter_posts.post_type`. Replies, retweets and
/// superseded edit versions are kept (they were paid for) but never surfaced.
pub const TYPE_POST: &str = "post";
pub const TYPE_QUOTE: &str = "quote";
pub const TYPE_ARTICLE: &str = "article";
pub const TYPE_REPLY: &str = "reply";
pub const TYPE_RETWEET: &str = "retweet";
pub const TYPE_SUPERSEDED: &str = "superseded";

pub fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

pub fn open(path: &Path) -> rusqlite::Result<Connection> {
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let conn = Connection::open(path)?;
    conn.busy_timeout(std::time::Duration::from_secs(10))?;
    let _ = conn.pragma_update(None, "journal_mode", "WAL");
    conn.pragma_update(None, "synchronous", "NORMAL")?;
    migrate(&conn)?;
    Ok(conn)
}

mod schema;
pub(crate) use schema::migrate;

/// Re-derives `post_type` for every stored post from its `raw_json` with the
/// current classifier. Idempotent, offline, never deletes. Returns how many rows
/// changed type.
pub fn reclassify_all(conn: &Connection) -> rusqlite::Result<i64> {
    let rows: Vec<(String, String, String)> = {
        let mut stmt = conn.prepare("SELECT id, post_type, raw_json FROM twitter_posts")?;
        let it = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        it.collect::<rusqlite::Result<Vec<_>>>()?
    };
    let mut changed = 0i64;
    for (id, stored, raw) in rows {
        let Ok(json) = serde_json::from_str::<serde_json::Value>(&raw) else { continue };
        let fresh = super::classify::post_type(&json);
        if fresh != stored {
            conn.execute(
                "UPDATE twitter_posts SET post_type = ?2, last_updated_at = ?3 WHERE id = ?1",
                params![id, fresh, now_iso()],
            )?;
            changed += 1;
        }
    }
    Ok(changed)
}

// ─── sync state (key/value) ────────────────────────────────────────────────

pub fn get_state(conn: &Connection, key: &str) -> rusqlite::Result<Option<String>> {
    conn.query_row(
        "SELECT value FROM twitter_sync_state WHERE key = ?1",
        params![key],
        |r| r.get(0),
    )
    .optional()
}

pub fn set_state(conn: &Connection, key: &str, value: &str) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO twitter_sync_state (key, value, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        params![key, value, now_iso()],
    )?;
    Ok(())
}

pub fn del_state(conn: &Connection, key: &str) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM twitter_sync_state WHERE key = ?1", params![key])?;
    Ok(())
}

pub fn get_state_i64(conn: &Connection, key: &str) -> i64 {
    get_state(conn, key)
        .ok()
        .flatten()
        .and_then(|v| v.parse::<i64>().ok())
        .unwrap_or(0)
}

pub fn bump_state_i64(conn: &Connection, key: &str, by: i64) -> rusqlite::Result<()> {
    let cur = get_state_i64(conn, key);
    set_state(conn, key, &(cur + by).to_string())
}


mod posts;
pub use posts::{
    PostRecord,
    MediaRecord,
    upsert_page,
    upsert_post,
    upsert_media,
    mark_post_deleted,
    set_media_cached,
    uncached_media,
    PostDto,
    list_calendar_posts,
    get_post,
    Counts,
    counts,
    min_post_id,
};

// ─── run log ───────────────────────────────────────────────────────────────

pub fn start_run(conn: &Connection, trigger: &str) -> rusqlite::Result<i64> {
    conn.execute(
        "INSERT INTO twitter_sync_runs (trigger, started_at) VALUES (?1, ?2)",
        params![trigger, now_iso()],
    )?;
    Ok(conn.last_insert_rowid())
}

#[allow(clippy::too_many_arguments)]
pub fn finish_run(
    conn: &Connection,
    run_id: i64,
    outcome: &str,
    error: Option<&str>,
    api_calls: i64,
    posts_read: i64,
    posts_new: i64,
    posts_updated: i64,
    media_new: i64,
    pages: i64,
    notes: Option<&str>,
) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE twitter_sync_runs SET finished_at = ?2, outcome = ?3, error = ?4, api_calls = ?5,
            posts_read = ?6, posts_new = ?7, posts_updated = ?8, media_new = ?9, pages = ?10, notes = ?11
         WHERE id = ?1",
        params![run_id, now_iso(), outcome, error, api_calls, posts_read, posts_new, posts_updated, media_new, pages, notes],
    )?;
    Ok(())
}

// ─── account snapshots (follower history) ──────────────────────────────────

#[derive(Clone, Debug, Default, Serialize)]
pub struct SnapshotDto {
    pub taken_at: String,
    pub date_key: Option<String>,
    pub source: String,
    pub follower_count: Option<i64>,
    pub following_count: Option<i64>,
    pub tweet_count: Option<i64>,
    pub listed_count: Option<i64>,
}

pub fn insert_snapshot(conn: &Connection, user_id: &str, counts: &SnapshotDto, raw_json: &str) -> rusqlite::Result<()> {
    let source = if counts.source.is_empty() { "x" } else { counts.source.as_str() };
    conn.execute(
        "INSERT INTO twitter_account_snapshots (taken_at, user_id, follower_count, following_count, tweet_count, listed_count, raw_json, source, date_key)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            if counts.taken_at.is_empty() { now_iso() } else { counts.taken_at.clone() },
            user_id,
            counts.follower_count,
            counts.following_count,
            counts.tweet_count,
            counts.listed_count,
            raw_json,
            source,
            counts.date_key
        ],
    )?;
    Ok(())
}

/// Every snapshot, oldest first (the analytics chart draws real points only).
pub fn list_snapshots(conn: &Connection) -> rusqlite::Result<Vec<SnapshotDto>> {
    let mut stmt = conn.prepare(
        "SELECT taken_at, date_key, source, follower_count, following_count, tweet_count, listed_count
         FROM twitter_account_snapshots ORDER BY taken_at ASC, id ASC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(SnapshotDto {
            taken_at: r.get(0)?,
            date_key: r.get(1)?,
            source: r.get(2)?,
            follower_count: r.get(3)?,
            following_count: r.get(4)?,
            tweet_count: r.get(5)?,
            listed_count: r.get(6)?,
        })
    })?;
    rows.collect()
}

pub fn snapshot_exists(conn: &Connection, taken_at: &str) -> rusqlite::Result<bool> {
    let n: i64 = conn.query_row("SELECT COUNT(*) FROM twitter_account_snapshots WHERE taken_at = ?1", params![taken_at], |r| r.get(0))?;
    Ok(n > 0)
}

pub fn snapshot_exists_for_source(conn: &Connection, source: &str, taken_at: &str) -> rusqlite::Result<bool> {
    let n: i64 = conn.query_row(
        "SELECT COUNT(*) FROM twitter_account_snapshots WHERE source = ?1 AND taken_at = ?2",
        params![source, taken_at],
        |r| r.get(0),
    )?;
    Ok(n > 0)
}

// ─── collector import ledger ───────────────────────────────────────────────

pub fn import_recorded(conn: &Connection, run_id: &str) -> rusqlite::Result<bool> {
    let n: i64 = conn.query_row("SELECT COUNT(*) FROM twitter_imports WHERE run_id = ?1", params![run_id], |r| r.get(0))?;
    Ok(n > 0)
}

pub fn record_import(conn: &Connection, st: &super::collector::FileStats, file: &str, sha256: &str) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO twitter_imports (run_id, file, sha256, imported_at, finished_at, posts_read, posts_new, posts_updated, media_new, snapshot_new, newest_id)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
         ON CONFLICT(run_id) DO UPDATE SET imported_at = excluded.imported_at",
        params![
            st.run_id,
            file,
            sha256,
            now_iso(),
            st.finished_at,
            st.posts_read,
            st.posts_new,
            st.posts_updated,
            st.media_new,
            st.snapshot_new as i64,
            st.newest_id_after
        ],
    )?;
    Ok(())
}

/// Originals published in `[created_after, created_before]` whose metrics were
/// last written before `updated_before`: the bounded recent-metrics refresh set.
pub fn originals_needing_metrics(
    conn: &Connection,
    created_after: &str,
    created_before: &str,
    updated_before: &str,
    limit: i64,
) -> rusqlite::Result<Vec<String>> {
    let mut stmt = conn.prepare(
        "SELECT id FROM twitter_posts
         WHERE post_type NOT IN ('reply', 'retweet', 'superseded') AND deleted = 0
           AND created_at >= ?1 AND created_at <= ?2 AND last_updated_at < ?3
         ORDER BY created_at DESC LIMIT ?4",
    )?;
    let rows = stmt.query_map(params![created_after, created_before, updated_before, limit], |r| r.get::<_, String>(0))?;
    rows.collect()
}


#[cfg(test)]
mod tests;

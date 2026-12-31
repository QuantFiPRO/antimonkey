use super::*;

/// Current schema version. Bump it (and add a block below) for every change;
/// existing rows are never dropped, only extended or re-derived from `raw_json`.
pub const SCHEMA_VERSION: i64 = 5;

pub(crate) fn migrate(conn: &Connection) -> rusqlite::Result<()> {
    let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    if version < 1 {
        conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS twitter_sync_state (
              key        TEXT PRIMARY KEY,
              value      TEXT NOT NULL,
              updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS twitter_posts (
              id                  TEXT PRIMARY KEY,
              author_id           TEXT NOT NULL,
              text                TEXT NOT NULL,
              full_text           TEXT,
              created_at          TEXT NOT NULL,
              post_type           TEXT NOT NULL,
              conversation_id     TEXT,
              in_reply_to_user_id TEXT,
              referenced_tweets   TEXT,
              quoted_post_id      TEXT,
              quoted_json         TEXT,
              url                 TEXT NOT NULL,
              lang                TEXT,
              possibly_sensitive  INTEGER NOT NULL DEFAULT 0,
              has_media           INTEGER NOT NULL DEFAULT 0,
              media_keys          TEXT,
              entities            TEXT,
              link_url            TEXT,
              link_display        TEXT,
              link_title          TEXT,
              link_description    TEXT,
              link_image_url      TEXT,
              article_title       TEXT,
              article_url         TEXT,
              article_json        TEXT,
              metrics_json        TEXT,
              like_count          INTEGER,
              retweet_count       INTEGER,
              reply_count         INTEGER,
              quote_count         INTEGER,
              impression_count    INTEGER,
              bookmark_count      INTEGER,
              raw_json            TEXT NOT NULL,
              deleted             INTEGER NOT NULL DEFAULT 0,
              deleted_at          TEXT,
              first_synced_at     TEXT NOT NULL,
              last_updated_at     TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_twitter_posts_created_at ON twitter_posts(created_at);
            CREATE INDEX IF NOT EXISTS idx_twitter_posts_type ON twitter_posts(post_type);

            CREATE TABLE IF NOT EXISTS twitter_media (
              media_key               TEXT PRIMARY KEY,
              post_id                 TEXT NOT NULL,
              position                INTEGER NOT NULL DEFAULT 0,
              type                    TEXT NOT NULL,
              url                     TEXT,
              preview_image_url       TEXT,
              width                   INTEGER,
              height                  INTEGER,
              duration_ms             INTEGER,
              alt_text                TEXT,
              variants_json           TEXT,
              best_video_url          TEXT,
              best_video_bitrate      INTEGER,
              best_video_content_type TEXT,
              metrics_json            TEXT,
              cached_file             TEXT,
              cached_at               TEXT,
              raw_json                TEXT NOT NULL,
              first_synced_at         TEXT NOT NULL,
              last_updated_at         TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_twitter_media_post ON twitter_media(post_id);

            CREATE TABLE IF NOT EXISTS twitter_sync_runs (
              id            INTEGER PRIMARY KEY AUTOINCREMENT,
              trigger       TEXT NOT NULL,
              started_at    TEXT NOT NULL,
              finished_at   TEXT,
              outcome       TEXT,
              error         TEXT,
              api_calls     INTEGER NOT NULL DEFAULT 0,
              posts_read    INTEGER NOT NULL DEFAULT 0,
              posts_new     INTEGER NOT NULL DEFAULT 0,
              posts_updated INTEGER NOT NULL DEFAULT 0,
              media_new     INTEGER NOT NULL DEFAULT 0,
              pages         INTEGER NOT NULL DEFAULT 0,
              notes         TEXT
            );

            PRAGMA user_version = 1;
            "#,
        )?;
    }
    if version < 2 {
        // v2: follower history (X cannot tell us past counts, so it accumulates
        // from the first sync after this migration) and the conversation-id reply
        // rule, applied in place to every stored row from its raw payload.
        conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS twitter_account_snapshots (
              id              INTEGER PRIMARY KEY AUTOINCREMENT,
              taken_at        TEXT NOT NULL,
              user_id         TEXT NOT NULL,
              follower_count  INTEGER,
              following_count INTEGER,
              tweet_count     INTEGER,
              listed_count    INTEGER,
              raw_json        TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_twitter_snapshots_taken_at ON twitter_account_snapshots(taken_at);
            "#,
        )?;
        reclassify_all(conn)?;
        conn.pragma_update(None, "user_version", 2)?;
    }
    if version < 3 {
        // v3: earlier versions of edited posts (`edit_history_tweet_ids`) become
        // `superseded`; recent search can return them, the timeline never does.
        reclassify_all(conn)?;
        conn.pragma_update(None, "user_version", 3)?;
    }
    if version < 4 {
        // v4: the Fedora collector's delta ledger. One row per imported run, so a
        // delta is applied exactly once no matter how often it is offered.
        conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS twitter_imports (
              run_id        TEXT PRIMARY KEY,
              file          TEXT NOT NULL,
              sha256        TEXT,
              imported_at   TEXT NOT NULL,
              finished_at   TEXT,
              posts_read    INTEGER NOT NULL DEFAULT 0,
              posts_new     INTEGER NOT NULL DEFAULT 0,
              posts_updated INTEGER NOT NULL DEFAULT 0,
              media_new     INTEGER NOT NULL DEFAULT 0,
              snapshot_new  INTEGER NOT NULL DEFAULT 0,
              newest_id     TEXT
            );
            "#,
        )?;
        conn.pragma_update(None, "user_version", 4)?;
    }
    if version < 5 {
        // v5: provenance and provider-owned calendar dates for follower
        // history. LunarCrush day buckets start at midnight UTC; retaining its
        // date explicitly avoids shifting them to the prior day in US time.
        conn.execute_batch(
            r#"
            ALTER TABLE twitter_account_snapshots ADD COLUMN source TEXT NOT NULL DEFAULT 'x';
            ALTER TABLE twitter_account_snapshots ADD COLUMN date_key TEXT;
            CREATE INDEX IF NOT EXISTS idx_twitter_snapshots_source_time
              ON twitter_account_snapshots(source, taken_at);
            "#,
        )?;
        conn.pragma_update(None, "user_version", SCHEMA_VERSION)?;
    }
    Ok(())
}

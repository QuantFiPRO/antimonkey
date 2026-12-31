use super::now_iso;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::path::Path;

mod page;
pub use page::upsert_page;

// ─── posts / media ─────────────────────────────────────────────────────────

/// Everything we persist for one post. Optional columns stay NULL when X did not
/// return them, and the raw payload is kept verbatim so the schema can grow later
/// without a re-fetch.
#[derive(Clone, Debug, Default)]
pub struct PostRecord {
    pub id: String,
    pub author_id: String,
    pub text: String,
    pub full_text: Option<String>,
    pub created_at: String,
    pub post_type: String,
    pub conversation_id: Option<String>,
    pub in_reply_to_user_id: Option<String>,
    pub referenced_tweets: Option<String>,
    pub quoted_post_id: Option<String>,
    pub quoted_json: Option<String>,
    pub url: String,
    pub lang: Option<String>,
    pub possibly_sensitive: bool,
    pub media_keys: Vec<String>,
    pub entities: Option<String>,
    pub link_url: Option<String>,
    pub link_display: Option<String>,
    pub link_title: Option<String>,
    pub link_description: Option<String>,
    pub link_image_url: Option<String>,
    pub article_title: Option<String>,
    pub article_url: Option<String>,
    pub article_json: Option<String>,
    pub metrics_json: Option<String>,
    pub like_count: Option<i64>,
    pub retweet_count: Option<i64>,
    pub reply_count: Option<i64>,
    pub quote_count: Option<i64>,
    pub impression_count: Option<i64>,
    pub bookmark_count: Option<i64>,
    pub raw_json: String,
}

#[derive(Clone, Debug, Default)]
pub struct MediaRecord {
    pub media_key: String,
    pub post_id: String,
    pub position: i64,
    pub media_type: String,
    pub url: Option<String>,
    pub preview_image_url: Option<String>,
    pub width: Option<i64>,
    pub height: Option<i64>,
    pub duration_ms: Option<i64>,
    pub alt_text: Option<String>,
    pub variants_json: Option<String>,
    pub best_video_url: Option<String>,
    pub best_video_bitrate: Option<i64>,
    pub best_video_content_type: Option<String>,
    pub metrics_json: Option<String>,
    pub raw_json: String,
}

/// Returns true when the row was new.
pub fn upsert_post(conn: &Connection, p: &PostRecord) -> rusqlite::Result<bool> {
    let existed: bool = conn
        .query_row(
            "SELECT 1 FROM twitter_posts WHERE id = ?1",
            params![p.id],
            |_| Ok(true),
        )
        .optional()?
        .unwrap_or(false);
    let now = now_iso();
    let media_keys = serde_json::to_string(&p.media_keys).unwrap_or_else(|_| "[]".into());
    conn.execute(
        r#"INSERT INTO twitter_posts (
            id, author_id, text, full_text, created_at, post_type, conversation_id,
            in_reply_to_user_id, referenced_tweets, quoted_post_id, quoted_json, url, lang,
            possibly_sensitive, has_media, media_keys, entities,
            link_url, link_display, link_title, link_description, link_image_url,
            article_title, article_url, article_json, metrics_json,
            like_count, retweet_count, reply_count, quote_count, impression_count, bookmark_count,
            raw_json, deleted, first_synced_at, last_updated_at
        ) VALUES (
            ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17,
            ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25, ?26, ?27, ?28, ?29, ?30, ?31, ?32,
            ?33, 0, ?34, ?34
        )
        ON CONFLICT(id) DO UPDATE SET
            author_id = excluded.author_id,
            text = excluded.text,
            full_text = COALESCE(excluded.full_text, twitter_posts.full_text),
            created_at = excluded.created_at,
            post_type = excluded.post_type,
            conversation_id = COALESCE(excluded.conversation_id, twitter_posts.conversation_id),
            in_reply_to_user_id = excluded.in_reply_to_user_id,
            referenced_tweets = COALESCE(excluded.referenced_tweets, twitter_posts.referenced_tweets),
            quoted_post_id = COALESCE(excluded.quoted_post_id, twitter_posts.quoted_post_id),
            quoted_json = COALESCE(excluded.quoted_json, twitter_posts.quoted_json),
            url = excluded.url,
            lang = COALESCE(excluded.lang, twitter_posts.lang),
            possibly_sensitive = excluded.possibly_sensitive,
            has_media = excluded.has_media,
            media_keys = excluded.media_keys,
            entities = COALESCE(excluded.entities, twitter_posts.entities),
            link_url = COALESCE(excluded.link_url, twitter_posts.link_url),
            link_display = COALESCE(excluded.link_display, twitter_posts.link_display),
            link_title = COALESCE(excluded.link_title, twitter_posts.link_title),
            link_description = COALESCE(excluded.link_description, twitter_posts.link_description),
            link_image_url = COALESCE(excluded.link_image_url, twitter_posts.link_image_url),
            article_title = COALESCE(excluded.article_title, twitter_posts.article_title),
            article_url = COALESCE(excluded.article_url, twitter_posts.article_url),
            article_json = COALESCE(excluded.article_json, twitter_posts.article_json),
            metrics_json = COALESCE(excluded.metrics_json, twitter_posts.metrics_json),
            like_count = COALESCE(excluded.like_count, twitter_posts.like_count),
            retweet_count = COALESCE(excluded.retweet_count, twitter_posts.retweet_count),
            reply_count = COALESCE(excluded.reply_count, twitter_posts.reply_count),
            quote_count = COALESCE(excluded.quote_count, twitter_posts.quote_count),
            impression_count = COALESCE(excluded.impression_count, twitter_posts.impression_count),
            bookmark_count = COALESCE(excluded.bookmark_count, twitter_posts.bookmark_count),
            raw_json = excluded.raw_json,
            deleted = 0,
            deleted_at = NULL,
            last_updated_at = excluded.last_updated_at"#,
        params![
            p.id,
            p.author_id,
            p.text,
            p.full_text,
            p.created_at,
            p.post_type,
            p.conversation_id,
            p.in_reply_to_user_id,
            p.referenced_tweets,
            p.quoted_post_id,
            p.quoted_json,
            p.url,
            p.lang,
            p.possibly_sensitive as i64,
            (!p.media_keys.is_empty()) as i64,
            media_keys,
            p.entities,
            p.link_url,
            p.link_display,
            p.link_title,
            p.link_description,
            p.link_image_url,
            p.article_title,
            p.article_url,
            p.article_json,
            p.metrics_json,
            p.like_count,
            p.retweet_count,
            p.reply_count,
            p.quote_count,
            p.impression_count,
            p.bookmark_count,
            p.raw_json,
            now,
        ],
    )?;
    Ok(!existed)
}

/// Returns true when the row was new. `cached_file` survives re-syncs.
pub fn upsert_media(conn: &Connection, m: &MediaRecord) -> rusqlite::Result<bool> {
    let existed: bool = conn
        .query_row(
            "SELECT 1 FROM twitter_media WHERE media_key = ?1",
            params![m.media_key],
            |_| Ok(true),
        )
        .optional()?
        .unwrap_or(false);
    let now = now_iso();
    conn.execute(
        r#"INSERT INTO twitter_media (
            media_key, post_id, position, type, url, preview_image_url, width, height,
            duration_ms, alt_text, variants_json, best_video_url, best_video_bitrate,
            best_video_content_type, metrics_json, raw_json, first_synced_at, last_updated_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?17)
        ON CONFLICT(media_key) DO UPDATE SET
            post_id = excluded.post_id,
            position = excluded.position,
            type = excluded.type,
            url = COALESCE(excluded.url, twitter_media.url),
            preview_image_url = COALESCE(excluded.preview_image_url, twitter_media.preview_image_url),
            width = COALESCE(excluded.width, twitter_media.width),
            height = COALESCE(excluded.height, twitter_media.height),
            duration_ms = COALESCE(excluded.duration_ms, twitter_media.duration_ms),
            alt_text = COALESCE(excluded.alt_text, twitter_media.alt_text),
            variants_json = COALESCE(excluded.variants_json, twitter_media.variants_json),
            best_video_url = COALESCE(excluded.best_video_url, twitter_media.best_video_url),
            best_video_bitrate = COALESCE(excluded.best_video_bitrate, twitter_media.best_video_bitrate),
            best_video_content_type = COALESCE(excluded.best_video_content_type, twitter_media.best_video_content_type),
            metrics_json = COALESCE(excluded.metrics_json, twitter_media.metrics_json),
            raw_json = excluded.raw_json,
            last_updated_at = excluded.last_updated_at"#,
        params![
            m.media_key,
            m.post_id,
            m.position,
            m.media_type,
            m.url,
            m.preview_image_url,
            m.width,
            m.height,
            m.duration_ms,
            m.alt_text,
            m.variants_json,
            m.best_video_url,
            m.best_video_bitrate,
            m.best_video_content_type,
            m.metrics_json,
            m.raw_json,
            now,
        ],
    )?;
    Ok(!existed)
}

pub fn mark_post_deleted(conn: &Connection, id: &str) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE twitter_posts SET deleted = 1, deleted_at = ?2, last_updated_at = ?2 WHERE id = ?1",
        params![id, now_iso()],
    )?;
    Ok(())
}

mod read;
pub use read::{
    set_media_cached, uncached_media, PostDto, list_calendar_posts,
    get_post, Counts, counts, min_post_id,
};

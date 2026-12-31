use super::*;

pub fn set_media_cached(conn: &Connection, media_key: &str, file: Option<&str>) -> rusqlite::Result<()> {
    let at = file.map(|_| now_iso());
    conn.execute(
        "UPDATE twitter_media SET cached_file = ?2, cached_at = ?3 WHERE media_key = ?1",
        params![media_key, file, at],
    )?;
    Ok(())
}

/// Media rows still needing a local copy: photos by `url`, video/gif posters by
/// `preview_image_url`. Ordered newest post first so the visible months fill first.
pub fn uncached_media(conn: &Connection, limit: i64) -> rusqlite::Result<Vec<(String, String)>> {
    let mut stmt = conn.prepare(
        "SELECT m.media_key, COALESCE(m.url, m.preview_image_url)
         FROM twitter_media m JOIN twitter_posts p ON p.id = m.post_id
         WHERE m.cached_file IS NULL
           AND COALESCE(m.url, m.preview_image_url) IS NOT NULL
           AND p.post_type NOT IN ('reply', 'retweet', 'superseded')
         ORDER BY p.created_at DESC
         LIMIT ?1",
    )?;
    let rows = stmt.query_map(params![limit], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
    rows.collect()
}

// ─── read models for the UI ────────────────────────────────────────────────

#[derive(Clone, Debug, Serialize)]
pub struct MediaDto {
    pub media_key: String,
    pub post_id: String,
    pub position: i64,
    #[serde(rename = "type")]
    pub media_type: String,
    pub url: Option<String>,
    pub preview_image_url: Option<String>,
    pub width: Option<i64>,
    pub height: Option<i64>,
    pub duration_ms: Option<i64>,
    pub alt_text: Option<String>,
    pub best_video_url: Option<String>,
    pub best_video_content_type: Option<String>,
    pub cached_file: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
pub struct PostDto {
    pub id: String,
    pub text: String,
    pub full_text: Option<String>,
    pub created_at: String,
    pub post_type: String,
    pub conversation_id: Option<String>,
    pub url: String,
    pub has_media: bool,
    pub media: Vec<MediaDto>,
    pub quoted_post_id: Option<String>,
    pub quoted: Option<serde_json::Value>,
    pub entities: Option<serde_json::Value>,
    pub link_url: Option<String>,
    pub link_display: Option<String>,
    pub link_title: Option<String>,
    pub link_description: Option<String>,
    pub link_image_url: Option<String>,
    pub article_title: Option<String>,
    pub article_url: Option<String>,
    pub metrics: Option<serde_json::Value>,
    pub lang: Option<String>,
    pub deleted: bool,
    pub first_synced_at: String,
    pub last_updated_at: String,
}

fn parse_json(s: Option<String>) -> Option<serde_json::Value> {
    s.and_then(|t| serde_json::from_str(&t).ok())
}

/// Calendar feed: every non-reply, non-retweet post with its media, oldest first.
/// `cache_dir` lets us drop a `cached_file` whose file has gone missing so the UI
/// falls back to the remote URL and the next sync re-downloads it.
pub fn list_calendar_posts(conn: &Connection, cache_dir: Option<&Path>) -> rusqlite::Result<Vec<PostDto>> {
    let mut posts: Vec<PostDto> = Vec::new();
    {
        let mut stmt = conn.prepare(
            "SELECT id, text, full_text, created_at, post_type, conversation_id, url, has_media,
                    quoted_post_id, quoted_json, entities, link_url, link_display, link_title,
                    link_description, link_image_url, article_title, article_url, metrics_json,
                    lang, deleted, first_synced_at, last_updated_at
             FROM twitter_posts
             WHERE post_type NOT IN ('reply', 'retweet', 'superseded')
             ORDER BY created_at ASC",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(PostDto {
                id: r.get(0)?,
                text: r.get(1)?,
                full_text: r.get(2)?,
                created_at: r.get(3)?,
                post_type: r.get(4)?,
                conversation_id: r.get(5)?,
                url: r.get(6)?,
                has_media: r.get::<_, i64>(7)? != 0,
                media: Vec::new(),
                quoted_post_id: r.get(8)?,
                quoted: parse_json(r.get(9)?),
                entities: parse_json(r.get(10)?),
                link_url: r.get(11)?,
                link_display: r.get(12)?,
                link_title: r.get(13)?,
                link_description: r.get(14)?,
                link_image_url: r.get(15)?,
                article_title: r.get(16)?,
                article_url: r.get(17)?,
                metrics: parse_json(r.get(18)?),
                lang: r.get(19)?,
                deleted: r.get::<_, i64>(20)? != 0,
                first_synced_at: r.get(21)?,
                last_updated_at: r.get(22)?,
            })
        })?;
        for row in rows {
            posts.push(row?);
        }
    }

    let mut media_by_post: std::collections::HashMap<String, Vec<MediaDto>> = std::collections::HashMap::new();
    let mut missing_cache: Vec<String> = Vec::new();
    {
        let mut stmt = conn.prepare(
            "SELECT media_key, post_id, position, type, url, preview_image_url, width, height,
                    duration_ms, alt_text, best_video_url, best_video_content_type, cached_file
             FROM twitter_media ORDER BY post_id, position",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(MediaDto {
                media_key: r.get(0)?,
                post_id: r.get(1)?,
                position: r.get(2)?,
                media_type: r.get(3)?,
                url: r.get(4)?,
                preview_image_url: r.get(5)?,
                width: r.get(6)?,
                height: r.get(7)?,
                duration_ms: r.get(8)?,
                alt_text: r.get(9)?,
                best_video_url: r.get(10)?,
                best_video_content_type: r.get(11)?,
                cached_file: r.get(12)?,
            })
        })?;
        for row in rows {
            let mut m = row?;
            if let (Some(dir), Some(file)) = (cache_dir, m.cached_file.as_deref()) {
                if !dir.join(file).is_file() {
                    missing_cache.push(m.media_key.clone());
                    m.cached_file = None;
                }
            }
            media_by_post.entry(m.post_id.clone()).or_default().push(m);
        }
    }
    for key in missing_cache {
        let _ = set_media_cached(conn, &key, None);
    }
    for p in posts.iter_mut() {
        if let Some(list) = media_by_post.remove(&p.id) {
            p.media = list;
        }
    }
    Ok(posts)
}

pub fn get_post(conn: &Connection, id: &str, cache_dir: Option<&Path>) -> rusqlite::Result<Option<PostDto>> {
    // Small table; reuse the list query rather than duplicating the row mapping.
    Ok(list_calendar_posts(conn, cache_dir)?.into_iter().find(|p| p.id == id))
}

#[derive(Clone, Debug, Serialize, Default)]
pub struct Counts {
    pub posts: i64,
    pub replies: i64,
    pub retweets: i64,
    pub superseded: i64,
    pub media: i64,
    pub media_cached: i64,
    pub oldest_post_at: Option<String>,
    pub newest_post_at: Option<String>,
}

pub fn counts(conn: &Connection) -> rusqlite::Result<Counts> {
    let mut c = Counts::default();
    c.posts = conn.query_row(
        "SELECT COUNT(*) FROM twitter_posts WHERE post_type NOT IN ('reply', 'retweet', 'superseded')",
        [],
        |r| r.get(0),
    )?;
    c.replies = conn.query_row("SELECT COUNT(*) FROM twitter_posts WHERE post_type = 'reply'", [], |r| r.get(0))?;
    c.retweets = conn.query_row("SELECT COUNT(*) FROM twitter_posts WHERE post_type = 'retweet'", [], |r| r.get(0))?;
    c.superseded = conn.query_row("SELECT COUNT(*) FROM twitter_posts WHERE post_type = 'superseded'", [], |r| r.get(0))?;
    c.media = conn.query_row(
        "SELECT COUNT(*) FROM twitter_media m JOIN twitter_posts p ON p.id = m.post_id WHERE p.post_type NOT IN ('reply', 'retweet', 'superseded')",
        [],
        |r| r.get(0),
    )?;
    c.media_cached = conn.query_row(
        "SELECT COUNT(*) FROM twitter_media WHERE cached_file IS NOT NULL",
        [],
        |r| r.get(0),
    )?;
    c.oldest_post_at = conn
        .query_row(
            "SELECT MIN(created_at) FROM twitter_posts WHERE post_type NOT IN ('reply', 'retweet', 'superseded')",
            [],
            |r| r.get(0),
        )
        .optional()?
        .flatten();
    c.newest_post_at = conn
        .query_row(
            "SELECT MAX(created_at) FROM twitter_posts WHERE post_type NOT IN ('reply', 'retweet', 'superseded')",
            [],
            |r| r.get(0),
        )
        .optional()?
        .flatten();
    Ok(c)
}

/// Lowest stored post id across every type (replies included): the backfill cursor.
pub fn min_post_id(conn: &Connection) -> rusqlite::Result<Option<String>> {
    let mut stmt = conn.prepare("SELECT id FROM twitter_posts")?;
    let ids = stmt.query_map([], |r| r.get::<_, String>(0))?;
    let mut min: Option<String> = None;
    for id in ids {
        let id = id?;
        min = match min {
            None => Some(id),
            Some(cur) => Some(if super::super::super::ids::id_lt(&id, &cur) { id } else { cur }),
        };
    }
    Ok(min)
}

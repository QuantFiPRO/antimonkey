use super::*;
use super::super::db::{MediaRecord, PostRecord};

/// First non-media, non-article URL entity: what a "link post" points at.
fn link_meta(tweet: &Value) -> Option<(String, Option<String>, Option<String>, Option<String>, Option<String>)> {
    let urls = tweet.pointer("/entities/urls")?.as_array()?;
    for u in urls {
        if u.get("media_key").is_some() {
            continue;
        }
        let expanded = s(u, "unwound_url").or_else(|| s(u, "expanded_url")).or_else(|| s(u, "url"))?;
        if is_article_link(&expanded) {
            continue;
        }
        // Links to the author's own status pages are self-references, not link posts.
        let lower = expanded.to_lowercase();
        if (lower.contains("x.com/") || lower.contains("twitter.com/")) && lower.contains("/status/") {
            continue;
        }
        let image = u
            .get("images")
            .and_then(Value::as_array)
            .and_then(|imgs| {
                imgs.iter()
                    .max_by_key(|img| i(img, "width").unwrap_or(0))
                    .and_then(|img| s(img, "url"))
            });
        return Some((expanded, s(u, "display_url"), s(u, "title"), s(u, "description"), image));
    }
    None
}

pub fn parse_tweet(tweet: &Value, inc: &Includes<'_>, username: &str) -> (PostRecord, Vec<MediaRecord>) {
    let id = s(tweet, "id").unwrap_or_default();
    let ptype = post_type(tweet);
    let refs = referenced(tweet);
    let metrics = tweet.get("public_metrics").cloned();

    let quoted_post_id = refs.iter().find(|(t, _)| t == "quoted").map(|(_, id)| id.clone());
    let quoted_json = quoted_post_id.as_ref().and_then(|qid| inc.tweets.get(qid)).map(|qt| {
        let author_id = s(qt, "author_id").unwrap_or_default();
        let user = inc.users.get(&author_id);
        json!({
            "id": s(qt, "id"),
            "text": qt.get("note_tweet").and_then(|n| n.get("text")).and_then(Value::as_str).map(|x| x.to_string()).or_else(|| s(qt, "text")),
            "created_at": s(qt, "created_at"),
            "author_id": author_id,
            "author_username": user.and_then(|u| s(u, "username")),
            "author_name": user.and_then(|u| s(u, "name")),
        })
        .to_string()
    });

    let article = tweet.get("article").filter(|a| a.is_object());
    let article_title = article.and_then(|a| s(a, "title")).or_else(|| {
        if ptype == TYPE_ARTICLE {
            // Fall back to the first line of the post text as the title.
            s(tweet, "text").map(|t| t.lines().next().unwrap_or("").trim().to_string()).filter(|t| !t.is_empty())
        } else {
            None
        }
    });
    let article_url = if ptype == TYPE_ARTICLE {
        article_link(tweet).or_else(|| Some(format!("https://x.com/{username}/status/{id}")))
    } else {
        None
    };

    let link = link_meta(tweet);
    let media_keys: Vec<String> = tweet
        .pointer("/attachments/media_keys")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(|k| k.as_str().map(|x| x.to_string())).collect())
        .unwrap_or_default();

    let post = PostRecord {
        id: id.clone(),
        author_id: s(tweet, "author_id").unwrap_or_default(),
        text: s(tweet, "text").unwrap_or_default(),
        full_text: tweet.get("note_tweet").and_then(|n| n.get("text")).and_then(Value::as_str).map(|x| x.to_string()),
        created_at: s(tweet, "created_at").unwrap_or_default(),
        post_type: ptype.to_string(),
        conversation_id: s(tweet, "conversation_id"),
        in_reply_to_user_id: s(tweet, "in_reply_to_user_id"),
        referenced_tweets: tweet.get("referenced_tweets").map(|r| r.to_string()),
        quoted_post_id,
        quoted_json,
        url: format!("https://x.com/{username}/status/{id}"),
        lang: s(tweet, "lang"),
        possibly_sensitive: tweet.get("possibly_sensitive").and_then(Value::as_bool).unwrap_or(false),
        media_keys: media_keys.clone(),
        // Long posts carry the entities for their full text under note_tweet;
        // the top-level block only covers the truncated 280-char preview.
        entities: tweet
            .pointer("/note_tweet/entities")
            .filter(|e| e.is_object())
            .or_else(|| tweet.get("entities"))
            .map(|e| e.to_string()),
        link_url: link.as_ref().map(|l| l.0.clone()),
        link_display: link.as_ref().and_then(|l| l.1.clone()),
        link_title: link.as_ref().and_then(|l| l.2.clone()),
        link_description: link.as_ref().and_then(|l| l.3.clone()),
        link_image_url: link.as_ref().and_then(|l| l.4.clone()),
        article_title,
        article_url,
        article_json: article.map(|a| a.to_string()),
        metrics_json: metrics.as_ref().map(|m| m.to_string()),
        like_count: metrics.as_ref().and_then(|m| i(m, "like_count")),
        retweet_count: metrics.as_ref().and_then(|m| i(m, "retweet_count")),
        reply_count: metrics.as_ref().and_then(|m| i(m, "reply_count")),
        quote_count: metrics.as_ref().and_then(|m| i(m, "quote_count")),
        impression_count: metrics.as_ref().and_then(|m| i(m, "impression_count")),
        bookmark_count: metrics.as_ref().and_then(|m| i(m, "bookmark_count")),
        raw_json: tweet.to_string(),
    };

    let mut media = Vec::new();
    for (position, key) in media_keys.iter().enumerate() {
        // A media key with no `includes.media` entry is X's "media unavailable"
        // case; we still record the key so the post is known to have had media.
        let m = inc.media.get(key).copied().unwrap_or(&Value::Null);
        let best = best_video_variant(m);
        media.push(MediaRecord {
            media_key: key.clone(),
            post_id: id.clone(),
            position: position as i64,
            media_type: s(m, "type").unwrap_or_else(|| "unknown".to_string()),
            url: s(m, "url"),
            preview_image_url: s(m, "preview_image_url"),
            width: i(m, "width"),
            height: i(m, "height"),
            duration_ms: i(m, "duration_ms"),
            alt_text: s(m, "alt_text"),
            variants_json: m.get("variants").map(|v| v.to_string()),
            best_video_url: best.as_ref().map(|b| b.0.clone()),
            best_video_bitrate: best.as_ref().map(|b| b.1),
            best_video_content_type: best.as_ref().map(|b| b.2.clone()),
            metrics_json: m.get("public_metrics").map(|v| v.to_string()),
            raw_json: if m.is_null() { json!({ "media_key": key, "unavailable": true }).to_string() } else { m.to_string() },
        });
    }
    (post, media)
}

pub fn parse_page(json: &Value, username: &str) -> Vec<(PostRecord, Vec<MediaRecord>)> {
    let inc = Includes::from_response(json);
    json.get("data")
        .and_then(Value::as_array)
        .map(|arr| arr.iter().map(|t| parse_tweet(t, &inc, username)).collect())
        .unwrap_or_default()
}

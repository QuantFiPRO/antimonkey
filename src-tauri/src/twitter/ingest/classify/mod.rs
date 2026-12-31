//! Turns one X API v2 timeline response into storable rows. Pure functions, so
//! the post-type rules (what counts as a reply, quote, article) are unit-tested
//! without touching the network.

use super::db::{TYPE_ARTICLE, TYPE_POST, TYPE_QUOTE, TYPE_REPLY, TYPE_RETWEET, TYPE_SUPERSEDED};
use serde_json::{json, Value};
use std::collections::HashMap;

/// The `includes` block of a response, indexed for lookup.
#[derive(Default)]
pub struct Includes<'a> {
    pub media: HashMap<String, &'a Value>,
    pub tweets: HashMap<String, &'a Value>,
    pub users: HashMap<String, &'a Value>,
}

impl<'a> Includes<'a> {
    pub fn from_response(json: &'a Value) -> Includes<'a> {
        let mut inc = Includes::default();
        if let Some(list) = json.pointer("/includes/media").and_then(Value::as_array) {
            for m in list {
                if let Some(k) = m.get("media_key").and_then(Value::as_str) {
                    inc.media.insert(k.to_string(), m);
                }
            }
        }
        if let Some(list) = json.pointer("/includes/tweets").and_then(Value::as_array) {
            for t in list {
                if let Some(id) = t.get("id").and_then(Value::as_str) {
                    inc.tweets.insert(id.to_string(), t);
                }
            }
        }
        if let Some(list) = json.pointer("/includes/users").and_then(Value::as_array) {
            for u in list {
                if let Some(id) = u.get("id").and_then(Value::as_str) {
                    inc.users.insert(id.to_string(), u);
                }
            }
        }
        inc
    }
}

fn s(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(Value::as_str).map(|x| x.to_string())
}

fn i(v: &Value, key: &str) -> Option<i64> {
    v.get(key).and_then(Value::as_i64)
}

fn referenced(tweet: &Value) -> Vec<(String, String)> {
    tweet
        .get("referenced_tweets")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|r| Some((s(r, "type")?, s(r, "id")?)))
                .collect()
        })
        .unwrap_or_default()
}

pub fn is_article_link(url: &str) -> bool {
    let l = url.to_lowercase();
    (l.contains("x.com/i/article/") || l.contains("twitter.com/i/article/"))
        || l.contains("x.com/i/articles/")
}

fn article_link(tweet: &Value) -> Option<String> {
    let urls = tweet.pointer("/entities/urls")?.as_array()?;
    for u in urls {
        for key in ["unwound_url", "expanded_url", "url"] {
            if let Some(link) = s(u, key) {
                if is_article_link(&link) {
                    return Some(link);
                }
            }
        }
    }
    None
}

/// True when X's `conversation_id` names a different post than this one: the
/// post lives inside a thread someone (possibly the author) started earlier.
/// X drops `referenced_tweets` / `in_reply_to_user_id` from a reply whose parent
/// is no longer visible to the app, so this is the reply signal that survives.
pub fn in_foreign_conversation(tweet: &Value) -> bool {
    match (s(tweet, "conversation_id"), s(tweet, "id")) {
        (Some(conv), Some(id)) => !conv.is_empty() && !id.is_empty() && conv != id,
        _ => false,
    }
}

/// True when this id is an earlier version of an edited post: X lists every
/// version in `edit_history_tweet_ids`, latest last. The timeline only ever
/// returns the latest version, but recent search returns the old ones too.
pub fn is_superseded_edit(tweet: &Value) -> bool {
    let Some(id) = s(tweet, "id") else { return false };
    tweet
        .get("edit_history_tweet_ids")
        .and_then(Value::as_array)
        .and_then(|h| h.last())
        .and_then(Value::as_str)
        .map(|last| !last.is_empty() && last != id)
        .unwrap_or(false)
}

/// Superseded edits and retweets are stored but hidden; reply beats everything
/// else (it is excluded from the calendar even when it also quotes or links an
/// article); article beats quote. Only X's relationship metadata decides;
/// leading "@" text never does.
pub fn post_type(tweet: &Value) -> &'static str {
    if is_superseded_edit(tweet) {
        return TYPE_SUPERSEDED;
    }
    let refs = referenced(tweet);
    if refs.iter().any(|(t, _)| t == "retweeted") {
        return TYPE_RETWEET;
    }
    let in_reply = tweet.get("in_reply_to_user_id").and_then(Value::as_str).map(|x| !x.is_empty()).unwrap_or(false);
    if in_reply || refs.iter().any(|(t, _)| t == "replied_to") || in_foreign_conversation(tweet) {
        return TYPE_REPLY;
    }
    if tweet.get("article").map(|a| a.is_object()).unwrap_or(false) || article_link(tweet).is_some() {
        return TYPE_ARTICLE;
    }
    if refs.iter().any(|(t, _)| t == "quoted") {
        return TYPE_QUOTE;
    }
    TYPE_POST
}

/// Highest-bitrate mp4 variant of a video/gif: (url, bit_rate, content_type).
pub fn best_video_variant(media: &Value) -> Option<(String, i64, String)> {
    let variants = media.get("variants")?.as_array()?;
    let mut best: Option<(String, i64, String)> = None;
    for v in variants {
        let ct = s(v, "content_type").unwrap_or_default();
        let url = match s(v, "url") {
            Some(u) => u,
            None => continue,
        };
        let br = i(v, "bit_rate").unwrap_or(-1);
        let is_mp4 = ct == "video/mp4";
        match &best {
            None => best = Some((url, br, ct)),
            Some((_, cur_br, cur_ct)) => {
                let cur_mp4 = cur_ct == "video/mp4";
                if (is_mp4 && !cur_mp4) || (is_mp4 == cur_mp4 && br > *cur_br) {
                    best = Some((url, br, ct));
                }
            }
        }
    }
    best
}

mod payload;
pub use payload::parse_page;

#[cfg(test)]
mod tests;

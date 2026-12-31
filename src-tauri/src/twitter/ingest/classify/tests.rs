use super::payload::parse_tweet;
use super::*;

fn tweet(extra: Value) -> Value {
    let mut base = json!({
        "id": "1700000000000000001",
        "author_id": "42",
        "text": "hello world https://t.co/abc",
        "created_at": "2026-09-01T14:30:00.000Z",
        "conversation_id": "1700000000000000001",
        "public_metrics": {"like_count": 3, "retweet_count": 1, "reply_count": 0, "quote_count": 0, "impression_count": 120, "bookmark_count": 2},
        "lang": "en"
    });
    if let (Some(b), Some(e)) = (base.as_object_mut(), extra.as_object()) {
        for (k, v) in e {
            b.insert(k.clone(), v.clone());
        }
    }
    base
}

#[test]
fn plain_post_with_photo() {
    let page = json!({
        "data": [tweet(json!({"attachments": {"media_keys": ["3_1"]}, "entities": {"urls": [{"url": "https://t.co/abc", "expanded_url": "https://twitter.com/u/status/1700000000000000001/photo/1", "media_key": "3_1"}]}}))],
        "includes": {"media": [{"media_key": "3_1", "type": "photo", "url": "https://pbs.twimg.com/media/abc.jpg", "width": 1200, "height": 800}]},
        "meta": {"result_count": 1}
    });
    let rows = parse_page(&page, "someone");
    assert_eq!(rows.len(), 1);
    let (p, m) = &rows[0];
    assert_eq!(p.post_type, TYPE_POST);
    assert_eq!(p.url, "https://x.com/someone/status/1700000000000000001");
    assert_eq!(p.like_count, Some(3));
    assert_eq!(p.media_keys, vec!["3_1".to_string()]);
    assert!(p.link_url.is_none(), "media t.co links are not link posts");
    assert_eq!(m.len(), 1);
    assert_eq!(m[0].media_type, "photo");
    assert_eq!(m[0].url.as_deref(), Some("https://pbs.twimg.com/media/abc.jpg"));
    assert_eq!(m[0].width, Some(1200));
}

#[test]
fn replies_are_flagged_even_when_they_quote() {
    let t = tweet(json!({"in_reply_to_user_id": "7", "referenced_tweets": [{"type": "replied_to", "id": "1"}, {"type": "quoted", "id": "2"}]}));
    assert_eq!(post_type(&t), TYPE_REPLY);
    let t2 = tweet(json!({"referenced_tweets": [{"type": "replied_to", "id": "1"}]}));
    assert_eq!(post_type(&t2), TYPE_REPLY, "self-thread continuations are replies too");
}

#[test]
fn thread_membership_is_a_reply_even_without_referenced_tweets() {
    // X omits `referenced_tweets` / `in_reply_to_user_id` when the parent is no
    // longer visible to the app, but `conversation_id` still names the thread.
    let orphan = tweet(json!({"conversation_id": "1600000000000000000", "text": "@someone 5.14 lookin surgical"}));
    assert_eq!(post_type(&orphan), TYPE_REPLY);
    let mut own_thread = tweet(json!({"conversation_id": "1700000000000000001"}));
    assert_eq!(post_type(&own_thread), TYPE_POST, "a post that starts its own conversation is standalone");
    own_thread["referenced_tweets"] = json!([{"type": "quoted", "id": "5"}]);
    assert_eq!(post_type(&own_thread), TYPE_QUOTE, "a quote starts its own conversation too");
    let no_conv = tweet(json!({"conversation_id": Value::Null}));
    assert_eq!(post_type(&no_conv), TYPE_POST, "missing conversation_id is not evidence of a reply");
    let leading_mention = tweet(json!({"conversation_id": "1700000000000000001", "text": "@friend thanks for the shoutout"}));
    assert_eq!(post_type(&leading_mention), TYPE_POST, "text starting with @ is not a reply by itself");
}

#[test]
fn earlier_versions_of_an_edited_post_are_superseded() {
    let old_version = tweet(json!({"edit_history_tweet_ids": ["1700000000000000001", "1700000000000000009"]}));
    assert_eq!(post_type(&old_version), TYPE_SUPERSEDED);
    let latest = tweet(json!({"id": "1700000000000000009", "conversation_id": "1700000000000000009", "edit_history_tweet_ids": ["1700000000000000001", "1700000000000000009"]}));
    assert_eq!(post_type(&latest), TYPE_POST);
    let unedited = tweet(json!({"edit_history_tweet_ids": ["1700000000000000001"]}));
    assert_eq!(post_type(&unedited), TYPE_POST);
    assert_eq!(post_type(&tweet(json!({"edit_history_tweet_ids": []}))), TYPE_POST);
}

#[test]
fn retweets_quotes_and_articles() {
    assert_eq!(post_type(&tweet(json!({"referenced_tweets": [{"type": "retweeted", "id": "1"}]}))), TYPE_RETWEET);
    assert_eq!(post_type(&tweet(json!({"referenced_tweets": [{"type": "quoted", "id": "1"}]}))), TYPE_QUOTE);
    assert_eq!(post_type(&tweet(json!({"article": {"title": "Deep dive"}}))), TYPE_ARTICLE);
    let via_link = tweet(json!({"entities": {"urls": [{"url": "https://t.co/x", "expanded_url": "https://x.com/i/article/1700000000000000999"}]}}));
    assert_eq!(post_type(&via_link), TYPE_ARTICLE);
    let (p, _) = parse_tweet(&via_link, &Includes::default(), "someone");
    assert_eq!(p.article_url.as_deref(), Some("https://x.com/i/article/1700000000000000999"));
    assert_eq!(p.article_title.as_deref(), Some("hello world https://t.co/abc"));
    assert!(p.link_url.is_none(), "article links are not generic link posts");
}

#[test]
fn quote_carries_the_quoted_tweet_from_includes() {
    let page = json!({
        "data": [tweet(json!({"referenced_tweets": [{"type": "quoted", "id": "99"}]}))],
        "includes": {
            "tweets": [{"id": "99", "author_id": "5", "text": "original", "created_at": "2026-08-01T00:00:00.000Z"}],
            "users": [{"id": "5", "username": "other", "name": "Other Person"}]
        }
    });
    let rows = parse_page(&page, "someone");
    let (p, _) = &rows[0];
    assert_eq!(p.post_type, TYPE_QUOTE);
    assert_eq!(p.quoted_post_id.as_deref(), Some("99"));
    let q: Value = serde_json::from_str(p.quoted_json.as_deref().unwrap()).unwrap();
    assert_eq!(q["author_username"], "other");
    assert_eq!(q["text"], "original");
}

#[test]
fn link_post_metadata_and_note_tweet() {
    let t = tweet(json!({
        "note_tweet": {"text": "the full long text"},
        "entities": {"urls": [{"url": "https://t.co/l", "expanded_url": "https://example.com/a?b=1", "unwound_url": "https://example.com/a", "display_url": "example.com/a", "title": "Example", "description": "Desc", "images": [{"url": "https://pbs.twimg.com/card/small.jpg", "width": 150}, {"url": "https://pbs.twimg.com/card/big.jpg", "width": 800}]}]}
    }));
    let (p, _) = parse_tweet(&t, &Includes::default(), "someone");
    assert_eq!(p.post_type, TYPE_POST);
    assert_eq!(p.full_text.as_deref(), Some("the full long text"));
    assert_eq!(p.link_url.as_deref(), Some("https://example.com/a"));
    assert_eq!(p.link_title.as_deref(), Some("Example"));
    assert_eq!(p.link_image_url.as_deref(), Some("https://pbs.twimg.com/card/big.jpg"));
}

#[test]
fn picks_highest_bitrate_mp4() {
    let m = json!({"variants": [
        {"content_type": "application/x-mpegURL", "url": "https://v/pl.m3u8"},
        {"content_type": "video/mp4", "bit_rate": 832000, "url": "https://v/832.mp4"},
        {"content_type": "video/mp4", "bit_rate": 2176000, "url": "https://v/2176.mp4"}
    ]});
    let best = best_video_variant(&m).unwrap();
    assert_eq!(best.0, "https://v/2176.mp4");
    assert_eq!(best.1, 2_176_000);
}

#[test]
fn missing_media_include_still_records_the_key() {
    let page = json!({"data": [tweet(json!({"attachments": {"media_keys": ["3_gone"]}}))]});
    let rows = parse_page(&page, "someone");
    let (_, m) = &rows[0];
    assert_eq!(m.len(), 1);
    assert_eq!(m[0].media_type, "unknown");
    assert!(m[0].url.is_none());
}

use super::client::urlencode;
use super::*;

#[test]
fn maps_statuses_to_kinds() {
    let rate = RateInfo { limit: Some(5), remaining: Some(0), reset_at: Some(1_800_000_000) };
    assert_eq!(map_error(401, "{}", &rate).kind(), "auth_error");
    assert_eq!(map_error(403, r#"{"title":"Forbidden"}"#, &rate).kind(), "forbidden");
    assert_eq!(
        map_error(403, r#"{"title":"UsageCapExceeded","detail":"Usage cap exceeded: Monthly product cap"}"#, &rate).kind(),
        "usage_cap"
    );
    assert_eq!(
        map_error(429, r#"{"title":"UsageCapExceeded","detail":"Usage cap exceeded"}"#, &rate).kind(),
        "usage_cap"
    );
    match map_error(429, r#"{"title":"Too Many Requests"}"#, &rate) {
        XError::RateLimited { reset_at, .. } => assert_eq!(reset_at, Some(1_800_000_000)),
        other => panic!("expected rate limit, got {other:?}"),
    }
    assert_eq!(map_error(402, "", &rate).kind(), "usage_cap");
    assert_eq!(map_error(500, "boom", &rate).kind(), "http_error");
}

#[test]
fn detects_unsupported_tweet_field() {
    let body = r#"{"errors":[{"parameters":{"tweet.fields":["article"]},"message":"The `tweet.fields` query parameter value [article] is not one of [attachments,author_id,text]"}],"title":"Invalid Request","detail":"One or more parameters to your request was invalid."}"#;
    assert_eq!(unsupported_field(body, OPTIONAL_TWEET_FIELDS).as_deref(), Some("article"));
    assert_eq!(unsupported_field(r#"{"title":"Invalid Request","detail":"since_id is malformed"}"#, OPTIONAL_TWEET_FIELDS), None);
}

#[test]
fn error_message_prefers_structured_fields() {
    let body = r#"{"title":"Unauthorized","detail":"Unauthorized","type":"about:blank","status":401}"#;
    assert_eq!(error_message(body), "Unauthorized: Unauthorized");
    assert_eq!(error_message("plain text"), "plain text");
}

#[test]
fn user_info_reads_public_metrics_and_keeps_raw() {
    let data = serde_json::json!({
        "id": "1976994043734507522", "username": "USAC_Bull", "name": "Montana Magnet",
        "profile_image_url": "https://pbs.twimg.com/profile_images/1/x_normal.jpg",
        "description": "antimony",
        "public_metrics": {"followers_count": 1234, "following_count": 56, "tweet_count": 2700, "listed_count": 3, "like_count": 9}
    });
    let u = user_info_from(&data, "fallback", "1976994043734507522".into());
    assert_eq!(u.username, "USAC_Bull");
    assert_eq!(u.followers_count, Some(1234));
    assert_eq!(u.following_count, Some(56));
    assert_eq!(u.tweet_count, Some(2700));
    assert_eq!(u.listed_count, Some(3));
    assert_eq!(u.description.as_deref(), Some("antimony"));
    assert_eq!(u.raw["public_metrics"]["like_count"], 9);
    let bare = user_info_from(&serde_json::json!({}), "fallback", "1".into());
    assert_eq!(bare.username, "fallback");
    assert_eq!(bare.followers_count, None);
}

#[test]
fn urlencodes_reserved_chars() {
    assert_eq!(urlencode("a b+c/d"), "a%20b%2Bc%2Fd");
    assert_eq!(urlencode("safe-_.~"), "safe-_.~");
}

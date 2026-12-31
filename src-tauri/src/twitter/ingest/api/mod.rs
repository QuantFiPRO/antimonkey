//! Thin X API v2 client (app-only bearer auth). Every response carries the
//! rate-limit headers so the sync engine can wait for the reset instead of
//! burning paid calls into a 429.

use serde::Serialize;
use serde_json::Value;

pub const API_BASE: &str = "https://api.x.com/2";
pub const OAUTH2_TOKEN_URL: &str = "https://api.x.com/oauth2/token";

/// Fields every tier knows. `note_tweet` (long posts) and `article` (X Articles)
/// are requested on top and dropped one at a time if the API rejects them.
pub const BASE_TWEET_FIELDS: &[&str] = &[
    "attachments",
    "author_id",
    "conversation_id",
    "created_at",
    "entities",
    "id",
    "in_reply_to_user_id",
    "lang",
    "possibly_sensitive",
    "public_metrics",
    "referenced_tweets",
    "text",
];
pub const OPTIONAL_TWEET_FIELDS: &[&str] = &["note_tweet", "article"];
pub const MEDIA_FIELDS: &str =
    "media_key,type,url,preview_image_url,width,height,duration_ms,alt_text,variants,public_metrics";
pub const EXPANSIONS: &str = "attachments.media_keys,referenced_tweets.id,referenced_tweets.id.author_id";
/// `public_metrics` is what the account snapshots record (followers / following /
/// posts / listed); the rest feeds the analytics header.
pub const USER_FIELDS: &str = "id,name,username,profile_image_url,description,created_at,public_metrics";
/// Recent search: `from:` + the exclusions the calendar never shows.
pub const SEARCH_RECENT_PATH: &str = "/tweets/search/recent";

#[derive(Debug, Clone)]
pub enum XError {
    NotConfigured(String),
    Auth(String),
    Forbidden(String),
    UsageCap(String),
    RateLimited { reset_at: Option<i64>, message: String },
    BadRequest(String),
    NotFound(String),
    Network(String),
    Http { status: u16, body: String },
}

impl XError {
    pub fn kind(&self) -> &'static str {
        match self {
            XError::NotConfigured(_) => "not_configured",
            XError::Auth(_) => "auth_error",
            XError::Forbidden(_) => "forbidden",
            XError::UsageCap(_) => "usage_cap",
            XError::RateLimited { .. } => "rate_limited",
            XError::BadRequest(_) => "bad_request",
            XError::NotFound(_) => "not_found",
            XError::Network(_) => "network",
            XError::Http { .. } => "http_error",
        }
    }

    pub fn message(&self) -> String {
        match self {
            XError::NotConfigured(m)
            | XError::Auth(m)
            | XError::Forbidden(m)
            | XError::UsageCap(m)
            | XError::BadRequest(m)
            | XError::NotFound(m)
            | XError::Network(m) => m.clone(),
            XError::RateLimited { message, .. } => message.clone(),
            XError::Http { status, body } => format!("HTTP {status}: {}", trim_body(body)),
        }
    }
}

impl std::fmt::Display for XError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{} ({})", self.message(), self.kind())
    }
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct RateInfo {
    pub limit: Option<i64>,
    pub remaining: Option<i64>,
    /// Unix seconds when the window resets.
    pub reset_at: Option<i64>,
}

#[derive(Debug)]
pub struct ApiResponse {
    pub status: u16,
    pub json: Value,
    pub rate: RateInfo,
}

#[derive(Debug, Clone, Serialize)]
pub struct UserInfo {
    pub id: String,
    pub username: String,
    pub name: String,
    pub profile_image_url: Option<String>,
    pub description: Option<String>,
    pub followers_count: Option<i64>,
    pub following_count: Option<i64>,
    pub tweet_count: Option<i64>,
    pub listed_count: Option<i64>,
    /// The `data` object verbatim, kept with every snapshot.
    pub raw: Value,
}

#[derive(Debug, Clone)]
pub struct TimelineParams {
    pub max_results: u32,
    /// Comma list for the `exclude` parameter: "retweets" or "replies,retweets".
    pub exclude: String,
    pub since_id: Option<String>,
    pub until_id: Option<String>,
    pub pagination_token: Option<String>,
    /// RFC 3339 bounds for a targeted repair of one window; unused by sync.
    pub start_time: Option<String>,
    pub end_time: Option<String>,
    pub tweet_fields: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct SearchParams {
    pub query: String,
    pub max_results: u32,
    pub start_time: Option<String>,
    pub end_time: Option<String>,
    pub next_token: Option<String>,
    pub tweet_fields: Vec<String>,
}

/// Builds the profile record from a `/users/...` `data` object.
pub fn user_info_from(data: &Value, fallback_username: &str, id: String) -> UserInfo {
    let m = data.get("public_metrics");
    let metric = |k: &str| m.and_then(|m| m.get(k)).and_then(Value::as_i64);
    UserInfo {
        id,
        username: data.get("username").and_then(Value::as_str).unwrap_or(fallback_username).to_string(),
        name: data.get("name").and_then(Value::as_str).unwrap_or_default().to_string(),
        profile_image_url: data.get("profile_image_url").and_then(Value::as_str).map(|s| s.to_string()),
        description: data.get("description").and_then(Value::as_str).map(|s| s.to_string()),
        followers_count: metric("followers_count"),
        following_count: metric("following_count"),
        tweet_count: metric("tweet_count"),
        listed_count: metric("listed_count"),
        raw: data.clone(),
    }
}

pub fn trim_body(body: &str) -> String {
    let t = body.trim();
    if t.chars().count() > 300 {
        let cut: String = t.chars().take(300).collect();
        format!("{cut}…")
    } else {
        t.to_string()
    }
}

/// Best human-readable message out of an X error body.
pub fn error_message(body: &str) -> String {
    if let Ok(v) = serde_json::from_str::<Value>(body) {
        let detail = v.get("detail").and_then(Value::as_str);
        let title = v.get("title").and_then(Value::as_str);
        let first = v
            .get("errors")
            .and_then(Value::as_array)
            .and_then(|a| a.first())
            .and_then(|e| e.get("message").or_else(|| e.get("detail")))
            .and_then(Value::as_str);
        let parts: Vec<&str> = [title, detail, first].into_iter().flatten().collect();
        if !parts.is_empty() {
            return parts.join(": ");
        }
    }
    trim_body(body)
}

pub fn map_error(status: u16, body: &str, rate: &RateInfo) -> XError {
    let lower = body.to_lowercase();
    let msg = error_message(body);
    let capped = lower.contains("usagecapexceeded")
        || lower.contains("usage cap")
        || lower.contains("credit")
        || lower.contains("billing")
        || lower.contains("client-not-enrolled")
        || lower.contains("not enrolled");
    match status {
        401 => XError::Auth(format!("X rejected the credentials (401). {msg}")),
        402 => XError::UsageCap(format!("X billing/usage error (402). {msg}")),
        403 if capped => XError::UsageCap(format!("X usage cap or billing block (403). {msg}")),
        403 => XError::Forbidden(format!("X refused the request (403); check the app's access tier. {msg}")),
        404 => XError::NotFound(msg),
        429 if capped => XError::UsageCap(format!("X usage cap reached (429). {msg}")),
        429 => XError::RateLimited { reset_at: rate.reset_at, message: format!("Rate limited (429). {msg}") },
        400 => XError::BadRequest(msg),
        _ => XError::Http { status, body: body.to_string() },
    }
}

/// The 400 X returns for a `tweet.fields` value the tier does not know, e.g.
/// "The `tweet.fields` query parameter value [article] is not one of [...]".
/// Returns the offending field when it is one of `candidates`.
pub fn unsupported_field(body: &str, candidates: &[&str]) -> Option<String> {
    let lower = body.to_lowercase();
    if !(lower.contains("not one of") || lower.contains("invalid") || lower.contains("not a valid")) {
        return None;
    }
    for c in candidates {
        let needle_a = format!("[{c}]");
        let needle_b = format!("\"{c}\"");
        let needle_c = format!("value [{c}");
        if lower.contains(&needle_a) || lower.contains(&needle_b) || lower.contains(&needle_c) {
            return Some((*c).to_string());
        }
    }
    None
}

mod client;
pub use client::XClient;

#[cfg(test)]
mod tests;

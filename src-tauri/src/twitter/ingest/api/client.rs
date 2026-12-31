use super::*;
use base64::Engine as _;
use std::time::Duration;

fn header_i64(headers: &reqwest::header::HeaderMap, name: &str) -> Option<i64> {
    headers.get(name).and_then(|v| v.to_str().ok()).and_then(|s| s.trim().parse::<i64>().ok())
}

pub struct XClient {
    http: reqwest::Client,
    bearer: String,
}

impl XClient {
    pub fn new(bearer: String) -> Result<Self, XError> {
        let http = reqwest::Client::builder()
            .user_agent("Antimonkey/0.1 (+local desktop; twitter calendar)")
            .timeout(Duration::from_secs(40))
            .build()
            .map_err(|e| XError::Network(format!("HTTP client init failed: {e}")))?;
        Ok(Self { http, bearer })
    }

    /// OAuth 2.0 app-only: exchanges the consumer key/secret for a bearer token.
    /// Used only when `X_API_BEARER_TOKEN` is blank or rejected.
    pub async fn mint_bearer(consumer_key: &str, consumer_secret: &str) -> Result<String, XError> {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(30))
            .build()
            .map_err(|e| XError::Network(format!("HTTP client init failed: {e}")))?;
        let pair = format!("{}:{}", urlencode(consumer_key), urlencode(consumer_secret));
        let basic = base64::engine::general_purpose::STANDARD.encode(pair.as_bytes());
        let res = http
            .post(OAUTH2_TOKEN_URL)
            .header("Authorization", format!("Basic {basic}"))
            .header("Content-Type", "application/x-www-form-urlencoded;charset=UTF-8")
            .body("grant_type=client_credentials")
            .send()
            .await
            .map_err(|e| XError::Network(format!("Token request failed: {e}")))?;
        let status = res.status().as_u16();
        let body = res.text().await.unwrap_or_default();
        if status != 200 {
            return Err(match status {
                403 | 401 => XError::Auth(format!("Could not mint a bearer token ({status}). {}", error_message(&body))),
                _ => map_error(status, &body, &RateInfo::default()),
            });
        }
        let v: Value = serde_json::from_str(&body).map_err(|e| XError::Http { status, body: format!("bad token JSON: {e}") })?;
        v.get("access_token")
            .and_then(Value::as_str)
            .map(|s| s.to_string())
            .ok_or_else(|| XError::Auth("Token response had no access_token".into()))
    }

    pub async fn get(&self, path: &str, query: &[(&str, String)]) -> Result<ApiResponse, XError> {
        let url = format!("{API_BASE}{path}");
        let res = self
            .http
            .get(&url)
            .bearer_auth(&self.bearer)
            .query(query)
            .send()
            .await
            .map_err(|e| {
                if e.is_timeout() {
                    XError::Network(format!("Timed out talking to X: {e}"))
                } else if e.is_connect() {
                    XError::Network(format!("Could not reach X (offline?): {e}"))
                } else {
                    XError::Network(format!("Network error: {e}"))
                }
            })?;
        let status = res.status().as_u16();
        let headers = res.headers().clone();
        let rate = RateInfo {
            limit: header_i64(&headers, "x-rate-limit-limit"),
            remaining: header_i64(&headers, "x-rate-limit-remaining"),
            reset_at: header_i64(&headers, "x-rate-limit-reset"),
        };
        let body = res.text().await.map_err(|e| XError::Network(format!("Body read failed: {e}")))?;
        if !(200..300).contains(&status) {
            return Err(map_error(status, &body, &rate));
        }
        let json: Value = serde_json::from_str(&body).map_err(|e| XError::Http {
            status,
            body: format!("unparseable JSON from X: {e}: {}", trim_body(&body)),
        })?;
        Ok(ApiResponse { status, json, rate })
    }

    pub async fn lookup_user(&self, username: &str) -> Result<(UserInfo, RateInfo), XError> {
        let username = username.trim().trim_start_matches('@');
        let res = self
            .get(
                &format!("/users/by/username/{username}"),
                &[("user.fields", USER_FIELDS.to_string())],
            )
            .await?;
        let data = res.json.get("data").cloned().unwrap_or(Value::Null);
        if data.is_null() {
            let msg = res
                .json
                .get("errors")
                .and_then(Value::as_array)
                .and_then(|a| a.first())
                .and_then(|e| e.get("detail").or_else(|| e.get("title")))
                .and_then(Value::as_str)
                .unwrap_or("user not found")
                .to_string();
            return Err(XError::NotFound(format!("@{username}: {msg}")));
        }
        let id = data.get("id").and_then(Value::as_str).unwrap_or_default().to_string();
        if id.is_empty() {
            return Err(XError::Http { status: res.status, body: "user lookup returned no id".into() });
        }
        Ok((user_info_from(&data, username, id), res.rate))
    }

    /// GET /2/users/:id/tweets — the user timeline, newest first.
    pub async fn user_tweets(&self, user_id: &str, p: &TimelineParams) -> Result<ApiResponse, XError> {
        let mut q: Vec<(&str, String)> = vec![
            ("max_results", p.max_results.clamp(5, 100).to_string()),
            ("tweet.fields", p.tweet_fields.join(",")),
            ("expansions", EXPANSIONS.to_string()),
            ("media.fields", MEDIA_FIELDS.to_string()),
            ("user.fields", USER_FIELDS.to_string()),
        ];
        if !p.exclude.trim().is_empty() {
            q.push(("exclude", p.exclude.clone()));
        }
        if let Some(s) = &p.since_id {
            q.push(("since_id", s.clone()));
        }
        if let Some(u) = &p.until_id {
            q.push(("until_id", u.clone()));
        }
        if let Some(t) = &p.pagination_token {
            q.push(("pagination_token", t.clone()));
        }
        if let Some(t) = &p.start_time {
            q.push(("start_time", t.clone()));
        }
        if let Some(t) = &p.end_time {
            q.push(("end_time", t.clone()));
        }
        self.get(&format!("/users/{user_id}/tweets"), &q).await
    }

    /// GET /2/tweets/search/recent — only for a targeted repair, when the
    /// timeline endpoint returned nothing for a window the author posted in.
    /// Same fields/expansions as the timeline so `classify::parse_page` applies.
    pub async fn search_recent(&self, p: &SearchParams) -> Result<ApiResponse, XError> {
        let mut q: Vec<(&str, String)> = vec![
            ("query", p.query.clone()),
            ("max_results", p.max_results.clamp(10, 100).to_string()),
            ("tweet.fields", p.tweet_fields.join(",")),
            ("expansions", EXPANSIONS.to_string()),
            ("media.fields", MEDIA_FIELDS.to_string()),
            ("user.fields", USER_FIELDS.to_string()),
        ];
        if let Some(t) = &p.start_time {
            q.push(("start_time", t.clone()));
        }
        if let Some(t) = &p.end_time {
            q.push(("end_time", t.clone()));
        }
        if let Some(t) = &p.next_token {
            q.push(("next_token", t.clone()));
        }
        self.get(SEARCH_RECENT_PATH, &q).await
    }

    /// GET /2/tweets?ids=… — used for a single-post metrics refresh, which also
    /// tells us when a post has been deleted (it comes back under `errors`).
    pub async fn lookup_tweets(&self, ids: &[String], tweet_fields: &[String]) -> Result<ApiResponse, XError> {
        let q: Vec<(&str, String)> = vec![
            ("ids", ids.join(",")),
            ("tweet.fields", tweet_fields.join(",")),
            ("expansions", EXPANSIONS.to_string()),
            ("media.fields", MEDIA_FIELDS.to_string()),
            ("user.fields", USER_FIELDS.to_string()),
        ];
        self.get("/tweets", &q).await
    }
}

pub(super) fn urlencode(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(b as char),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

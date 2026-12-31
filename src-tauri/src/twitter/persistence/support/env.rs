//! X API credentials. Loaded on the Rust side only; the webview never sees them.
//!
//! Search order (later wins): repo `.env` (compile-time path, dev convenience),
//! `<app data dir>/.env` (portable install), then the process environment.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

pub const KEY_CONSUMER: &str = "X_API_CONSUMER_KEY";
pub const KEY_SECRET: &str = "X_API_SECRET_KEY";
pub const KEY_BEARER: &str = "X_API_BEARER_TOKEN";
/// Fedora collector: `user@host` for ssh and the remote deltas directory, or a
/// local folder holding a copy of the deltas (tests, synced folders).
pub const KEY_COLLECTOR_SSH: &str = "X_COLLECTOR_SSH";
pub const KEY_COLLECTOR_DIR: &str = "X_COLLECTOR_DIR";
pub const KEY_COLLECTOR_LOCAL_DIR: &str = "X_COLLECTOR_LOCAL_DIR";
/// Fedora collector: the remote interpreter + script to invoke for an on-demand
/// run, e.g. `/usr/bin/python3 /opt/antimonkey-collector/antimonkey_collector.py`.
/// Unset means "Collect now" is unavailable and the app only ever reads files.
pub const KEY_COLLECTOR_RUN: &str = "X_COLLECTOR_RUN";
/// Optional one-time historical follower backfill. This remains Rust-side and
/// is never returned across IPC.
pub const KEY_LUNARCRUSH: &str = "LUNARCRUSH_API_KEY";

#[derive(Clone, Debug, Default)]
pub struct Credentials {
    pub consumer_key: String,
    pub consumer_secret: String,
    pub bearer_token: String,
    pub collector_ssh: Option<String>,
    pub collector_dir: Option<String>,
    pub collector_local_dir: Option<String>,
    pub collector_run: Option<String>,
    pub lunarcrush_api_key: Option<String>,
    /// Human-readable list of where keys were found, for the status UI.
    pub sources: Vec<String>,
}

impl Credentials {
    pub fn has_bearer(&self) -> bool {
        !self.bearer_token.is_empty()
    }

    pub fn has_consumer_pair(&self) -> bool {
        !self.consumer_key.is_empty() && !self.consumer_secret.is_empty()
    }

    /// Anything we could authenticate with (bearer directly, or a pair to mint one).
    pub fn usable(&self) -> bool {
        self.has_bearer() || self.has_consumer_pair()
    }

    pub fn has_lunarcrush(&self) -> bool {
        self.lunarcrush_api_key.as_deref().is_some_and(|v| !v.is_empty())
    }
}

/// dotenv-style parser: `KEY=VALUE` per line, `#` comments, optional `export `,
/// optional single/double quotes, tolerant of CRLF and surrounding whitespace.
pub fn parse_dotenv(text: &str) -> HashMap<String, String> {
    let mut out = HashMap::new();
    for raw in text.lines() {
        let line = raw.trim_end_matches('\r').trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let line = line.strip_prefix("export ").unwrap_or(line);
        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        let key = key.trim();
        if key.is_empty() {
            continue;
        }
        let mut value = value.trim().to_string();
        if value.len() >= 2 {
            let first = value.as_bytes()[0];
            let last = value.as_bytes()[value.len() - 1];
            if (first == b'"' && last == b'"') || (first == b'\'' && last == b'\'') {
                value = value[1..value.len() - 1].to_string();
            }
        }
        out.insert(key.to_string(), value);
    }
    out
}

fn repo_env_path() -> PathBuf {
    // CARGO_MANIFEST_DIR is src-tauri; the app's .env sits one level up.
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join(".env")
}

pub fn load_credentials(data_dir: &Path) -> Credentials {
    let mut merged: HashMap<String, String> = HashMap::new();
    let mut sources: Vec<String> = Vec::new();

    let candidates = [
        ("repo .env", repo_env_path()),
        ("app-data .env", data_dir.join(".env")),
    ];
    for (label, path) in candidates {
        if let Ok(text) = std::fs::read_to_string(&path) {
            let parsed = parse_dotenv(&text);
            if parsed.keys().any(|k| k.starts_with("X_") || k == KEY_LUNARCRUSH) {
                sources.push(label.to_string());
            }
            merged.extend(parsed);
        }
    }

    let mut from_process = false;
    for key in [KEY_CONSUMER, KEY_SECRET, KEY_BEARER, KEY_COLLECTOR_SSH, KEY_COLLECTOR_DIR, KEY_COLLECTOR_LOCAL_DIR, KEY_LUNARCRUSH] {
        if let Ok(v) = std::env::var(key) {
            let v = v.trim().to_string();
            if !v.is_empty() {
                merged.insert(key.to_string(), v);
                from_process = true;
            }
        }
    }
    if from_process {
        sources.push("process env".to_string());
    }

    let get = |k: &str| merged.get(k).map(|v| v.trim().to_string()).unwrap_or_default();

    let opt = |k: &str| Some(get(k)).filter(|v| !v.is_empty());
    Credentials {
        consumer_key: get(KEY_CONSUMER),
        consumer_secret: get(KEY_SECRET),
        bearer_token: get(KEY_BEARER),
        collector_ssh: opt(KEY_COLLECTOR_SSH),
        collector_dir: opt(KEY_COLLECTOR_DIR),
        collector_local_dir: opt(KEY_COLLECTOR_LOCAL_DIR),
        collector_run: opt(KEY_COLLECTOR_RUN),
        lunarcrush_api_key: opt(KEY_LUNARCRUSH),
        sources,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_crlf_quotes_comments_and_export() {
        let text = "# comment\r\nX_API_CONSUMER_KEY=abc\r\nexport X_API_SECRET_KEY=\"s e c\"\r\nX_API_BEARER_TOKEN='tok=en'\r\n\r\nBROKEN LINE\r\nX_USERNAME = @Someone \r\n";
        let map = parse_dotenv(text);
        assert_eq!(map.get(KEY_CONSUMER).map(String::as_str), Some("abc"));
        assert_eq!(map.get(KEY_SECRET).map(String::as_str), Some("s e c"));
        assert_eq!(map.get(KEY_BEARER).map(String::as_str), Some("tok=en"));
        assert_eq!(map.get("X_USERNAME").map(String::as_str), Some("@Someone"));
        assert!(!map.contains_key("BROKEN LINE"));
    }

    #[test]
    fn empty_values_are_kept_as_empty() {
        let map = parse_dotenv("X_API_BEARER_TOKEN=\n");
        assert_eq!(map.get(KEY_BEARER).map(String::as_str), Some(""));
    }
}

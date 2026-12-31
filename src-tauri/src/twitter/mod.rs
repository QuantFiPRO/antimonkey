//! Twitter page backend: X API access, secrets, and the local SQLite store all
//! live on this side of the IPC bridge. The webview only ever receives rows.
//!
//! Layout: `env` (keys), `db` (schema + upserts), `api` (X v2 client),
//! `classify` (response -> rows), `sync` (engine), `media_cache` (optional local
//! files), `commands` (Tauri IPC surface).

#[path = "ingest/api/mod.rs"]
pub mod api;
#[path = "ingest/classify/mod.rs"]
pub mod classify;
#[path = "ingest/collector/mod.rs"]
pub mod collector;
#[path = "entry/commands/mod.rs"]
pub mod commands;
#[path = "persistence/db/mod.rs"]
pub mod db;
#[path = "persistence/support/env.rs"]
pub mod env;
#[path = "persistence/support/ids.rs"]
pub mod ids;
#[path = "persistence/support/lunar.rs"]
pub mod lunar;
#[path = "persistence/support/media_cache.rs"]
pub mod media_cache;
pub mod sync;

use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};
use tauri::{Emitter, Manager};

pub const APP_IDENTIFIER: &str = "app.antimonkey.desktop";
pub const HEADLESS_FLAG: &str = "--twitter-sync";
/// `antimonkey.exe --twitter-repair <start> <end> [timeline|search]`: one
/// targeted re-read of a time window (see `sync::repair_window`).
pub const REPAIR_FLAG: &str = "--twitter-repair";
/// `antimonkey.exe --twitter-reclassify`: opens the store (running any pending
/// migration), re-derives every `post_type` from `raw_json`, prints the counts.
/// Offline; costs nothing.
pub const RECLASSIFY_FLAG: &str = "--twitter-reclassify";
/// `antimonkey.exe --twitter-import`: pull the Fedora collector's deltas into the
/// store and exit. Free (SSH only), idempotent.
pub const IMPORT_FLAG: &str = "--twitter-import";
/// `antimonkey.exe --twitter-followers [handle]`: force the idempotent
/// LunarCrush follower-history backfill for one account, then exit.
pub const FOLLOWER_HISTORY_FLAG: &str = "--twitter-followers";
pub const DEFAULT_ACCOUNT_USERNAME: &str = "USAC_Bull";
pub const ACCOUNT_USERNAMES: [&str; 2] = [DEFAULT_ACCOUNT_USERNAME, "NYSE_UAMY"];

pub fn account_key(username: &str) -> String {
    username.trim().trim_start_matches('@').to_ascii_lowercase()
}

pub fn supported_account(username: Option<&str>) -> Option<&'static str> {
    let requested = username.unwrap_or(DEFAULT_ACCOUNT_USERNAME);
    ACCOUNT_USERNAMES
        .iter()
        .copied()
        .find(|candidate| candidate.eq_ignore_ascii_case(requested.trim().trim_start_matches('@')))
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct Progress {
    pub account: String,
    pub running: bool,
    pub phase: String,
    pub message: String,
    pub pages: i64,
    pub posts_read: i64,
    pub posts_new: i64,
    /// Unix seconds; set while parked on a rate-limit reset.
    pub waiting_until: Option<i64>,
    pub trigger: String,
    pub started_at: Option<String>,
}

type Notifier = Box<dyn Fn(&str, Value) + Send + Sync>;

pub struct TwitterCore {
    /// Tauri app-data root (holds the optional `.env` and the `twitter/` folder).
    pub app_data_dir: PathBuf,
    pub db_path: PathBuf,
    pub log_path: PathBuf,
    /// `<app cache>/twitter/media`
    pub cache_dir: PathBuf,
    pub account_username: String,
    pub db: Mutex<rusqlite::Connection>,
    pub running: AtomicBool,
    pub progress: Mutex<Progress>,
    pub bearer_cache: Mutex<Option<String>>,
    notifier: Mutex<Option<Notifier>>,
}

pub type Core = Arc<TwitterCore>;

impl TwitterCore {
    pub fn open(app_data_dir: PathBuf, app_cache_dir: PathBuf) -> Result<Core, String> {
        Self::open_account(app_data_dir, app_cache_dir, DEFAULT_ACCOUNT_USERNAME)
    }

    pub fn open_account(app_data_dir: PathBuf, app_cache_dir: PathBuf, account_username: &str) -> Result<Core, String> {
        let account_username = supported_account(Some(account_username))
            .ok_or_else(|| format!("unsupported X account @{account_username}"))?;
        let primary = account_username.eq_ignore_ascii_case(DEFAULT_ACCOUNT_USERNAME);
        let twitter_root = app_data_dir.join("twitter");
        let twitter_dir = if primary {
            twitter_root
        } else {
            twitter_root.join("accounts").join(account_key(account_username))
        };
        std::fs::create_dir_all(&twitter_dir).map_err(|e| format!("cannot create {}: {e}", twitter_dir.display()))?;
        let db_path = twitter_dir.join("twitter.sqlite");
        let conn = db::open(&db_path).map_err(|e| format!("cannot open {}: {e}", db_path.display()))?;
        let cache_dir = if primary {
            app_cache_dir.join("twitter").join("media")
        } else {
            app_cache_dir.join("twitter").join("accounts").join(account_key(account_username)).join("media")
        };
        let _ = std::fs::create_dir_all(&cache_dir);
        Ok(Arc::new(TwitterCore {
            app_data_dir,
            db_path,
            log_path: twitter_dir.join("sync.log"),
            cache_dir,
            account_username: account_username.to_string(),
            db: Mutex::new(conn),
            running: AtomicBool::new(false),
            progress: Mutex::new(Progress {
                account: account_username.to_string(),
                phase: "idle".into(),
                ..Default::default()
            }),
            bearer_cache: Mutex::new(None),
            notifier: Mutex::new(None),
        }))
    }

    pub fn set_notifier(&self, f: Notifier) {
        if let Ok(mut g) = self.notifier.lock() {
            *g = Some(f);
        }
    }

    pub fn creds(&self) -> env::Credentials {
        env::load_credentials(&self.app_data_dir)
    }

    pub fn with_db<T>(&self, f: impl FnOnce(&rusqlite::Connection) -> rusqlite::Result<T>) -> Result<T, String> {
        let conn = self.db.lock().map_err(|_| "database lock poisoned".to_string())?;
        f(&conn).map_err(|e| e.to_string())
    }

    pub fn progress(&self) -> Progress {
        self.progress.lock().map(|p| p.clone()).unwrap_or_default()
    }

    pub fn set_progress(&self, f: impl FnOnce(&mut Progress)) {
        let snapshot = {
            let Ok(mut p) = self.progress.lock() else { return };
            f(&mut p);
            p.clone()
        };
        self.emit("twitter:progress", serde_json::to_value(&snapshot).unwrap_or(Value::Null));
    }

    pub fn emit(&self, event: &str, payload: Value) {
        if let Ok(g) = self.notifier.lock() {
            if let Some(f) = g.as_ref() {
                f(event, payload);
            }
        }
    }

    pub fn log(&self, line: &str) {
        let stamp = db::now_iso();
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&self.log_path) {
            let _ = writeln!(f, "{stamp} {line}");
        }
        #[cfg(debug_assertions)]
        eprintln!("[twitter] {line}");
    }
}

/// Managed by Tauri. `core` is `None` when the store could not be opened; every
/// command then returns `init_error` instead of panicking on missing state.
pub struct TwitterState {
    pub cores: HashMap<String, Core>,
    pub init_error: Option<String>,
}

impl TwitterState {
    pub fn core(&self, account: Option<&str>) -> Result<Core, String> {
        let username = supported_account(account).ok_or_else(|| {
            format!("Unsupported X account @{}", account.unwrap_or_default().trim().trim_start_matches('@'))
        })?;
        self.cores
            .get(&account_key(username))
            .cloned()
            .ok_or_else(|| self.init_error.clone().unwrap_or_else(|| format!("Twitter store for @{username} is unavailable")))
    }

    pub fn all_cores(&self) -> Vec<Core> {
        ACCOUNT_USERNAMES
            .iter()
            .filter_map(|username| self.cores.get(&account_key(username)).cloned())
            .collect()
    }
}

/// `ANTIMONKEY_DATA_DIR` / `ANTIMONKEY_CACHE_DIR` override the Tauri dirs (used
/// by the headless flag and for testing against a scratch store).
fn env_dir(key: &str) -> Option<PathBuf> {
    std::env::var(key).ok().map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).map(PathBuf::from)
}

pub fn init_for_app(app: &tauri::AppHandle) -> TwitterState {
    let data = env_dir("ANTIMONKEY_DATA_DIR").or_else(|| app.path().app_data_dir().ok());
    let cache = env_dir("ANTIMONKEY_CACHE_DIR").or_else(|| app.path().app_cache_dir().ok());
    let (Some(data), Some(cache)) = (data, cache) else {
        return TwitterState { cores: HashMap::new(), init_error: Some("could not resolve the app data/cache directories".into()) };
    };
    let mut cores = HashMap::new();
    let mut errors = Vec::new();
    for username in ACCOUNT_USERNAMES {
        match TwitterCore::open_account(data.clone(), cache.clone(), username) {
            Ok(core) => {
                let handle = app.clone();
                core.set_notifier(Box::new(move |name, payload| {
                    let _ = handle.emit(name, payload);
                }));
                core.log(&format!("store opened for @{username} (app mode)"));
                cores.insert(account_key(username), core);
            }
            Err(e) => errors.push(format!("@{username}: {e}")),
        }
    }
    TwitterState {
        cores,
        init_error: (!errors.is_empty()).then(|| errors.join(" | ")),
    }
}

/// Startup check: after a short settle, pull the collector's deltas (free),
/// then run an incremental sync only when the gate in `sync::auto_sync_reason`
/// says the store is stale and the collector is not covering it.
pub fn spawn_startup_sync(core: Core) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_secs(4)).await;
        sync::startup_flow(core, "startup").await;
    });
}

#[path = "entry/cli.rs"]
mod cli;
pub use cli::{run_follower_history, run_headless, run_import, run_reclassify, run_repair};

#[cfg(test)]
#[path = "persistence/support/account_tests.rs"]
mod account_tests;

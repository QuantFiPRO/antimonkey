use super::*;

fn default_dirs() -> (PathBuf, PathBuf) {
    let data = env_dir("ANTIMONKEY_DATA_DIR").unwrap_or_else(|| {
        std::env::var("APPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|_| PathBuf::from("."))
            .join(APP_IDENTIFIER)
    });
    let cache = env_dir("ANTIMONKEY_CACHE_DIR").unwrap_or_else(|| {
        std::env::var("LOCALAPPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|_| PathBuf::from("."))
            .join(APP_IDENTIFIER)
    });
    (data, cache)
}

fn env_u32(key: &str) -> Option<u32> {
    std::env::var(key).ok().and_then(|v| v.trim().parse::<u32>().ok())
}

/// `antimonkey.exe --twitter-sync [handle]`: no window, sync every supported
/// account (or one explicit handle), and exit non-zero if any account fails.
/// This is the entry a nightly Windows Scheduled Task calls. Test hooks:
/// `TWITTER_SYNC_MAX_PAGES`, `TWITTER_SYNC_MAX_RESULTS`, `TWITTER_SYNC_NO_WAIT=1`.
pub fn run_headless(account: Option<&str>) -> i32 {
    let (data, cache) = default_dirs();
    let accounts: Vec<&str> = match account {
        Some(requested) => match supported_account(Some(requested)) {
            Some(username) => vec![username],
            None => {
                eprintln!("[twitter] unsupported X account @{requested}");
                return 2;
            }
        },
        None => ACCOUNT_USERNAMES.to_vec(),
    };
    let mut summaries = Vec::new();
    for username in accounts {
        let core = match TwitterCore::open_account(data.clone(), cache.clone(), username) {
            Ok(c) => c,
            Err(e) => {
                eprintln!("[twitter] @{username}: {e}");
                return 2;
            }
        };
        core.log(&format!("headless sync start for @{username}"));
        let opts = sync::SyncOptions {
            trigger: "scheduled".into(),
            max_pages: env_u32("TWITTER_SYNC_MAX_PAGES"),
            max_results: env_u32("TWITTER_SYNC_MAX_RESULTS").unwrap_or(100).clamp(5, 100),
            allow_wait: std::env::var("TWITTER_SYNC_NO_WAIT").map(|v| v != "1").unwrap_or(true),
            latest_posts_only: false,
        };
        summaries.push(tauri::async_runtime::block_on(sync::run(&core, opts)));
    }
    let ok = summaries.iter().all(|summary| summary.outcome == "ok");
    let pretty = serde_json::to_string_pretty(&summaries).unwrap_or_default();
    println!("{pretty}");
    let _ = std::fs::write(data.join("twitter").join("last-headless-run.json"), &pretty);
    if ok {
        0
    } else {
        1
    }
}

/// `antimonkey.exe --twitter-repair 2026-09-03T00:00:00Z 2026-09-08T12:00:00Z [timeline|search]`.
/// Prints the run summary as JSON; exit code 0 only when X answered.
pub fn run_repair(args: &[String]) -> i32 {
    let (Some(start), Some(end)) = (args.first(), args.get(1)) else {
        eprintln!("usage: antimonkey.exe {REPAIR_FLAG} <start RFC3339> <end RFC3339> [timeline|search]");
        return 2;
    };
    let source = match args.get(2) {
        None => sync::RepairSource::Timeline,
        Some(s) => match sync::RepairSource::parse(s) {
            Some(src) => src,
            None => {
                eprintln!("unknown repair source `{s}`; use timeline or search");
                return 2;
            }
        },
    };
    let (data, cache) = default_dirs();
    let core = match TwitterCore::open(data.clone(), cache) {
        Ok(c) => c,
        Err(e) => {
            eprintln!("[twitter] {e}");
            return 2;
        }
    };
    core.log(&format!("headless repair start ({} {start} .. {end})", source.label()));
    let summary = tauri::async_runtime::block_on(sync::repair_window(&core, start, end, source));
    let pretty = serde_json::to_string_pretty(&summary).unwrap_or_default();
    println!("{pretty}");
    if summary.outcome == "ok" {
        0
    } else {
        1
    }
}

pub fn run_reclassify() -> i32 {
    let (data, cache) = default_dirs();
    let core = match TwitterCore::open(data, cache) {
        Ok(c) => c,
        Err(e) => {
            eprintln!("[twitter] {e}");
            return 2;
        }
    };
    let changed = match core.with_db(db::reclassify_all) {
        Ok(n) => n,
        Err(e) => {
            eprintln!("[twitter] reclassify failed: {e}");
            return 1;
        }
    };
    let counts = core.with_db(db::counts).unwrap_or_default();
    let version = core.with_db(|c| c.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))).unwrap_or(0);
    core.log(&format!("reclassify: {changed} rows changed type (schema v{version})"));
    println!("{}", serde_json::json!({ "changed": changed, "schema_version": version, "counts": counts }));
    0
}

pub fn run_import() -> i32 {
    let (data, cache) = default_dirs();
    let core = match TwitterCore::open(data, cache) {
        Ok(c) => c,
        Err(e) => {
            eprintln!("[twitter] {e}");
            return 2;
        }
    };
    let Some(source) = collector::Source::from_creds(&core.creds()) else {
        eprintln!("[twitter] no collector configured: set X_COLLECTOR_SSH + X_COLLECTOR_DIR (or X_COLLECTOR_LOCAL_DIR) in .env");
        return 2;
    };
    let summary = collector::import_all(&core, &source);
    core.log(&format!("headless import: {}", summary.describe()));
    println!("{}", serde_json::to_string_pretty(&summary).unwrap_or_default());
    if summary.ok() {
        0
    } else {
        1
    }
}

pub fn run_follower_history(account: Option<&str>) -> i32 {
    let (data, cache) = default_dirs();
    let Some(username) = supported_account(account) else {
        eprintln!("[twitter] unsupported X account @{}", account.unwrap_or_default());
        return 2;
    };
    let core = match TwitterCore::open_account(data, cache, username) {
        Ok(c) => c,
        Err(e) => {
            eprintln!("[twitter] {e}");
            return 2;
        }
    };
    if !core.creds().has_lunarcrush() {
        eprintln!("[twitter] no LunarCrush key configured: set LUNARCRUSH_API_KEY");
        return 2;
    }
    lunar::claim_refresh(&core, true);
    match tauri::async_runtime::block_on(lunar::refresh_claimed(&core)) {
        Ok(summary) => {
            println!("{}", serde_json::to_string_pretty(&summary).unwrap_or_default());
            0
        }
        Err(e) => {
            eprintln!("[twitter] follower-history backfill failed: {e}");
            1
        }
    }
}

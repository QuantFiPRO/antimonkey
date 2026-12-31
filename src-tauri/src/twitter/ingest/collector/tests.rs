use super::*;
use crate::twitter::TwitterCore;
use serde_json::json;

fn scratch_core() -> (Core, tempfile_dir::Dir) {
    let dir = tempfile_dir::Dir::new("antimonkey-collector-test");
    let core = TwitterCore::open(dir.path().join("data"), dir.path().join("cache")).unwrap();
    (core, dir)
}

/// Minimal temp-dir helper so the test has no extra crate dependency.
mod tempfile_dir {
    use std::path::{Path, PathBuf};
    pub struct Dir(PathBuf);
    impl Dir {
        pub fn new(prefix: &str) -> Dir {
            let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
            let p = std::env::temp_dir().join(format!("{prefix}-{}-{nanos}", std::process::id()));
            std::fs::create_dir_all(&p).unwrap();
            Dir(p)
        }
        pub fn path(&self) -> &Path {
            &self.0
        }
    }
    impl Drop for Dir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }
}

fn tweet(id: &str, created: &str) -> Value {
    json!({
        "id": id, "author_id": "1976994043734507522", "conversation_id": id, "created_at": created,
        "text": format!("post {id}"), "edit_history_tweet_ids": [id],
        "public_metrics": {"impression_count": 100, "like_count": 3, "retweet_count": 0, "reply_count": 0, "quote_count": 0, "bookmark_count": 1}
    })
}

fn delta(run_id: &str, posts: Vec<Value>, newest: &str, snapshot_at: &str) -> Vec<u8> {
    json!({
        "format": DELTA_FORMAT,
        "run_id": run_id,
        "account": {"username": "USAC_Bull", "user_id": "1976994043734507522"},
        "started_at": "2026-09-10T07:30:00.000Z",
        "finished_at": "2026-09-10T07:30:02.000Z",
        "since_id": "2097751971633545405",
        "newest_id_after": newest,
        "outcome": "ok",
        "pages": [{"data": posts, "includes": {"media": []}, "meta": {"result_count": 1}}],
        "metrics_pages": [],
        "account_snapshot": {"taken_at": snapshot_at, "data": {"id": "1976994043734507522", "username": "USAC_Bull", "name": "Montana Magnet", "public_metrics": {"followers_count": 1234, "following_count": 56, "tweet_count": 2700, "listed_count": 3}}},
        "originals": posts.iter().map(|p| p["id"].clone()).collect::<Vec<_>>(),
        "stats": {"api_calls": 2, "posts_read": posts.len(), "users_read": 1, "posts_new": posts.len(), "estimated_cost_usd": 0.02}
    })
    .to_string()
    .into_bytes()
}

fn write_manifest(dir: &Path, entries: Vec<(&str, &str, &[u8])>) {
    let files: Vec<Value> = entries
        .iter()
        .map(|(file, run_id, bytes)| json!({"file": file, "run_id": run_id, "sha256": sha256_hex(bytes), "bytes": bytes.len(), "finished_at": "2026-09-10T07:30:02.000Z", "posts_new": 1, "newest_id_after": "2098000000000000002"}))
        .collect();
    let m = json!({"format": MANIFEST_FORMAT, "updated_at": "2026-09-10T07:30:02.000Z", "account": {"username": "USAC_Bull"}, "newest_id": "2098000000000000002", "last_run": {"run_id": "r", "finished_at": "2026-09-10T07:30:02.000Z", "outcome": "ok"}, "files": files});
    std::fs::write(dir.join("manifest.json"), m.to_string()).unwrap();
}

use std::path::Path;

#[test]
fn imports_once_and_bumps_the_cursor() {
    let (core, dir) = scratch_core();
    let deltas = dir.path().join("deltas");
    std::fs::create_dir_all(&deltas).unwrap();
    let bytes = delta("20260910T073000Z-abc123", vec![tweet("2098000000000000002", "2026-09-10T01:00:00.000Z")], "2098000000000000002", "2026-09-10T07:30:01.000Z");
    std::fs::write(deltas.join("20260910T073000Z_20260910T073000Z-abc123.json"), &bytes).unwrap();
    write_manifest(&deltas, vec![("20260910T073000Z_20260910T073000Z-abc123.json", "20260910T073000Z-abc123", &bytes)]);
    let source = Source::Local { dir: deltas.clone() };

    let first = import_all(&core, &source);
    assert!(first.ok(), "{:?}", first.errors);
    assert_eq!(first.files_seen, 1);
    assert_eq!(first.files_imported, 1);
    assert_eq!(first.posts_new, 1);
    assert_eq!(first.snapshots_new, 1);
    assert_eq!(first.collector_last_run_at.as_deref(), Some("2026-09-10T07:30:02.000Z"));
    assert_eq!(core.with_db(|c| db::get_state(c, sync::K_NEWEST_ID)).unwrap().as_deref(), Some("2098000000000000002"));
    assert_eq!(core.with_db(db::counts).unwrap().posts, 1);
    assert_eq!(core.with_db(db::list_snapshots).unwrap().len(), 1);
    assert_eq!(core.with_db(|c| db::get_state(c, sync::K_PROFILE_FOLLOWERS)).unwrap().as_deref(), Some("1234"));

    // Second pull: the ledger says seen, nothing changes, nothing is deleted.
    let second = import_all(&core, &source);
    assert!(second.ok());
    assert_eq!(second.files_imported, 0);
    assert_eq!(second.files_skipped, 1);
    assert_eq!(core.with_db(db::counts).unwrap().posts, 1);
    assert_eq!(core.with_db(db::list_snapshots).unwrap().len(), 1);
    let imports: i64 = core.with_db(|conn| conn.query_row(
        "SELECT COUNT(*) FROM twitter_imports", [], |row| row.get(0),
    )).unwrap();
    assert_eq!(imports, 1);
}

#[test]
fn refuses_truncated_or_foreign_deltas() {
    let (core, dir) = scratch_core();
    let bytes = delta("r1", vec![tweet("2098000000000000002", "2026-09-10T01:00:00.000Z")], "2098000000000000002", "2026-09-10T07:30:01.000Z");
    let err = import_delta_bytes(&core, "x.json", &bytes[..bytes.len() - 10], Some(&sha256_hex(&bytes))).unwrap_err();
    assert!(err.contains("sha256"), "{err}");
    let foreign = String::from_utf8(bytes.clone()).unwrap().replace("USAC_Bull", "SomeoneElse").into_bytes();
    let err = import_delta_bytes(&core, "y.json", &foreign, None).unwrap_err();
    assert!(err.contains("SomeoneElse"), "{err}");
    assert_eq!(core.with_db(db::counts).unwrap().posts, 0);
    assert!(core.with_db(|c| db::import_recorded(c, "r1")).unwrap() == false);
    drop(dir);
}

#[test]
fn unreachable_source_is_reported_not_fatal() {
    let (core, dir) = scratch_core();
    let source = Source::Local { dir: dir.path().join("nope") };
    let sum = import_all(&core, &source);
    assert!(!sum.ok());
    assert_eq!(sum.files_imported, 0);
    assert!(core.with_db(|c| db::get_state(c, sync::K_COLLECTOR_LAST_ERROR)).unwrap().is_some());
    assert!(Source::Local { dir: dir.path().to_path_buf() }.read("../etc/passwd").is_err());
}

fn creds_with_run() -> crate::twitter::env::Credentials {
    crate::twitter::env::Credentials {
        collector_ssh: Some("user@collector.tailnet-example.ts.net".into()),
        collector_dir: Some("/var/lib/antimonkey-collector/deltas".into()),
        collector_run: Some("/usr/bin/python3 /opt/antimonkey-collector/antimonkey_collector.py".into()),
        ..Default::default()
    }
}

#[test]
fn plan_builds_a_fixed_argv_for_a_known_account() {
    let plan = RemoteRun::plan(&creds_with_run(), "NYSE_UAMY").unwrap();
    assert_eq!(plan.target, "user@collector.tailnet-example.ts.net");
    assert_eq!(
        plan.argv.iter().map(String::as_str).collect::<Vec<_>>(),
        vec![
            "/usr/bin/python3",
            "/opt/antimonkey-collector/antimonkey_collector.py",
            "run",
            "--account",
            "NYSE_UAMY",
        ]
    );
}

#[test]
fn plan_canonicalises_the_handle_so_the_webview_cannot_shape_the_argv() {
    let plan = RemoteRun::plan(&creds_with_run(), "@nyse_uamy").unwrap();
    assert_eq!(plan.argv.last().map(String::as_str), Some("NYSE_UAMY"));
    let err = RemoteRun::plan(&creds_with_run(), "evil; rm -rf /").unwrap_err();
    assert!(err.contains("not a collected account"), "{err}");
}

#[test]
fn plan_is_unavailable_without_the_run_key() {
    let mut creds = creds_with_run();
    creds.collector_run = None;
    let err = RemoteRun::plan(&creds, "USAC_Bull").unwrap_err();
    assert!(err.contains("X_COLLECTOR_RUN"), "{err}");
}

#[test]
fn plan_needs_an_ssh_target() {
    let mut creds = creds_with_run();
    creds.collector_ssh = None;
    let err = RemoteRun::plan(&creds, "USAC_Bull").unwrap_err();
    assert!(err.contains("X_COLLECTOR_SSH"), "{err}");
}

#[test]
fn collector_exit_codes_map_to_outcomes() {
    assert_eq!(RunOutcome::from_exit(0), RunOutcome::Ok);
    assert_eq!(RunOutcome::from_exit(1), RunOutcome::XError);
    assert_eq!(RunOutcome::from_exit(2), RunOutcome::Config);
    assert_eq!(RunOutcome::from_exit(3), RunOutcome::NoCursor);
    assert_eq!(RunOutcome::from_exit(4), RunOutcome::AlreadyRunning);
    assert_eq!(RunOutcome::from_exit(99), RunOutcome::Unknown(99));
    assert!(RunOutcome::Ok.message().is_none());
    // The lock case is the one a 02:30 click actually hits.
    assert!(RunOutcome::AlreadyRunning.message().unwrap().contains("already"));
}

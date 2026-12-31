//! Importer for the Fedora collector's delta files (see `collector/README.md`).
//!
//! Transport is deliberately dumb: OpenSSH reads each file over Tailscale (or
//! a local folder), no service of our own. Every delta is a bundle of raw X
//! responses, so it goes through `classify::parse_page` and the same upserts a
//! live sync uses; `twitter_imports` (run_id primary key) makes re-importing a
//! no-op, and a sha256 from the manifest guards against a truncated transfer.
//! Nothing here ever deletes.

use super::api::user_info_from;
use super::{classify, db, ids, sync, Core};
use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};

pub const DELTA_FORMAT: &str = "antimonkey-x-delta/1";
pub const MANIFEST_FORMAT: &str = "antimonkey-x-delta-manifest/1";

mod transport;
pub use transport::{run_remote, RemoteRun, RunOutcome, Source};

fn sha256_hex(bytes: &[u8]) -> String {
    let mut h = Sha256::new();
    h.update(bytes);
    hex::encode(h.finalize())
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct FileStats {
    pub run_id: String,
    pub file: String,
    pub posts_read: i64,
    pub posts_new: i64,
    pub posts_updated: i64,
    pub media_new: i64,
    pub snapshot_new: bool,
    pub newest_id_after: Option<String>,
    pub finished_at: Option<String>,
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct ImportSummary {
    pub source: String,
    pub files_seen: i64,
    pub files_imported: i64,
    pub files_skipped: i64,
    pub posts_read: i64,
    pub posts_new: i64,
    pub posts_updated: i64,
    pub media_new: i64,
    pub snapshots_new: i64,
    /// `last_run.finished_at` from the manifest: when Fedora last collected.
    pub collector_last_run_at: Option<String>,
    pub collector_last_outcome: Option<String>,
    pub errors: Vec<String>,
}

impl ImportSummary {
    pub fn ok(&self) -> bool {
        self.errors.is_empty()
    }

    pub fn describe(&self) -> String {
        format!(
            "source={} files={} imported={} skipped={} posts_read={} new={} updated={} media_new={} snapshots={}{}",
            self.source,
            self.files_seen,
            self.files_imported,
            self.files_skipped,
            self.posts_read,
            self.posts_new,
            self.posts_updated,
            self.media_new,
            self.snapshots_new,
            if self.errors.is_empty() { String::new() } else { format!(" errors={}", self.errors.join(" | ")) }
        )
    }
}

fn s(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(Value::as_str).map(|x| x.to_string())
}

/// Applies one delta's payload to the store. Pure with respect to transport, so
/// tests feed it bytes straight from a fixture. `expected_sha` comes from the
/// manifest; a mismatch means a truncated/partial transfer and is refused.
pub fn import_delta_bytes(core: &Core, name: &str, bytes: &[u8], expected_sha: Option<&str>) -> Result<FileStats, String> {
    if let Some(exp) = expected_sha.filter(|e| !e.is_empty()) {
        let got = sha256_hex(bytes);
        if !got.eq_ignore_ascii_case(exp) {
            return Err(format!("{name}: sha256 mismatch (transfer incomplete?)"));
        }
    }
    let delta: Value = serde_json::from_str(&String::from_utf8_lossy(bytes)).map_err(|e| format!("{name}: not JSON: {e}"))?;
    if s(&delta, "format").as_deref() != Some(DELTA_FORMAT) {
        return Err(format!("{name}: unknown delta format {:?}", delta.get("format")));
    }
    let run_id = s(&delta, "run_id").ok_or_else(|| format!("{name}: missing run_id"))?;
    let username = delta
        .pointer("/account/username")
        .and_then(Value::as_str)
        .unwrap_or(&core.account_username)
        .to_string();
    if !username.eq_ignore_ascii_case(&core.account_username) {
        return Err(format!("{name}: delta is for @{username}, this store is @{}", core.account_username));
    }

    let mut stats = FileStats {
        run_id: run_id.clone(),
        file: name.to_string(),
        newest_id_after: s(&delta, "newest_id_after"),
        finished_at: s(&delta, "finished_at"),
        ..Default::default()
    };

    let mut rows = Vec::new();
    for key in ["pages", "metrics_pages"] {
        if let Some(pages) = delta.get(key).and_then(Value::as_array) {
            for page in pages {
                rows.extend(classify::parse_page(page, &username));
            }
        }
    }

    let snapshot = delta.get("account_snapshot").filter(|v| v.is_object());
    core.with_db(|conn| {
        let tx = conn.unchecked_transaction()?;
        let writes = db::upsert_page(&tx, &rows)?;
        stats.posts_new = writes.posts_new;
        stats.posts_updated = writes.posts_updated;
        stats.media_new = writes.media_new;
        stats.posts_read = rows.len() as i64;
        if let Some(snap) = snapshot {
            if let (Some(taken_at), Some(data)) = (s(snap, "taken_at"), snap.get("data")) {
                if !db::snapshot_exists(&tx, &taken_at)? {
                    let id = s(data, "id").unwrap_or_default();
                    let info = user_info_from(data, &username, id);
                    sync::record_profile_at(&tx, &info, &username.to_lowercase(), &taken_at)?;
                    stats.snapshot_new = true;
                }
            }
        }
        // The desktop's own incremental cursor moves up so it never re-buys what
        // Fedora already paid for.
        if let Some(newest) = &stats.newest_id_after {
            let cur = db::get_state(&tx, sync::K_NEWEST_ID)?;
            if cur.as_deref().map(|c| ids::id_gt(newest, c)).unwrap_or(true) {
                db::set_state(&tx, sync::K_NEWEST_ID, newest)?;
            }
        }
        db::record_import(&tx, &stats, name, expected_sha.unwrap_or(""))?;
        tx.commit()
    })?;
    Ok(stats)
}

/// Pulls every delta the store has not seen yet. Never fails the caller: every
/// problem lands in `errors`, successes are already committed per file.
pub fn import_all(core: &Core, source: &Source) -> ImportSummary {
    let mut sum = ImportSummary { source: source.label(), ..Default::default() };
    let manifest_bytes = match source.read("manifest.json") {
        Ok(b) => b,
        Err(e) => {
            sum.errors.push(format!("manifest: {e}"));
            remember(core, &sum);
            return sum;
        }
    };
    let manifest: Value = match serde_json::from_slice(&manifest_bytes) {
        Ok(v) => v,
        Err(e) => {
            sum.errors.push(format!("manifest: not JSON: {e}"));
            remember(core, &sum);
            return sum;
        }
    };
    if s(&manifest, "format").as_deref() != Some(MANIFEST_FORMAT) {
        sum.errors.push(format!("manifest: unknown format {:?}", manifest.get("format")));
        remember(core, &sum);
        return sum;
    }
    sum.collector_last_run_at = manifest.pointer("/last_run/finished_at").and_then(Value::as_str).map(|x| x.to_string());
    sum.collector_last_outcome = manifest.pointer("/last_run/outcome").and_then(Value::as_str).map(|x| x.to_string());

    let files: Vec<&Value> = manifest.get("files").and_then(Value::as_array).map(|a| a.iter().collect()).unwrap_or_default();
    sum.files_seen = files.len() as i64;
    for entry in files {
        let (Some(file), Some(run_id)) = (s(entry, "file"), s(entry, "run_id")) else {
            sum.errors.push("manifest entry without file/run_id".into());
            continue;
        };
        let already = core.with_db(|c| db::import_recorded(c, &run_id)).unwrap_or(false);
        if already {
            sum.files_skipped += 1;
            continue;
        }
        let bytes = match source.read(&file) {
            Ok(b) => b,
            Err(e) => {
                sum.errors.push(e);
                continue;
            }
        };
        match import_delta_bytes(core, &file, &bytes, s(entry, "sha256").as_deref()) {
            Ok(st) => {
                sum.files_imported += 1;
                sum.posts_read += st.posts_read;
                sum.posts_new += st.posts_new;
                sum.posts_updated += st.posts_updated;
                sum.media_new += st.media_new;
                if st.snapshot_new {
                    sum.snapshots_new += 1;
                }
                core.log(&format!(
                    "collector import {file}: posts_read={} new={} updated={} media_new={} snapshot={}",
                    st.posts_read, st.posts_new, st.posts_updated, st.media_new, st.snapshot_new
                ));
            }
            Err(e) => sum.errors.push(e),
        }
    }
    remember(core, &sum);
    sum
}

/// Status keys the UI shows: when Fedora last ran, when we last pulled, errors.
fn remember(core: &Core, sum: &ImportSummary) {
    let _ = core.with_db(|c| {
        db::set_state(c, sync::K_COLLECTOR_TARGET, &sum.source)?;
        if let Some(at) = &sum.collector_last_run_at {
            db::set_state(c, sync::K_COLLECTOR_LAST_RUN, at)?;
        }
        if let Some(o) = &sum.collector_last_outcome {
            db::set_state(c, sync::K_COLLECTOR_LAST_OUTCOME, o)?;
        }
        if sum.errors.is_empty() {
            db::set_state(c, sync::K_COLLECTOR_LAST_IMPORT, &db::now_iso())?;
            db::del_state(c, sync::K_COLLECTOR_LAST_ERROR)
        } else {
            db::set_state(c, sync::K_COLLECTOR_LAST_ERROR, &sum.errors.join(" | "))
        }
    });
}

#[cfg(test)]
mod tests;

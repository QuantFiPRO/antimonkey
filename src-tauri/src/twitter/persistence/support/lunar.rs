//! One-time historical follower backfill from LunarCrush's creator time series.
//!
//! X only exposes the current follower count. LunarCrush retains real daily
//! observations, so it can fill the period before Antimonkey's own Fedora
//! snapshots began. Once the all-history response is committed, Fedora/X stays
//! authoritative for new daily points and this endpoint is not called again
//! unless `--twitter-followers` explicitly forces it.

use super::{db, env, sync, Core};
use chrono::{DateTime, SecondsFormat, Utc};
use serde::Serialize;
use serde_json::Value;
use std::collections::BTreeMap;
use std::time::Duration;

pub const SOURCE: &str = "lunarcrush";
pub const K_BACKFILL_ATTEMPTED_AT: &str = "follower_history_backfill_attempted_at";
pub const K_BACKFILL_COMPLETED_AT: &str = "follower_history_backfill_completed_at";
pub const K_BACKFILL_ERROR: &str = "follower_history_backfill_error";
pub const K_BACKFILL_ROWS: &str = "follower_history_backfill_rows";
const RETRY_AFTER_SECS: i64 = 6 * 3600;

#[derive(Clone, Debug)]
struct Observation {
    taken_at: String,
    date_key: String,
    followers: i64,
    raw: Value,
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct BackfillSummary {
    pub source: String,
    pub rows_seen: i64,
    pub observations: i64,
    pub inserted: i64,
    pub existing: i64,
    pub first_date: Option<String>,
    pub last_date: Option<String>,
}

fn parsed_epoch(value: &Value) -> Option<i64> {
    value
        .as_i64()
        .or_else(|| value.as_u64().and_then(|v| i64::try_from(v).ok()))
        .or_else(|| value.as_str().and_then(|v| v.parse::<i64>().ok()))
}

fn parsed_count(value: &Value) -> Option<i64> {
    value
        .as_i64()
        .or_else(|| value.as_u64().and_then(|v| i64::try_from(v).ok()))
        .or_else(|| {
            value
                .as_f64()
                .filter(|v| v.is_finite() && v.fract() == 0.0)
                .map(|v| v as i64)
        })
        .filter(|v| *v >= 0)
}

fn parse_response(root: &Value) -> Result<(i64, Vec<Observation>), String> {
    let rows = root.get("data").and_then(Value::as_array).ok_or_else(|| {
        root.get("error")
            .and_then(Value::as_str)
            .unwrap_or("LunarCrush response did not contain a data array")
            .to_string()
    })?;
    let mut by_time = BTreeMap::<i64, Observation>::new();
    for row in rows {
        let (Some(epoch), Some(followers)) = (
            row.get("time").and_then(parsed_epoch),
            row.get("followers").and_then(parsed_count),
        ) else {
            continue;
        };
        let Some(dt) = DateTime::<Utc>::from_timestamp(epoch, 0) else {
            continue;
        };
        by_time.insert(
            epoch,
            Observation {
                taken_at: dt.to_rfc3339_opts(SecondsFormat::Millis, true),
                date_key: dt.format("%Y-%m-%d").to_string(),
                followers,
                raw: row.clone(),
            },
        );
    }
    if by_time.is_empty() {
        return Err("LunarCrush returned no usable follower observations".into());
    }
    Ok((rows.len() as i64, by_time.into_values().collect()))
}

fn recent_attempt(conn: &rusqlite::Connection) -> rusqlite::Result<bool> {
    let Some(stamp) = db::get_state(conn, K_BACKFILL_ATTEMPTED_AT)? else {
        return Ok(false);
    };
    Ok(DateTime::parse_from_rfc3339(&stamp)
        .map(|t| Utc::now().timestamp() - t.timestamp() < RETRY_AFTER_SECS)
        .unwrap_or(false))
}

/// Atomically records an attempt before the network call. Normal page loads
/// run only once per store; failures cool down so rerenders cannot burn quota.
pub fn claim_refresh(core: &Core, force: bool) -> bool {
    if !core.creds().has_lunarcrush() {
        return false;
    }
    core.with_db(|conn| {
        if !force
            && (db::get_state(conn, K_BACKFILL_COMPLETED_AT)?.is_some() || recent_attempt(conn)?)
        {
            return Ok(false);
        }
        db::set_state(conn, K_BACKFILL_ATTEMPTED_AT, &db::now_iso())?;
        Ok(true)
    })
    .unwrap_or(false)
}

fn remember_error(core: &Core, message: &str) {
    let compact: String = message.chars().take(300).collect();
    let _ = core.with_db(|conn| db::set_state(conn, K_BACKFILL_ERROR, &compact));
}

/// Fetches and commits a previously claimed backfill. Existing provider rows
/// are retained and counted, making forced reruns safe and idempotent.
pub async fn refresh_claimed(core: &Core) -> Result<BackfillSummary, String> {
    let key = core
        .creds()
        .lunarcrush_api_key
        .ok_or_else(|| format!("{} is not configured", env::KEY_LUNARCRUSH))?;
    let url = format!(
        "https://lunarcrush.com/api4/public/creator/twitter/{}/time-series/v1",
        core.account_username
    );
    let response = reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())?
        .get(url)
        .bearer_auth(key)
        .query(&[("bucket", "day"), ("interval", "all")])
        .send()
        .await
        .map_err(|e| {
            let message = format!("LunarCrush request failed: {e}");
            remember_error(core, &message);
            message
        })?;
    let status = response.status();
    let body = response.text().await.map_err(|e| {
        let message = format!("LunarCrush response could not be read: {e}");
        remember_error(core, &message);
        message
    })?;
    if !status.is_success() {
        let detail: String = body.chars().take(240).collect();
        let message = format!("LunarCrush returned HTTP {status}: {detail}");
        remember_error(core, &message);
        return Err(message);
    }
    let root: Value = serde_json::from_str(&body).map_err(|e| {
        let message = format!("LunarCrush returned invalid JSON: {e}");
        remember_error(core, &message);
        message
    })?;
    let (rows_seen, observations) = parse_response(&root).map_err(|message| {
        remember_error(core, &message);
        message
    })?;
    let first_date = observations.first().map(|v| v.date_key.clone());
    let last_date = observations.last().map(|v| v.date_key.clone());
    let user_id = core
        .with_db(|conn| db::get_state(conn, sync::K_USER_ID))?
        .unwrap_or_else(|| format!("twitter::{}", core.account_username));
    let mut inserted = 0i64;
    let completed_at = db::now_iso();
    core.with_db(|conn| {
        let tx = conn.unchecked_transaction()?;
        for observation in &observations {
            if db::snapshot_exists_for_source(&tx, SOURCE, &observation.taken_at)? {
                continue;
            }
            let raw = serde_json::json!({
                "provider": SOURCE,
                "creator": core.account_username,
                "data": observation.raw,
            });
            db::insert_snapshot(
                &tx,
                &user_id,
                &db::SnapshotDto {
                    taken_at: observation.taken_at.clone(),
                    date_key: Some(observation.date_key.clone()),
                    source: SOURCE.into(),
                    follower_count: Some(observation.followers),
                    ..Default::default()
                },
                &raw.to_string(),
            )?;
            inserted += 1;
        }
        db::set_state(&tx, K_BACKFILL_COMPLETED_AT, &completed_at)?;
        db::set_state(&tx, K_BACKFILL_ROWS, &observations.len().to_string())?;
        db::del_state(&tx, K_BACKFILL_ERROR)?;
        tx.commit()
    })?;
    let summary = BackfillSummary {
        source: SOURCE.into(),
        rows_seen,
        observations: observations.len() as i64,
        inserted,
        existing: observations.len() as i64 - inserted,
        first_date,
        last_date,
    };
    core.log(&format!(
        "follower-history backfill: observations={} inserted={} existing={} range={}..{}",
        summary.observations,
        summary.inserted,
        summary.existing,
        summary.first_date.as_deref().unwrap_or("?"),
        summary.last_date.as_deref().unwrap_or("?")
    ));
    Ok(summary)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parses_real_points_only_in_time_order_and_deduplicates_buckets() {
        let body = json!({
            "data": [
                {"time": "1760227200", "followers": 8},
                {"time": 1760140800, "followers": 6},
                {"time": 1760227200, "followers": 9},
                {"time": 1760313600, "followers": null},
                {"time": "bad", "followers": 10}
            ]
        });
        let (seen, rows) = parse_response(&body).unwrap();
        assert_eq!(seen, 5);
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].date_key, "2025-10-11");
        assert_eq!(rows[0].followers, 6);
        assert_eq!(rows[1].date_key, "2025-10-12");
        assert_eq!(rows[1].followers, 9);
        assert_eq!(rows[0].taken_at, "2025-10-11T00:00:00.000Z");
    }

    #[test]
    fn rejects_payloads_without_a_follower_observation() {
        let error = parse_response(&json!({"data": [{"time": 1760140800, "followers": null}]}))
            .unwrap_err();
        assert!(error.contains("no usable"));
    }
}

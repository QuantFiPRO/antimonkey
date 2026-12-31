use super::{schema::SCHEMA_VERSION, *};

fn mem() -> Connection {
    let conn = Connection::open_in_memory().unwrap();
    migrate(&conn).unwrap();
    conn
}

fn record(id: &str, conversation_id: Option<&str>, post_type: &str) -> PostRecord {
    let raw = serde_json::json!({
        "id": id,
        "author_id": "42",
        "text": "@someone hi",
        "created_at": "2026-07-17T14:30:22.000Z",
        "conversation_id": conversation_id,
    });
    PostRecord {
        id: id.into(),
        author_id: "42".into(),
        text: "@someone hi".into(),
        created_at: "2026-07-17T14:30:22.000Z".into(),
        post_type: post_type.into(),
        conversation_id: conversation_id.map(|c| c.to_string()),
        url: format!("https://x.com/u/status/{id}"),
        raw_json: raw.to_string(),
        ..Default::default()
    }
}

#[test]
fn fresh_store_is_at_the_current_version_with_the_snapshot_table() {
    let conn = mem();
    let v: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
    assert_eq!(v, SCHEMA_VERSION);
    let n: i64 = conn
        .query_row("SELECT COUNT(*) FROM sqlite_master WHERE name = 'twitter_account_snapshots'", [], |r| r.get(0))
        .unwrap();
    assert_eq!(n, 1);
    // Running it again is a no-op.
    migrate(&conn).unwrap();
}

#[test]
fn v1_store_gets_reclassified_in_place_when_migrated() {
    // Build a v1 store by hand (the v1 DDL is still the first block of migrate).
    let conn = Connection::open_in_memory().unwrap();
    migrate(&conn).unwrap();
    conn.pragma_update(None, "user_version", 1).unwrap();
    conn.execute("DROP TABLE twitter_account_snapshots", []).unwrap();
    // A reply whose parent vanished: no referenced_tweets, foreign conversation_id.
    upsert_post(&conn, &record("2078125161736233169", Some("2077867915731247558"), TYPE_POST)).unwrap();
    // A genuine standalone post and a quote keep their types.
    upsert_post(&conn, &record("2", Some("2"), TYPE_POST)).unwrap();
    let mut quote = record("3", Some("3"), TYPE_QUOTE);
    quote.raw_json = serde_json::json!({"id": "3", "conversation_id": "3", "referenced_tweets": [{"type": "quoted", "id": "9"}]}).to_string();
    upsert_post(&conn, &quote).unwrap();
    // An earlier version of an edited post, as recent search returns it.
    let mut older = record("5", Some("5"), TYPE_POST);
    older.raw_json = serde_json::json!({"id": "5", "conversation_id": "5", "edit_history_tweet_ids": ["5", "6"]}).to_string();
    upsert_post(&conn, &older).unwrap();
    // Unparseable raw payloads are skipped, not fatal.
    let mut junk = record("4", Some("4"), TYPE_POST);
    junk.raw_json = "not json".into();
    upsert_post(&conn, &junk).unwrap();

    migrate(&conn).unwrap();

    let v: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
    assert_eq!(v, SCHEMA_VERSION);
    let t = |id: &str| -> String {
        conn.query_row("SELECT post_type FROM twitter_posts WHERE id = ?1", params![id], |r| r.get(0)).unwrap()
    };
    assert_eq!(t("2078125161736233169"), TYPE_REPLY);
    assert_eq!(t("2"), TYPE_POST);
    assert_eq!(t("3"), TYPE_QUOTE);
    assert_eq!(t("4"), TYPE_POST);
    assert_eq!(t("5"), TYPE_SUPERSEDED);
    let c = counts(&conn).unwrap();
    assert_eq!(c.posts, 3);
    assert_eq!(c.replies, 1);
    assert_eq!(c.superseded, 1);
    assert_eq!(reclassify_all(&conn).unwrap(), 0, "second pass changes nothing");
    assert!(list_calendar_posts(&conn, None).unwrap().iter().all(|p| p.id != "2078125161736233169"));
}

#[test]
fn snapshots_round_trip_oldest_first() {
    let conn = mem();
    assert!(list_snapshots(&conn).unwrap().is_empty());
    insert_snapshot(&conn, "1", &SnapshotDto { taken_at: "2026-09-09T20:00:00.000Z".into(), follower_count: Some(1200), following_count: Some(300), tweet_count: Some(2700), listed_count: Some(4), ..Default::default() }, "{}").unwrap();
    insert_snapshot(&conn, "1", &SnapshotDto { taken_at: "2026-09-10T20:00:00.000Z".into(), follower_count: Some(1210), following_count: Some(301), tweet_count: None, listed_count: None, ..Default::default() }, "{}").unwrap();
    let all = list_snapshots(&conn).unwrap();
    assert_eq!(all.len(), 2);
    assert_eq!(all[0].follower_count, Some(1200));
    assert_eq!(all[1].follower_count, Some(1210));
    assert_eq!(all[1].tweet_count, None);
}

#[test]
fn metrics_refresh_candidates_are_recent_originals_not_touched_lately() {
    let conn = mem();
    let mut fresh = record("10", Some("10"), TYPE_POST);
    fresh.created_at = "2026-09-08T12:00:00.000Z".into();
    upsert_post(&conn, &fresh).unwrap();
    let mut old = record("11", Some("11"), TYPE_POST);
    old.created_at = "2026-08-01T12:00:00.000Z".into();
    upsert_post(&conn, &old).unwrap();
    let mut reply = record("12", Some("1"), TYPE_REPLY);
    reply.created_at = "2026-09-08T13:00:00.000Z".into();
    upsert_post(&conn, &reply).unwrap();
    // Everything was written "now", so nothing qualifies until the update stamp ages.
    assert!(originals_needing_metrics(&conn, "2026-09-05T00:00:00Z", "2026-09-09T00:00:00Z", "2000-01-01T00:00:00Z", 100).unwrap().is_empty());
    let far_future = "2999-01-01T00:00:00Z";
    assert_eq!(
        originals_needing_metrics(&conn, "2026-09-05T00:00:00Z", "2026-09-09T00:00:00Z", far_future, 100).unwrap(),
        vec!["10".to_string()]
    );
    assert!(originals_needing_metrics(&conn, "2026-09-05T00:00:00Z", "2026-09-09T00:00:00Z", far_future, 0).unwrap().is_empty());
}

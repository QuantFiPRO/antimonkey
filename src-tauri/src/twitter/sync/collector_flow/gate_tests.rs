use super::*;

fn base() -> AutoSyncInputs {
    AutoSyncInputs {
        credentials_usable: true,
        running: false,
        last_outcome: Some("ok".into()),
        backfill_complete: true,
        last_success_age_secs: Some(STALE_AFTER_SECS + 1),
        collector_configured: false,
    }
}

#[test]
fn stale_store_without_a_collector_syncs() {
    assert!(auto_sync_decision(&base()).is_some());
    assert_eq!(auto_sync_decision(&AutoSyncInputs { last_success_age_secs: Some(60), ..base() }), None);
    assert_eq!(auto_sync_decision(&AutoSyncInputs { last_success_age_secs: None, ..base() }).as_deref(), Some("never synced"));
    assert_eq!(auto_sync_decision(&AutoSyncInputs { backfill_complete: false, last_success_age_secs: Some(60), ..base() }).as_deref(), Some("historical backfill incomplete"));
}

#[test]
fn a_configured_collector_means_the_desktop_never_calls_x_by_itself() {
    let with_collector = AutoSyncInputs { collector_configured: true, ..base() };
    assert_eq!(auto_sync_decision(&with_collector), None, "stale store, fresh collector: quiet");
    assert_eq!(
        auto_sync_decision(&AutoSyncInputs { last_success_age_secs: Some(90 * 24 * 3600), ..with_collector.clone() }),
        None,
        "even months stale: still quiet, the user gets a warning + Emergency X Sync"
    );
    assert_eq!(auto_sync_decision(&AutoSyncInputs { backfill_complete: false, ..with_collector.clone() }), None);
    assert_eq!(auto_sync_decision(&AutoSyncInputs { last_success_age_secs: None, ..with_collector }), None);
}

#[test]
fn hard_failures_and_running_syncs_stay_quiet() {
    for outcome in ["auth_error", "forbidden", "usage_cap", "not_found", "not_configured", "bad_request"] {
        assert_eq!(auto_sync_decision(&AutoSyncInputs { last_outcome: Some(outcome.into()), ..base() }), None, "{outcome}");
    }
    assert_eq!(auto_sync_decision(&AutoSyncInputs { last_outcome: Some("rate_limited".into()), ..base() }).is_some(), true);
    assert_eq!(auto_sync_decision(&AutoSyncInputs { running: true, ..base() }), None);
    assert_eq!(auto_sync_decision(&AutoSyncInputs { credentials_usable: false, ..base() }), None);
}

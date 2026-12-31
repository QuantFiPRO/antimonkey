import { describe, it, expect } from "vitest";
import { syncStatusLabel } from "./twitterStatus";
import type { TwitterStatus } from "../../../../desktop/api/twitter/twitter";

const now = new Date(2026, 8, 9, 21, 0);

function status(over: Partial<TwitterStatus> = {}, progress: Partial<TwitterStatus["progress"]> = {}): TwitterStatus {
  return {
    configured: true,
    has_credentials: true,
    credential_sources: ["repo .env"],
    username: "someone",
    user_id: "1",
    display_name: "Someone",
    profile_image_url: null,
    profile_description: null,
    profile_created_at: null,
    followers_count: null,
    following_count: null,
    tweet_count: null,
    listed_count: null,
    profile_snapshot_at: null,
    snapshot_count: 0,
    schema_version: 4,
    metrics_refresh_enabled: true,
    collector_configured: false,
    collector_target: null,
    collector_last_run_at: null,
    collector_last_outcome: null,
    collector_last_import_at: null,
    collector_last_error: null,
    collector_stale: false,
    collector_run_age_secs: null,
    imports_total: 0,
    counts: { posts: 10, replies: 0, retweets: 0, superseded: 0, media: 5, media_cached: 5, oldest_post_at: null, newest_post_at: null },
    backfill_status: "complete",
    backfill_pages: 3,
    backfill_complete: true,
    backfill_started_at: null,
    backfill_completed_at: null,
    backfill_note: null,
    last_sync_started_at: null,
    last_sync_finished_at: null,
    last_success_at: new Date(2026, 8, 9, 20, 42).toISOString(),
    last_trigger: "manual",
    last_outcome: "ok",
    last_error: null,
    last_new_posts: 0,
    last_updated_posts: 0,
    rate_limit_limit: null,
    rate_limit_remaining: null,
    rate_limit_reset_at: null,
    api_calls_total: 4,
    posts_read_total: 300,
    fields_unsupported: [],
    media_cache_enabled: true,
    cache_dir: "C:/cache",
    db_path: "C:/db",
    stale: false,
    progress: { account: "USAC_Bull", running: false, phase: "idle", message: "", pages: 0, posts_read: 0, posts_new: 0, waiting_until: null, trigger: "", started_at: null, ...progress },
    ...over,
  };
}

describe("syncStatusLabel", () => {
  it("walks the configuration gates first", () => {
    expect(syncStatusLabel(null).text).toBe("Loading status");
    expect(syncStatusLabel(status({ has_credentials: false }), now)).toEqual({ text: "X API keys missing in .env", tone: "error" });
    expect(syncStatusLabel(status({ last_success_at: null, last_outcome: null }), now).text).toBe("Never synced");
    expect(syncStatusLabel(status({}, { running: true, phase: "metrics" }), now).text).toBe("Syncing… refreshing recent metrics");
  });

  it("describes a running sync by phase", () => {
    expect(syncStatusLabel(status({}, { running: true, phase: "backfill", pages: 12, posts_read: 1180 }), now).text).toBe(
      "Syncing… backfill page 12, 1180 posts",
    );
    const resumeAt = Math.floor(new Date(2026, 8, 9, 21, 3).getTime() / 1000);
    expect(syncStatusLabel(status({}, { running: true, phase: "waiting", waiting_until: resumeAt }), now)).toEqual({
      text: "Rate limited, resuming 9:03 PM",
      tone: "busy",
    });
  });

  it("reports the last failure", () => {
    const resetAt = Math.floor(new Date(2026, 8, 9, 21, 3).getTime() / 1000);
    expect(syncStatusLabel(status({ last_outcome: "rate_limited", rate_limit_reset_at: resetAt }), now)).toEqual({
      text: "Rate limited, retry after 9:03 PM",
      tone: "warn",
    });
    expect(syncStatusLabel(status({ last_outcome: "auth_error" }), now).tone).toBe("error");
    expect(syncStatusLabel(status({ last_outcome: "usage_cap" }), now).text).toBe("X usage cap or billing limit reached");
    expect(syncStatusLabel(status({ last_outcome: "http_error", last_error: "HTTP 503: down" }), now).text).toBe("Sync failed: HTTP 503: down");
  });

  it("summarises success with new posts and backfill state", () => {
    expect(syncStatusLabel(status(), now)).toEqual({ text: "Last synced 8:42 PM", tone: "ok" });
    expect(syncStatusLabel(status({ last_new_posts: 14 }), now).text).toBe("Last synced 8:42 PM, 14 new posts");
    expect(syncStatusLabel(status({ last_new_posts: 1, backfill_complete: false }), now)).toEqual({
      text: "Last synced 8:42 PM, 1 new post, historical backfill incomplete",
      tone: "warn",
    });
    expect(syncStatusLabel(status({ last_success_at: null, last_outcome: null }), now)).toEqual({ text: "Never synced", tone: "muted" });
  });
});

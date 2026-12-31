// The one-line sync status shown in the Analytics modal (next to Refresh X
// Data). Pure so the wording for every state is pinned by tests.
import type { TwitterStatus } from "../../../../desktop/api/twitter/twitter";
import { epochTimeLabel, syncTimeLabel } from "./calendar/twitterDate";

export type SyncTone = "muted" | "ok" | "warn" | "error" | "busy";

export interface SyncLabel {
  text: string;
  tone: SyncTone;
}

export function syncStatusLabel(status: TwitterStatus | null, now: Date = new Date()): SyncLabel {
  if (!status) return { text: "Loading status", tone: "muted" };
  if (!status.has_credentials) return { text: "X API keys missing in .env", tone: "error" };

  const p = status.progress;
  if (p.running) {
    if (p.waiting_until) return { text: `Rate limited, resuming ${epochTimeLabel(p.waiting_until)}`, tone: "busy" };
    switch (p.phase) {
      case "lookup":
        return { text: "Syncing… reading the profile", tone: "busy" };
      case "incremental":
        return { text: "Syncing… checking for new posts", tone: "busy" };
      case "metrics":
        return { text: "Syncing… refreshing recent metrics", tone: "busy" };
      case "backfill":
        return { text: `Syncing… backfill page ${p.pages}, ${p.posts_read} posts`, tone: "busy" };
      case "media":
        return { text: "Syncing… caching media", tone: "busy" };
      default:
        return { text: "Syncing…", tone: "busy" };
    }
  }

  switch (status.last_outcome) {
    case "rate_limited":
      return {
        text: status.rate_limit_reset_at
          ? `Rate limited, retry after ${epochTimeLabel(status.rate_limit_reset_at)}`
          : "Rate limited, retry later",
        tone: "warn",
      };
    case "auth_error":
      return { text: "Auth error, check the X_API keys in .env", tone: "error" };
    case "forbidden":
      return { text: "X refused the request, check the API access tier", tone: "error" };
    case "usage_cap":
      return { text: "X usage cap or billing limit reached", tone: "error" };
    case "not_found":
      return { text: `@${status.username} not found on X`, tone: "error" };
    case "network":
      return { text: "Offline, will retry on the next sync", tone: "warn" };
    case "not_configured":
      return { text: "X API keys missing in .env", tone: "error" };
    case undefined:
    case null:
    case "ok":
    case "already_running":
      break;
    default:
      return { text: `Sync failed: ${(status.last_error ?? status.last_outcome).slice(0, 90)}`, tone: "error" };
  }

  if (!status.last_success_at) return { text: "Never synced", tone: "muted" };
  const parts = [`Last synced ${syncTimeLabel(status.last_success_at, now)}`];
  if (status.last_new_posts > 0) parts.push(`${status.last_new_posts} new post${status.last_new_posts === 1 ? "" : "s"}`);
  if (!status.backfill_complete) {
    parts.push("historical backfill incomplete");
    return { text: parts.join(", "), tone: "warn" };
  }
  return { text: parts.join(", "), tone: "ok" };
}
